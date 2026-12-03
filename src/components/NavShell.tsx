import Link from "next/link";
import { az } from "@/lib/i18n/az";

export const navItems = [
  { href: "/", label: az.nav.home, icon: "home" },
  { href: "/dersler", label: az.nav.lessons, icon: "book" },
  { href: "/imtahan", label: az.nav.exam, icon: "check" },
  { href: "/analiz", label: az.nav.analytics, icon: "chart" },
] as const;

type IconName = (typeof navItems)[number]["icon"];

function Icon({ name }: { name: IconName }) {
  const common = {
    width: 22,
    height: 22,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.75,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  switch (name) {
    case "home":
      return (
        <svg {...common}>
          <path d="M3 10.5 12 3l9 7.5" />
          <path d="M5 9.5V21h14V9.5" />
        </svg>
      );
    case "book":
      return (
        <svg {...common}>
          <path d="M4 4h7a2 2 0 0 1 2 2v14H6a2 2 0 0 1-2-2V4Z" />
          <path d="M20 4h-7v16h7V4Z" />
        </svg>
      );
    case "check":
      return (
        <svg {...common}>
          <path d="M5 7h9M5 12h9M5 17h6" />
          <path d="m16 16 2 2 4-4" />
        </svg>
      );
    case "chart":
      return (
        <svg {...common}>
          <path d="M4 20V10M10 20V4M16 20v-7M22 20H3" />
        </svg>
      );
  }
}

/**
 * Menyunun saf (hook-suz) govdesi. `pathname` null olduqda hec bir element
 * aktiv gorunmur — prerender zamani istifade olunan fallback budur.
 */
export function NavShell({ pathname }: { pathname: string | null }) {
  const isActive = (href: string) =>
    pathname === null
      ? false
      : href === "/"
        ? pathname === "/"
        : pathname.startsWith(href);

  return (
    <>
      {/* Masaustu: ust menyu */}
      <header className="hidden md:block border-b border-line bg-surface">
        <nav className="max-w-[720px] mx-auto flex items-center gap-1 px-4 h-14">
          <span className="font-serif text-ink font-semibold mr-4">
            {az.app.name}
          </span>
          {navItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              prefetch
              aria-current={isActive(item.href) ? "page" : undefined}
              className={`px-3 h-11 flex items-center gap-2 rounded-card text-sm ${
                isActive(item.href)
                  ? "text-teal font-semibold bg-cream"
                  : "text-ink-soft hover:text-ink"
              }`}
            >
              <Icon name={item.icon} />
              {item.label}
            </Link>
          ))}
          <Link
            href="/parametrler"
            prefetch
            className="ml-auto px-3 h-11 flex items-center text-sm text-ink-soft hover:text-ink"
          >
            {az.nav.settings}
          </Link>
        </nav>
      </header>

      {/* Mobil: alt sabit menyu */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-line bg-surface">
        <ul className="flex">
          {navItems.map((item) => (
            <li key={item.href} className="flex-1">
              <Link
                href={item.href}
                prefetch
                aria-current={isActive(item.href) ? "page" : undefined}
                className={`h-16 flex flex-col items-center justify-center gap-1 text-[11px] ${
                  isActive(item.href)
                    ? "text-teal font-semibold"
                    : "text-ink-soft"
                }`}
              >
                <Icon name={item.icon} />
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </>
  );
}
