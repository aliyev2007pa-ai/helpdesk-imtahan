import { Suspense } from "react";
import { MainNav } from "@/components/MainNav";
import { NavShell } from "@/components/NavShell";
import { PipelineProvider } from "@/components/pipeline/PipelineProvider";
import { PipelineIndicator } from "@/components/pipeline/PipelineIndicator";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    // Emal meneceri burada dayanir: sehifeler deyisende de is davam edir.
    <PipelineProvider>
      {/* Menyu derhal gorunur (fallback), aktiv element sonra isaretlenir. */}
      <Suspense fallback={<NavShell pathname={null} />}>
        <MainNav />
      </Suspense>
      <main className="flex-1 w-full max-w-[720px] mx-auto px-4 pt-4 pb-24 md:pb-8">
        {children}
      </main>
      <PipelineIndicator />
    </PipelineProvider>
  );
}
