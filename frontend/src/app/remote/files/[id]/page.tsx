/*
@cypher schema=1 source_sha256=fd97965c4efcd60e7e5851637f68af936e5e90481e39d10bac2e8cdcdc2b2b19
MERGE (self:File {path:"frontend/src/app/remote/files/[id]/page.tsx"});
MERGE (page:Symbol {id:"frontend/src/app/remote/files/[id]/page.tsx::RemoteFilesPage",kind:"function"});
MERGE (fileBrowserFile:File {path:"frontend/src/components/remote/FileBrowser.tsx"});
MERGE (fileBrowser:Symbol {id:"frontend/src/components/remote/FileBrowser.tsx::FileBrowser",kind:"function"});
MERGE (self)-[:DEFINES]->(page);
MERGE (self)-[:IMPORTS]->(fileBrowserFile);
MERGE (page)-[:CALLS]->(fileBrowser);
@endcypher
*/
// Star Mobile Remote Files (per 2026-09-01 PHASE-MOBILE-PWA v0.2)
"use client";

import Link from "next/link";
import * as React from "react";
import { ArrowLeft } from "lucide-react";
import { useStore } from "@/lib/store";
import { useShallow } from "zustand/react/shallow";
import { FileBrowser } from "@/components/remote/FileBrowser";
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

  if (!runtime) {
    return (
      <div className="p-6 text-center text-ink-dim">
        <p className="text-sm">Runtime {id} not found</p>
        <Link href="/remote" className="text-accent text-xs mt-2 inline-block">
          ← 返回远程控制
        </Link>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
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
      </div>
      <div className="flex-1 min-h-0 overflow-hidden">
        <FileBrowser runtimeId={id} hostname={runtime.hostname} />
      </div>
    </div>
  );
}
