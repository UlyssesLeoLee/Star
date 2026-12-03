// Star Mobile Remote Files (per 2026-09-01 PHASE-MOBILE-PWA v0.2)
"use client";

import Link from "next/link";
import * as React from "react";
import { ArrowLeft, FolderOpen, FileCode2 } from "lucide-react";
import { useStore } from "@/lib/store";
import { useShallow } from "zustand/react/shallow";
import { FileBrowser } from "@/components/remote/FileBrowser";
import { IdeFileWorkspace } from "@/components/ide/IdeFileWorkspace";
import { useNemaStore } from "@/lib/nema/nemaStore";
import { AppShell } from "@/components/AppShell";
import { useTranslation } from "@/lib/i18n";

export default function RemoteFilesPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { t } = useTranslation();
  // Next 15+: params is a Promise; use() unwraps in client components.
  const { id } = React.use(params);
  const runtime = useStore(useShallow((s) => s.localRuntimes.find((r) => r.id === id)));
  const nemaTasks = useNemaStore((s) => s.nemaTasks);
  const [viewMode, setViewMode] = React.useState<"ide" | "browser">("ide");

  if (!runtime) {
    return (
      <AppShell fullBleed>
      <div className="p-6 text-center text-ink-dim">
        <p className="text-sm">Runtime {id} not found</p>
        <Link href="/remote" className="text-accent text-xs mt-2 inline-block">
          ← 返回远程控制
        </Link>
      </div>
      </AppShell>
    );
  }

  return (
    <AppShell fullBleed>
    <div className="h-[calc(100vh-76px)] flex flex-col">
      <div className="flex items-center justify-between gap-2 px-4 py-2 border-b border-line bg-bg-soft/60">
        <div className="flex items-center gap-2">
          <Link
            href="/remote"
            data-testid="remote-files-back"
            className="p-1 text-ink-dim hover:text-ink"
            aria-label={t.ariaLabels.canvasBack}
          >
            <ArrowLeft size={16} />
          </Link>
          <span className="text-sm font-semibold text-ink">文件打开 · {runtime.hostname}</span>
        </div>
        <div className="flex items-center gap-1 rounded-lg border border-line bg-bg-card p-0.5">
          <button
            type="button"
            data-testid="remote-files-mode-ide"
            onClick={() => setViewMode("ide")}
            className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-semibold transition-colors ${viewMode === "ide" ? "bg-accent text-white" : "text-ink-dim hover:text-ink"}`}
          >
            <FileCode2 size={12} /> IDE 1.0 工作区
          </button>
          <button
            type="button"
            data-testid="remote-files-mode-browser"
            onClick={() => setViewMode("browser")}
            className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-semibold transition-colors ${viewMode === "browser" ? "bg-accent text-white" : "text-ink-dim hover:text-ink"}`}
          >
            <FolderOpen size={12} /> 远程目录浏览
          </button>
        </div>
      </div>
      <div className="flex-1 min-h-0 overflow-hidden">
        {viewMode === "ide" ? (
          <IdeFileWorkspace files={nemaTasks} />
        ) : (
          <FileBrowser runtimeId={id} hostname={runtime.hostname} />
        )}
      </div>
    </div>
    </AppShell>
  );
}
