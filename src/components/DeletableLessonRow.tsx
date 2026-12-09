"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui";
import { az } from "@/lib/i18n/az";

/**
 * Ders setri: BASIB SAXLAYANDA cop qutusu cixir (plan deyisikliyi,
 * istifadeci 09.12.2026).
 *
 * Niye bas-sax: telefonda hemise gorunen cop qutusu seherde yanlisliqla
 * basilir. Bas-sax qesdli hereketdir, ustelik ikinci bir tesdiq de var.
 *
 * Masaustunde siçanla da isleyir (`pointerdown` hem toxunusu, hem siçani
 * tutur). Uzun basma brauzerin oz menyusunu acmasin deye `contextmenu`
 * dayandirilir.
 */

/** Bu qeder saxlayanda cop qutusu cixir. */
const HOLD_MS = 450;

export function DeletableLessonRow({
  lessonId,
  lessonLabel,
  canDelete,
  children,
}: {
  lessonId: string;
  /** Tesdiq mesajinda gorunen ad: "Ders 2 — Kompüter...". */
  lessonLabel: string;
  /** Yalniz admin silir; telebe ucun bas-sax hec ne etmir. */
  canDelete: boolean;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [armed, setArmed] = useState(false);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Bas-sax isledise sonraki "click" kecidi acmasin. */
  const held = useRef(false);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  function startHold() {
    if (!canDelete || asking) return;
    // Cop qutusu artiq cixibsa yeniden saymiriq: yoxsa hemin duymeni
    // 450 ms-den uzun basanda `onClickCapture` onun oz toxunusunu
    // udurdu ve duyme islemirdi.
    if (armed) return;
    held.current = false;
    timer.current = setTimeout(() => {
      held.current = true;
      setArmed(true);
      // Telefonda qisa titreme: hereketin tutuldugu bilinsin.
      navigator.vibrate?.(15);
    }, HOLD_MS);
  }

  function cancelHold() {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  }

  async function remove() {
    setBusy(true);
    setNote(null);
    try {
      const res = await fetch(`/api/lessons/${lessonId}`, { method: "DELETE" });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error ?? az.common.error);
      }
      // Setir siyahidan cixsin.
      router.refresh();
    } catch (err) {
      setNote(err instanceof Error ? err.message : az.common.error);
      setBusy(false);
      setAsking(false);
      setArmed(false);
    }
  }

  return (
    <div
      onPointerDown={startHold}
      onPointerUp={cancelHold}
      onPointerLeave={cancelHold}
      onPointerCancel={cancelHold}
      onContextMenu={(e) => {
        // Uzun basmada brauzerin "linki yeni sekmede ac" menyusu cixmasin.
        if (canDelete) e.preventDefault();
      }}
      onClickCapture={(e) => {
        // Bas-sax ile cop qutusu cixdiysa hemin toxunus dersi ACMASIN.
        if (held.current) {
          e.preventDefault();
          e.stopPropagation();
          held.current = false;
        }
      }}
      // `select-none`: uzun basanda telefon metni secmeye baslayirdi ve
      // bas-sax yarimciq qalirdi. `touch-callout` ise iOS-un "linki ac"
      // pencereciyini dayandirir.
      className={canDelete ? "select-none [-webkit-touch-callout:none]" : undefined}
    >
      <Card className="flex items-center gap-3 transition-colors hover:border-teal">
        {children}

        {armed && !asking ? (
          <button
            type="button"
            aria-label={az.lessons.deleteLesson}
            onClick={() => setAsking(true)}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-rust/10 text-rust"
          >
            {/* Cop qutusu */}
            <svg
              viewBox="0 0 24 24"
              className="h-4 w-4"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
            </svg>
          </button>
        ) : null}
      </Card>

      {asking ? (
        <div className="mt-1 space-y-2 rounded-card border border-rust bg-surface p-3">
          <p className="text-sm font-medium text-ink">
            {lessonLabel} — {az.lessons.deleteAsk}
          </p>
          <p className="text-xs text-ink-soft">{az.lessons.deleteWarning}</p>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void remove()}
              className="h-11 flex-1 rounded-card bg-rust font-medium text-surface disabled:opacity-60"
            >
              {busy ? az.lessons.deleting : az.lessons.deleteConfirm}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setAsking(false);
                setArmed(false);
              }}
              className="h-11 flex-1 rounded-card border border-line font-medium text-ink"
            >
              {az.common.cancel}
            </button>
          </div>
        </div>
      ) : null}

      {note ? (
        <p role="status" className="mt-1 text-xs text-rust">
          {note}
        </p>
      ) : null}
    </div>
  );
}
