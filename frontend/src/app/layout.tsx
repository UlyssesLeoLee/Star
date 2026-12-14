/*
@cypher schema=1 source_sha256=342af65790924a6488dfa89eea673ffa8fed0e830473ee730356fb4ee8d7dcdf
MERGE (self:File {path:"frontend/src/app/layout.tsx"})
MERGE (appMatrix:Symbol {id:"frontend/src/components/nav/AppMatrixDrawer.tsx::AppMatrixDrawer",kind:"component"})
MERGE (self)-[:IMPORTS]->(appMatrix)
@endcypher
*/
import { Suspense } from "react";
import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Sidebar } from "@/components/Sidebar";
import { AppMatrixDrawer } from "@/components/nav/AppMatrixDrawer";
import { Providers } from "./providers";
import { I18nProvider } from "@/lib/i18n";
import { Toaster } from "react-hot-toast";
import { CommandBar } from "@/components/CommandBar"; // per DRIFT-α-020 (2026-08-31 12:07 JST 试水)
import { MobileHeader } from "@/components/MobileHeader";
import { MobileBottomNav } from "@/components/MobileBottomNav";
import { PwaBoot } from "@/components/PwaBoot";
import { PwaUpdateToast } from "@/components/PwaUpdateToast";
import { PwaInstallPrompt } from "@/components/PwaInstallPrompt";
import { OnboardingGuard } from "@/components/OnboardingGuard";
import { AuthGate } from "@/components/auth/AuthGate";

// ── 3 套字体策略 (per 9/5 14:41 JST 用户拍板 q2-fonts_opt1) ──
//
// 选 system 字体栈而非远程字体加载, 原因 (per 9/5 14:48 JST 实测):
//   - build-time fonts.gstatic.com ECONNRESET (Noto Serif JP 87 子集全失败)
//   - next/font fallback 不抛错但产出空字体, 实际"灵魂"被掏空
//   - system 字体栈含常见系统中文与日文字体, 中日文足够"日漫感"
//   - 0 网络外联, 守门 #1 v1 + 守门 #5 一并满足
//
// 真正的"日漫灵魂" 80% 来自 Hero 渐变 + 3D 漂浮核心 + 切角玻璃 + 排版密度,
// 字体只补最后 20% 调性 — 跨平台 system 字体栈已经够, 后续如需自托管 woff2,
// 单独起 v0.2 PR 不混本次提交.
const fontClassName = "font-sans-jp";

export const metadata: Metadata = {
  title: "Star — Vibe Coding Work Management",
  description:
    "Star Platform — Control Plane for 25-module Vibe Coding Work Management SaaS",
  // Icon 全部来自根目录 icon.png (per 2026-08-29 19:01 JST 拍板), Next.js 14 自动从 src/app/icon.png 生成 favicon
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "32x32 16x16", type: "image/x-icon" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: "/apple-touch-icon.png",
  },
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Star",
  },
  formatDetection: { telephone: false },
};

// themeColor 必须在 viewport export (per Next.js 14+ 要求, 否则触发 /offline build 告警)
export const viewport: Viewport = {
  themeColor: "#0b0d10",
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    // suppressHydrationWarning: next-themes 在 client 注入 .dark class, SSR 不一致是预期.
    // 另: I18nProvider 会在 mount 后同步 <html lang="...">, 故此处先用默认 zh-CN 避免 hydration mismatch
    // 字体策略: system 字体栈, 不挂 next/font variable, 走 globals.css 的 --font-anime / --font-mono / --font-serif-jp fallback 链
    <html lang="zh-CN" suppressHydrationWarning className={fontClassName}>
      <body className="min-h-screen bg-[color:var(--color-surface)] text-[color:var(--color-text)] antialiased transition-colors">
        <I18nProvider>
          <Providers>
            <AuthGate
              publicFallback={
                <div className="min-h-screen">{children}</div>
              }
            >
              <div className="flex min-h-screen">
                <Suspense fallback={<aside className="hidden md:flex shrink-0 w-64 border-r-2 border-black bg-bg-soft/95" />}>
                  <Sidebar />
                </Suspense>
                <div
                  className="flex-1 flex flex-col min-w-0 md:pb-0 relative"
                  style={{
                    // <768px: viewport 高度 - MobileHeader - Bottom Nav, 自带滚动
                    height: "100dvh",
                    overflowY: "auto",
                    paddingBottom: "calc(4rem + env(safe-area-inset-bottom))",
                  }}
                >
                  {/* <768px: MobileHeader 顶栏 (per 2026-09-01 PHASE-MOBILE-PWA)
                      ≥768px: AppHeader 顶栏由各 page 内部 AppShell 提供,
                      此处 RootLayout 不重复 mount,避免双顶栏 */}
                  <MobileHeader />
                  {children}
                </div>
              </div>
              {/* <768px 底部 5 域快捷导航 (per 2026-09-01 PHASE-MOBILE-PWA)
                  fixed bottom-0 + z-[9999] 保证不被 inbox 列表等内 stacking 拦截,
                  main 区域 height: 100dvh + overflowY auto 让 list 自身滚动 */}
              <MobileBottomNav />
              <AppMatrixDrawer />
              {/* PWA Service Worker 注册 (production only) */}
              <PwaBoot />
              {/* PWA 更新提示 toast (监听 star:pwa-updated) */}
              <PwaUpdateToast />
              {/* PWA install prompt (beforeinstallprompt + iOS 引导) */}
              <PwaInstallPrompt />
              {/* \u9996\u6b21\u542f\u52a8 onboarding \u5f15\u5bfc (per ADR-0042, 2026-09-02 08:01 JST 4 \u62cd\u677f) */}
              <OnboardingGuard />
              {/* CommandBar: ⌘K 全局命令面板消费组件 (per DRIFT-α-020 修复) */}
              <CommandBar />
            </AuthGate>
            <Toaster
              position="top-right"
              toastOptions={{
                duration: 4000,
                style: {
                  background: "var(--color-surface-2)",
                  color: "var(--color-text)",
                  border: "1px solid var(--color-border)",
                  fontSize: "13px",
                },
                success: { iconTheme: { primary: "#10b981", secondary: "#fff" } },
                error: { iconTheme: { primary: "#ff3366", secondary: "#fff" } },
              }}
            />
          </Providers>
        </I18nProvider>
      </body>
    </html>
  );
}

