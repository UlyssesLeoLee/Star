// SPDX-License-Identifier: MIT OR Apache-2.0
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Columns3, Layers, Zap } from "lucide-react";

const BOARD_VIEWS = [
  { href: "/kanban", label: "看板", icon: Columns3 },
  { href: "/sprint", label: "冲刺", icon: Zap },
  { href: "/kanban?view=swimlane", label: "泳道", icon: Layers },
] as const;

/**
 * Lightweight view switcher unifying /kanban, /sprint, and /lane
 * as projections of the same task workspace.
 */
export function BoardViewSwitcher() {
  const pathname = usePathname();
  const currentSearch =
    typeof window !== "undefined" ? window.location.search : "";
  const isSwimlaneQuery =
    pathname === "/kanban" &&
    new URLSearchParams(currentSearch).get("view") === "swimlane";

  return (
    <nav
      aria-label="任务视图切换"
      data-testid="board-view-switcher"
      className="inline-flex items-center gap-1 rounded-lg border border-line bg-bg-soft p-1 text-xs"
    >
      {BOARD_VIEWS.map(({ href, label, icon: Icon }) => {
        const active = href.includes("view=swimlane")
          ? isSwimlaneQuery
          : href === "/kanban"
            ? pathname === "/kanban" && !isSwimlaneQuery
            : pathname === href || pathname?.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1 transition-all active:scale-[0.97] active:translate-y-px ${
              active
                ? "bg-accent text-white font-semibold shadow-sm"
                : "text-ink-dim hover:bg-bg-card hover:text-ink"
            }`}
          >
            <Icon size={12} aria-hidden="true" />
            <span>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
