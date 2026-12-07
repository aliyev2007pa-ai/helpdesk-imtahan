"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

/**
 * Emal davam edirken ders sehifesi ozunu yeniler.
 * Hazir ve ya xeta veziyyetinde sorgu dayanir — bos is gormuruk.
 *
 * Ikinci isi: SUAL ZENCIRINI DIRILDIR.
 *
 * Olculdu (07.12.2026, ders 29): sual ucu novbeti qrupu islesin deye
 * OZUNU cagirir, amma Vercel bu zenciri bir yerden sonra kesir —
 * `HTTP 508 Loop Detected`. Analiz -> metn (3 dilim) -> suallar
 * zenciri bir-birinin ardinca gedende hed asilir ve sual addimi
 * birinci qrupdan sonra sessizce dayanir. Ders `generating_questions`
 * veziyyetinde ilisib qalir.
 *
 * Brauzerden gelen istek YENI zencirdir (derinlik sifirdan baslayir),
 * ona gore sehife aciq oldugu muddetce hereketi biz veririk. Zencir
 * saglam islediyi muddetce bu istek kilide dusur ve 409 alir — ziyansiz.
 * Kilid kohneleni (8 deqiqe) yeni zencir basladir ve ders davam edir.
 */
export function LessonStatusRefresher({
  active,
  /** Sual zenciri ilisirse diriltmek ucun dersin kimliyi (yalniz admin). */
  nudgeQuestionsFor,
}: {
  active: boolean;
  nudgeQuestionsFor?: string;
}) {
  const router = useRouter();
  const nudging = useRef(false);

  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => router.refresh(), 5000);
    return () => clearInterval(timer);
  }, [active, router]);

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
