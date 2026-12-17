import { Card } from "@/components/ui";
import { az } from "@/lib/i18n/az";
import type { QuotaSummary } from "@/lib/gemini/quota";

/**
 * BUGUNKU GEMINI HAQQI.
 *
 * NIYE (17.12.2026, sahibin isteyi): "kac sorgu qaldigini gorum, cunki
 * 20 deqiqelik video ile 40 deqiqelik eyni deyil — gunde nece ders
 * atacagimi bilim".
 *
 * Ona gore burada UC sey var:
 *   1. Her modelde ne qeder islenib / ne qeder QALIB,
 *   2. SON dersin heqiqi xerci (sabit reqem yazmaq yanlis olardi —
 *      metn dilimleri videonun uzunlugu ile artir),
 *   3. Hedlerin ne vaxt sifirlandigi (Baki saati ile; Google Pasifik
 *      gun donumunde sifirlayir, yeni gece yarisi DEYIL).
 *
 * Yalniz admin gorur — yukleme onsuz da admin isidir.
 */
export function QuotaCard({ xulase }: { xulase: QuotaSummary }) {
  const { setirler, ders_qiymeti, qalan_ders, sifirlanma } = xulase;

  return (
    <Card>
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-sm text-ink-soft">{az.quota.title}</p>
        <p className="text-xs text-ink-soft">{az.quota.resetsAt(sifirlanma)}</p>
      </div>

      <ul className="mt-3 space-y-2">
        {setirler.map((s) => {
          const faiz = Math.min(100, Math.round((s.islenmis / s.hed) * 100));
          return (
            <li key={s.model}>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-sm text-ink">{adi(s.model)}</span>
                <span className="font-serif text-lg text-ink tabular-nums">
                  {s.qalan}{" "}
                  <span className="text-sm text-ink-soft">
                    {az.quota.left} / {s.hed}
                  </span>
                </span>
              </div>
              {/* Doluluq zolagi: reqemden once goz onu tutur. */}
              <div
                className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-ink/10"
                role="img"
                aria-label={`${s.islenmis} ${az.quota.used}, ${s.qalan} ${az.quota.left}`}
              >
                <div
                  className={`h-full rounded-full ${faiz >= 85 ? "bg-clay" : "bg-forest"}`}
                  style={{ width: `${faiz}%` }}
                />
              </div>
            </li>
          );
        })}
      </ul>

      <p className="mt-3 text-sm text-ink">
        {qalan_ders === null
          ? az.quota.noMeasure
          : qalan_ders > 0
            ? az.quota.lessonsLeft(qalan_ders)
            : az.quota.noLessonsLeft}
      </p>

      {ders_qiymeti ? (
        <p className="mt-1 text-xs text-ink-soft">
          {az.quota.lessonCost}:{" "}
          {ders_qiymeti
            .map((d) => `${adi(d.model)} ${d.cagiri}`)
            .join(" · ")}{" "}
          {az.quota.callsShort}
        </p>
      ) : null}

      <p className="mt-2 text-xs text-ink-soft">{az.quota.note}</p>
    </Card>
  );
}

/** Model adini ekranda isin adi kimi gosteririk — "lite" sozu heç kime heç ne demir. */
function adi(model: string): string {
  return /lite/i.test(model) ? az.quota.liteModel : az.quota.mainModel;
}
