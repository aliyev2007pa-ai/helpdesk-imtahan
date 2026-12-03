import { Suspense } from "react";
import { MainNav } from "@/components/MainNav";
import { NavShell } from "@/components/NavShell";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      {/* Menyu derhal gorunur (fallback), aktiv element sonra isaretlenir. */}
      <Suspense fallback={<NavShell pathname={null} />}>
        <MainNav />
      </Suspense>
      <main className="flex-1 w-full max-w-[720px] mx-auto px-4 pt-4 pb-24 md:pb-8">
        {children}
      </main>
    </>
  );
}
