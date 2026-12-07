import "server-only";
import { getAdminSupabase } from "@/lib/supabase/server";
import { env, modelForKind } from "@/lib/env";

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
