"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

/**
 * Emal davam edirken ders sehifesini IZLEYIR.
 *
 * Evvelki hali her 5 saniyede bir `router.refresh()` cagirirdi: butun
 * sehife serverde yeniden qurulur (8 sorgu), sonra brauzerde butun agac
 * yeniden cizilir. Telefonda bu her 5 saniyede bir takilma idi, ve emal
 * 10-15 deqiqe cekdiyi ucun yuzlerle defe tekrarlanirdi.
 *
 * Artiq qisa bir cavab sorusuruq (`/api/lessons/[id]/status`) ve sehifeni
 * YALNIZ bir sey deyisende yeniden qururuq. Hec ne deyismirse brauzer
 * tamam sakit qalir.
 *
 * Ikinci isi: SUAL ZENCIRINI DIRILDIR.
 *
 * Olculdu (07.12.2026, ders 29): sual ucu novbeti qrupu islesin deye
 * OZUNU cagirir, amma Vercel bu zenciri bir yerden sonra kesir —
 * `HTTP 508 Loop Detected`. Brauzerden gelen istek YENI zencirdir
 * (derinlik sifirdan baslayir), ona gore sehife aciq oldugu muddetce
 * hereketi biz veririk. Zencir saglam islediyi muddetce bu istek kilide
 * dusur ve 409 alir — ziyansiz.
 */

/** Ilk sorgular tez-tez, sonra seyrekleşir: emal deqiqelerle olculur. */
const POLL_START_MS = 4000;
const POLL_MAX_MS = 20_000;

export function LessonStatusRefresher({
  active,
  /** Dersin kimliyi — veziyyeti sorusmaq ucun. */
  lessonId,
  /** Sual zenciri ilisirse diriltmek ucun (yalniz admin). */
  nudgeQuestionsFor,
}: {
  active: boolean;
  lessonId: string;
  nudgeQuestionsFor?: string;
}) {
  const router = useRouter();
  const nudging = useRef(false);

  useEffect(() => {
    if (!active) return;

    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let wait = POLL_START_MS;
    // Sehife yeni qurulub: ilk cavabi "kohne" saymiriq.
    let lastSignature: string | null = null;

    async function tick() {
      if (stopped) return;
      try {
        const res = await fetch(`/api/lessons/${lessonId}/status`, {
          cache: "no-store",
        });
        if (res.ok) {
          const data = (await res.json()) as {
            signature?: string;
            done?: boolean;
          };
          const sig = data.signature ?? null;

          // Bir sey deyisibse sehifeni yenileyirik — yoxsa toxunmuruq.
          if (sig !== null && lastSignature !== null && sig !== lastSignature) {
            router.refresh();
            // Deyisiklik var: yeniden tez-tez baxiriq.
            wait = POLL_START_MS;
          } else {
            wait = Math.min(Math.round(wait * 1.4), POLL_MAX_MS);
          }
          lastSignature = sig;

          if (data.done) {
            // Emal bitdi: son veziyyeti ekrana getirib dayaniriq.
            router.refresh();
            return;
          }
        }
      } catch {
        // Sebeke xetasi — novbeti turda yeniden cehd edilir.
        wait = Math.min(Math.round(wait * 1.4), POLL_MAX_MS);
      }
      if (!stopped) timer = setTimeout(() => void tick(), wait);
    }

    timer = setTimeout(() => void tick(), POLL_START_MS);
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  }, [active, lessonId, router]);

  useEffect(() => {
    if (!nudgeQuestionsFor) return;

    async function nudge() {
      // Ust-uste dusmesin: bir istek gedirse ikincisini gondermirik.
      if (nudging.current) return;
      nudging.current = true;
      try {
        await fetch(`/api/lessons/${nudgeQuestionsFor}/questions`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        });
      } catch {
        // Sebeke xetasi — novbeti turda yeniden cehd edilir.
      } finally {
        nudging.current = false;
      }
    }

    // Birinci cehd derhal: ders onsuz da ilisib qalmis ola biler.
    void nudge();
    const timer = setInterval(() => void nudge(), 60_000);
    return () => clearInterval(timer);
  }, [nudgeQuestionsFor]);

  return null;
}
