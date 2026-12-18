import "server-only";
import { getAdminSupabase } from "@/lib/supabase/server";
import { generateJson, type GeminiPart } from "@/lib/gemini/generate";
import { recordGeminiUsage } from "@/lib/gemini/quota";
import { modelForKind } from "@/lib/env";

/**
 * KADRLARIN HEQIQETEN NE GOSTERDIYINI YOXLAYIR.
 *
 * NIYE LAZIM OLDU (18.12.2026):
 * Sahib imtahanda bele bir sualla qarsilasdi — "Sekilde gosterilen ...
 * panel nece adlandirilir?" (cavab: patch panel), sekilde ise
 * buyutecli ag 3D fiqur, yeni dekorativ stok sekil vardi.
 *
 * Sebeb: `frames.caption` ANALIZ addiminda yazilir. Model videoya
 * baxir ve "1957-ci saniyede patch panel var" deyir. Kadr ise sonra,
 * brauzerde, HEMIN saniyede kesilir. Saniye bir nece saniye yanlis
 * olsa, ve ya hemin anda slayd kecidi / bolme basligi / stok sekil
 * olsa, kadrda bambasqa sey olur. BASLIG TEXMINDIR, KADR HEQIQETDIR —
 * ve bu iki sey indiye qeder hec vaxt tutusdurulmurdu.
 *
 * Burada kadrlar modele BIRBASA SEKIL kimi gonderilir (inlineData).
 * Model hər kadr ucun deyir: texniki mezmun var-yoxdur, ve varsa
 * kadrda HEQIQETEN ne gorunur. Netice:
 *   usable=false -> sekilli sual ucun hec vaxt islenmir
 *   usable=true  -> `caption` kadrin OZUNDEN yazilir, texmin deyil
 *
 * Bir dersin butun kadrlari BIR cagirisda gedir: gunluk hed cagiri
 * sayinadir, ona gore 19 ayri cagiri etmek israf olardi.
 */

/** Bir defede neçə kadr gonderilir. Cox olsa cavab kesile biler. */
const BATCH = 12;

export type VerifyResult = {
  yoxlanildi: number;
  yararli: number;
  atilan: number;
};

export async function verifyFrames(lessonId: string): Promise<VerifyResult> {
  const supabase = getAdminSupabase();

  // Yalniz SEKLI OLAN ve HELE YOXLANILMAYAN kadrlar.
  const { data: rows } = await supabase
    .from("frames")
    .select("id, timestamp_seconds, caption, storage_path")
    .eq("lesson_id", lessonId)
    .not("storage_path", "is", null)
    .is("usable", null)
    .order("timestamp_seconds", { ascending: true });

  const frames = rows ?? [];
  if (frames.length === 0) return { yoxlanildi: 0, yararli: 0, atilan: 0 };

  let yararli = 0;
  let atilan = 0;

  for (let i = 0; i < frames.length; i += BATCH) {
    const dilim = frames.slice(i, i + BATCH);

    // Sekilleri yukle. Yuklenmeyen kadr bu turda buraxilir — novbeti
    // defe yeniden cehd olunar (usable hele null qalir).
    const parts: GeminiPart[] = [];
    const sira: string[] = [];
    for (const f of dilim) {
      const { data: blob } = await supabase.storage
        .from("frames")
        .download(f.storage_path as string);
      if (!blob) continue;
      const base64 = Buffer.from(await blob.arrayBuffer()).toString("base64");
      sira.push(f.id as string);
      parts.push({ text: `\n[${sira.length}] saniye ${Math.round(Number(f.timestamp_seconds))}` });
      parts.push({ inlineData: { mimeType: blob.type || "image/webp", data: base64 } });
    }
    if (sira.length === 0) continue;

    parts.unshift({ text: promptYaz(sira.length) });

    let cavab: unknown;
    try {
      cavab = await generateJson({
        parts,
        responseSchema: SXEM,
        temperature: 0,
        model: modelForKind("questions"),
        // 503 "high demand" BURADA DA ADI HALDIR: 18.12.2026-da yoxlama
        // zamani lite model ust-uste UC defe 503 verdi, esas model
        // kecdi. Ona gore yedek model mutleq verilir.
        fallbackModel: modelForKind("analyze"),
        maxOutputTokens: 4096,
      });
      await recordGeminiUsage("questions", lessonId, true);
    } catch (err) {
      await recordGeminiUsage("questions", lessonId, false);
      console.warn("[kadr-yoxlama] dilim %d alinmadi: %s", i / BATCH + 1, String(err));
      continue; // Yoxlanmayan kadr null qalir, sekilli sual ucun ISLENMIR.
    }

    const netice = (cavab as { frames?: { n?: number; usable?: boolean; caption?: string }[] })
      ?.frames;
    if (!Array.isArray(netice)) continue;

    for (const n of netice) {
      const idx = Number(n?.n) - 1;
      const id = sira[idx];
      if (!id) continue;
      const usable = n?.usable === true;
      const caption = typeof n?.caption === "string" ? n.caption.trim().slice(0, 300) : "";
      await supabase
        .from("frames")
        .update({
          usable,
          // Yararlidirsa basligi KADRIN OZUNDEN yazilani ile evez edirik:
          // analizin texmini yox, hequqeten gorunen sey.
          ...(usable && caption ? { caption } : {}),
        })
        .eq("id", id);
      if (usable) yararli++;
      else atilan++;
    }
  }

  return { yoxlanildi: yararli + atilan, yararli, atilan };
}

const SXEM = {
  type: "OBJECT",
  properties: {
    frames: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          n: { type: "INTEGER" },
          usable: { type: "BOOLEAN" },
          caption: { type: "STRING" },
        },
        required: ["n", "usable", "caption"],
      },
    },
  },
  required: ["frames"],
};

function promptYaz(say: number): string {
  return [
    "Asagida bir helpdesk kursu videosundan kesilmis " + say + " kadr var.",
    "Her kadr ucun BIR qerar ver: bu kadrdan imtahan sualı (sekle baxib",
    "cavablanan sual) duzeltmek OLARMI?",
    "",
    "usable = false yaz, eger kadrda bunlardan biri varsa:",
    "  - dekorativ / stok sekil (meselen buyutecli ag fiqur, el sixma,",
    "    sual isaresi, ox, ümumi ofis fotosu) — mezmunu yoxdur",
    "  - yalniz bolme basligi, titul slaydi, 'Movzu 3' tipli yazi",
    "  - muellimin ozu, vebkamera, bos ekran, is masasi, kursor",
    "  - slayd kecidi, bulaniq ve ya yarimciq kadr",
    "  - oxunmayacaq qeder kicik yazi",
    "",
    "usable = true yalniz o halda ki, kadrda HEQIQETEN texniki mezmun var:",
    "  avadanliq fotosu, port/konnektor, sxem, cedvel, parametrler ekrani,",
    "  komut penceresi — yeni sekle baxib cavab verile bilecek bir sey.",
    "",
    "caption: kadrda HEQIQETEN NE GORUNDUYUNU Azerbaycan dilinde qisa yaz",
    "(en cox 15 soz). TEXMIN ETME, UYDURMA — yalniz gorduyunu yaz.",
    "usable=false olsa da qisa yaz (meselen 'dekorativ stok sekil').",
    "",
    "Hər kadrin novresi asagida [1], [2] ... kimi verilib. Cavabda `n`",
    "hemin novredir. BUTUN " + say + " kadr ucun bir setir qaytar.",
  ].join("\n");
}
