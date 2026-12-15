"use client";

import { ReactNode } from "react";
import { AppShell } from "@/components/AppShell";

export default function AutomationLayout({ children }: { children: ReactNode }) {
  return <AppShell fullBleed>{children}</AppShell>;
}
