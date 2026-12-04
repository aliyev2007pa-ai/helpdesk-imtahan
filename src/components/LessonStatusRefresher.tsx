"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * Emal davam edirken ders sehifesi ozunu yeniler.
 * Hazir ve ya xeta veziyyetinde sorgu dayanir — bos is gormuruk.
 */
export function LessonStatusRefresher({ active }: { active: boolean }) {
  const router = useRouter();

  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => router.refresh(), 5000);
    return () => clearInterval(timer);
  }, [active, router]);

  return null;
}
