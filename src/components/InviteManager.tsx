"use client";

import { useState } from "react";
import { az } from "@/lib/i18n/az";

export type InviteRow = {
  id: string;
  email: string;
  usedAt: string | null;
};

/**
 * Devet siyahisi: elave et / sil (plan Faz 7 addim 1).
 *
 * Yalniz admin gorur. Server hemise rolu yeniden yoxlayir — bu
 * komponentin gorunmesi tek basina icaze demek deyil.
 */
export function InviteManager({ initial }: { initial: InviteRow[] }) {
  const [rows, setRows] = useState<InviteRow[]>(initial);
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  async function add() {
    const value = email.trim().toLowerCase();
    if (!value) return;
    setPending(true);
    setNote(null);
    try {
      const res = await fetch("/api/invites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: value }),
      });
      const data = (await res.json().catch(() => null)) as
        | { invite?: { id: string; email: string; used_at: string | null }; error?: string }
        | null;
      if (!res.ok || !data?.invite) throw new Error(data?.error ?? az.common.error);

      setRows((prev) => [
        { id: data.invite!.id, email: data.invite!.email, usedAt: data.invite!.used_at },
        ...prev,
      ]);
      setEmail("");
    } catch (err) {
      setNote(err instanceof Error ? err.message : az.common.error);
    } finally {
      setPending(false);
    }
  }

  async function remove(row: InviteRow) {
    setPending(true);
    setNote(null);
    try {
      const res = await fetch("/api/invites", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: row.email }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error ?? az.common.error);
      }
      setRows((prev) => prev.filter((r) => r.id !== row.id));
    } catch (err) {
      setNote(err instanceof Error ? err.message : az.common.error);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <input
          type="email"
          inputMode="email"
          autoComplete="off"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          disabled={pending}
          placeholder={az.settings.inviteEmail}
          className="h-11 min-w-0 flex-1 rounded-card border border-line bg-surface px-3 text-ink"
        />
        <button
          type="button"
          onClick={() => void add()}
          disabled={pending || email.trim().length === 0}
          className="h-11 shrink-0 rounded-card bg-teal px-4 font-medium text-surface disabled:opacity-60"
        >
          {az.settings.addInvite}
        </button>
      </div>

      {note ? (
        <p role="status" className="text-sm text-rust">
          {note}
        </p>
      ) : null}

      {rows.length === 0 ? (
        <p className="text-sm text-ink-soft">{az.settings.inviteNone}</p>
      ) : (
        <ul className="space-y-2">
          {rows.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-sm text-ink">{r.email}</p>
                <p className="text-xs text-ink-soft">
                  {r.usedAt ? az.settings.inviteUsed : az.settings.invitePending}
                </p>
              </div>
              {r.usedAt ? null : (
                <button
                  type="button"
                  onClick={() => void remove(r)}
                  disabled={pending}
                  className="shrink-0 rounded-full border border-line px-3 py-1 text-xs font-medium text-rust disabled:opacity-60"
                >
                  {az.settings.removeInvite}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
