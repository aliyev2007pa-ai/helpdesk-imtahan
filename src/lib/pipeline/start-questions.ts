import "server-only";
import { env } from "@/lib/env";

/**
 * Sual zencirini serverde baslatir.
 *
 * Iki qol paralel gedir: transkript serverde, kadrlar brauzerde. Sual
 * addimi IKISI de bitende baslamalidir, ona gore bu funksiyani hem
 * transkriptin sonu, hem de kadrlarin sonu cagirir — hansi sonra bitirse
 * o baslatir. Erken cagiris ziyansizdir: sual ucu "waiting" qaytarir ve
 * hec ne etmir. Iki eyni vaxtli cagiris da ziyansizdir: kilid yalniz
 * birini kecirir.
 *
 * Cavabi MUTLEQ gozleyirik: `after()` geri qayidan kimi Vercel funksiyani
 * dondurur, gozlemesek istek yola dusmezdi. Qarsi uc isi oz `after()`
 * icinde gorur ve derhal cavab verir.
 */
export async function startQuestions(origin: string, lessonId: string): Promise<boolean> {
  try {
    const res = await fetch(`${origin}/api/lessons/${lessonId}/questions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-internal-key": env.INTERNAL_TASK_KEY,
      },
      body: JSON.stringify({}),
    });
    if (!res.ok) {
      console.error("[start-questions] baslamadi: HTTP %d", res.status);
      return false;
    }
    return true;
  } catch (err) {
    console.error("[start-questions] catmaq olmadi: %s", err);
    return false;
  }
}
