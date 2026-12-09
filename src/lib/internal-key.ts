import "server-only";
import { timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";

/**
 * Daxili acari yoxlayir — emal hatti oz uclarini bu acarla cagirir.
 *
 * Vaxt sizintisina qarsi `timingSafeEqual`: uzunluq eyni deyilse derhal
 * yalan qaytarilir (muqayise funksiyasi beraber uzunluq teleb edir),
 * eks halda bayt-bayt sabit vaxtda muqayise olunur.
 *
 * Acar HEC VAXT `NEXT_PUBLIC_` deyil: yalniz serverde oxunur.
 */
export function matchesInternalKey(given: string | null): boolean {
  if (!given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(env.INTERNAL_TASK_KEY);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
