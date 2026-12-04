"use client";

import { createBrowserClient } from "@supabase/ssr";

// NEXT_PUBLIC_ deyisenleri Next tarafindan birbasa koda yazilir,
// ona gore burada process.env hərfi şəkildə yazilmalidir.
export function getBrowserSupabase() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  );
}
