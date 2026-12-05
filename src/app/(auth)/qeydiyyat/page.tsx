"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { az } from "@/lib/i18n/az";
import {
  AuthShell,
  Field,
  FormError,
  SubmitButton,
} from "@/components/AuthShell";

export default function RegisterPage() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPending(true);

    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");

    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: String(form.get("name") ?? ""),
          email,
          password,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? az.common.error);
        setPending(false);
        return;
      }

      // Qeydiyyatdan sonra derhal daxil ol.
      const loginRes = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      if (!loginRes.ok) {
        router.replace("/giris");
        return;
      }

      router.replace("/");
      router.refresh();
    } catch {
      setError(az.common.error);
      setPending(false);
    }
  }

  return (
    <AuthShell
      title={az.auth.registerTitle}
      footer={
        <>
          {az.auth.haveAccount}{" "}
          <Link href="/giris" className="text-teal font-semibold underline">
            {az.auth.goLogin}
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} noValidate>
        <FormError message={error} />
        <Field label={az.auth.name} name="name" autoComplete="name" disabled={pending} />
        <Field
          label={az.auth.email}
          name="email"
          type="email"
          autoComplete="email"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          inputMode="email"
          disabled={pending}
        />
        <Field
          label={az.auth.password}
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={10}
          disabled={pending}
        />
        <p className="-mt-1 mb-3 text-xs text-ink-soft">{az.auth.passwordHint}</p>
        <SubmitButton pending={pending}>{az.auth.registerButton}</SubmitButton>
      </form>
    </AuthShell>
  );
}
