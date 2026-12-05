"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { az } from "@/lib/i18n/az";

/**
 * Admin ders basligini elle duzeldir (plan Faz 7 addim 4).
 * Gemini bezen basligi yarimciq cixarir.
 */
export function EditLessonTitle({
  lessonId,
  current,
}: {
  lessonId: string;
  current: string | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(current ?? "");
  const [pending, setPending] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  async function save() {
    const title = value.trim();
    if (!title) return;
    setPending(true);
    setNote(null);
    try {
      const res = await fetch(`/api/lessons/${lessonId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error ?? az.common.error);
      }
      setOpen(false);
      router.refresh();
    } catch (err) {
      setNote(err instanceof Error ? err.message : az.common.error);
    } finally {
      setPending(false);
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="text-xs text-teal underline"
      >
        {az.lessons.editTitle}
      </button>
    );
  }

  return (
    <div className="space-y-2">
      <input
        type="text"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        disabled={pending}
        maxLength={200}
        className="h-11 w-full rounded-card border border-line bg-surface px-3 text-ink"
      />
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => void save()}
          disabled={pending || value.trim().length === 0}
          className="h-11 flex-1 rounded-card bg-teal font-medium text-surface disabled:opacity-60"
        >
          {pending ? az.common.loading : az.common.save}
        </button>
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            setValue(current ?? "");
            setNote(null);
          }}
          disabled={pending}
          className="h-11 flex-1 rounded-card border border-line font-medium text-ink"
        >
          {az.common.cancel}
        </button>
      </div>
      {note ? (
        <p role="status" className="text-sm text-rust">
          {note}
        </p>
      ) : null}
    </div>
  );
}
