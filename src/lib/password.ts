import "server-only";
import { createHash } from "node:crypto";

/**
 * Sifre yoxlamalari.
 *
 * Supabase-in "leaked password protection" xususiyyeti YALNIZ Pro planda
 * var (sened: "available on the Pro Plan and above"). Bu proje tamamile
 * pulsuz qalmalidir, ona gore eyni qoruma burada ozumuz qururuq —
 * HaveIBeenPwned-in Pwned Passwords API-si pulsuzdur ve acar istemir.
 *
 * GIZLILIK: sifre hec yere gonderilmir. SHA-1 ozetinin yalniz ILK 5
 * HERFI sorgulanir (k-anonymity), qalan 35 herf cavabin icinde yerli
 * olarak axtarilir. Yeni kenar xidmet hansi sifrenin yoxlandigini bile
 * bilmir. Supabase ozu de eyni usuldan istifade edir.
 */

/** Minimum uzunluq. Telefonda yazilacagi ucun hedden artiq uzun deyil. */
const MIN_LENGTH = 10;

/** HaveIBeenPwned sorgusuna verilen vaxt. */
const HIBP_TIMEOUT_MS = 4000;

export type PasswordProblem = "tooShort" | "needsLetterAndDigit" | "leaked";

/** Quruluş yoxlanisi: uzunluq ve herf+reqem. */
export function passwordShapeProblem(password: string): PasswordProblem | null {
  if (password.length < MIN_LENGTH) return "tooShort";
  const hasLetter = /\p{L}/u.test(password);
  const hasDigit = /\d/.test(password);
  if (!hasLetter || !hasDigit) return "needsLetterAndDigit";
  return null;
}

/**
 * Sifre melum sizmalarda var mi?
 *
 * Xidmet cavab vermese `false` qaytaririq (qapini aciq buraxiriq):
 * kenar bir xidmetin dusmesi qeydiyyati tamamile dayandirmamalidir.
 * Bu halda jurnala yazilir.
 */
export async function isLeakedPassword(password: string): Promise<boolean> {
  const sha1 = createHash("sha1").update(password, "utf8").digest("hex").toUpperCase();
  const prefix = sha1.slice(0, 5);
  const suffix = sha1.slice(5);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), HIBP_TIMEOUT_MS);

  try {
    const res = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, {
      signal: controller.signal,
      // Cavab cox kicikdir (~800 setir) ve deyismir; kesh faydalidir.
      headers: { "Add-Padding": "true" },
    });
    if (!res.ok) {
      console.warn("[password] sizma yoxlamasi cavab vermedi: HTTP %d", res.status);
      return false;
    }

    const body = await res.text();
    for (const line of body.split("\n")) {
      const [hash, count] = line.trim().split(":");
      // "Add-Padding" uydurma setirler elave edir, onlarin sayi 0-dir.
      if (hash === suffix && count && Number(count) > 0) return true;
    }
    return false;
  } catch (err) {
    console.warn("[password] sizma yoxlamasina catmaq olmadi: %s", err);
    return false;
  } finally {
    clearTimeout(timer);
  }
}
