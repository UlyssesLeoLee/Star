/*
@cypher schema=1 source_sha256=a5718ec9f8a28fe18210592c6d4255dbdeeddd79391ca60a6a50cde9339d30fd
MERGE (self:File {path:"frontend/src/components/worktree/WorktreePreviewUnavailable.tsx"})
MERGE (component:Symbol {id:"frontend/src/components/worktree/WorktreePreviewUnavailable.tsx::WorktreePreviewUnavailable",kind:"component"})
MERGE (copy:Variable {name:"PREVIEW_COPY",type:"variable",language:"typescript"})
MERGE (props:Type {id:"frontend/src/components/worktree/WorktreePreviewUnavailable.tsx::WorktreePreviewUnavailableProps",kind:"interface"})
MERGE (language:Type {id:"frontend/src/lib/i18n/config.ts::Language",kind:"type"})
MERGE (i18nFile:File {path:"frontend/src/lib/i18n/index.ts"})
MERGE (useTranslation:Symbol {id:"frontend/src/lib/i18n/useTranslation.ts::useTranslation",kind:"function"})
MERGE (self)-[:DEFINES]->(component)
MERGE (self)-[:DEFINES]->(copy)
MERGE (self)-[:DEFINES]->(props)
MERGE (self)-[:IMPORTS]->(i18nFile)
MERGE (component)-[:CALLS]->(useTranslation)
MERGE (component)-[:READS]->(copy)
MERGE (component)-[:USES_TYPE]->(props)
MERGE (component)-[:USES_TYPE]->(language)
@endcypher
*/
"use client";

import { AlertCircle } from "lucide-react";
import { useTranslation, type Language } from "@/lib/i18n";

const PREVIEW_COPY: Record<Language, {
  title: string;
  worktreeContext: (name: string, branch: string) => string;
  capabilityState: string;
  status: string;
}> = {
  "zh-CN": {
    title: "Worktree 文件预览",
    worktreeContext: (name, branch) => `当前 Worktree 记录：${name} · 分支 ${branch}`,
    capabilityState: "checkout 文件访问尚未接入；此页没有读取 checkout 文件内容。",
    status: "未接入",
  },
  en: {
    title: "Worktree file preview",
    worktreeContext: (name, branch) => `Worktree record: ${name} · branch ${branch}`,
    capabilityState: "Checkout file access is not connected; no checkout content was loaded.",
    status: "Not connected",
  },
  ja: {
    title: "Worktree ファイルプレビュー",
    worktreeContext: (name, branch) => `Worktree レコード: ${name} · ブランチ ${branch}`,
    capabilityState: "checkout ファイルアクセスは未接続です。このページでは checkout の内容を読み込んでいません。",
    status: "未接続",
  },
};

interface WorktreePreviewUnavailableProps {
  worktreeName: string;
  branch: string;
}

export function WorktreePreviewUnavailable({
  worktreeName,
  branch,
}: WorktreePreviewUnavailableProps) {
  const { language } = useTranslation();
  const copy = PREVIEW_COPY[language];

  return (
    <section
      className="mt-4 border-t border-line pt-3"
      data-testid="worktree-preview-unavailable"
      aria-labelledby="worktree-preview-unavailable-title"
    >
      <h3 id="worktree-preview-unavailable-title" className="mb-1 text-xs font-semibold text-ink">
        {copy.title}
      </h3>
      <p data-testid="worktree-preview-source" className="text-[10px] text-ink-mute">
        {copy.worktreeContext(worktreeName, branch)}
      </p>
      <p data-testid="worktree-preview-capability" className="mt-1 text-[10px] text-ink-mute">
        {copy.capabilityState}
      </p>
      <div
        className="flex items-center gap-2 rounded border border-warning/30 bg-warning/5 p-3 text-xs text-warning"
        role="status"
        aria-live="polite"
      >
        <AlertCircle size={14} aria-hidden="true" />
        <span>{copy.status}</span>
      </div>
    </section>
  );
}
