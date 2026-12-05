import "server-only";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { env } from "@/lib/env";

/**
 * Istifadecinin oz seansi ile isleyen client. RLS tam qüvvededir:
 * bu client ile edilen her sorgu istifadecinin ozune aiddir.
 */
export async function getServerSupabase() {
  // `cacheComponents` acig oldugu ucun Next sehifeleri evvelceden
  // hazirlamaga calisir; Supabase istemcisi ise seansi yoxlayarken
  // `Date.now()` oxuyur ve bu her sehife acilisinda xeta verirdi.
  // `connection()` bu kodun istek aninda islediyini bildirir.
  await connection();

  const cookieStore = await cookies();

  return createServerClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll: (toSet) => {
          try {
            for (const { name, value, options } of toSet) {
              cookieStore.set(name, value, options);
            }
          } catch {
            // Server Component icinden cagirilanda cookie yazila bilmir;
            // seansi middleware yenileyir, ona gore bu hal tehlukesizdir.
          }
        },
      },
    },
  );
}

/**
 * Service role client — RLS-i tamamile yan kecir.
 * YALNIZ server route-larinda, yalniz qeydiyyat kimi idare isleri ucun.
 * Hec vaxt istifadecinin gonderdiyi ID ile korkorane istifade olunmur.
 */
export function getAdminSupabase() {
  return createClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { autoRefreshToken: false, persistSession: false } },
  );
}
