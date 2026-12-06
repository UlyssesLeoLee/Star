"use client";

/*
@cypher schema=1 source_sha256=7d6e4bad480dd13e19bf939ff1d819aa1ec1c8ba839d954539f7be4d008854ba
MERGE (self:File {path:"frontend/src/components/nav/AppMatrixDrawer.tsx"})
MERGE (matrix:Symbol {id:"frontend/src/components/nav/AppMatrixDrawer.tsx::AppMatrixDrawer",kind:"component"})
MERGE (guardedLink:Symbol {id:"frontend/src/components/navigation/GuardedLink.tsx::GuardedLink",kind:"component"})
MERGE (navStore:Symbol {id:"frontend/src/lib/nav/navStore.ts::useNavStore",kind:"variable"})
MERGE (toggleSidebarItem:Symbol {id:"frontend/src/lib/nav/navStore.ts::toggleSidebarItem",kind:"function"})
MERGE (toggleHeaderTab:Symbol {id:"frontend/src/lib/nav/navStore.ts::toggleHeaderTab",kind:"function"})
MERGE (registry:File {path:"frontend/src/lib/nav/registry.ts"})
MERGE (catalog:Symbol {id:"frontend/src/lib/nav/registry.ts::MATRIX_MODULES",kind:"constant"})
MERGE (groups:Symbol {id:"frontend/src/lib/nav/registry.ts::MODULE_GROUPS",kind:"constant"})
MERGE (aliases:Symbol {id:"frontend/src/lib/nav/registry.ts::MATRIX_SEARCH_ALIASES",kind:"constant"})
MERGE (moduleMap:Symbol {id:"frontend/src/lib/nav/registry.ts::MODULE_MAP",kind:"constant"})
MERGE (matrixCopy:Symbol {id:"frontend/src/lib/i18n/dictionary.ts::Dictionary.appMatrix.modules",kind:"property"})
MERGE (card:Symbol {id:"frontend/src/components/nav/AppMatrixDrawer.tsx::MatrixCard",kind:"component"})
MERGE (headerPinCount:Variable {name:"pinnedHeaderCount",type:"variable",language:"typescript"})
MERGE (allHeaderPins:Variable {name:"allHeaderTabsPinned",type:"variable",language:"typescript"})
MERGE (someHeaderPins:Variable {name:"someHeaderTabsPinned",type:"variable",language:"typescript"})
MERGE (lucide:ExternalService {name:"lucide-react"})
MERGE (minusIcon:Symbol {id:"frontend/src/components/nav/AppMatrixDrawer.tsx::Minus",kind:"component"})
MERGE (self)-[:DEFINES]->(matrix)
MERGE (self)-[:DEFINES]->(card)
MERGE (self)-[:IMPORTS]->(guardedLink)
MERGE (self)-[:IMPORTS]->(navStore)
MERGE (self)-[:IMPORTS]->(registry)
MERGE (matrix)-[:CALLS]->(guardedLink)
MERGE (matrix)-[:CALLS]->(navStore)
MERGE (matrix)-[:CALLS]->(toggleSidebarItem)
MERGE (matrix)-[:CALLS]->(toggleHeaderTab)
MERGE (matrix)-[:READS]->(navStore)
MERGE (matrix)-[:READS]->(catalog)
MERGE (matrix)-[:READS]->(groups)
MERGE (matrix)-[:READS]->(aliases)
MERGE (matrix)-[:READS]->(moduleMap)
MERGE (matrix)-[:READS]->(matrixCopy)
MERGE (matrix)-[:USES]->(headerPinCount)
MERGE (matrix)-[:USES]->(allHeaderPins)
MERGE (matrix)-[:USES]->(someHeaderPins)
MERGE (self)-[:IMPORTS]->(lucide)
MERGE (matrix)-[:USES]->(minusIcon)
MERGE (card)-[:READS]->(matrixCopy)
MERGE (keyboard:Symbol {id:"frontend/src/components/nav/AppMatrixDrawer.tsx::handleDialogKey",kind:"function"})
MERGE (matrix)-[:DEFINES]->(keyboard)
@endcypher
*/

import { useEffect, useRef, useState, useMemo, type KeyboardEvent } from "react";
import { MATRIX_MODULES, MATRIX_SEARCH_ALIASES, MATRIX_SEARCH_KEYWORDS, MODULE_MAP, CATEGORY_STYLES, MODULE_GROUPS, getCategoryStyles, type ModuleCategory, type ModuleDefinition } from "@/lib/nav/registry";
import { useNavStore, WORKTREE_INDEX_OWNED_MODULES } from "@/lib/nav/navStore";
import {
  Search,
  X,
  Plus,
  Check,
  Minus,
  ExternalLink,
  Sparkles,
  Layers,
  ArrowRight,
  RotateCcw,
  Pin,
  KanbanSquare,
  PenTool,
  Rocket,
  BarChart3,
  Bot,
  Puzzle,
} from "lucide-react";
import { GuardedLink as Link } from "@/components/navigation/GuardedLink";
import { clsx } from "clsx";
import { useTranslation, useModuleTranslation, type Dictionary } from "@/lib/i18n";

type CategoryId = "all" | ModuleCategory;

// 模块汇总卡图标 (per 2026-11-14 6 模块归并)
const GROUP_ICONS: Record<string, typeof KanbanSquare> = {
  tasks: KanbanSquare,
  canvas: PenTool,
  execution: Rocket,
  analytics: BarChart3,
  agents: Bot,
  plugins: Puzzle,
};

export function AppMatrixDrawer() {
  const { t } = useTranslation();
  const isOpen = useNavStore((s) => s.isMatrixOpen);
  const close = useNavStore((s) => s.closeMatrix);
  const sidebarItemIds = useNavStore((s) => s.sidebarItemIds);
  const toggleSidebarItem = useNavStore((s) => s.toggleSidebarItem);
  const headerTabIds = useNavStore((s) => s.headerTabIds);
  const toggleHeaderTab = useNavStore((s) => s.toggleHeaderTab);
  const sidebarFold = useNavStore((s) => s.sidebarFold);
  const resetToDefault = useNavStore((s) => s.resetToDefault);

  const [query, setQuery] = useState("");
  const [selectedCat, setSelectedCat] = useState<CategoryId>("all");
  // 视图: 默认 = 6 模块汇总 (降低认知负荷); 搜索/分类时切到全部应用网格
  const [view, setView] = useState<"groups" | "all">("groups");

  // 6 个 category tab, label/tag 走 i18n
  // 5 域各带独立色 (per 2026-09-02 15:42 JST 拍板), 'all' 用中性色
  const CATEGORIES: Array<{
    id: CategoryId;
    label: string;
    tag: string;
    /** 域色 (only for 5 categories) */
    cat?: ModuleCategory;
  }> = [
    { id: "all", label: t.appMatrix.categories.all.label, tag: t.appMatrix.categories.all.tag },
    { id: "core", label: t.appMatrix.categories.core.label, tag: t.appMatrix.categories.core.tag, cat: "core" },
    { id: "work", label: t.appMatrix.categories.work.label, tag: t.appMatrix.categories.work.tag, cat: "work" },
    { id: "agent", label: t.appMatrix.categories.agent.label, tag: t.appMatrix.categories.agent.tag, cat: "agent" },
    { id: "integration", label: t.appMatrix.categories.integration.label, tag: t.appMatrix.categories.integration.tag, cat: "integration" },
    { id: "system", label: t.appMatrix.categories.system.label, tag: t.appMatrix.categories.system.tag, cat: "system" },
  ];

  // A module remains selectable until it is pinned in both independent navs.
  const availableModules = useMemo(
    () => MATRIX_MODULES.filter((m) => !sidebarItemIds.includes(m.id) || !headerTabIds.includes(m.id)),
    [sidebarItemIds, headerTabIds],
  );

  // Search the curated unadded entries and the names of existing merged subviews.
  const filteredModules = useMemo(() => {
    return availableModules.filter((m) => {
      const matchCat = selectedCat === "all" || m.category === selectedCat;
      const q = query.trim().toLowerCase();
      const keywordTokens = MATRIX_SEARCH_KEYWORDS[m.id] ?? [];
      const haystack = [
        ...[m.id, ...(MATRIX_SEARCH_ALIASES[m.id] ?? [])]
          .flatMap((id) => {
            const definition = MODULE_MAP.get(id);
            if (!definition) return [];
            const mod = (t.modules as Dictionary["modules"])[id];
            const matrixCopy = t.appMatrix.modules[id];
            return [id, matrixCopy?.label ?? "", matrixCopy?.description ?? "",
              mod?.label ?? definition.label, definition.code,
              mod?.description ?? definition.description, mod?.categoryLabel ?? definition.categoryLabel];
          }),
        ...keywordTokens,
      ]
        .join(" ")
        .toLowerCase();
      const matchQuery = !q || haystack.includes(q);
      return matchCat && matchQuery;
    });
  }, [availableModules, query, selectedCat, t.appMatrix.modules, t.modules]);

  const searchInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const opener = document.activeElement;
    searchInput.current?.focus();
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, [isOpen]);

  function handleDialogKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (event.key !== "Tab") return;
    const focusable = event.currentTarget.querySelectorAll<HTMLElement>("button:not([disabled]), input, a[href]");
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  }

  if (!isOpen) return null;

  return (
    <div
      className={clsx(
        "fixed z-[10001] flex items-center justify-center bg-bg-soft/65 backdrop-blur-md animate-in fade-in duration-200",
        "left-0 top-[76px] bottom-[calc(3.5rem+env(safe-area-inset-bottom))] right-[var(--chat-rail-w,56px)] p-2 md:bottom-0 md:p-6",
        sidebarFold === "collapsed" ? "md:left-16" : "md:left-64",
      )}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div
        data-testid="app-matrix-modal"
        role="dialog"
        aria-modal="true"
        aria-label={t.appMatrix.title}
        onKeyDown={handleDialogKey}
        className="w-full h-full min-h-0 border border-line bg-bg-card text-[var(--cel-text-primary, var(--color-text))] shadow-soft flex flex-col overflow-hidden backdrop-blur-2xl animate-in zoom-in-95 duration-200 relative"
      >
        {/* === Header (3渲2 战术指令台顶部) === */}
        <div className="px-6 py-4 border-b border-line flex items-center justify-between bg-bg-card">
          <div className="flex items-center gap-3.5">
            <div className="size-10 border border-line bg-gradient-to-br from-[var(--cel-cyan, var(--accent-DEFAULT))] to-[var(--cel-crimson, var(--err-DEFAULT))] grid place-items-center text-ink font-black shadow-soft shrink-0">
              <Layers size={20} className="stroke-[2.5]" />
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h2 className="text-base font-black uppercase tracking-tight text-ink flex items-center gap-2">
                  {t.appMatrix.title}
                  <span className="text-[10px] font-mono font-black px-1.5 py-0.5 bg-[var(--cel-crimson, var(--err-DEFAULT))] text-ink border border-line italic">
                    MODULE_MATRIX
                  </span>
                </h2>
                <span className="font-mono text-[9px] font-bold px-1.5 py-0.5 border border-line bg-[var(--cel-surface-sub, var(--color-surface))] text-[var(--cel-cyan, var(--accent-DEFAULT))]">
                  {availableModules.length} {t.appMatrix.capabilities}
                </span>
              </div>
              <p className="text-xs text-ink-mute font-mono">
                {t.appMatrix.subtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={resetToDefault}
              title={t.appMatrix.resetDefaultTitle}
              className="px-3 py-1.5 text-xs font-mono text-ink-mute hover:text-ink border border-line bg-[var(--cel-surface-sub, var(--color-surface))] shadow-soft flex items-center gap-1.5 transition-all active:translate-y-0.5"
            >
              <RotateCcw size={12} />
              <span>{t.appMatrix.resetDefault}</span>
            </button>
            <button
              type="button"
              onClick={close}
              className="p-1.5 text-ink-mute hover:text-ink border border-line bg-[var(--cel-surface-sub, var(--color-surface))] shadow-soft transition-all active:translate-y-0.5"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* === Filter & Search Bar === */}
        <div className="px-6 py-3.5 border-b border-line bg-bg space-y-3">
          <div className="relative">
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--cel-cyan, var(--accent-DEFAULT))]" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setView(e.target.value || selectedCat !== "all" ? "all" : "groups");
              }}
              placeholder={t.appMatrix.searchPlaceholder}
              className="w-full pl-10 pr-4 py-2 text-xs border border-line bg-bg-card text-ink placeholder:text-ink-mute focus:outline-none focus:border-[var(--cel-cyan, var(--accent-DEFAULT))] shadow-soft font-mono"
              ref={searchInput}
            />
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-0.5 scrollbar-none">
            {CATEGORIES.map((cat) => {
              const cs = cat.cat ? CATEGORY_STYLES[cat.cat] : null;
              const isSelected = selectedCat === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => { setSelectedCat(cat.id); setView("all"); }}
                  data-testid={`matrix-cat-${cat.id}`}
                  className={clsx(
                    "px-3.5 py-1.5 text-xs font-mono font-bold whitespace-nowrap transition-all border border-line flex items-center gap-1.5 shadow-soft",
                    isSelected
                      ? "bg-[var(--cel-cyan, var(--accent-DEFAULT))] text-ink"
                      : "bg-[var(--cel-surface-sub, var(--color-surface))] text-ink-mute hover:text-ink"
                  )}
                >
                  {cs && (
                    <span
                      data-testid={`matrix-cat-dot-${cat.id}`}
                      className={clsx("size-1.5 rotate-45 border border-line transition-opacity", isSelected ? "bg-bg-soft" : "bg-[var(--cel-cyan, var(--accent-DEFAULT))]")}
                      aria-hidden="true"
                    />
                  )}
                  <span>{cat.label}</span>
                  <span className={clsx("font-mono text-[9px]", isSelected ? "text-ink/80 font-bold" : "opacity-60")}>({cat.tag})</span>
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-ink-mute" role="note">{t.appMatrix.availabilityNote}</p>
        </div>

        {/* === 模块汇总视图 (per 2026-11-14 用户发令: 汇总成少数模块 + 标签, 降低认知负荷) === */}
        {view === "groups" ? (
          <div className="flex-1 overflow-y-auto p-6 space-y-3" data-testid="matrix-groups-view">
            <div className="flex items-center justify-between mb-1">
              <p className="text-[11px] font-mono text-ink-mute">
                {t.appMatrix.groupSummary}
              </p>
              <button
                type="button"
                onClick={() => setView("all")}
                data-testid="matrix-view-all"
                className="text-[11px] font-mono px-2.5 py-1 border border-line bg-[var(--cel-surface-sub, var(--color-surface))] text-[var(--cel-cyan, var(--accent-DEFAULT))] hover:text-ink shadow-soft flex items-center gap-1"
              >
                {t.appMatrix.viewAll} ({availableModules.length}) <ArrowRight size={11} />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {MODULE_GROUPS.map((g) => {
                const Icon = GROUP_ICONS[g.id] ?? Layers;
                const pinnedHeaderCount = g.tabs.filter((id) => headerTabIds.includes(id)).length;
                const allHeaderTabsPinned = pinnedHeaderCount === g.tabs.length;
                const someHeaderTabsPinned = pinnedHeaderCount > 0;
                const groupCopy = t.appMatrix.groups[g.id];
                const tabs = g.tabs.flatMap((id) => {
                  if (sidebarItemIds.includes(id) && headerTabIds.includes(id)) return [];
                  const definition = MODULE_MAP.get(id);
                  if (!definition) return [];
                  const mod = (t.modules as Dictionary["modules"])[id];
                  return [{ id, href: definition.href, label: t.appMatrix.modules[id]?.label ?? mod?.label ?? definition.label }];
                });
                // Keep a fully-pinned group visible so its header control can still unpin it.
                if (tabs.length === 0 && !allHeaderTabsPinned) return null;
                return (
                  <div
                    key={g.id}
                    data-testid={`matrix-group-${g.id}`}
                    className="relative border border-line bg-[var(--cel-surface-sub, var(--color-surface))] hover:bg-bg-card shadow-soft hover:translate-x-[-2px] hover:translate-y-[-2px] hover:shadow-soft transition-all flex flex-col p-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span className="size-9 grid place-items-center border border-line bg-bg-soft text-[var(--cel-cyan, var(--accent-DEFAULT))] shadow-soft shrink-0">
                          <Icon size={16} />
                        </span>
                        <div className="min-w-0">
                          <h3 className="text-sm font-black text-ink leading-tight">{groupCopy.label}</h3>
                          <p className="text-[10px] font-mono text-ink-mute truncate">{groupCopy.description}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          for (const tabId of g.tabs) {
                            const currentlyPinned = headerTabIds.includes(tabId);
                            const shouldToggle = allHeaderTabsPinned ? currentlyPinned : !currentlyPinned;
                            if (shouldToggle) {
                              toggleHeaderTab(tabId);
                            }
                          }
                          close();
                        }}
                        data-testid={`matrix-group-add-${g.id}`}
                        title={`${groupCopy.label}: ${allHeaderTabsPinned ? t.appMatrix.unpinFromHeader : t.appMatrix.pinToHeader}`}
                        aria-label={`${groupCopy.label}: ${allHeaderTabsPinned ? t.appMatrix.unpinFromHeader : t.appMatrix.pinToHeader}`}
                        aria-pressed={allHeaderTabsPinned ? true : someHeaderTabsPinned ? "mixed" : false}
                        className={clsx(
                          "shrink-0 size-7 grid place-items-center border border-line shadow-soft transition-all active:translate-y-0.5",
                          allHeaderTabsPinned
                            ? "bg-[var(--cel-cyan, var(--accent-DEFAULT))] text-ink"
                            : "bg-[var(--cel-crimson, var(--err-DEFAULT))] text-ink"
                        )}
                      >
                        {allHeaderTabsPinned ? (
                          <Check size={13} />
                        ) : someHeaderTabsPinned ? (
                          <Minus size={13} />
                        ) : (
                          <Plus size={13} />
                        )}
                      </button>
                    </div>

                    {/* 标签 chips (近似功能合并为标签) */}
                    <div className="mt-3 flex flex-wrap gap-1">
                      {tabs.map((tab) => (
                        <Link
                          key={tab.id}
                          href={tab.href}
                          onNavigate={close}
                          data-testid={`matrix-group-tab-${g.id}-${tab.id}`}
                          className={clsx(
                            "text-[10px] font-mono px-1.5 py-0.5 border border-line focus-visible:outline focus-visible:outline-accent",
                            tab.id === g.defaultTab ? "bg-[var(--cel-cyan, var(--accent-DEFAULT))] text-ink font-bold" : "bg-bg-soft/40 text-ink-mute"
                          )}
                        >
                          {tab.label}
                        </Link>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          /* === Modules Grid (3 列 3渲2 战术卡片) === */
          <div className="flex-1 overflow-y-auto p-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredModules.length === 0 && (
              <p className="text-sm text-ink-mute" role="status">{t.appMatrix.noResults}</p>
            )}
            {filteredModules.map((m) => (
              <MatrixCard
                key={m.id}
                module={m}
                inSidebar={sidebarItemIds.includes(m.id)}
                inHeader={headerTabIds.includes(m.id)}
                onToggleSidebar={() => toggleSidebarItem(m.id)}
                onToggleHeader={() => toggleHeaderTab(m.id)}
                onOpen={close}
              />
            ))}
          </div>
        )}

        {/* === Footer === */}
        <div className="px-6 py-3.5 border-t border-line bg-bg-card flex items-center justify-between text-xs text-ink-mute font-mono">
          <span className="flex items-center gap-3">
            <span>
              {t.appMatrix.footerPinnedSidebar}{" "}
              <strong className="text-[var(--cel-cyan, var(--accent-DEFAULT))] font-bold">{sidebarItemIds.length}</strong>
            </span>
            <span className="text-ink font-black">|</span>
            <span>
              {t.appMatrix.footerPinnedHeader}{" "}
              <strong className="text-[var(--cel-gold, var(--warn-DEFAULT))] font-bold">{headerTabIds.length}</strong>
            </span>
          </span>
          <button
            type="button"
            onClick={close}
            className="px-5 py-1.5 border border-line bg-[var(--cel-crimson, var(--err-DEFAULT))] text-ink hover:brightness-110 shadow-soft transition-all text-xs font-black uppercase italic"
          >
            {t.appMatrix.done}
          </button>
        </div>
      </div>
    </div>
  );
}

// =====================================================================
// MatrixCard — 单张模块卡片 (3渲2 战术卡片风格)
// =====================================================================
interface MatrixCardProps {
  module: ModuleDefinition;
  inSidebar: boolean;
  inHeader: boolean;
  onToggleSidebar: () => void;
  onToggleHeader: () => void;
  onOpen: () => void;
}

function MatrixCard({
  module: m,
  inSidebar,
  inHeader,
  onToggleSidebar,
  onToggleHeader,
  onOpen,
}: MatrixCardProps) {
  const mod = useModuleTranslation(m);
  const { t } = useTranslation();
  const matrixCopy = t.appMatrix.modules[m.id];
  const Icon = m.icon;
  const cs = getCategoryStyles(m.category);
  // per WBS §23.32-A: worktree 由 Project Worktree Index 承载, sidebar 钉选按钮禁用
  const indexOwned = (WORKTREE_INDEX_OWNED_MODULES as readonly string[]).includes(m.id);
  return (
    <div
      data-testid={`matrix-card-${m.id}`}
      className="group relative border border-line bg-[var(--cel-surface-sub, var(--color-surface))] hover:bg-bg-card p-4 shadow-soft hover:translate-x-[-2px] hover:translate-y-[-2px] hover:shadow-soft transition-all flex flex-col justify-between"
    >
      <div>
        <div className="flex items-start justify-between gap-2 mb-2.5">
          <div className="flex items-center gap-3">
            {/* 战术 icon tile — 墨边黑框 + 3渲2 强调色 */}
            <div
              data-testid={`matrix-card-icon-tile-${m.id}`}
              className="size-10 grid place-items-center shrink-0 border border-line bg-bg-soft text-[var(--cel-cyan, var(--accent-DEFAULT))] shadow-soft transition-all group-hover:scale-105"
              aria-hidden="true"
            >
              <Icon size={20} strokeWidth={2.25} />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-black text-ink transition-colors group-hover:text-[var(--cel-cyan, var(--accent-DEFAULT))]">
                  {matrixCopy?.label ?? mod.label}
                </span>
                <span className="font-mono text-[9px] px-1.5 py-0.5 border border-line bg-bg-soft text-[var(--cel-gold, var(--warn-DEFAULT))] font-bold">
                  {m.code}
                </span>
              </div>
              <span className="text-[10px] font-mono inline-flex items-center gap-1 text-ink-mute">
                <span className="size-1.5 rotate-45 border border-line bg-[var(--cel-crimson, var(--err-DEFAULT))]" aria-hidden="true" />
                {mod.categoryLabel}
              </span>
            </div>
          </div>
        </div>

        <p className="text-xs text-ink-mute line-clamp-2 leading-relaxed mb-4 font-normal">
          {matrixCopy?.description ?? mod.description}
        </p>
      </div>

      <div className="border-t border-line/60 pt-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {/* 固定到应用快捷导航 */}
          <button
            type="button"
            onClick={onToggleSidebar}
            disabled={indexOwned}
            data-testid={`pin-sidebar-${m.id}`}
            className={clsx(
              "px-2.5 py-1 text-[10px] font-mono font-bold flex items-center gap-1 transition-all border border-line shadow-soft",
              indexOwned
                ? "bg-bg-soft/40 text-ink-mute cursor-not-allowed opacity-60"
                : inSidebar
                  ? "bg-[var(--cel-cyan, var(--accent-DEFAULT))] text-ink"
                  : "bg-bg-soft/60 text-ink-mute hover:text-ink hover:border-[var(--cel-cyan, var(--accent-DEFAULT))]"
            )}
            title={indexOwned ? t.appMatrix.indexOwnedHint : inSidebar ? t.appMatrix.unpinFromSidebar : t.appMatrix.pinToSidebar}
          >
            {inSidebar ? <Check size={11} className="stroke-[3]" /> : <Plus size={11} />}
            <span>{t.appMatrix.sidebarLabel}</span>
          </button>

          {/* 钉选到顶部 */}
          <button
            type="button"
            onClick={onToggleHeader}
            data-testid={`pin-header-${m.id}`}
            className={clsx(
              "px-2.5 py-1 text-[10px] font-mono font-bold flex items-center gap-1 transition-all border border-line shadow-soft",
              inHeader
                ? "bg-[var(--cel-gold, var(--warn-DEFAULT))] text-ink"
                : "bg-bg-soft/60 text-ink-mute hover:text-ink hover:border-[var(--cel-gold, var(--warn-DEFAULT))]"
            )}
            title={inHeader ? t.appMatrix.unpinFromHeader : t.appMatrix.pinToHeader}
          >
            {inHeader ? <Check size={11} className="stroke-[3]" /> : <Plus size={11} />}
            <span>{t.appMatrix.headerLabel}</span>
          </button>
        </div>

        {/* 直接跳转 */}
        <Link
          href={m.href}
          onNavigate={onOpen}
          className="p-1.5 text-ink-mute hover:text-ink border border-line bg-bg-soft/60 hover:bg-bg-soft transition-colors"
          title={t.appMatrix.openNow}
        >
          <ArrowRight size={14} />
        </Link>
      </div>
    </div>
  );
}
