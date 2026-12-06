/*
@cypher schema=1 source_sha256=df8a82eb28ff7cd12577dd0f40f69035078df7bf58aeafac5ba9445c148eddb1
MERGE (self:File {path:"frontend/src/components/ipa-skills/WaterfallTaskCreateModal.test.tsx"})
MERGE (mainArea:Symbol {id:"frontend/src/components/ipa-skills/WaterfallTaskCreateModal.test.tsx::renders_in_app_main_and_uses_a_scrollable_workspace_frame",kind:"test"})
MERGE (fallback:Symbol {id:"frontend/src/components/ipa-skills/WaterfallTaskCreateModal.test.tsx::falls_back_to_viewport_without_app_main",kind:"test"})
MERGE (modal:Symbol {id:"frontend/src/components/ipa-skills/WaterfallTaskCreateModal.tsx::WaterfallTaskCreateModal",kind:"component"})
MERGE (self)-[:DEFINES]->(mainArea)
MERGE (self)-[:DEFINES]->(fallback)
MERGE (mainArea)-[:TESTS]->(modal)
MERGE (fallback)-[:TESTS]->(modal)
@endcypher
*/
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { I18nProvider } from "@/lib/i18n";
import type { IpaSkillEntry } from "@/lib/ipa-skills/catalog";
import type { WaterfallDirectoryStatus } from "@/lib/ipa-skills/waterfallPrompts";
import { WaterfallTaskCreateModal } from "./WaterfallTaskCreateModal";

const skill: IpaSkillEntry = {
  id: "skill-001",
  group: "planning",
  phase: "P1",
  phaseJa: "P1",
  phaseZh: "阶段一",
  index: 0,
  titleJa: "测试任务",
  type: "workflow",
  mode: "manual",
  purpose: "测试主区弹窗",
  inputs: [],
  outputs: [],
  hasHumanGate: false,
};

const directoryStatus: WaterfallDirectoryStatus = {
  kind: "ready",
  hasDirectory: true,
  directoryPath: "D:/Star/checkout",
  worktreeId: "worktree-001",
  worktreeName: "Example",
  branchName: "feature/example",
};

function renderModal() {
  return render(
    <I18nProvider initialLanguage="zh-CN">
      <WaterfallTaskCreateModal
        skill={skill}
        directoryStatus={directoryStatus}
        availableAis={[]}
        projectName="Test Project"
        onDirectoryOverride={vi.fn()}
        onCustomAiAdded={vi.fn()}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
      />
    </I18nProvider>,
  );
}

describe("WaterfallTaskCreateModal workspace bounds", () => {
  beforeEach(() => {
    document.querySelectorAll('[data-testid="app-main"]').forEach((host) => host.remove());
  });

  afterEach(() => {
    cleanup();
    document.querySelectorAll('[data-testid="app-main"]').forEach((host) => host.remove());
  });

  it("renders in app-main and uses a scrollable workspace frame", () => {
    const appMain = document.createElement("main");
    appMain.setAttribute("data-testid", "app-main");
    document.body.appendChild(appMain);

    renderModal();

    const modal = within(appMain).getByTestId("waterfall-create-task-modal");
    expect(modal).toHaveClass("absolute", "inset-0", "overflow-hidden");
    expect(modal).toHaveAttribute("aria-modal", "true");

    const frame = modal.firstElementChild;
    expect(frame).not.toBeNull();
    expect(frame).toHaveClass("h-full", "w-full", "max-w-none", "overflow-hidden");

    const form = modal.querySelector("form");
    expect(form).not.toBeNull();
    expect(form).toHaveClass("min-h-0", "flex-1", "overflow-y-auto");
  });

  it("falls back to viewport without app-main", () => {
    renderModal();

    const modal = screen.getByTestId("waterfall-create-task-modal");
    expect(modal.parentElement).toBe(document.body);
    expect(modal).toHaveClass("fixed", "inset-0");
  });
});
