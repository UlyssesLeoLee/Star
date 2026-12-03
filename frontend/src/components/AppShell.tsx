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

import { ReactNode, Suspense } from "react";
import { useTheme } from "next-themes";
import { X } from "lucide-react";
import { AppHeader } from "./AppHeader";
import { RightChatRail } from "./chat/RightChatRail";
import { PhysisBackdrop } from "./effects/PhysisBackdrop";
import { PhysisHud } from "./effects/PhysisHud";
import { usePhysisSpatialStore } from "@/lib/theme/physisSpatialStore";

export interface AppShellProps {
  children: ReactNode;
  fullBleed?: boolean;
  wide?: boolean;
}

export function AppShell({ children, fullBleed = false, wide = false }: AppShellProps) {
  const { resolvedTheme } = useTheme();
  const physisViewMode = usePhysisSpatialStore((s) => s.viewMode);
  const closeFeatureWindow = usePhysisSpatialStore((s) => s.closeFeatureWindow);
  const isPhysis = resolvedTheme === "physis";

  return (
    <div
      data-testid="app-shell"
      data-physis-mode={isPhysis ? physisViewMode : undefined}
      className="min-h-screen bg-bg bg-[var(--cel-bg)] text-ink text-[var(--cel-text-primary)] transition-colors duration-200 relative"
    >
      {/* Physis 3D 图论构造交互场景 + GOSKernel HUD (仅 physis 主题挂载) */}
      <PhysisBackdrop />
      <PhysisHud />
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
          data-testid="app-main"
          style={fullBleed ? { minHeight: "calc(100vh - 76px)" } : { minHeight: "calc(100vh - 76px)" }}
          className={
            fullBleed
              ? "overflow-x-auto overflow-y-hidden w-full relative"
              : wide
                ? "px-4 sm:px-6 lg:px-8 py-6 sm:py-8 overflow-y-auto w-full relative"
                : "px-4 sm:px-6 lg:px-8 py-6 sm:py-8 overflow-y-auto max-w-[1440px] mx-auto w-full relative"
          }
        >
          {isPhysis && physisViewMode !== "universe" && (
            <div className="mb-3 flex items-center justify-end">
              <button
                type="button"
                data-testid="physis-window-close"
                onClick={closeFeatureWindow}
                className="inline-flex items-center gap-1 rounded-lg border border-[#4ad0ff]/45 bg-[#0b1024]/80 px-2.5 py-1 font-mono text-[10px] font-bold text-[#4ad0ff] hover:bg-[#4ad0ff]/20"
              >
                <X size={11} />
                <span>关闭窗口 · 返回图谱</span>
              </button>
            </div>
          )}
          {children}
        </main>
      </div>
      {/* 全局右侧聊天栏: 与 AppHeader 同级 (per 2026-11-15 用户发令: 顶端在前不被遮蔽 —
          fixed z-40 > header z-30; 之前挂在 z-10 容器内被 header 盖住) */}
      <RightChatRail />
    </div>
  );
}
