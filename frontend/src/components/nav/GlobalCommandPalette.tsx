// SPDX-License-Identifier: MIT OR Apache-2.0
"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Bot,
  CheckSquare,
  Command,
  FolderGit2,
  FolderKanban,
  GitBranch,
  Inbox,
  LayoutGrid,
  Search,
  Settings,
  X,
} from "lucide-react";
import { useStore } from "@/lib/store";
import { useGitModuleStore } from "@/lib/runtime/gitModuleStore";
import { useLocalRuntimeAgentStore } from "@/lib/runtime/localRuntimeAgentStore";
import { filterWorkItemsByStarQl } from "@/lib/search/starQl";

interface PaletteItem {
  id: string;
  group: string;
  label: string;
  sub?: string;
  href: string;
  icon: typeof Search;
}

const QUICK_ROUTES: readonly PaletteItem[] = [
  { id: "nav-kanban", group: "快捷跳转", label: "看板与 IPA 瀑布流", sub: "/kanban", href: "/kanban", icon: LayoutGrid },
  { id: "nav-canvas", group: "快捷跳转", label: "统一无限画布", sub: "/canvas", href: "/canvas", icon: Command },
  { id: "nav-office", group: "快捷跳转", label: "A2A 办公软件 (Writer/Calc/Deck)", sub: "/office", href: "/office", icon: CheckSquare },
  { id: "nav-delivery", group: "快捷跳转", label: "交付中心 (编译/部署/安装包)", sub: "/delivery", href: "/delivery", icon: FolderKanban },
  { id: "nav-inbox", group: "快捷跳转", label: "收件箱（待办/评审/审计）", sub: "/inbox", href: "/inbox", icon: Inbox },
  { id: "nav-git", group: "快捷跳转", label: "Git 仓库与分支管理", sub: "/git", href: "/git", icon: FolderGit2 },
  { id: "nav-agents", group: "快捷跳转", label: "Agent 蜂群指挥台", sub: "/agents", href: "/agents", icon: Bot },
  { id: "nav-runtime", group: "快捷跳转", label: "本地 Runtime 与 Computer Use", sub: "/local-runtime", href: "/local-runtime", icon: GitBranch },
  { id: "nav-settings", group: "快捷跳转", label: "设置 · 大模型供应商与凭据", sub: "/settings?tab=providers", href: "/settings?tab=providers", icon: Settings },
];

/**
 * Global Cmd+K / Ctrl+K Command Palette with STAR-QL structured task search (N24.1).
 */
export function GlobalCommandPalette() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIdx, setActiveIdx] = useState(0);

  const projects = useStore((s) => s.projects);
  const worktrees = useStore((s) => s.worktrees);
  const workItems = useStore((s) => s.workItems);
  const repos = useGitModuleStore((s) => s.repos);
  const customBots = useLocalRuntimeAgentStore((s) => s.customBots);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // Plain Cmd/Ctrl+K is owned by unified CommandBar (layout.tsx) so modals never stack;
      // Cmd/Ctrl+Shift+K opens this compact STAR-QL switcher directly.
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => !v);
        setActiveIdx(0);
      } else if (e.key === "Escape" && open) {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const items = useMemo<PaletteItem[]>(() => {
    const q = query.trim().toLowerCase();
    const out: PaletteItem[] = [];

    // 1. Structured STAR-QL task matches
    const matchedTasks = filterWorkItemsByStarQl(workItems, query, projects).slice(0, 8);
    for (const wi of matchedTasks) {
      out.push({
        id: `wi-${wi.id}`,
        group: "任务卡 (支持 STAR-QL: status:blocked priority:p0 project:KEY)",
        label: `${wi.key} · ${wi.title}`,
        sub: `${wi.status} · ${wi.priority}${wi.branch_name ? ` · ${wi.branch_name}` : ""}`,
        href: `/work-item/${encodeURIComponent(wi.id)}`,
        icon: CheckSquare,
      });
    }

    // 2. Projects
    for (const p of projects) {
      if (!q || p.name.toLowerCase().includes(q) || p.key.toLowerCase().includes(q)) {
        out.push({
          id: `prj-${p.id}`,
          group: "项目",
          label: `${p.name} (${p.key})`,
          sub: "进入项目 Worktree 视图",
          href: `/worktree?project_id=${encodeURIComponent(p.id)}`,
          icon: FolderKanban,
        });
      }
    }

    // 3. Branches / Worktrees
    for (const wt of worktrees) {
      if (!q || wt.branch.toLowerCase().includes(q) || wt.name.toLowerCase().includes(q)) {
        out.push({
          id: `wt-${wt.id}`,
          group: "分支 / Worktree",
          label: `${wt.branch} (${wt.name})`,
          sub: wt.status,
          href: `/kanban?worktree_id=${encodeURIComponent(wt.id)}&branch=${encodeURIComponent(wt.branch)}`,
          icon: GitBranch,
        });
      }
    }

    // 4. Managed GitHub repos
    for (const r of repos) {
      if (!q || r.fullName.toLowerCase().includes(q)) {
        out.push({
          id: `repo-${r.id}`,
          group: "GitHub 仓库",
          label: r.fullName,
          sub: `${r.visibility} · 分支: ${(r.branches.length > 0 ? r.branches : [r.defaultBranch]).join(", ")}`,
          href: "/git",
          icon: FolderGit2,
        });
      }
    }

    // 5. Bridged Runtime Bots
    for (const bot of customBots) {
      if (!q || bot.name.toLowerCase().includes(q) || bot.agentId.toLowerCase().includes(q)) {
        out.push({
          id: `bot-${bot.id}`,
          group: "本地 Runtime Bot",
          label: bot.name,
          sub: `${bot.agentId} · ${bot.status}`,
          href: "/agents",
          icon: Bot,
        });
      }
    }

    // 6. Quick routes
    for (const route of QUICK_ROUTES) {
      if (!q || route.label.toLowerCase().includes(q) || (route.sub ?? "").toLowerCase().includes(q)) {
        out.push(route);
      }
    }

    return out.slice(0, 18);
  }, [customBots, projects, query, repos, workItems, worktrees]);

  if (!open) return null;

  const pick = (item: PaletteItem) => {
    setOpen(false);
    setQuery("");
    router.push(item.href);
  };

  return (
    <div
      data-testid="global-command-palette"
      role="dialog"
      aria-modal="true"
      aria-label="全局命令与 STAR-QL 搜索"
      className="fixed inset-0 z-[10050] flex items-start justify-center bg-black/55 pt-20 px-4"
      onClick={() => setOpen(false)}
    >
      <div
        className="w-full max-w-xl rounded-xl border border-line bg-bg-card shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-line px-3.5 py-2.5">
          <Search size={15} className="text-accent shrink-0" />
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIdx(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActiveIdx((i) => Math.min(items.length - 1, i + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActiveIdx((i) => Math.max(0, i - 1));
              } else if (e.key === "Enter" && items[activeIdx]) {
                e.preventDefault();
                pick(items[activeIdx]);
              }
            }}
            data-testid="global-command-input"
            placeholder="输入关键词或 STAR-QL（如 status:blocked project:A2A priority:p0）…"
            className="flex-1 bg-transparent text-sm text-ink placeholder:text-ink-mute focus:outline-none"
          />
          <kbd className="rounded border border-line bg-bg-soft px-1.5 py-0.5 font-mono text-[10px] text-ink-mute">
            ESC
          </kbd>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="关闭命令面板"
            className="cursor-pointer text-ink-mute hover:text-ink"
          >
            <X size={14} />
          </button>
        </div>

        <ul className="max-h-96 overflow-y-auto p-1.5 space-y-0.5">
          {items.length === 0 ? (
            <li className="px-3 py-8 text-center text-xs text-ink-mute">
              未找到匹配项。试试 `status:todo`、`priority:p1` 或直接输入项目/页面名称。
            </li>
          ) : (
            items.map((item, idx) => {
              const Icon = item.icon;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => pick(item)}
                    onMouseEnter={() => setActiveIdx(idx)}
                    className={`cursor-pointer flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs transition-colors ${
                      idx === activeIdx ? "bg-accent/15 text-accent" : "text-ink hover:bg-bg-soft"
                    }`}
                  >
                    <Icon size={14} className="shrink-0 opacity-80" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{item.label}</span>
                      {item.sub && (
                        <span className="block truncate font-mono text-[10px] text-ink-mute">
                          {item.sub}
                        </span>
                      )}
                    </span>
                    <span className="shrink-0 rounded bg-bg-soft px-1.5 py-0.5 text-[9px] text-ink-mute">
                      {item.group.split(" ")[0]}
                    </span>
                  </button>
                </li>
              );
            })
          )}
        </ul>
      </div>
    </div>
  );
}
