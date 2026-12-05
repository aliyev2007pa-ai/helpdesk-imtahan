import "server-only";

/**
 * Serverin ozunu cagirmaq ucun isletdiyi unvan.
 *
 * NIYE `request.url`-den birbasa goturulmur: transkript zenciri bu unvana
 * `INTERNAL_TASK_KEY` gonderir. Unvan istekdeki Host basligindan gelirse,
 * sahte Host ile gizli acari kenar bir serverе yonlendirmek nezeri olaraq
 * mumkundur. Vercel yalniz layiheye baglanmis domenleri icəri buraxdigi
 * ucun risk asagidir, amma acarin getdiyi yeri tesaduflere buraxmiriq.
 *
 * Ona gore Vercel-in oz sistem deyiseni ustundur; o yoxdursa (yerli
 * inkisaf) istekden goturulur.
 */
export function selfOrigin(request: Request): string {
  const fromVercel =
    process.env.VERCEL_PROJECT_PRODUCTION_URL ?? process.env.VERCEL_URL;
  if (fromVercel) return `https://${fromVercel}`;
  return new URL(request.url).origin;
}
