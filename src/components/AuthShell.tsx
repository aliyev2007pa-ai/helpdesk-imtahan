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
}: {
  label: string;
  name: string;
  type?: string;
  autoComplete?: string;
}) {
  return (
    <label className="block mb-3">
      <span className="block text-sm text-ink-soft mb-1">{label}</span>
      <input
        name={name}
        type={type}
        autoComplete={autoComplete}
        required
        className="w-full h-12 px-3 rounded-card border border-line bg-cream text-ink"
      />
    </label>
  );
}

export function SubmitButton({ children }: { children: ReactNode }) {
  return (
    <button
      type="submit"
      className="w-full h-12 rounded-card bg-teal text-surface font-semibold"
    >
      {children}
    </button>
  );
}
