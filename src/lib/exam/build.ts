import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { PASS_SCORE } from "@/lib/exam/grade";
import {
  MAX_LESSON_QUESTIONS,
  MAX_MISTAKE_QUESTIONS,
} from "@/lib/exam/options";

/**
 * Imtahan ucun sual siyahisini qurur (Bolum 6.4).
 *
 * Siyahi imtahanin BASINDA sabitlenir ve `exams.question_ids`-e yazilir:
 * yarida cixib qayidanda eyni imtahan eyni sira ile davam edir.
 *
 * Uc rejim de buradadir: tek ders, qarisiq, sehvlerim. Secim mentiqi
 * qesden tek modulda saxlanilir ki, qaydalar bir yerde gorunsun.
 *
 * Butun secimler SERVICE ROLE client ile edilir: telebe `questions`
 * cedvelini oxuya bilmir (orada dogru cavablar var), amma imtahan
 * qurmaq ucun siyahi lazimdir. Secimden yalniz ID-ler cixir.
 */

// Sabitler ayri moduldadir: brauzer de onlari gormelidir, bu modul ise
// `server-only`-dir.
export {
  MAX_LESSON_QUESTIONS,
  MAX_MISTAKE_QUESTIONS,
  MIXED_COUNTS,
  DEFAULT_MIXED_COUNT,
} from "@/lib/exam/options";

/**
 * Eyni movzudan art-arda 3-den cox sual gelmesin (Bolum 6.4).
 * Siyahi qarisdirildiqdan sonra bu qayda ile duzeldilir.
 */
const MAX_SAME_TOPIC_RUN = 3;

/**
 * Tekrar qutusuna gore agirliqlar (Bolum 6.4).
 * Kicik qutu = pis bilinen sual = daha cox sansi.
 */
const BOX_WEIGHT: Record<number, number> = { 1: 5, 2: 4, 3: 3, 4: 2, 5: 1 };
/** Hec sorulmamis sual: ortada bir agirliq. */
const UNSEEN_WEIGHT = 3;

type Pick = { id: string; topicId: string | null; lessonId: string };
type Candidate = Pick & { weight: number; lastWrongAt: string | null; box: number };

/** Fisher-Yates. Kriptoqrafik ehtiyac yoxdur, sira sadece qarisiq olmalidir. */
function shuffle<T>(items: T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Art-arda eyni movzudan 3-den cox sual qalmasin (Bolum 6.4).
 *
 * Hedi asan suali, movzusu ferqli olan bir sualla yerini deyisir: evvelce
 * ireride, tapilmasa gerideki (zenciri pozmayacaq) suallarda axtarir.
 *
 * OLCULDU (05.12.2026): yalniz irelide axtarmaq kifayet etmirdi — siyahinin
 * sonunda qalan hami eyni movzudan olanda `break` edilir ve 4-luk zencir
 * sag qalirdi (40 qurulusdan birinde gorundu). Ona gore geriye dogru
 * axtaris elave olundu ve zencir qirilana qeder tekrarlanir.
 */
function breakTopicRuns<T extends { topicId: string | null }>(items: T[]): T[] {
  const out = [...items];

  const runEndsAt = (i: number): string | null => {
    if (i < MAX_SAME_TOPIC_RUN) return null;
    const window = out.slice(i - MAX_SAME_TOPIC_RUN, i + 1);
    const topic = window[0].topicId;
    if (topic === null) return null;
    return window.every((q) => q.topicId === topic) ? topic : null;
  };

  // Deyisiklik sayina hed: geriye qaytarma sonsuz dovre yaratmasin.
  // Tek bir imtahanda 50 sual var, 2N deyisiklik bol-bol kifayetdir.
  let budget = out.length * 2;

  for (let i = MAX_SAME_TOPIC_RUN; i < out.length; i++) {
    const topic = runEndsAt(i);
    if (topic === null) continue;
    if (budget-- <= 0) break;

    // Irelide ferqli movzu: en sade duzelis.
    let swapAt = out.findIndex((q, k) => k > i && q.topicId !== topic);

    // Tapilmadisa geriye bax: zencirden EVVELKI yerlerde ferqli movzu
    // axtaririq (zencirin ozune toxunmadan).
    if (swapAt === -1) {
      for (let k = i - MAX_SAME_TOPIC_RUN - 1; k >= 0; k--) {
        if (out[k].topicId !== topic) {
          swapAt = k;
          break;
        }
      }
    }

    if (swapAt === -1) continue;
    [out[i], out[swapAt]] = [out[swapAt], out[i]];

    // Deyisiklik geride yeni zencir yarada biler: bir addim geri qayidib
    // yeniden yoxlayiriq.
    if (swapAt < i) i = Math.max(MAX_SAME_TOPIC_RUN - 1, swapAt - 1);
  }
  return out;
}

/**
 * Agirliqli tesadufi secim, TEKRARSIZ: secilen sual hovuzdan cixarilir.
 * Agirliq 5 olan sual, agirliq 1 olandan tam 5 defe cox sans alir.
 */
function weightedSample(pool: Candidate[], want: number): Candidate[] {
  const rest = [...pool];
  const out: Candidate[] = [];

  while (out.length < want && rest.length > 0) {
    const total = rest.reduce((sum, c) => sum + c.weight, 0);
    let dart = Math.random() * total;
    let chosen = rest.length - 1;
    for (let i = 0; i < rest.length; i++) {
      dart -= rest[i].weight;
      if (dart <= 0) {
        chosen = i;
        break;
      }
    }
    out.push(rest[chosen]);
    rest.splice(chosen, 1);
  }
  return out;
}

/** Istifadecinin tekrar qutulari: sual id -> qutu ve son sehv tarixi. */
type ProgressRow = {
  box: number;
  lastWrongAt: string | null;
  lastScore: number | null;
  answered: boolean;
};

async function readProgress(
  supabase: SupabaseClient,
  userId: string,
  questionIds: string[],
): Promise<Map<string, ProgressRow>> {
  const out = new Map<string, ProgressRow>();
  if (questionIds.length === 0) return out;

  // 50-lik parcalarla oxuyuruq: `in()` filtri unvan setrine girir,
  // 150 dersin suallari bir yere yigilanda cox uzun ola biler.
  const CHUNK = 200;
  for (let i = 0; i < questionIds.length; i += CHUNK) {
    const slice = questionIds.slice(i, i + CHUNK);
    const { data } = await supabase
      .from("question_progress")
      .select("question_id, box, last_wrong_at, recent_results, attempts")
      .eq("user_id", userId)
      .in("question_id", slice);

    for (const r of data ?? []) {
      const recent = (r.recent_results as number[] | null) ?? [];
      out.set(r.question_id as string, {
        box: (r.box as number | null) ?? 1,
        lastWrongAt: (r.last_wrong_at as string | null) ?? null,
        lastScore: recent.length > 0 ? recent[recent.length - 1] : null,
        answered: ((r.attempts as number | null) ?? 0) > 0,
      });
    }
  }
  return out;
}

/** `status='ready'` derslerin id-leri; nomre araligi verilibse onunla. */
async function readReadyLessons(
  supabase: SupabaseClient,
  range: { from?: number; to?: number },
): Promise<string[]> {
  let query = supabase.from("lessons").select("id, lesson_number").eq("status", "ready");
  if (typeof range.from === "number") query = query.gte("lesson_number", range.from);
  if (typeof range.to === "number") query = query.lte("lesson_number", range.to);

  const { data } = await query.order("lesson_number", { ascending: true });
  return (data ?? []).map((l) => l.id as string);
}

/** Verilen derslerin aktiv suallari. */
async function readActiveQuestions(
  supabase: SupabaseClient,
  lessonIds: string[],
  includeAiExtra: boolean,
): Promise<Pick[]> {
  if (lessonIds.length === 0) return [];

  let query = supabase
    .from("questions")
    .select("id, topic_id, lesson_id")
    .in("lesson_id", lessonIds)
    .eq("is_active", true);

  if (!includeAiExtra) query = query.eq("source", "lesson");

  const { data } = await query;
  return (data ?? []).map((r) => ({
    id: r.id as string,
    topicId: (r.topic_id as string | null) ?? null,
    lessonId: r.lesson_id as string,
  }));
}

function toCandidates(picks: Pick[], progress: Map<string, ProgressRow>): Candidate[] {
  return picks.map((p) => {
    const row = progress.get(p.id);
    const box = row?.box ?? 0;
    return {
      ...p,
      box,
      lastWrongAt: row?.lastWrongAt ?? null,
      weight: row?.answered ? (BOX_WEIGHT[box] ?? UNSEEN_WEIGHT) : UNSEEN_WEIGHT,
    };
  });
}

export type BuildResult = {
  questionIds: string[];
  lessonIds: string[];
  error?: "notReady" | "noQuestions";
};

/**
 * "Tek ders" imtahani: o dersin butun aktiv suallari, novler qarisiq sira ile.
 *
 * Yalniz `status='ready'` dersler imtahana girir (Bolum 6.4): istifadeci
 * yuklemediyi — yeni izlemediyi — dersden sual gormemelidir.
 */
export async function buildLessonExam(
  supabase: SupabaseClient,
  opts: { lessonId: string; includeAiExtra: boolean },
): Promise<BuildResult> {
  const { data: lesson } = await supabase
    .from("lessons")
    .select("id, status")
    .eq("id", opts.lessonId)
    .maybeSingle();

  if (!lesson || lesson.status !== "ready") {
    return { questionIds: [], lessonIds: [], error: "notReady" };
  }

  const picks = await readActiveQuestions(supabase, [opts.lessonId], opts.includeAiExtra);
  if (picks.length === 0) {
    return { questionIds: [], lessonIds: [], error: "noQuestions" };
  }

  const ordered = breakTopicRuns(shuffle(picks)).slice(0, MAX_LESSON_QUESTIONS);
  return { questionIds: ordered.map((p) => p.id), lessonIds: [opts.lessonId] };
}

/**
 * "Qarisiq" imtahan (Bolum 6.4).
 *
 * - secilen ders araligindan, secilen sayda sual
 * - agirliqli tesadufi secim: qutu 1 -> 5, ... qutu 5 -> 1, sorulmamis -> 3
 * - dersler arasinda dagilim dengelenir: her derse kvota verilir, bos
 *   qalan kvota sualı olan derslere paylanir
 * - ayni movzudan art-arda 3-den cox sual gelmir
 */
export async function buildMixedExam(
  supabase: SupabaseClient,
  opts: {
    userId: string;
    includeAiExtra: boolean;
    count: number;
    lessonFrom?: number;
    lessonTo?: number;
  },
): Promise<BuildResult> {
  const lessonIds = await readReadyLessons(supabase, {
    from: opts.lessonFrom,
    to: opts.lessonTo,
  });
  if (lessonIds.length === 0) {
    return { questionIds: [], lessonIds: [], error: "notReady" };
  }

  const picks = await readActiveQuestions(supabase, lessonIds, opts.includeAiExtra);
  if (picks.length === 0) {
    return { questionIds: [], lessonIds, error: "noQuestions" };
  }

  const progress = await readProgress(
    supabase,
    opts.userId,
    picks.map((p) => p.id),
  );
  const candidates = toCandidates(picks, progress);

  // Derse gore qruplasdiririq ki, bir ders butun imtahani doldurmasin.
  const byLesson = new Map<string, Candidate[]>();
  for (const c of candidates) {
    const list = byLesson.get(c.lessonId) ?? [];
    list.push(c);
    byLesson.set(c.lessonId, list);
  }

  const want = Math.min(opts.count, candidates.length);
  const lessons = shuffle([...byLesson.keys()]);
  const taken: Candidate[] = [];
  const used = new Set<string>();

  // Her dovrede her dersden kvota qeder secilir; cathmayan kvota
  // sonraki dovrede sualı qalan derslere qalir.
  let remaining = want;
  while (remaining > 0) {
    const open = lessons.filter(
      (id) => (byLesson.get(id) ?? []).some((c) => !used.has(c.id)),
    );
    if (open.length === 0) break;

    const quota = Math.max(1, Math.floor(remaining / open.length));
    for (const lessonId of open) {
      if (remaining <= 0) break;
      const pool = (byLesson.get(lessonId) ?? []).filter((c) => !used.has(c.id));
      const chosen = weightedSample(pool, Math.min(quota, remaining));
      for (const c of chosen) {
        used.add(c.id);
        taken.push(c);
      }
      remaining -= chosen.length;
    }
  }

  const ordered = breakTopicRuns(shuffle(taken));
  return { questionIds: ordered.map((c) => c.id), lessonIds };
}

/**
 * "Sehvlerim" (Bolum 6.4): son cavabi sehv olan ve ya qutusu <= 2 olan
 * suallar, en yeni sehv en onde.
 *
 * Sira qesden QARISDIRILMIR: istifadeci en tezə sehvini en evvel gormelidir.
 */
export async function buildMistakesExam(
  supabase: SupabaseClient,
  opts: { userId: string; includeAiExtra: boolean },
): Promise<BuildResult> {
  const lessonIds = await readReadyLessons(supabase, {});
  if (lessonIds.length === 0) {
    return { questionIds: [], lessonIds: [], error: "notReady" };
  }

  const picks = await readActiveQuestions(supabase, lessonIds, opts.includeAiExtra);
  if (picks.length === 0) {
    return { questionIds: [], lessonIds, error: "noQuestions" };
  }

  const progress = await readProgress(
    supabase,
    opts.userId,
    picks.map((p) => p.id),
  );

  const weak = picks
    .map((p) => ({ pick: p, row: progress.get(p.id) }))
    .filter(({ row }) => {
      if (!row || !row.answered) return false;
      const lastWrong = row.lastScore !== null && row.lastScore < PASS_SCORE;
      return lastWrong || row.box <= 2;
    })
    .sort((a, b) => {
      // En yeni sehv en onde; tarixi olmayan sonda.
      const at = a.row?.lastWrongAt ?? "";
      const bt = b.row?.lastWrongAt ?? "";
      return bt.localeCompare(at);
    })
    .slice(0, MAX_MISTAKE_QUESTIONS)
    .map(({ pick }) => pick);

  if (weak.length === 0) {
    return { questionIds: [], lessonIds, error: "noQuestions" };
  }

  return { questionIds: weak.map((p) => p.id), lessonIds };
}

/**
 * "Sehvlerim" sayaci: esas sehifede gosterilen reqem.
 * Imtahan qurmur, yalniz sayir.
 */
export async function countMistakes(
  supabase: SupabaseClient,
  userId: string,
): Promise<number> {
  const built = await buildMistakesExam(supabase, { userId, includeAiExtra: true });
  return built.questionIds.length;
}
