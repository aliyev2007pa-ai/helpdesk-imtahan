import type { ReactNode } from "react";
import { az } from "@/lib/i18n/az";

export function AuthShell({
  title,
  children,
  footer,
}: {
  title: string;
  children: ReactNode;
  footer: ReactNode;
}) {
  return (
    <div className="min-h-[70vh] flex flex-col justify-center">
      <div className="text-center mb-6">
        <h1 className="font-serif text-3xl font-semibold text-ink">
          {az.app.name}
        </h1>
        <p className="text-sm text-ink-soft mt-1">{az.app.tagline}</p>
      </div>
      <section className="card p-5">
        <h2 className="font-serif text-xl font-semibold text-ink mb-4">
          {title}
        </h2>
        {children}
      </section>
      <p className="text-center text-sm text-ink-soft mt-4">{footer}</p>
    </div>
  );
}

export function Field({
  label,
  name,
  type = "text",
  autoComplete,
  minLength,
  disabled,
  autoCapitalize,
  autoCorrect,
  spellCheck,
  inputMode,
}: {
  label: string;
  name: string;
  type?: string;
  autoComplete?: string;
  minLength?: number;
  disabled?: boolean;
  autoCapitalize?: "none" | "sentences";
  autoCorrect?: "on" | "off";
  spellCheck?: boolean;
  inputMode?: "email" | "text";
}) {
  return (
    <label className="block mb-3">
      <span className="block text-sm text-ink-soft mb-1">{label}</span>
      <input
        name={name}
        type={type}
        autoComplete={autoComplete}
        minLength={minLength}
        disabled={disabled}
        autoCapitalize={autoCapitalize}
        autoCorrect={autoCorrect}
        spellCheck={spellCheck}
        inputMode={inputMode}
        required
        className="w-full h-12 px-3 rounded-card border border-line bg-cream text-ink disabled:opacity-60"
      />
    </label>
  );
}

export function SubmitButton({
  children,
  pending,
}: {
  children: ReactNode;
  pending: boolean;
}) {
  return (
    <button
      type="submit"
      disabled={pending}
      className="w-full h-12 rounded-card bg-teal text-surface font-semibold disabled:opacity-60"
    >
      {pending ? az.common.loading : children}
    </button>
  );
}

export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p
      role="alert"
      className="mb-3 flex items-start gap-2 rounded-card border border-rust/40 bg-rust/10 px-3 py-2 text-sm text-rust"
    >
      <span aria-hidden>⚠</span>
      <span>{message}</span>
    </p>
  );
}
