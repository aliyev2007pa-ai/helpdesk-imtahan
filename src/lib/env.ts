import "server-only";
import { z } from "zod";

// Butun ortam deyisenleri bir yerde yoxlanilir. Birinin catismamasi
// deploy zamani derhal gorunsun deye, gec qalan bir xeta kimi yox.
const schema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(20),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20),
  GEMINI_API_KEY: z.string().min(20),
  GEMINI_MODEL: z.string().min(3),
  /**
   * Sual uretimi ucun AYRI model.
   *
   * Sebeb olculdu (05.12.2026): pulsuz katmanda hed GUNDE 20 istek, amma
   * MODEL BASINA. Transkript bir dersde ~6 istek tutur; suallar da eyni
   * modelden istense gunde 1-2 ders olardi. Ayri model ile hər iki qol
   * oz 20-sinden xerclenir, gunde 3 ders qalir.
   *
   * Verilmezse esas model isledilir.
   */
  GEMINI_QUESTIONS_MODEL: z.string().min(3).optional(),
  GEMINI_TRANSCRIPT_MODEL: z.string().min(3).optional(),
  ADMIN_EMAIL: z.email(),
  // Serverin ozunu cagirmasi ucun gizli acar: transkript zinciri bir
  // ucdan o birini tetikleyir, brauzere ehtiyac qalmir.
  INTERNAL_TASK_KEY: z.string().min(20),
});

// Deyerin sonunda bosluq ve ya satir sonu simvolu bir cox panelde
// gorunmur, amma acari ve ya e-poctu yararsiz edir. Ona gore her
// deyer yoxlanisdan evvel kirpilir.
const clean = (value: string | undefined) => value?.trim();

const parsed = schema.safeParse({
  NEXT_PUBLIC_SUPABASE_URL: clean(process.env.NEXT_PUBLIC_SUPABASE_URL),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: clean(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
  SUPABASE_SERVICE_ROLE_KEY: clean(process.env.SUPABASE_SERVICE_ROLE_KEY),
  GEMINI_API_KEY: clean(process.env.GEMINI_API_KEY),
  GEMINI_MODEL: clean(process.env.GEMINI_MODEL),
  GEMINI_QUESTIONS_MODEL: clean(process.env.GEMINI_QUESTIONS_MODEL) || undefined,
  GEMINI_TRANSCRIPT_MODEL: clean(process.env.GEMINI_TRANSCRIPT_MODEL) || undefined,
  ADMIN_EMAIL: clean(process.env.ADMIN_EMAIL),
  INTERNAL_TASK_KEY: clean(process.env.INTERNAL_TASK_KEY),
});

if (!parsed.success) {
  // Deyerler deyil, yalniz adlar yazilir — log-a sir dusmesin.
  const missing = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
  throw new Error(`Ortam deyisenleri catismir ve ya sehvdir: ${missing}`);
}

export const env = parsed.data;

/**
 * Hansi is hansi modelde islenir.
 *
 * NIYE AYRI MODELLER (olculdu 07.12.2026 axsam, ders 29 dayananda):
 * pulsuz katmanda gunluk hed MODEL BASINA istek sayidir — token deyil.
 * Bir ders 19 cagiri yedi ve pay bitdi. Olculen reqemler:
 *
 *   gemini-3.5-flash       2 deqiqelik video dilimi: 60-90 sn, cox vaxt 503
 *   gemini-3.5-flash-lite  EYNI dilim: 15.3 sn, 10.9k token, duzgun Azerice
 *
 *   Suallar (videosuz, metnden), flash-lite: 14.1 sn-de 19 sual, 19-u da
 *   yararli. Hemin axsam video ile ana modelde: 1 sual geldi, o da atildi,
 *   ustelik iki defe 240 saniyelik vaxt heddine dusdu.
 *
 * Ona gore agir ve tekrarlanan isler (metn, suallar) flash-lite-a
 * verilir; ana model yalniz BIR tehlil cagirisinda qalir.
 */
export const questionsModel = env.GEMINI_QUESTIONS_MODEL ?? env.GEMINI_MODEL;
export const transcriptModel = env.GEMINI_TRANSCRIPT_MODEL ?? env.GEMINI_MODEL;

/** Hansi isin hansi modelde getdiyi — gunluk sayac bunu isledir. */
export function modelForKind(
  kind: "analyze" | "transcript" | "questions" | "grade",
): string {
  if (kind === "transcript") return transcriptModel;
  if (kind === "questions" || kind === "grade") return questionsModel;
  return env.GEMINI_MODEL;
}

/** Admin e-poctu her zaman kicik herflerle muqayise olunur. */
export const adminEmail = env.ADMIN_EMAIL.toLowerCase();
