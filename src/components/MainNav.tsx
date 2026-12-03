"use client";

import { usePathname } from "next/navigation";
import { NavShell } from "./NavShell";

export function MainNav() {
  return <NavShell pathname={usePathname()} />;
}
