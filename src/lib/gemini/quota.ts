import "server-only";
import { getAdminSupabase } from "@/lib/supabase/server";
import { modelForKind } from "@/lib/env";

/**
 * Gunluk Gemini cagiri hedi.
 *
 * OLCULDU (05.12.2026): pulsuz katmanda bu modelin heqiqi heddi
 * GUNDE 20 istekdir (Google: "limit: 20 ... per day limit exceeded on
 * Free Tier"). Evvelki 200 deyeri tamamilə yanlis idi — sayac hec vaxt
 * islemedi ve hed Google terefinden 429-la tutuldu.
 *
 * 18-de dayaniriq ki, elle bir-iki cagiri ucun pay qalsin.
 * Bir dersin tehlili ~1 + (video dəqiqəsi / 10) cagiri tutur, yeni
 * 44 deqiqelik ders ~6 cagiri = gunde teqriben 3 ders.
 */
export const DAILY_CALL_LIMIT = 18;

/**
 * Hed MODELDEN modele deyisir.
 *
 * Olculdu (07.12.2026 axsam): ana model (`gemini-3.5-flash`) ve
 * `gemini-3.6-flash` 429 RESOURCE_EXHAUSTED verirken
 * `gemini-3.5-flash-lite` hele de 200 qaytarirdi — yeni lite modelin
 * payi acig sekilde daha genisdir. Deqiq reqemi Google dərc etmir
 * (yalniz AI Studio-da gorunur), ona gore burada SON SOZ bizde deyil:
 * hed asilanda Google 429 qaytarir, `GeminiError.dailyQuota` onu tutur
 * ve ekranda Azerice "bugunku hed doldu" yazilir. Bu reqemler yalniz
 * neziket ucun qabaqlayicidir — 18-i lite modele tetbiq etmek ozumuzu
 * nahaq yere dayandirmaq olardi.
 */
const LITE_DAILY_LIMIT = 120;

function isLite(model: string): boolean {
  return /lite/i.test(model);
}

/** Verilen isin modeli ucun gunluk qabaqlayici hed. */
export function dailyLimitFor(kind: UsageKind): number {
  return isLite(modelForKind(kind)) ? LITE_DAILY_LIMIT : DAILY_CALL_LIMIT;
}

/**
 * `gemini_usage` RLS ile qorunur ve yazma siyaseti yoxdur — cedvel
 * qesden yalniz server terefinden doldurulur. Ona gore burada service
 * role client isledilir. Evvel istifadecinin oz clienti isledilirdi,
 * insert sessizce dusurdu ve sayac hemise sifir qalirdi.
 */
export type UsageKind = "analyze" | "transcript" | "questions" | "grade";

/**
 * Hed MODEL BASINA oldugu ucun sayac da model basina olmalidir.
 * Hansi is hansi modelden xerclenir:
 */
const ALL_KINDS: UsageKind[] = ["analyze", "transcript", "questions", "grade"];

/**
 * Verilen isle EYNI MODELI paylasan isler.
 *
 * Hed model basinadir, ona gore sayac da model basina olmalidir. Hansi
 * isin hansi modelde getdiyi `modelForKind()`-dedir: ayri model
 * verilmeyibse o is esas modele dusur ve onunla birlikde sayilir,
 * yoxsa hed iki-uc defe xerclenmis olardi.
 */
function sharesModelWith(kind: UsageKind): UsageKind[] {
  const mine = modelForKind(kind);
  return ALL_KINDS.filter((k) => modelForKind(k) === mine);
}

export async function recordGeminiUsage(
  kind: UsageKind,
  /**
   * Hansi ders ucun. Derse bagli olmayan cagirilarda (meselen acig uclu
   * cavablarin qiymetlendirilmesi) `null` verilir — sutun nullable-dir.
   */
  lessonId: string | null,
  ok: boolean,
): Promise<void> {
  const { error } = await getAdminSupabase()
    .from("gemini_usage")
    .insert({ kind, lesson_id: lessonId, ok });

  // Sayacin yazilmamasi isi dayandirmir, amma sessiz de qalmamalidir.
  if (error) console.error("[gemini_usage] yazila bilmedi: %s", error.message);
}

/** Bugun bu isin modelinden nece cagiri edilib. */
/**
 * Gunluk heddin sifirlandigi an.
 *
 * Google-un pulsuz katman heddi SAKIT OKEAN gecesinde sifirlanir
 * (= Baki 12:00). Sayac evvel `day` sutununu (UTC gunu) isledirdi: bizde
 * hed 04:00-da sifirlanirdi, Google-da ise 12:00-da — SEKKIZ saat
 * yanilirdi. Yani sehere qarsi sayac sifirlanir, amma Google hele kohne
 * gunu sayir: proqram "pay var" deyir, Google 429 qaytarir.
 *
 * Burada "indi"nin Sakit Okean saati ile nece vaxt oldugu goturulur ve
 * o qeder geriye gedilir: yaz/qis saati ferqi ozu-ozune duzelir.
 */
function quotaWindowStart(now: Date = new Date()): Date {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(now);

  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const hour = get("hour") % 24; // en-US bezen gece yarisini 24 yazir
  const elapsedMs = ((hour * 60 + get("minute")) * 60 + get("second")) * 1000;
  return new Date(now.getTime() - elapsedMs);
}

export async function countToday(kind: UsageKind): Promise<number> {
  const { count, error } = await getAdminSupabase()
    .from("gemini_usage")
    .select("id", { count: "exact", head: true })
    .gte("created_at", quotaWindowStart().toISOString())
    // YALNIZ ugurlu cagirilar sayilir.
    //
    // Olculdu (07.12.2026 axsam): Gemini ust-uste 503 "high demand"
    // qaytardi; hemin axsam 15 cagiri yazildi, yarisi 503 idi. Google
    // RƏDD ETDIYI isteyi oz payindan saymir — biz sayirdiq, yani oz
    // payimizi oz elimizle yandirirdiq ve ders dayanirdi.
    //
    // Az sayma riski var (meselen model cavabi uretdi, amma bizde vaxt
    // bitdi): o halda hed asilanda Google 429 qaytarir ve
    // `GeminiError.dailyQuota` onu tutur. Yani son soz Google-dadir,
    // bu sayac yalniz neziket ucun qabaqlayicidir.
    .eq("ok", true)
    .in("kind", sharesModelWith(kind));

  if (error) {
    console.error("[gemini_usage] sayila bilmedi: %s", error.message);
    return 0;
  }
  return count ?? 0;
}

/** Bu isin modelinde hed asilibsa false qaytarir. */
export async function underDailyLimit(kind: UsageKind): Promise<boolean> {
  return (await countToday(kind)) < dailyLimitFor(kind);
}

/** Ekranda gosterilen bir modelin bugunku veziyyeti. */
export type QuotaLine = {
  model: string;
  islenmis: number;
  hed: number;
  qalan: number;
};

export type QuotaSummary = {
  /** Modele gore setirler. Iki is eyni modeldedirse bir setir olur. */
  setirler: QuotaLine[];
  /** Hedde en yaxin model — ders sayini MEHZ bu mehdudlasdirir. */
  dar_bogaz: QuotaLine;
  /** Son tamamlanmis derse gore bir dersin qiymeti (ugurlu cagiri). */
  ders_qiymeti: { model: string; cagiri: number }[] | null;
  /** Yuxaridakina gore daha nece ders cixar. Olcu yoxdursa null. */
  qalan_ders: number | null;
  /** Hed ne vaxt sifirlanir (Baki saati ile, "12:00" kimi). */
  sifirlanma: string;
};

/**
 * Yukleme ekraninda gosterilen kvota xulasesi.
 *
 * NIYE LAZIM OLDU (17.12.2026, sahibin isteyi): "kac cagiri qaldigini
 * gorum, cunki 20 deqiqelik video ile 40 deqiqelik eyni deyil".
 * Dogrudur — ders uzandiqca METN dilimleri artir, yeni cagiri sayi
 * videonun uzunlugundan asilidir. Ona gore sabit bir reqem yazmaq
 * yanlis olardi: burada SON TAMAMLANMIS derslerin HEQIQI xerci olculur.
 *
 * DIQQET: son soz Google-dadir. Bu sayac yalniz bizim yazdigimiz ugurlu
 * cagirilari bilir; hed asilanda Google 429 qaytarir ve ekranda
 * "bugunku hed doldu" yazilir. Yeni buradaki "qalan" bir TEXMINDIR.
 */
export async function getQuotaSummary(): Promise<QuotaSummary> {
  const supabase = getAdminSupabase();
  const pencereBasi = quotaWindowStart().toISOString();

  // Modele gore qrupla: eyni modeli paylasan isler bir setirde toplanir.
  const modelBasina = new Map<string, UsageKind[]>();
  for (const kind of ALL_KINDS) {
    const model = modelForKind(kind);
    modelBasina.set(model, [...(modelBasina.get(model) ?? []), kind]);
  }

  const setirler = await Promise.all(
    [...modelBasina.entries()].map(async ([model, kinds]) => {
      const { count } = await supabase
        .from("gemini_usage")
        .select("id", { count: "exact", head: true })
        .gte("created_at", pencereBasi)
        .eq("ok", true)
        .in("kind", kinds);
      const islenmis = count ?? 0;
      const hed = dailyLimitFor(kinds[0]);
      return { model, islenmis, hed, qalan: Math.max(0, hed - islenmis) };
    }),
  );

  // Dar bogaz: NISBETEN en dolu olan model. Ders sayini o mehdudlasdirir.
  const dar_bogaz = setirler.reduce((a, b) =>
    a.qalan / a.hed <= b.qalan / b.hed ? a : b,
  );

  const ders_qiymeti = await sonDersinQiymeti(supabase);

  let qalan_ders: number | null = null;
  if (ders_qiymeti) {
    // Her model ucun "qalan / bir dersin xerci" hesablanir, EN KICIYI
    // goturulur: bir model bitende ders dayanir.
    const paylar = ders_qiymeti
      .map(({ model, cagiri }) => {
        const setir = setirler.find((s) => s.model === model);
        if (!setir || cagiri <= 0) return null;
        return Math.floor(setir.qalan / cagiri);
      })
      .filter((n): n is number => n !== null);
    if (paylar.length) qalan_ders = Math.min(...paylar);
  }

  return { setirler, dar_bogaz, ders_qiymeti, qalan_ders, sifirlanma: sifirlanmaSaati() };
}

/**
 * SON TAMAMLANMIS dersin modele gore ugurlu cagiri sayi.
 *
 * Niye son ders, niye ortalama deyil: kurs boyu ders uzunluqlari
 * yaxindir (20-45 deqiqe) ve ortalama alsaq kohne, hele model bolunmemis
 * dovrun reqemleri neticeni korlayardi. Son ders en duzgun gostericidir.
 */
async function sonDersinQiymeti(
  supabase: ReturnType<typeof getAdminSupabase>,
): Promise<{ model: string; cagiri: number }[] | null> {
  const { data: ders } = await supabase
    .from("lessons")
    .select("id")
    .eq("status", "ready")
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!ders) return null;

  const { data: sətirlər } = await supabase
    .from("gemini_usage")
    .select("kind")
    .eq("lesson_id", ders.id)
    .eq("ok", true);
  if (!sətirlər?.length) return null;

  const say = new Map<string, number>();
  for (const s of sətirlər) {
    const model = modelForKind(s.kind as UsageKind);
    say.set(model, (say.get(model) ?? 0) + 1);
  }
  return [...say.entries()].map(([model, cagiri]) => ({ model, cagiri }));
}

/**
 * Hed Google-in PASIFIK gun donumunde sifirlanir — gece yarisi Baki
 * saati ile DEYIL. Istifadeci "sabah sifirlanir" deye gozlemesin deye
 * saat Baki vaxti ile yazilir (qisda 12:00, yayda 11:00 olur, ona gore
 * hesablanir, sabit yazilmir).
 */
function sifirlanmaSaati(): string {
  const indi = new Date();
  const novbetiSifir = new Date(quotaWindowStart(indi).getTime() + 86_400_000);
  return new Intl.DateTimeFormat("az-AZ", {
    timeZone: "Asia/Baku",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(novbetiSifir);
}
