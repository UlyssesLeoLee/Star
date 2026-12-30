// SPDX-License-Identifier: MIT OR Apache-2.0
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bot, Network, Server, Terminal } from "lucide-react";

const AGENT_VIEWS = [
  { href: "/agents", label: "列表", icon: Bot },
  { href: "/agent-windows", label: "并行终端", icon: Terminal },
  { href: "/agent-relationships", label: "关系画布", icon: Network },
  { href: "/local-runtime", label: "本地 Runtime", icon: Server },
] as const;

/**
 * Lightweight view switcher unifying /agents, /agent-windows, and
 * /agent-relationships into one conceptual Agent Workspace without
 * adding new top-level sidebar items.
 */
export function AgentWorkspaceNav() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Agent 工作台视图切换"
      data-testid="agent-workspace-nav"
      className="inline-flex items-center gap-1 rounded-lg border border-line bg-bg-soft p-1 text-xs"
    >
      {AGENT_VIEWS.map(({ href, label, icon: Icon }) => {
        const active = pathname === href || pathname?.startsWith(`${href}/`);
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
