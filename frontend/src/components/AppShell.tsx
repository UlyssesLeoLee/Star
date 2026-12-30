/*
@cypher schema=1 source_sha256=954ec19677c96ec7190ebb44799f968b1a977c36089c5cf42b09d67f3d46f7a1
MERGE (self:File {path:"frontend/src/components/AppShell.tsx"})
@endcypher
*/
// =====================================================================
// AppShell — 整体布局 (per 前端布局设计说明 §3 + §8.1)
// =====================================================================
// - 顶栏 64px sticky + 主区 calc(100vh - 64px)
// - 暗色背景 bg-bg (#0b0d10 per tailwind.config.ts)
// - 不接受 className — 统一强制样式
// - SubNav 由 U2 接管 (per spec 任务分工), 留 placeholder comment
// - fullBleed: 无限画布类页面 (/agent-view) 跳过 main 的 padding/max-width,
//   自己管理 h-[calc(100vh-4rem)] 布局 (per 2026-09-06 导航栏遮挡修复)
// - wide: 保留 padding + 正常滚动, 但去掉 max-w-[1440px] mx-auto 居中 —
//   宽屏下 mx-auto 会在 sidebar 右侧留出很大的左侧空白 (per 2026-09-07 反馈:
//   项目页面左边距过大, 应接近 agent-view 的贴边观感, 但仍需正常文档滚动/不能 overflow-hidden)
// =====================================================================
"use client";

import { ReactNode, Suspense, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { useTheme } from "next-themes";
import { Columns2, LayoutPanelTop, Maximize2, Minimize2, X } from "lucide-react";
import { AppHeader } from "./AppHeader";
import { RightChatRail } from "./chat/RightChatRail";
import { HotUpdateBanner } from "./HotUpdateBanner";
import { GlobalCommandPalette } from "./nav/GlobalCommandPalette";
import { usePhysisSpatialStore } from "@/lib/theme/physisSpatialStore";

// 仅在 physis 主题激活时按需加载 Three.js 3D 场景与 HUD，避免将 ~600KB+ three.js 打入所有页面首屏包
const PhysisBackdrop = dynamic(
  () => import("./effects/PhysisBackdrop").then((m) => m.PhysisBackdrop),
  { ssr: false },
);
const PhysisHud = dynamic(
  () => import("./effects/PhysisHud").then((m) => m.PhysisHud),
  { ssr: false },
);

export interface AppShellProps {
  children: ReactNode;
  fullBleed?: boolean;
  wide?: boolean;
}

export function AppShell({ children, fullBleed = false, wide = false }: AppShellProps) {
  const { resolvedTheme } = useTheme();
  const physisViewMode = usePhysisSpatialStore((s) => s.viewMode);
  const setPhysisViewMode = usePhysisSpatialStore((s) => s.setViewMode);
  const closeFeatureWindow = usePhysisSpatialStore((s) => s.closeFeatureWindow);
  const isPhysis = resolvedTheme === "physis";
  const [physisExpanded, setPhysisExpanded] = useState(false);

  useEffect(() => {
    if (!isPhysis || physisViewMode === "universe") {
      setPhysisExpanded(false);
    }
  }, [isPhysis, physisViewMode]);

  useEffect(() => {
    if (!isPhysis || physisViewMode === "universe") return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        closeFeatureWindow();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [closeFeatureWindow, isPhysis, physisViewMode]);

  return (
    <div
      data-testid="app-shell"
      data-physis-mode={isPhysis ? physisViewMode : undefined}
      data-physis-expanded={isPhysis && physisExpanded ? "true" : undefined}
      className="min-h-screen bg-bg bg-[var(--cel-bg)] text-ink text-[var(--cel-text-primary)] transition-colors duration-200 relative"
    >
      {/* Physis 3D 图论构造交互场景 + GOSKernel HUD (仅 physis 主题挂载) */}
      {isPhysis && <PhysisBackdrop />}
      {isPhysis && <PhysisHud />}
      {/* 3渲2 Ambient Screentone & Glow Backdrops */}
      <div className="physis-ambient-2d fixed inset-0 pointer-events-none z-0 overflow-hidden">
        <div className="absolute inset-0 bg-screentone opacity-15" />
        <div className="absolute -top-40 -left-40 w-96 h-96 bg-[var(--cel-crimson, var(--err-DEFAULT))] rounded-full blur-[160px] opacity-10" />
        <div className="absolute -bottom-40 -right-40 w-96 h-96 bg-[var(--cel-cyan, var(--accent-DEFAULT))] rounded-full blur-[160px] opacity-10" />
      </div>
      {/* per 2026-11-12: AppHeader 用 useSearchParams 判定 query-href 高亮,
          必须包 Suspense (Next 16 静态 prerender bailout 规则, 与 Sidebar 同) */}
      <div
        data-testid="app-header-nav-wrapper"
        onClick={(e) => {
          if (!isPhysis || physisViewMode === "universe") return;
          const target = e.target as HTMLElement | null;
          if (!target) return;
          // 仅点击导航栏空白位置或非功能路由按钮时关闭子窗口，避免拦截路由跳转或菜单弹出
          if (target.closest("a[href], [role='menu'], [role='dialog'], [data-testid='theme-switcher'], input, select, textarea")) {
            return;
          }
          closeFeatureWindow();
        }}
      >
        <Suspense fallback={null}>
          <AppHeader />
        </Suspense>
      </div>
      {/*
        SubNav slot — U2 接管, 会在路由为 /projects /agents /analytics 时
        自动渲染 180px sticky 左侧导航 (per §4). 当前 U1 不实现, 留 comment 占位.
      */}
      {/* 主区 + 全局右侧可折叠聊天栏 (per 2026-11-14: 所有界面通用;
          header 76px → 高度按 76px 对齐, 聊天栏顶端不被截断) */}
      <div
        data-testid="physis-workspace-frame"
        onClick={(e) => {
          if (isPhysis && physisViewMode !== "universe" && e.target === e.currentTarget) {
            closeFeatureWindow();
          }
        }}
        className="physis-workspace-frame relative z-10 flex"
        style={{ height: "calc(100vh - 76px)", paddingRight: "var(--chat-rail-w, 56px)" }}
      >
        <main
          id="app-main-content"
          tabIndex={-1}
          data-testid="app-main"
          style={isPhysis ? undefined : { minHeight: "calc(100vh - 76px)" }}
          className={
            fullBleed
              ? isPhysis
                ? "overflow-x-auto overflow-y-auto w-full relative"
                : "overflow-x-auto overflow-y-hidden w-full relative"
              : wide
                ? "px-4 sm:px-6 lg:px-8 py-6 sm:py-8 overflow-y-auto w-full relative"
                : "px-4 sm:px-6 lg:px-8 py-6 sm:py-8 overflow-y-auto max-w-[1440px] mx-auto w-full relative"
          }
        >
          {isPhysis && physisViewMode !== "universe" && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#4ad0ff]/25 bg-[#070b1a]/85 px-3 py-1.5 backdrop-blur-md">
              <div className="flex items-center gap-1.5 font-mono text-[10px] text-[#a4b0c0]">
                <span className="size-1.5 rounded-full bg-[#4ad0ff] shadow-[0_0_8px_#4ad0ff]" />
                <span className="font-bold tracking-wider text-[#eef2f8]">
                  {physisExpanded
                    ? "EXPANDED · 铺满工作区"
                    : physisViewMode === "split"
                      ? "SPLIT VIEW · 图谱分屏"
                      : "STAGE VIEW · 立体浮台"}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  data-testid="physis-window-expand"
                  onClick={() => setPhysisExpanded((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-[#0e142e]/85 px-2 py-1 font-mono text-[10px] text-[#a4b0c0] hover:border-[#4ad0ff]/50 hover:text-[#eef2f8] transition-colors"
                >
                  {physisExpanded ? <Minimize2 size={11} /> : <Maximize2 size={11} />}
                  <span>{physisExpanded ? "还原浮窗" : "铺满"}</span>
                </button>
                <button
                  type="button"
                  data-testid="physis-window-toggle-layout"
                  onClick={() => {
                    setPhysisExpanded(false);
                    setPhysisViewMode(physisViewMode === "stage" ? "split" : "stage");
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-[#0e142e]/85 px-2 py-1 font-mono text-[10px] text-[#a4b0c0] hover:border-[#4ad0ff]/50 hover:text-[#eef2f8] transition-colors"
                >
                  {physisViewMode === "stage" ? <Columns2 size={11} /> : <LayoutPanelTop size={11} />}
                  <span>{physisViewMode === "stage" ? "切至分屏" : "切至浮台"}</span>
                </button>
                <button
                  type="button"
                  data-testid="physis-window-close"
                  onClick={closeFeatureWindow}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#4ad0ff]/45 bg-[#0b1024]/85 px-2.5 py-1 font-mono text-[10px] font-bold text-[#4ad0ff] hover:bg-[#4ad0ff]/20 transition-colors"
                >
                  <X size={11} />
                  <span>关闭窗口 · 返回图谱</span>
                  <kbd className="ml-1 rounded bg-white/10 px-1 text-[9px] font-normal text-[#a4b0c0]">Esc</kbd>
                </button>
              </div>
            </div>
          )}
          {children}
        </main>
      </div>
      <HotUpdateBanner />
      <GlobalCommandPalette />
      {/* 全局右侧聊天栏: 与 AppHeader 同级 (per 2026-11-15 用户发令: 顶端在前不被遮蔽 —
          fixed z-40 > header z-30; 之前挂在 z-10 容器内被 header 盖住) */}
      <RightChatRail />
    </div>
  );
}
