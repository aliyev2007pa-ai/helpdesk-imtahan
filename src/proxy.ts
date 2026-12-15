import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { verifiedUserId } from "@/lib/supabase/claims";

// Giris tələb olunmayan yollar.
const PUBLIC_PATHS = ["/giris", "/qeydiyyat"];

function isPublic(pathname: string) {
  return PUBLIC_PATHS.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`),
  );
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // API yollari icazeni OZLERI yoxlayir (`requireSession`, `requireUser`,
  // `requireAdmin`) ve lazim gelse seansi ozleri yenileyir. Evveller
  // burada da bir Supabase sorgusu gedirdi — her cavab gondermeye,
  // her yuklemeye ~200 ms elave edirdi. Artiq getmir.
  if (pathname.startsWith("/api/")) return NextResponse.next({ request });

  // Seansi yenilemek ucun cavab obyekti cookie-lerle birlikde qurulur.
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (toSet) => {
          for (const { name, value } of toSet) {
            request.cookies.set(name, value);
          }
          response = NextResponse.next({ request });
          for (const { name, value, options } of toSet) {
            response.cookies.set(name, value, options);
          }
        },
      },
    },
  );

  // Token YERLI dogrulanir — Supabase-e gedis-gelis yoxdur.
  // Izah `src/lib/supabase/claims.ts` icindedir.
  const userId = await verifiedUserId(
    supabase,
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
  );

  if (!userId && !isPublic(pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = "/giris";
    url.search = "";
    return NextResponse.redirect(url);
  }

  if (userId && isPublic(pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    url.search = "";
    return NextResponse.redirect(url);
  }

  return response;
}

export const config = {
  matcher: [
    // Statik fayllar ve sekil optimallasdirmasi kenarda qalir.
    // `robots.txt` de kenarda: yoxsa sorgu burada `/giris`-e
    // yonlendirilir (307) ve axtaris motoru robots faylini hec gormur.
    "/((?!_next/static|_next/image|favicon.ico|icons/|manifest.webmanifest|robots.txt|api/auth/).*)",
  ],
};
