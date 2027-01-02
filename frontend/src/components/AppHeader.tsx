/*
@cypher schema=1 source_sha256=4847499420b303aa3ec6aa8609f9317c08dbf544b348d2a2c0150bf9491f79d3
MERGE (self:File {path:"frontend/src/components/AppHeader.tsx"})
MERGE (guardedLink:Symbol {id:"frontend/src/components/navigation/GuardedLink.tsx::GuardedLink",kind:"component"})
MERGE (self)-[:IMPORTS]->(guardedLink)
@endcypher
*/
"use client";

import { GuardedLink as Link } from "@/components/navigation/GuardedLink";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { moduleHrefMatches } from "@/lib/nav/activeMatch";
import { clsx } from "clsx";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Bell,
  ChevronDown,
  Menu,
  Settings,
  Search,
  Plus,
  X,
} from "lucide-react";
import { useCommandBarStore } from "@/lib/commandBarStore";
import { useCollaborationCoordinator } from "@/lib/exclusion/collaborationCoordinator";
import { UserMenu } from "@/components/UserMenu";
import { GoogleTenantSwitcher } from "@/components/auth/GoogleTenantSwitcher";
import { ProjectSwitcher } from "@/components/nav/ProjectSwitcher";
import { ThemeSwitcher } from "@/components/theme/ThemeSwitcher";
import { useNavStore } from "@/lib/nav/navStore";
import { MODULE_MAP, getCategoryStyles, type ModuleDefinition } from "@/lib/nav/registry";
import { useTranslation, useModuleTranslation } from "@/lib/i18n";

// Worktree 标识符 (per ULYS-176 §3 用户反馈: 左上角 icon 下方显示当前启动的 worktree 编号)
// 数据源优先级: process.env.NEXT_PUBLIC_WORKTREE_ID (开发服务器注入)
//             → legacy issue identifier (备选)
//             → '' (用户多 worktree 并开时仍可读)
const WORKTREE_ID =
  process.env.NEXT_PUBLIC_WORKTREE_ID ||
  process.env.NEXT_PUBLIC_MULTICA_ISSUE_ID ||
  "";
const WORKTREE_BRANCH =
  process.env.NEXT_PUBLIC_WORKTREE_BRANCH ||
  process.env.NEXT_PUBLIC_GIT_BRANCH ||
  "";

export function AppHeader() {
  const router = useRouter();
  const pathname = usePathname() ?? "/";
  const searchParams = useSearchParams();
  const openCommandBar = useCommandBarStore((s) => s.open);
  const { t, tx } = useTranslation();
  const unreadConflictCount = useCollaborationCoordinator(
    (s) => s.conflicts.filter((c) => c.status === "unread").length,
  );
  const notifCount = 3 + unreadConflictCount;

  const headerTabIds = useNavStore((s) => s.headerTabIds);
  const removeHeaderTab = useNavStore((s) => s.removeHeaderTab);
  const openMatrix = useNavStore((s) => s.openMatrix);

  const navRef = useRef<HTMLElement>(null);
  const fullWidthRef = useRef<number>(0);
  const compactWidthRef = useRef<number>(0);
  const iconsWidthRef = useRef<number>(0);
  const [navDensity, setNavDensity] = useState<"full" | "compact" | "icons" | "collapsed">("full");
  const [collapseMenuOpen, setCollapseMenuOpen] = useState(false);
  const collapseWrapRef = useRef<HTMLDivElement>(null);

  // 解析当前顶部钉选的标签对象
  const activeHeaderTabs = headerTabIds
    .map((id) => MODULE_MAP.get(id))
    .filter((m): m is ModuleDefinition => Boolean(m));

  const activeTab = activeHeaderTabs.find((tab) =>
    moduleHrefMatches(tab.href, pathname, searchParams),
  );

  // 渐进式自适应导航: full (完整) -> compact (去短码) -> icons (仅图标缩短) -> collapsed (折叠为单个导航按钮)
  const evaluateNavFit = useCallback(() => {
    const nav = navRef.current;
    if (!nav) return;
    const available = nav.clientWidth;
    if (available <= 0) return; // JSDOM / headless pre-layout

    const required = nav.scrollWidth;
    setNavDensity((prev) => {
      if (prev === "full") {
        fullWidthRef.current = required;
        if (required > available + 2) {
          return "compact";
        }
        return prev;
      }
      if (prev === "compact") {
        compactWidthRef.current = required;
        if (required > available + 2) {
          return "icons";
        }
        if (fullWidthRef.current > 0 && available >= fullWidthRef.current + 24) {
          return "full";
        }
        return prev;
      }
      if (prev === "icons") {
        iconsWidthRef.current = required;
        if (required > available + 2) {
          return "collapsed";
        }
        if (compactWidthRef.current > 0 && available >= compactWidthRef.current + 24) {
          return "compact";
        }
        return prev;
      }
      // prev === "collapsed"
      if (iconsWidthRef.current > 0 && available >= iconsWidthRef.current + 24) {
        return "icons";
      }
      if (compactWidthRef.current > 0 && available >= compactWidthRef.current + 24) {
        return "compact";
      }
      if (fullWidthRef.current > 0 && available >= fullWidthRef.current + 24) {
        return "full";
      }
      return prev;
    });
  }, []);

  useEffect(() => {
    fullWidthRef.current = 0;
    compactWidthRef.current = 0;
    iconsWidthRef.current = 0;
    setNavDensity("full");
  }, [activeHeaderTabs.length]);

  useEffect(() => {
    const raf = window.requestAnimationFrame(evaluateNavFit);
    return () => window.cancelAnimationFrame(raf);
  }, [navDensity, activeHeaderTabs.length, evaluateNavFit]);

  useEffect(() => {
    const nav = navRef.current;
    if (!nav || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => evaluateNavFit());
    ro.observe(nav);
    if (nav.parentElement) ro.observe(nav.parentElement);
    return () => ro.disconnect();
  }, [evaluateNavFit]);

  useEffect(() => {
    if (!collapseMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (collapseWrapRef.current && !collapseWrapRef.current.contains(e.target as Node)) {
        setCollapseMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCollapseMenuOpen(false);
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [collapseMenuOpen]);

  return (
    <>
      <header
        data-testid="app-header"
        data-nav-density={navDensity}
        className="h-[76px] sticky top-0 z-30 border-b-2 border-[var(--cel-ink,var(--color-border))] bg-[var(--cel-surface-card,var(--color-surface-2))]/95 backdrop-blur-xl cel-shadow transition-all select-none text-[var(--cel-text-primary,var(--color-text))]"
        style={{ paddingRight: "var(--chat-rail-w, 56px)" }}
      >
        <div className="h-full px-3 sm:px-6 flex items-center gap-2 sm:gap-4 min-w-0">
          {/* === Left: Worktree ID sub-label (when active) === */}
          {WORKTREE_ID && (
            <div className="hidden md:flex items-center gap-2.5 shrink-0">
              <div
                data-testid="worktree-id-badge"
                className="flex items-center gap-1.5 pl-1 pr-2 h-6 text-[10px] font-mono font-bold border border-[var(--cel-ink,var(--color-border))] bg-[var(--cel-surface-stage,var(--color-surface))] text-[var(--cel-gold,var(--color-accent))] whitespace-nowrap"
                title={`Worktree: ${WORKTREE_ID}${WORKTREE_BRANCH ? ` @ ${WORKTREE_BRANCH}` : ""}`}
              >
                <span className="size-1.5 bg-[var(--cel-gold,var(--color-accent))] animate-pulse" aria-hidden="true" />
                <span className="text-[var(--cel-text-secondary,var(--color-text-dim))] font-black tracking-wider">WT</span>
                <span className="text-[var(--cel-text-primary,var(--color-text))] font-black">{WORKTREE_ID}</span>
                {WORKTREE_BRANCH && (
                  <>
                    <span className="text-[var(--cel-text-secondary,var(--color-text-dim))]">·</span>
                    <span className="text-[var(--cel-gold,var(--color-warning))] font-black tracking-tight">{WORKTREE_BRANCH}</span>
                  </>
                )}
              </div>
            </div>
          )}

          {/* === Middle: Primary Navigation Tabs (自适应: full -> compact 缩短 -> collapsed 折叠单按钮) === */}
          <nav
            ref={navRef}
            className="flex-1 min-w-0 flex items-center gap-1 sm:gap-1.5 py-1 flex-nowrap"
            data-testid="primary-tabs"
            aria-label={t.ariaLabels.primaryNav}
          >
            {navDensity === "collapsed" ? (
              <div ref={collapseWrapRef} className="relative">
                <button
                  type="button"
                  data-testid="header-nav-collapse-btn"
                  aria-expanded={collapseMenuOpen}
                  aria-haspopup="menu"
                  onClick={() => setCollapseMenuOpen((v) => !v)}
                  className="ui-3d-tab cel-btn-3d inline-flex items-center gap-1.5 h-9 px-2.5 rounded-lg border-2 border-[var(--cel-ink,var(--color-border))] bg-[var(--cel-surface-sub,var(--color-surface))] text-xs font-bold text-[var(--cel-text-primary,var(--color-text))] hover:text-[var(--cel-gold,var(--color-accent))] whitespace-nowrap"
                >
                  <Menu size={14} className="shrink-0" />
                  <span className="max-w-[96px] truncate">
                    {activeTab ? activeTab.label : "导航"}
                  </span>
                  <span className="rounded bg-black/20 px-1 py-0.5 font-mono text-[10px] opacity-80">
                    {activeHeaderTabs.length}
                  </span>
                  <ChevronDown
                    size={12}
                    className={clsx("transition-transform", collapseMenuOpen && "rotate-180")}
                  />
                </button>

                {collapseMenuOpen && (
                  <div
                    role="menu"
                    data-testid="header-nav-collapse-menu"
                    className="absolute left-0 top-11 z-50 w-60 rounded-xl border-2 border-[var(--cel-ink,var(--color-border))] bg-[var(--cel-surface-card,var(--color-surface-2))] p-1.5 shadow-2xl backdrop-blur-xl space-y-1"
                  >
                    {activeHeaderTabs.map((tab) => (
                      <CollapsedHeaderNavItem
                        key={tab.id}
                        module={tab}
                        active={moduleHrefMatches(tab.href, pathname, searchParams)}
                        onNavigate={() => setCollapseMenuOpen(false)}
                        onRemove={() => removeHeaderTab(tab.id)}
                      />
                    ))}
                    <div className="my-1 border-t border-[var(--cel-ink,var(--color-border))]/30" />
                    <button
                      type="button"
                      data-testid="header-add-tab"
                      onClick={() => {
                        setCollapseMenuOpen(false);
                        openMatrix();
                      }}
                      className="w-full cursor-pointer flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold text-[var(--cel-text-primary,var(--color-text))] transition-all hover:bg-[var(--cel-surface-sub,var(--color-surface))] active:scale-[0.98]"
                    >
                      <Plus size={14} />
                      <span>{t.appHeader.addMoreTabs}</span>
                    </button>
                    <Link
                      href="/settings"
                      data-testid="settings-gear"
                      onClick={() => setCollapseMenuOpen(false)}
                      className={clsx(
                        "w-full cursor-pointer flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold transition-all hover:bg-[var(--cel-surface-sub,var(--color-surface))] active:scale-[0.98]",
                        pathname.startsWith("/settings")
                          ? "text-[var(--cel-gold,var(--color-accent))]"
                          : "text-[var(--cel-text-primary,var(--color-text))]",
                      )}
                    >
                      <Settings size={14} />
                      <span>{t.ariaLabels.settings}</span>
                    </Link>
                  </div>
                )}
              </div>
            ) : (
              <>
                {activeHeaderTabs.map((tab) => (
                  <HeaderTab
                    key={tab.id}
                    module={tab}
                    active={moduleHrefMatches(tab.href, pathname, searchParams)}
                    density={navDensity === "icons" ? "icons" : navDensity === "compact" ? "compact" : "full"}
                    onRemove={() => removeHeaderTab(tab.id)}
                  />
                ))}

                {/* + 添加顶栏标签 */}
                <button
                  type="button"
                  onClick={openMatrix}
                  data-testid="header-add-tab"
                  title={t.appHeader.addMoreTabs}
                  className="btn-primary cel-btn-3d !min-h-0 h-9 w-9 !p-0 grid place-items-center shrink-0"
                >
                  <Plus size={14} />
                </button>

                <Link
                  href="/settings"
                  data-testid="settings-gear"
                  aria-label={t.ariaLabels.settings}
                  className={clsx(
                    "cel-btn-3d ml-1 h-9 w-9 grid place-items-center text-[var(--cel-text-secondary,var(--color-text-dim))] hover:text-[var(--cel-gold,var(--color-accent))] border-2 border-[var(--cel-ink,var(--color-border))] bg-[var(--cel-surface-sub,var(--color-surface))] hover:bg-[var(--cel-surface-card,var(--color-surface-2))] transition-all shrink-0",
                    pathname.startsWith("/settings") && "text-[var(--cel-gold,var(--color-accent))] border-[var(--cel-gold,var(--color-accent))]"
                  )}
                >
                  <Settings size={15} />
                </Link>
              </>
            )}
          </nav>

          {/* === Right: Project Switcher, Tenant Switcher, Theme Toggle, ⌘K, bell, status, avatar === */}
          <div className="ml-auto flex items-center gap-1.5 sm:gap-2 shrink-0 [perspective:800px]">
            <ProjectSwitcher />
            <GoogleTenantSwitcher />
            <ThemeSwitcher />

            <button
              type="button"
              onClick={openCommandBar}
              data-testid="command-bar-trigger"
              aria-label={t.ariaLabels.openCommandBar}
              className="cel-btn-3d flex items-center gap-1.5 h-9 px-2.5 border-2 border-[var(--cel-ink,var(--color-border))] bg-[var(--cel-surface-sub,var(--color-surface))] hover:bg-[var(--cel-surface-card,var(--color-surface-2))] text-[var(--cel-text-primary,var(--color-text))] transition-all text-xs shrink-0 whitespace-nowrap"
            >
              <Search size={13} className="text-[var(--cel-gold,var(--color-accent))] shrink-0" />
              <kbd className="hidden sm:inline-flex items-center justify-center text-[10px] font-mono px-1.5 border border-[var(--cel-ink,var(--color-border))] bg-[var(--cel-surface-stage,var(--color-surface))] text-[var(--cel-gold,var(--color-accent))] font-black shadow-[0_2px_0_0_var(--cel-ink)]">⌘K</kbd>
            </button>

            <button
              type="button"
              data-testid="notifications-bell"
              onClick={() => router.push("/inbox")}
              aria-label={tx(t.appHeader.notifications, { count: notifCount })}
              title={tx(t.appHeader.notifications, { count: notifCount })}
              className="cel-btn-3d relative size-9 grid place-items-center text-[var(--cel-text-primary,var(--color-text))] hover:text-[var(--cel-gold,var(--color-accent))] border-2 border-[var(--cel-ink,var(--color-border))] bg-[var(--cel-surface-sub,var(--color-surface))] hover:bg-[var(--cel-surface-card,var(--color-surface-2))] transition-all shrink-0"
            >
              <Bell size={15} />
              {notifCount > 0 && (
                <span
                  data-testid="notifications-badge"
                  className="absolute -top-1.5 -right-1.5 min-w-[18px] h-4.5 border border-[var(--cel-ink,var(--color-border))] bg-[var(--cel-crimson,var(--color-danger))] text-[var(--color-on-primary,#ffffff)] text-[10px] grid place-items-center px-1 font-mono font-black shadow-sm"
                >
                  {notifCount}
                </span>
              )}
            </button>

            {/* Realtime status — dot only, no text label */}
            <div
              data-testid="realtime-status"
              style={{ transformStyle: "preserve-3d" }}
              className="size-9 grid place-items-center border-2 border-[var(--cel-ink,var(--color-border))] bg-[var(--cel-surface-stage,var(--color-surface))] shadow-[0_3px_0_0_var(--cel-ink)] shrink-0"
              aria-label={t.appHeader.realtimeOnline}
              title={t.appHeader.realtimeOnline}
            >
              <span className="size-2.5 bg-ok rounded-full border border-[var(--cel-ink,var(--color-border))] shadow-[0_0_8px_currentColor]" aria-hidden="true" />
            </div>

            <UserMenu />
          </div>
        </div>
      </header>

      {/* App Matrix Modal / Drawer */}
    </>
  );
}

// =====================================================================
// HeaderTab — 顶栏单个 tab (per 2026-08-31 i18n 补缺口)
// =====================================================================
// 子组件, 在内合法调用 useModuleTranslation 拿翻译后 label
// data-testid 仍用 registry 原 label 生成, 保持既有测试稳定
// =====================================================================
interface HeaderTabProps {
  module: ModuleDefinition;
  active: boolean;
  density?: "full" | "compact" | "icons";
  onRemove: () => void;
}

function CollapsedHeaderNavItem({
  module: tab,
  active,
  onNavigate,
  onRemove,
}: {
  module: ModuleDefinition;
  active: boolean;
  onNavigate: () => void;
  onRemove: () => void;
}) {
  const mod = useModuleTranslation(tab);
  const { t, tx } = useTranslation();
  const cs = getCategoryStyles(tab.category);
  const Icon = tab.icon;
  return (
    <div className="flex items-center gap-1">
      <Link
        href={tab.href}
        role="menuitem"
        data-testid={`tab-${tab.id}`}
        data-active={active ? "true" : "false"}
        onClick={onNavigate}
        className={clsx(
          "flex-1 cursor-pointer flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold transition-all active:scale-[0.98]",
          active
            ? clsx(cs.bg, cs.text, "font-bold")
            : "text-[var(--cel-text-primary,var(--color-text))] hover:bg-[var(--cel-surface-sub,var(--color-surface))]",
        )}
      >
        <Icon size={14} className="shrink-0" />
        <span className="truncate">{mod.label}</span>
        <span className="ml-auto font-mono text-[10px] opacity-65">{tab.code}</span>
      </Link>
      <button
        type="button"
        onClick={onRemove}
        title={tx(t.appHeader.removeFromHeader, { label: mod.label })}
        className="rounded p-1 text-ink-mute hover:bg-err/20 hover:text-err"
      >
        <X size={12} />
      </button>
    </div>
  );
}

function HeaderTab({ module: tab, active, density = "full", onRemove }: HeaderTabProps) {
  const compact = density === "compact";
  const iconOnly = density === "icons";
  const mod = useModuleTranslation(tab);
  const { t, tx } = useTranslation();
  // 顶栏 active 用域色 + icon tile (per 2026-09-02 18:16 + 18:23 JST 推)
  // 之前 active 全用 accent 青色, 跟 module 业务域脱钩, 且只用 01/02 短码
  // 现在: Inbox=cyan, Issues/Projects/Analytics=blue, Agents=emerald, Settings=amber
  //      配 lucide icon (来自 ModuleDefinition.icon), 跟 Sidebar icon tile 风格统一
  const cs = getCategoryStyles(tab.category);
  const Icon = tab.icon;
  // 用 registry 静态 id 生成 testid (per 2026-09-05 19:13 JST: label 改 Sprint 后 testid 仍稳定, 不会随 i18n 漂移)
  const testIdSlug = tab.id;
  return (
    <div className="relative group flex items-center shrink-0">
      <Link
        href={tab.href}
        data-testid={`tab-${testIdSlug}`}
        data-active={active ? "true" : "false"}
        aria-current={active ? "page" : undefined}
        title={iconOnly ? mod.label : undefined}
        style={{
          transformStyle: "preserve-3d",
          transform: active ? "translateY(-1px) translateZ(0px)" : "translateZ(0px)",
        }}
        className={clsx(
          "ui-3d-tab relative h-10 inline-flex items-center border-b-2 transition-all duration-200 shrink-0 whitespace-nowrap",
          iconOnly
            ? "px-2 justify-center"
            : compact
              ? "px-2 gap-1.5 text-xs font-semibold"
              : "px-3 gap-2 text-sm font-semibold",
          active
            ? // 域色 active: text 域色 + border 域色 + glow
              clsx(cs.text, cs.borderActive, "font-bold", cs.glow)
            : "text-ink-dim border-transparent hover:text-ink hover:border-line/60"
        )}
      >
        {/* 域分色 icon tile — 6x6 徽章块 + line icon */}
        <div
          data-testid={`tab-icon-tile-${tab.id}`}
          aria-hidden="true"
          style={{ transform: active ? "translateZ(2px)" : "translateZ(1px)" }}
          className={clsx(
            "rounded-lg grid place-items-center shrink-0 border transition-all duration-200",
            compact || iconOnly ? "size-5" : "size-6",
            active
              ? // active: 域色 bg + 域色 border + 域色 text + glow + 3D extrusion
                clsx(cs.bg, cs.border, cs.text, cs.glow, "shadow-[0_3px_0_0_var(--cel-ink)]")
              : // inactive: 透明 + 灰 text, hover 域色微染
                "border-transparent text-ink-mute group-hover:text-ink-dim"
          )}
        >
          <Icon size={compact || iconOnly ? 12 : 14} strokeWidth={2.25} />
        </div>
        {!iconOnly && <span>{mod.label}</span>}
        {density === "full" && (
          <span
            aria-hidden="true"
            className="ml-0.5 border border-current/25 bg-black/20 px-1 py-0.5 font-mono text-[9px] font-black leading-none opacity-75"
          >
            {tab.code}
          </span>
        )}
      </Link>

      {/* 顶栏 Tab 删除按钮 */}
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onRemove();
        }}
        title={tx(t.appHeader.removeFromHeader, { label: mod.label })}
        data-testid={`remove-header-tab-${tab.id}`}
        className="p-0.5 ml-[-6px] mr-1 rounded hover:bg-err/20 hover:text-err text-ink-mute opacity-0 group-hover:opacity-100 transition-all duration-150 z-10"
      >
        <X size={12} />
      </button>
    </div>
  );
}
