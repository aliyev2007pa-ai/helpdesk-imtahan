/**
 * Videonun GERCEK uzunlugunu faylin ozunden oxuyur.
 *
 * NIYE LAZIMDIR (istifadeci 09.12.2026):
 * Evveller uzunlugu Gemini-den sorusurduq ("duration_seconds — videonun
 * tam uzunlugu saniye ile"). Model bunu OLCMUR, TEXMIN EDIR. Eyni 43:55
 * uzunlugundaki ders ucun iki defe iki ayri reqem verdi: 72:33 ve 62:00.
 *
 * Bu sadece yanlis bir yazi deyildi. Transkript uzunluga gore 10
 * deqiqelik dilimlere bolunur, yani 62 deqiqe = 7 dilim. Video 43:55-de
 * bitdiyi ucun 6-ci dilim (50:00-60:00) bos idi ve Gemini onu
 * "Unable to process input: the file or media data is empty, corrupted,
 * or malformed" ile ret edirdi. Ders hemise 5/7-de dusurdu.
 *
 * Brauzer uzunlugu dogru bilir: fayl onsuz da burada, `<video>` elementi
 * yalniz meta melumati yukleyib deqiq reqemi verir.
 */

/** Meta melumat bu qeder gelmese el cekirik. */
const META_TIMEOUT_MS = 15_000;

export function readVideoDuration(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    let settled = false;

    const done = (value: number | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      video.removeAttribute("src");
      video.load();
      URL.revokeObjectURL(url);
      resolve(value);
    };

    const timer = setTimeout(() => done(null), META_TIMEOUT_MS);

    video.preload = "metadata";
    video.muted = true;
    video.onloadedmetadata = () => {
      const d = video.duration;
      // Bezi fayllarda (axin seklinde yazilmis) `duration` Infinity olur.
      // Yanlis reqem gondermekdense hec ne gondermemek yaxsidir.
      done(Number.isFinite(d) && d > 0 ? Math.round(d) : null);
    };
    video.onerror = () => done(null);
    video.src = url;
  });
}
