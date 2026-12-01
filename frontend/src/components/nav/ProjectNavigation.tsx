/*
@cypher schema=1 source_sha256=7322547e9e5278247238e09a0be3631df3ad4748fe469436b4aa122bea250eba
MERGE (self:File {path:"frontend/src/components/nav/ProjectNavigation.tsx"})
MERGE (panel:Symbol {id:"frontend/src/components/nav/ProjectNavigation.tsx::ProjectNavigation",kind:"component"})
MERGE (state:Symbol {id:"frontend/src/lib/nav/navStore.ts::useNavStore",kind:"hook"})
MERGE (translation:Symbol {id:"frontend/src/lib/i18n/useTranslation.ts::useTranslation",kind:"hook"})
MERGE (self)-[:DEFINES]->(panel)
MERGE (self)-[:IMPORTS]->(state)
MERGE (self)-[:IMPORTS]->(translation)
MERGE (panel)-[:CALLS]->(state)
MERGE (panel)-[:CALLS]->(translation)
MERGE (keyboard:Symbol {id:"frontend/src/components/nav/ProjectNavigation.tsx::moveTabFocus",kind:"function"})
MERGE (panel)-[:DEFINES]->(keyboard)
@endcypher
*/
"use client";

import { clsx } from "clsx";
import { useId, type KeyboardEvent, type ReactNode } from "react";
import { useTranslation } from "@/lib/i18n";
import { useNavStore, type SidebarTabId, type TaskStatusFilter } from "@/lib/nav/navStore";
import { Settings, ArrowRight } from "lucide-react";

export function ProjectNavigation({
  directory,
  updates,
  collapsed = false,
  testIdPrefix = "sidebar",
}: {
  directory: ReactNode;
  updates?: ReactNode;
  collapsed?: boolean;
  testIdPrefix?: string;
}) {
  const { t } = useTranslation();
  const id = useId();
  const tab = useNavStore((s) => s.sidebarTab);
  const setTab = useNavStore((s) => s.setSidebarTab);
  const selectedProjectId = useNavStore((s) => s.selectedProjectId);
  const filter = useNavStore((s) => s.taskStatusFilter);
  const setFilter = useNavStore((s) => s.setTaskStatusFilter);
  const tabs = [
    { value: "directory", label: t.sidebar.tabs.directory, slug: "directory" },
    { value: "aiUpdates", label: t.sidebar.tabs.aiUpdates, slug: "ai-updates" },
    { value: "settings", label: t.sidebar.tabs.settings, slug: "settings" },
  ] as const;
  const statuses: { value: TaskStatusFilter; label: string }[] = [
    { value: "all", label: t.sidebar.taskStatus.all },
    { value: "todo", label: t.sidebar.taskStatus.todo },
    { value: "in_progress", label: t.sidebar.taskStatus.inProgress },
    { value: "review", label: t.sidebar.taskStatus.review },
    { value: "blocked", label: t.sidebar.taskStatus.blocked },
    { value: "done", label: t.sidebar.taskStatus.done },
  ];
  const visibleTab = collapsed ? "directory" : tab;

  function moveTabFocus(event: KeyboardEvent<HTMLDivElement>) {
    let next: SidebarTabId;
    switch (event.key) {
      case "Home": next = "directory"; break;
      case "End": next = "aiUpdates"; break;
      case "ArrowLeft":
      case "ArrowRight": next = tab === "directory" ? "aiUpdates" : "directory"; break;
      default: return;
    }
    event.preventDefault();
    setTab(next);
    event.currentTarget.querySelector<HTMLButtonElement>(`[data-view="${next}"]`)?.focus();
  }

  return (
    <section className="flex min-h-0 flex-1 flex-col" aria-label={t.sidebar.projectNavigation}>
      {!collapsed && (
        <div
          className="grid shrink-0 grid-cols-2 gap-1.5 border-b-2 border-[var(--cel-ink,var(--color-border))] bg-bg-soft/60 px-2.5 py-2"
          role="tablist"
          aria-label={t.sidebar.projectNavigation}
          data-testid={`${testIdPrefix}-top-tabs`}
          onKeyDown={moveTabFocus}
        >
          {tabs.map(({ value, label, slug }) => (
            <button
              key={value}
              type="button"
              role="tab"
              id={`${id}-${slug}-tab`}
              aria-selected={tab === value}
              aria-controls={`${id}-${slug}-panel`}
              tabIndex={tab === value ? 0 : -1}
              data-view={value}
              data-testid={`${testIdPrefix}-tab-${slug}`}
              data-active={tab === value ? "true" : "false"}
              onClick={() => setTab(value)}
              className={clsx(
                "ui-3d-tab flex items-center justify-center rounded-md border px-2 py-1.5 text-xs font-medium focus-visible:outline focus-visible:outline-accent",
                tab === value ? "border-accent/30 bg-accent/15 text-accent font-bold" : "border-transparent text-ink-dim hover:bg-bg-soft hover:text-ink",
              )}
            >
              <span aria-hidden="true" className="ui-3d-nav-icon-tile mr-1.5 inline-grid size-4 place-items-center font-mono text-[9px] font-black">
                {slug === "directory" ? "01" : slug === "ai-updates" ? "02" : "03"}
              </span>
              {label}
            </button>
          ))}
        </div>
      )}

      <div
        id={`${id}-directory-panel`}
        role={collapsed ? undefined : "tabpanel"}
        aria-labelledby={collapsed ? undefined : `${id}-directory-tab`}
        data-testid={`${testIdPrefix}-directory-panel`}
        hidden={visibleTab !== "directory"}
        className={clsx("flex min-h-0 flex-1 flex-col overflow-y-auto text-sm", collapsed ? "p-2" : "px-2 py-3")}
      >
        {directory}
      </div>

      {!collapsed && (
        <div
          id={`${id}-ai-updates-panel`}
          role="tabpanel"
          aria-labelledby={`${id}-ai-updates-tab`}
          data-testid={`${testIdPrefix}-ai-updates-panel`}
          hidden={visibleTab !== "aiUpdates"}
          className="min-h-0 flex-1 overflow-y-auto px-3 py-3 text-sm"
        >
          {updates ?? <p className="py-3 text-xs text-ink-mute" role="status">{t.sidebar.aiUpdates.disconnected}</p>}
        </div>
      )}

      {!collapsed && (
        <div
          id={`${id}-settings-panel`}
          role="tabpanel"
          aria-labelledby={`${id}-settings-tab`}
          data-testid={`${testIdPrefix}-settings-panel`}
          hidden={visibleTab !== "settings"}
          className="min-h-0 flex-1 overflow-y-auto px-3 py-3 text-sm"
        >
          <div className="space-y-3">
            <button
              type="button"
              onClick={() => window.location.href = `/projects?tab=lane&project_id=${selectedProjectId}`}
              className="w-full flex items-center gap-2 rounded-lg border border-line bg-bg-card p-3 text-left hover:border-accent hover:bg-bg-soft transition-colors"
            >
              <Settings size={18} className="text-[var(--cel-cyan,#00f0ff)]" />
              <div className="flex-1 text-left">
                <div className="font-medium text-sm">Lane / Worktree / Branch 管理</div>
                <div className="text-[10px] text-ink-mute">配置运行时、扫描本地 Worktree、链接 GitHub Branch</div>
              </div>
              <ArrowRight size={14} className="text-ink-mute" />
            </button>
            <button
              type="button"
              onClick={() => window.location.href = `/settings?project_id=${selectedProjectId}`}
              className="w-full flex items-center gap-2 rounded-lg border border-line bg-bg-card p-3 text-left hover:border-accent hover:bg-bg-soft transition-colors"
            >
              <Settings size={18} className="text-[var(--cel-cyan,#00f0ff)]" />
              <div className="flex-1 text-left">
                <div className="font-medium text-sm">项目通用设置</div>
                <div className="text-[10px] text-ink-mute">成员、权限、租户、集成、API 密钥</div>
              </div>
              <ArrowRight size={14} className="text-ink-mute" />
            </button>
          </div>
        </div>
      )}

      <div className="shrink-0 border-t-2 border-[var(--cel-ink,var(--color-border))] bg-bg-soft/40 p-2" data-testid={`${testIdPrefix}-bottom-fixed`}>
        <div className="mb-1.5 flex items-center justify-between px-1">
          <span className="flex items-center gap-1 text-[11px] font-bold text-ink-mute">
            <span aria-hidden="true" className="text-[9px] text-[var(--cel-gold,var(--color-accent))]">◆</span>
            {t.sidebar.taskStatus.label}
          </span>
          <span aria-hidden="true" className="font-mono text-[9px] font-bold text-ink-mute/70">MATRIX</span>
        </div>
        <div className="grid grid-cols-3 gap-1.5" role="group" aria-label={t.sidebar.taskStatus.label} data-testid={`${testIdPrefix}-task-status-filter`}>
          {statuses.map(({ value, label }) => {
            const isSelected = filter === value;
            return (
              <button
                key={value}
                type="button"
                aria-pressed={isSelected}
                aria-controls={`${id}-${visibleTab === "directory" ? "directory" : "ai-updates"}-panel`}
                data-testid={`${testIdPrefix}-status-${value}`}
                data-active={isSelected ? "true" : "false"}
                onClick={() => setFilter(value)}
                className={clsx(
                  "ui-3d-chip min-w-0 justify-center rounded border px-1.5 py-1.5 text-[11px] font-medium leading-tight focus-visible:outline focus-visible:outline-accent",
                  isSelected ? "border-accent/40 bg-accent/10 text-accent font-bold" : "border-transparent text-ink-mute hover:bg-bg-soft hover:text-ink",
                )}
              >
                <span
                  aria-hidden="true"
                  className={clsx(
                    "size-1.5 shrink-0 border border-black/60",
                    isSelected ? "bg-[var(--cel-gold,#ffc400)] shadow-[0_0_4px_#ffc400]" : "bg-slate-500/70",
                  )}
                />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
