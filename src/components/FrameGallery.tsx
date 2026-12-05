import { az } from "@/lib/i18n/az";

export type GalleryFrame = {
  id: string;
  url: string;
  caption: string | null;
  timestampSeconds: number;
};

function mmss(total: number): string {
  const m = Math.floor(total / 60);
  const s = Math.floor(total % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

/**
 * Videodan kesilmis sekiller.
 *
 * `next/image` QESDEN isledilmir: sekiller gizli kovadadir ve imzalanmis
 * unvanla gelir, ustelik Vercel-in pulsuz katmaninda sekil optimizasiyasi
 * ayliq 1000 menbe sekille mehdudur — 150 ders x ~20 kadr onu derhal asar.
 * Sekiller onsuz da kesilende 1280 px-e kicildilib (~40-120 KB).
 */
export function FrameGallery({ frames }: { frames: GalleryFrame[] }) {
  if (frames.length === 0) {
    return <p className="text-sm text-ink-soft">{az.lessons.noFrames}</p>;
  }

  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {frames.map((f) => (
        <li key={f.id} className="space-y-1">
          <a href={f.url} target="_blank" rel="noreferrer" className="block">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={f.url}
              alt={f.caption ?? ""}
              loading="lazy"
              decoding="async"
              className="aspect-video w-full rounded-card border border-line bg-cream object-cover"
            />
          </a>
          <p className="text-xs text-ink-soft">
            <span className="text-ink">{mmss(f.timestampSeconds)}</span>
            {f.caption ? ` · ${f.caption}` : null}
          </p>
        </li>
      ))}
    </ul>
  );
}
