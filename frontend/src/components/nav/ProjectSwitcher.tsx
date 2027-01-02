// SPDX-License-Identifier: MIT OR Apache-2.0
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Check, ChevronDown, FolderKanban, Layers, Plus } from "lucide-react";
import { clsx } from "clsx";
import { useStore } from "@/lib/store";
import { useNavStore } from "@/lib/nav/navStore";
import { syncProjectToCanvas } from "@/lib/canvas/syncProjectCanvas";

export interface ProjectSwitcherProps {
  /** Compact inline variant for page breadcrumbs (e.g. /kanban) */
  compact?: boolean;
  /** Optional testid override */
  testId?: string;
}

function deriveProjectKey(name: string): string {
  const ascii = name
    .replace(/[^A-Za-z0-9]+/g, "")
    .toUpperCase()
    .slice(0, 4);
  if (ascii.length >= 2) return ascii;
  return `PRJ${Math.floor(10 + Math.random() * 89)}`;
}

/**
 * Global Project Switcher mounted in AppHeader and Kanban breadcrumb.
 * Lets users switch the active STAR Project (`selectedProjectId`), inspect
 * cross-project "全部项目" view, or quick-create a new project from any page.
 */
export function ProjectSwitcher({
  compact = false,
  testId = "global-project-switcher",
}: ProjectSwitcherProps) {
  const projects = useStore((s) => s.projects);
  const workItems = useStore((s) => s.workItems);
  const addProject = useStore((s) => s.addProject);
  const pathname = usePathname();
  const router = useRouter();

  const selectedProjectId = useNavStore((s) => s.selectedProjectId);
  const setSelectedProjectId = useNavStore((s) => s.setSelectedProjectId);

  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [newKey, setNewKey] = useState("");
  const wrapRef = useRef<HTMLDivElement>(null);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) ?? null,
    [projects, selectedProjectId],
  );

  const taskCountByProject = useMemo(() => {
    const map = new Map<string, number>();
    for (const wi of workItems) {
      map.set(wi.project_id, (map.get(wi.project_id) ?? 0) + 1);
    }
    return map;
  }, [workItems]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
        setCreating(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        setCreating(false);
      }
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const syncAndFollowCanvasRoute = (projectId: string) => {
    const synced = syncProjectToCanvas(projectId);
    if (
      pathname?.startsWith("/canvas/") &&
      synced.canvas &&
      pathname !== `/canvas/${synced.canvas.id}`
    ) {
      router.push(`/canvas/${synced.canvas.id}`);
    }
  };

  const handleSelectProject = (projectId: string) => {
    setSelectedProjectId(projectId);
    if (projectId) {
      syncAndFollowCanvasRoute(projectId);
    }
    setOpen(false);
    setCreating(false);
  };

  const handleQuickCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    const key = (newKey.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 8) ||
      deriveProjectKey(trimmed));
    const created = addProject({
      name: trimmed,
      key,
      visibility: "private",
    });
    setSelectedProjectId(created.id);
    syncAndFollowCanvasRoute(created.id);
    setNewName("");
    setNewKey("");
    setCreating(false);
    setOpen(false);
  };

  const buttonLabel = activeProject
    ? activeProject.name
    : projects.length > 0
      ? "全部项目"
      : "新建/选择项目";

  return (
    <div ref={wrapRef} className="relative" data-testid={testId}>
      <button
        type="button"
        data-testid={`${testId}-trigger`}
        aria-haspopup="listbox"
        aria-expanded={open}
        title={
          activeProject
            ? `当前项目：${activeProject.name} (${activeProject.key}) — 点击切换项目`
            : "点击选择或新建 STAR 项目"
        }
        onClick={() => setOpen((v) => !v)}
        className={clsx(
          compact
            ? "inline-flex items-center gap-1 rounded-md border border-line/80 bg-bg-card px-2 py-1 text-xs font-medium text-ink hover:border-accent transition-colors cursor-pointer"
            : "cel-btn-3d inline-flex items-center gap-1.5 h-9 px-2.5 border-2 border-[var(--cel-ink,var(--color-border))] bg-[var(--cel-surface-sub,var(--color-surface))] hover:bg-[var(--cel-surface-card,var(--color-surface-2))] text-[var(--cel-text-primary,var(--color-text))] text-xs font-semibold transition-all shrink-0 whitespace-nowrap cursor-pointer",
        )}
      >
        <FolderKanban
          size={compact ? 12 : 14}
          className="text-[var(--cel-gold,var(--color-accent))] shrink-0"
        />
        {activeProject?.key && (
          <span className="rounded bg-accent/15 px-1 py-0.5 font-mono text-[10px] font-bold text-accent">
            {activeProject.key}
          </span>
        )}
        <span className="max-w-[128px] truncate">{buttonLabel}</span>
        <ChevronDown
          size={12}
          className={clsx("shrink-0 opacity-75 transition-transform", open && "rotate-180")}
        />
      </button>

      {open && (
        <div
          role="listbox"
          data-testid={`${testId}-menu`}
          className={clsx(
            "absolute z-50 mt-1.5 w-72 rounded-xl border-2 border-[var(--cel-ink,var(--color-border))] bg-[var(--cel-surface-card,var(--color-surface-2))] p-2 shadow-2xl backdrop-blur-xl text-left text-xs text-[var(--cel-text-primary,var(--color-text))] space-y-1.5",
            compact ? "left-0" : "right-0",
          )}
        >
          <div className="flex items-center justify-between px-1.5 py-0.5 text-[10px] font-mono uppercase tracking-wider text-ink-mute">
            <span>切换当前项目 ({projects.length})</span>
            <Link
              href="/projects"
              onClick={() => setOpen(false)}
              className="text-accent hover:underline"
            >
              管理全部 →
            </Link>
          </div>

          <button
            type="button"
            role="option"
            aria-selected={!selectedProjectId}
            data-testid={`${testId}-option-all`}
            onClick={() => handleSelectProject("")}
            className={clsx(
              "flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left transition-colors cursor-pointer",
              !selectedProjectId
                ? "bg-accent/15 text-accent font-semibold"
                : "text-ink-dim hover:bg-bg-soft hover:text-ink",
            )}
          >
            <span className="flex items-center gap-2 truncate">
              <Layers size={13} className="shrink-0" />
              <span>全部项目（全局视图）</span>
            </span>
            <span className="flex items-center gap-1.5 shrink-0 font-mono text-[10px]">
              <span className="opacity-70">{workItems.length}</span>
              {!selectedProjectId && <Check size={12} />}
            </span>
          </button>

          <div className="max-h-56 overflow-y-auto space-y-1 pr-0.5">
            {projects.length === 0 ? (
              <div className="rounded-lg border border-dashed border-line px-2.5 py-3 text-center text-[11px] text-ink-mute">
                暂无项目，点击下方快速创建一个项目（如「A2A办公软件」）。
              </div>
            ) : (
              projects.map((proj) => {
                const isSelected = proj.id === selectedProjectId;
                const count = taskCountByProject.get(proj.id) ?? 0;
                return (
                  <button
                    key={proj.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    data-testid={`${testId}-option-${proj.id}`}
                    onClick={() => handleSelectProject(proj.id)}
                    className={clsx(
                      "flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left transition-colors cursor-pointer",
                      isSelected
                        ? "bg-accent/15 text-accent font-semibold border border-accent/40"
                        : "text-ink hover:bg-bg-soft",
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="shrink-0 rounded bg-bg-soft px-1.5 py-0.5 font-mono text-[10px] font-bold text-accent">
                        {proj.key}
                      </span>
                      <span className="truncate">{proj.name}</span>
                    </span>
                    <span className="flex items-center gap-1.5 shrink-0 font-mono text-[10px] text-ink-mute">
                      <span>{count} 卡</span>
                      {isSelected && <Check size={12} className="text-accent" />}
                    </span>
                  </button>
                );
              })
            )}
          </div>

          <div className="border-t border-line/70 pt-1.5">
            {creating ? (
              <form onSubmit={handleQuickCreate} className="space-y-1.5 p-1">
                <input
                  type="text"
                  autoFocus
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="项目名称，如：A2A办公软件"
                  data-testid={`${testId}-create-name`}
                  className="w-full rounded border border-line bg-bg px-2 py-1 text-xs text-ink focus:border-accent focus:outline-none"
                />
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={newKey}
                    onChange={(e) => setNewKey(e.target.value)}
                    placeholder="代号 (如 A2AO)"
                    data-testid={`${testId}-create-key`}
                    className="w-28 rounded border border-line bg-bg px-2 py-1 font-mono text-[11px] uppercase text-ink focus:border-accent focus:outline-none"
                  />
                  <button
                    type="submit"
                    data-testid={`${testId}-create-submit`}
                    className="flex-1 rounded bg-accent px-2 py-1 text-[11px] font-semibold text-[#0b1222] hover:opacity-90 cursor-pointer"
                  >
                    创建并切换
                  </button>
                  <button
                    type="button"
                    onClick={() => setCreating(false)}
                    className="rounded border border-line px-2 py-1 text-[11px] text-ink-mute hover:text-ink cursor-pointer"
                  >
                    取消
                  </button>
                </div>
              </form>
            ) : (
              <button
                type="button"
                data-testid={`${testId}-quick-create-btn`}
                onClick={() => setCreating(true)}
                className="flex w-full items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-accent hover:bg-accent/10 transition-colors cursor-pointer"
              >
                <Plus size={13} />
                <span>快速新建项目</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
