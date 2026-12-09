/**
 * SUAL KEYFIYYETI VE VERIMI OLCMESI — QURU CEHD.
 *
 * Niye var: 09.12.2026-da ders 2 ucun model 41 sual verdi, yalniz 23-u
 * yazildi. Istemi ve suzgecleri deyisdikden sonra "daha yaxsi oldu"
 * demek ucun ONU ISLETMEK lazimdir — amma ISLEK DERSIN suallarini
 * silmeden. Bu skript hec ne yazmir: veritabanindan oxuyur, Gemini-ni
 * cagirir, netiyceni EKRANA yazir.
 *
 * Isletmek:
 *   node scripts/sual-olcme.mjs <ders-nomresi> [qrup]
 *
 * Acarlar `.env.local`-dan oxunur, ekrana HEC VAXT yazilmir.
 */
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import {
  buildPrompt,
  rawQuestion,
  responseSchema,
  toRow,
} from "../src/lib/pipeline/question-rules.ts";

// --- .env.local ---------------------------------------------------------
const envText = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
const envVars = {};
for (const line of envText.split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)\s*=\s*(.*)$/.exec(line.trim());
  if (m) envVars[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
const need = (k) => {
  if (!envVars[k]) throw new Error(`${k} tapilmadi`);
  return envVars[k];
};

const GROUP_SIZE = 12;
const RANGE_BEFORE = 60;
const RANGE_AFTER = 120;

const lessonNumber = Number(process.argv[2] ?? 2);
const wantGroup = Number(process.argv[3] ?? 0);

const supabase = createClient(
  need("NEXT_PUBLIC_SUPABASE_URL"),
  need("SUPABASE_SERVICE_ROLE_KEY"),
  { auth: { persistSession: false } },
);

const { data: lesson } = await supabase
  .from("lessons")
  .select("id, duration_seconds, transcript")
  .eq("lesson_number", lessonNumber)
  .maybeSingle();
if (!lesson) throw new Error(`Ders ${lessonNumber} tapilmadi`);

const { data: concepts } = await supabase
  .from("concepts")
  .select("id, name, description, timestamp_seconds, topic_id")
  .eq("lesson_id", lesson.id)
  .order("timestamp_seconds", { ascending: true });

const { data: frameRows } = await supabase
  .from("frames")
  .select("id, timestamp_seconds, caption")
  .eq("lesson_id", lesson.id)
  .not("storage_path", "is", null)
  .order("timestamp_seconds", { ascending: true });

const frames = (frameRows ?? []).map((f) => ({
  id: f.id,
  timestamp_seconds: Number(f.timestamp_seconds),
  caption: f.caption ?? null,
}));
const frameIds = new Set(frames.map((f) => f.id));

const groups = [];
for (let i = 0; i < concepts.length; i += GROUP_SIZE) {
  groups.push(concepts.slice(i, i + GROUP_SIZE));
}
const group = groups[wantGroup];
if (!group) throw new Error(`Qrup ${wantGroup} yoxdur (cemi ${groups.length})`);

// Marsrutdaki ile EYNI hesab (damgalar videonun sonuna sixilir).
const duration = Number(lesson.duration_seconds ?? 0);
const cap = duration > 0 ? duration : Number.MAX_SAFE_INTEGER;
const stamps = group.map((c) => Math.min(Number(c.timestamp_seconds), cap));
const rangeStart = Math.max(0, Math.min(...stamps) - RANGE_BEFORE);
const rangeEnd =
  wantGroup === groups.length - 1
    ? cap
    : Math.min(cap, Math.max(...stamps) + RANGE_AFTER);

const { data: slices } = await supabase
  .from("transcript_segments")
  .select("text")
  .eq("lesson_id", lesson.id)
  .lt("start_seconds", rangeEnd)
  .gt("end_seconds", rangeStart)
  .order("start_seconds", { ascending: true });

const transcript =
  (slices ?? []).length > 0
    ? slices.map((s) => s.text).join("\n\n")
    : lesson.transcript;

const prompt = buildPrompt({
  concepts: group.map((c) => ({
    name: c.name,
    description: c.description,
    timestamp_seconds: Number(c.timestamp_seconds),
  })),
  frames,
  transcript,
  rangeStart,
  rangeEnd,
});

console.log(
  `Ders ${lessonNumber} | qrup ${wantGroup + 1}/${groups.length} | ` +
    `${group.length} anlayis | ${frames.length} sekil | ` +
    `istem ${prompt.length} herf | aralig ${Math.round(rangeStart)}-${Math.round(rangeEnd)}s`,
);

// --- Gemini -------------------------------------------------------------
// Pulsuz katmanda 503 "high demand" adi haldir (marsrutda da ehtiyat
// model ve yeniden cehd var) — burada da eyni sekilde davraniriq.
const models = [
  envVars.GEMINI_QUESTIONS_MODEL || envVars.GEMINI_MODEL,
  envVars.GEMINI_MODEL,
].filter((m, i, a) => m && a.indexOf(m) === i);

async function askGemini() {
  let last;
  for (let round = 1; round <= 3; round++) {
    for (const m of models) {
      const t0 = Date.now();
      const r = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`,
        {
          method: "POST",
          headers: {
            "x-goog-api-key": need("GEMINI_API_KEY"),
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            generationConfig: {
              responseMimeType: "application/json",
              responseSchema,
              maxOutputTokens: 32768,
              temperature: 0.4,
            },
          }),
        },
      );
      if (r.ok) return { r, m, ms: Date.now() - t0 };
      last = `${m} -> ${r.status}`;
      console.log(`  ${last}, ${Date.now() - t0} ms`);
    }
    await new Promise((s) => setTimeout(s, 15_000));
  }
  throw new Error(`Gemini cavab vermedi: ${last}`);
}

const { r: res, m: model, ms } = await askGemini();
const startedAt = Date.now() - ms;
const data = await res.json();
const text = (data.candidates?.[0]?.content?.parts ?? [])
  .map((p) => p.text ?? "")
  .join("");
const got = JSON.parse(text).questions ?? [];
console.log(`model=${model} ${Date.now() - startedAt} ms | geldi=${got.length} sual`);
console.log(`finishReason=${data.candidates?.[0]?.finishReason ?? "-"}`);

// Ham cavab fayla yazilir: atilma sebebini TEKRAR CAGIRMADAN arasdirmaq
// ucun. Yol arqumentle verilir (varsayilan: yazilmir).
const dumpAt = process.argv.find((a) => a.startsWith("--yaz="));
if (dumpAt) {
  const { writeFileSync } = await import("node:fs");
  writeFileSync(dumpAt.slice(6), JSON.stringify(got, null, 2), "utf8");
  console.log(`ham cavab yazildi: ${dumpAt.slice(6)}`);
}

// --- Suzgec -------------------------------------------------------------
const byRef = (ref) => {
  const m = /^\s*\[?\s*c\s*(\d{1,2})\s*\]?\s*$/i.exec(ref ?? "");
  const c = m ? group[Number(m[1]) - 1] : undefined;
  return c
    ? {
        id: c.id,
        topic_id: c.topic_id ?? null,
        timestamp_seconds: Number(c.timestamp_seconds),
      }
    : undefined;
};

const reasons = {};
const byType = {};
const byDifficulty = {};
const bySource = {};
const rows = [];
for (const item of got) {
  const ok = rawQuestion.safeParse(item);
  if (!ok.success) {
    reasons["sema-uygun-deyil"] = (reasons["sema-uygun-deyil"] ?? 0) + 1;
    continue;
  }
  const concept = byRef(ok.data.concept_ref);
  if (!concept) {
    reasons["anlayis-uygun-deyil"] = (reasons["anlayis-uygun-deyil"] ?? 0) + 1;
    continue;
  }
  const row = toRow(ok.data, lesson.id, concept, frameIds, duration);
  if (!row) {
    const k = `yararsiz-${ok.data.type}`;
    reasons[k] = (reasons[k] ?? 0) + 1;
    continue;
  }
  rows.push(row);
  byType[row.type] = (byType[row.type] ?? 0) + 1;
  byDifficulty[row.difficulty] = (byDifficulty[row.difficulty] ?? 0) + 1;
  bySource[row.source] = (bySource[row.source] ?? 0) + 1;
}

console.log(`\nYAZILARDI: ${rows.length} / ${got.length}`);
console.log(`atildi: ${got.length - rows.length}`, reasons);
console.log("nov:", byType);
console.log("cetinlik:", byDifficulty);
console.log("menbe:", bySource);

// Keyfiyyete GOZLE baxmaq ucun bir nece numune.
const show = process.argv.includes("--numune");
if (show) {
  for (const r of rows.filter((r) => r.type === "open")) {
    console.log(`\n[open d${r.difficulty}] ${r.prompt}\n  cavab: ${r.correct_answer}`);
  }
  for (const r of rows.filter((r) => r.difficulty === 3).slice(0, 6)) {
    console.log(
      `\n[${r.type} d3] ${r.prompt}` +
        (r.options ? `\n  ${r.options.join(" | ")}  -> ${r.correct_answer}` : ""),
    );
  }
}
