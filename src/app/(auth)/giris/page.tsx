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

export default function LoginPage() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPending(true);

    const form = new FormData(event.currentTarget);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: String(form.get("email") ?? "").trim(),
          password: String(form.get("password") ?? ""),
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? az.common.error);
        setPending(false);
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
      title={az.auth.loginTitle}
      footer={
        <>
          {az.auth.noAccount}{" "}
          <Link href="/qeydiyyat" className="text-teal font-semibold underline">
            {az.auth.goRegister}
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} noValidate>
        <FormError message={error} />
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
          autoComplete="current-password"
          disabled={pending}
        />
        <SubmitButton pending={pending}>{az.auth.loginButton}</SubmitButton>
      </form>
    </AuthShell>
  );
}
