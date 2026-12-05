/**
 * Imtahan secimlerinin sabitleri (Bolum 6.4).
 *
 * Bu modul QESDEN `server-only` DEYIL: hem server (sual secimi), hem de
 * brauzer (secim duymeleri) eyni deyerleri gormelidir. Burada yalniz
 * sabitler var — hec bir sir, hec bir baza girisi yoxdur.
 */

/** Bir ders imtahaninda en cox sual. */
export const MAX_LESSON_QUESTIONS = 50;
/** "Sehvlerim" rejiminde en cox sual. */
export const MAX_MISTAKE_QUESTIONS = 50;
/** "Qarisiq" rejiminde istifadecinin sece bileceyi sual sayilari. */
export const MIXED_COUNTS = [10, 20, 30, 50] as const;
/** Qarisiq imtahanin olcusu verilmezse (Bolum 11, varsayim 5). */
export const DEFAULT_MIXED_COUNT = 30;
