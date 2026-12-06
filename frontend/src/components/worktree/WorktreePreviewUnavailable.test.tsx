/*
@cypher schema=1 source_sha256=880a2bdf8b6ae4fb139da8fc80c48168f64d9456f3c1d10b79468b6f248e64f5
MERGE (self:File {path:"frontend/src/components/worktree/WorktreePreviewUnavailable.test.tsx"})
MERGE (suite:Symbol {id:"frontend/src/components/worktree/WorktreePreviewUnavailable.test.tsx::WorktreePreviewUnavailable",kind:"suite"})
MERGE (component:Symbol {id:"frontend/src/components/worktree/WorktreePreviewUnavailable.tsx::WorktreePreviewUnavailable",kind:"component"})
MERGE (provider:File {path:"frontend/src/lib/i18n/index.ts"})
MERGE (self)-[:DEFINES]->(suite)
MERGE (self)-[:IMPORTS]->(provider)
MERGE (self)-[:TESTS]->(component)
@endcypher
*/
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { I18nProvider } from "@/lib/i18n";
import { WorktreePreviewUnavailable } from "./WorktreePreviewUnavailable";

afterEach(cleanup);

describe("WorktreePreviewUnavailable", () => {
  it.each([
    { language: "zh-CN", label: "未接入" },
    { language: "en", label: "Not connected" },
    { language: "ja", label: "未接続" },
  ] as const)("renders a localized unavailable state for $language", ({ language, label }) => {
    const { container } = render(
      <I18nProvider initialLanguage={language}>
        <WorktreePreviewUnavailable />
      </I18nProvider>,
    );

    expect(screen.getByRole("status").textContent).toBe(label);
    expect(container.textContent).not.toContain("src/lib/store.ts");
    expect(container.textContent).not.toContain("Monaco editor stub preview");
    expect(container.textContent).not.toContain("export interface Worktree");
    expect(container.querySelector('[data-testid="monaco-preview"]')).toBeNull();
  });
});
