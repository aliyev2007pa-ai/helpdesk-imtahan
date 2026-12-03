import type { ReactNode } from "react";
import { az } from "@/lib/i18n/az";

export function PageTitle({ children }: { children: ReactNode }) {
  return (
    <h1 className="font-serif text-2xl font-semibold text-ink mb-4">
      {children}
    </h1>
  );
}

export function Card({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return <section className={`card p-4 ${className}`}>{children}</section>;
}

export function EmptyState({ text = az.common.empty }: { text?: string }) {
  return (
    <Card className="text-center text-ink-soft text-sm py-8">{text}</Card>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return (
    <div
      className={`animate-pulse rounded-card bg-line/60 ${className}`}
      aria-hidden
    />
  );
}

export function PageSkeleton() {
  return (
    <div className="space-y-3">
      <Skeleton className="h-8 w-40" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-24 w-full" />
    </div>
  );
}
