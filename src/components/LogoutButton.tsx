"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { az } from "@/lib/i18n/az";

export function LogoutButton() {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  return (
    <button
      type="button"
      disabled={pending}
      onClick={async () => {
        setPending(true);
        await fetch("/api/auth/logout", { method: "POST" });
        router.replace("/giris");
        router.refresh();
      }}
      className="h-12 w-full rounded-card border border-line bg-surface font-semibold text-rust disabled:opacity-60"
    >
      {pending ? az.common.loading : az.auth.logout}
    </button>
  );
}
