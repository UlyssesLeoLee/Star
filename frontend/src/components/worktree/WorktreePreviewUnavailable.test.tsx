/*
@cypher schema=1 source_sha256=e3d55dd4742c661aa9e6e859f82bd16e6745cec09ed0f757547e94b2447d0862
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
    {
      language: "zh-CN",
      title: "Worktree 文件预览",
      source: "当前 Worktree 记录：story · 分支 feature/story",
      capability: "checkout 文件访问尚未接入；此页没有读取 checkout 文件内容。",
      label: "未接入",
    },
    {
      language: "en",
      title: "Worktree file preview",
      source: "Worktree record: story · branch feature/story",
      capability: "Checkout file access is not connected; no checkout content was loaded.",
      label: "Not connected",
    },
    {
      language: "ja",
      title: "Worktree ファイルプレビュー",
      source: "Worktree レコード: story · ブランチ feature/story",
      capability: "checkout ファイルアクセスは未接続です。このページでは checkout の内容を読み込んでいません。",
      label: "未接続",
    },
  ] as const)("renders localized Worktree source and capability state for $language", ({ language, title, source, capability, label }) => {
    const { container } = render(
      <I18nProvider initialLanguage={language}>
        <WorktreePreviewUnavailable worktreeName="story" branch="feature/story" />
      </I18nProvider>,
    );

    expect(screen.getByRole("heading", { name: title })).toBeInTheDocument();
    expect(screen.getByTestId("worktree-preview-source")).toHaveTextContent(source);
    expect(screen.getByTestId("worktree-preview-capability")).toHaveTextContent(capability);
    expect(screen.getByRole("status").textContent).toBe(label);
    expect(container.textContent).not.toContain("src/lib/store.ts");
    expect(container.textContent).not.toContain("Monaco editor stub preview");
    expect(container.textContent).not.toContain("export interface Worktree");
    expect(container.querySelector('[data-testid="monaco-preview"]')).toBeNull();
  });
});
