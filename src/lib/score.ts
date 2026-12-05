/**
 * Bolum 6.5 reng olcusu.
 *
 * RENG TEK BASINA MENA DASIMIR: faiz reqemi hemise rengin yaninda
 * yazilir. Dalton korlugu olan ve ya ekrani gunesde baxan biri de
 * reqemi oxuyur.
 *
 * Bu modul `server-only` deyil: hem server sehifeleri, hem brauzer
 * komponentleri eyni olcuden istifade etmelidir.
 */
export function toneFor(percent: number): string {
  if (percent < 50) return "bg-rust";
  if (percent < 70) return "bg-orange";
  if (percent < 85) return "bg-mustard";
  return "bg-olive";
}

/** Metn rengi — eyni olcu, yazi ucun. */
export function textToneFor(percent: number): string {
  if (percent < 50) return "text-rust";
  if (percent < 70) return "text-orange";
  if (percent < 85) return "text-ink";
  return "text-olive";
}

/** Saniyeni "12:34" formatina cevirir. */
export function mmss(total: number): string {
  const m = Math.floor(total / 60);
  const s = Math.floor(total % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}
