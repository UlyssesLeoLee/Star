/*
@cypher schema=1 source_sha256=1ff2f914184f940fe90aeadf00e9ecaba5d3b2f173ad63851a24fbc7f28d15f2
MERGE (self:File {path:"frontend/src/components/worktree/WorktreePreviewUnavailable.tsx"})
MERGE (component:Symbol {id:"frontend/src/components/worktree/WorktreePreviewUnavailable.tsx::WorktreePreviewUnavailable",kind:"component"})
MERGE (i18nFile:File {path:"frontend/src/lib/i18n/index.ts"})
MERGE (useTranslation:Symbol {id:"frontend/src/lib/i18n/useTranslation.ts::useTranslation",kind:"function"})
MERGE (self)-[:DEFINES]->(component)
MERGE (self)-[:IMPORTS]->(i18nFile)
MERGE (component)-[:CALLS]->(useTranslation)
@endcypher
*/
"use client";

import { AlertCircle } from "lucide-react";
import { useTranslation } from "@/lib/i18n";

export function WorktreePreviewUnavailable() {
  const { t } = useTranslation();

  return (
    <section
      className="mt-4 border-t border-line pt-3"
      data-testid="worktree-preview-unavailable"
    >
      <div
        className="flex items-center gap-2 rounded border border-warning/30 bg-warning/5 p-3 text-xs text-warning"
        role="status"
        aria-live="polite"
      >
        <AlertCircle size={14} aria-hidden="true" />
        <span>{t.chatScope.backendNotConnected}</span>
      </div>
    </section>
  );
}
