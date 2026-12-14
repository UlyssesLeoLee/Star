/*
@cypher schema=1 source_sha256=df3e1edb3ecb813b68c2b60905702f5e7f5c7bf40139524e4d9ac13b68923b7b
MERGE (self:File {path:"frontend/src/components/ipa-skills/IpaSkillWorkflowBoard.test.tsx"})
MERGE (allSkills:Symbol {id:"frontend/src/components/ipa-skills/IpaSkillWorkflowBoard.test.tsx::renders_all_catalog_skill_slots",kind:"test"})
MERGE (phases:Symbol {id:"frontend/src/components/ipa-skills/IpaSkillWorkflowBoard.test.tsx::renders_phase_columns_with_counts",kind:"test"})
MERGE (createTask:Symbol {id:"frontend/src/components/ipa-skills/IpaSkillWorkflowBoard.test.tsx::skill_creates_task_card_linked",kind:"test"})
MERGE (self)-[:DEFINES]->(allSkills)
MERGE (self)-[:DEFINES]->(phases)
MERGE (self)-[:DEFINES]->(createTask)
@endcypher
*/
import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { IpaSkillWorkflowBoard } from "./IpaSkillWorkflowBoard";
import { IPA_SKILL_CATALOG, IPA_PHASE_COLUMNS } from "@/lib/ipa-skills/catalog";
import { useStore } from "@/lib/store";
import { I18nProvider } from "@/lib/i18n";

const PROPS = {
  projectId: "00000000-0000-0000-0000-000000000001",
  tenantId: "00000000-0000-0000-0000-000000000001",
  reporterId: "usr-001",
  onOpenTaskCard: () => {},
};

// per WBS §23.32-D: IpaSkillWorkflowBoard 已接 useTranslation → 测试须包 I18nProvider
function renderWithI18n(ui: React.ReactNode) {
  return render(<I18nProvider initialLanguage="zh-CN">{ui}</I18nProvider>);
}

describe("IpaSkillWorkflowBoard — 项目界面 IPA 技能工作流拆分", () => {
  beforeEach(() => {
    useStore.setState((s) => ({
      workItems: s.workItems.filter((w) => !(w.ipa_skill_ids?.length)),
    }));
  });

  it("渲染 16 个 WBS 工作流列", () => {
    renderWithI18n(<IpaSkillWorkflowBoard {...PROPS} />);
    expect(screen.getByTestId("ipa-phase-board")).toBeInTheDocument();
    for (const col of IPA_PHASE_COLUMNS) {
      expect(screen.getByTestId(`ipa-phase-column-${col.phase}`)).toBeInTheDocument();
    }
  });

  it("每个技能都有专属栏位 (catalog 全量 237)", () => {
    renderWithI18n(<IpaSkillWorkflowBoard {...PROPS} />);
    let total = 0;
    for (const skill of IPA_SKILL_CATALOG) {
      const slot = screen.queryByTestId(`ipa-skill-slot-${skill.id}`);
      if (slot) total += 1;
    }
    expect(total).toBe(IPA_SKILL_CATALOG.length);
  });

  it("技能可作为任务卡使用: 自动填充标准提示词, 创建 WorkItem 并绑定技能 (同一套内容模型)", async () => {
    const first = IPA_SKILL_CATALOG[0];
    let openedId = "";
    renderWithI18n(
      <IpaSkillWorkflowBoard
        {...PROPS}
        selectedDirectoryPath="D:/Star/wt-demo"
        selectedBranch="feat/waterfall"
        onOpenTaskCard={(id) => (openedId = id)}
      />,
    );
    fireEvent.click(screen.getByTestId(`ipa-skill-slot-toggle-${first.id}`));
    fireEvent.click(screen.getByTestId(`ipa-skill-create-task-${first.id}`));

    expect(screen.getByTestId("waterfall-create-task-modal")).toBeInTheDocument();
    const promptInput = screen.getByTestId("waterfall-standard-prompt-input") as HTMLTextAreaElement;
    expect(promptInput.value).toContain(first.id);
    expect(promptInput.value).toContain(first.titleJa);
    expect(promptInput.value).toContain("D:/Star/wt-demo");

    fireEvent.click(screen.getByTestId("waterfall-create-task-submit"));

    await vi.waitFor(() => {
      expect(openedId).toBeTruthy();
    });
    const created = useStore.getState().workItems.find((w) => w.id === openedId);
    expect(created?.ipa_skill_ids).toContain(first.id);
    expect(created?.title).toBe(first.titleJa);
    expect(created?.description).toContain(first.id);
    expect(screen.getByTestId(`ipa-skill-subtask-count-${first.id}`)).toBeInTheDocument();
  });

  it("未选择目录时显示设置提示, 并阻止在无目录时直接发起 AI 执行", () => {
    const first = IPA_SKILL_CATALOG[0];
    renderWithI18n(<IpaSkillWorkflowBoard {...PROPS} selectedWorktreeId="" />);

    const boardWarning = screen.getByTestId("waterfall-directory-warning");
    expect(boardWarning).toHaveTextContent("未选择工作目录，请先设置");
    expect(screen.getByTestId("waterfall-set-directory-link")).toHaveAttribute("href", "/worktree");

    fireEvent.click(screen.getByTestId(`ipa-skill-slot-toggle-${first.id}`));
    fireEvent.click(screen.getByTestId(`ipa-skill-create-task-${first.id}`));

    expect(screen.getByTestId("waterfall-modal-directory-warning")).toBeInTheDocument();
    expect(screen.getByTestId("waterfall-modal-set-directory-link")).toHaveAttribute("href", "/worktree");

    // 勾选交由 AI 处理但未填目录时应阻止提交并给出提示
    const toggle = screen.getByTestId("waterfall-process-with-ai-toggle") as HTMLInputElement;
    if (!toggle.checked) fireEvent.click(toggle);
    expect(screen.getByTestId("waterfall-ai-blocked-notice")).toBeInTheDocument();
    expect(screen.getByTestId("waterfall-create-task-submit")).toBeDisabled();

    // 填写目录路径后恢复可执行状态
    fireEvent.change(screen.getByTestId("waterfall-modal-directory-input"), {
      target: { value: "D:/Star/local-checkout" },
    });
    expect(screen.getByTestId("waterfall-create-task-submit")).not.toBeDisabled();
  });

  it("允许用户填写自定义 AI 信息并关联至任务卡与标准提示词", async () => {
    const skill = IPA_SKILL_CATALOG[1];
    let openedId = "";
    renderWithI18n(
      <IpaSkillWorkflowBoard
        {...PROPS}
        selectedDirectoryPath="D:/Star/worktrees/req"
        selectedBranch="feat/custom-ai"
        onOpenTaskCard={(id) => (openedId = id)}
      />,
    );

    fireEvent.click(screen.getByTestId(`ipa-skill-slot-toggle-${skill.id}`));
    fireEvent.click(screen.getByTestId(`ipa-skill-create-task-${skill.id}`));

    fireEvent.click(screen.getByTestId("waterfall-ai-mode-custom"));
    fireEvent.change(screen.getByTestId("waterfall-custom-ai-name"), {
      target: { value: "需求结构化助手" },
    });
    fireEvent.change(screen.getByTestId("waterfall-custom-ai-provider"), {
      target: { value: "anthropic" },
    });
    fireEvent.change(screen.getByTestId("waterfall-custom-ai-model"), {
      target: { value: "claude-sonnet-4-20250514" },
    });
    fireEvent.change(screen.getByTestId("waterfall-custom-ai-envvar"), {
      target: { value: "ANTHROPIC_API_KEY" },
    });

    fireEvent.click(screen.getByTestId("waterfall-create-task-submit"));

    await vi.waitFor(() => {
      expect(openedId).toBeTruthy();
    });
    const created = useStore.getState().workItems.find((w) => w.id === openedId);
    expect(created?.description).toContain("需求结构化助手 (anthropic / claude-sonnet-4-20250514)");
    expect(created?.description).toContain("D:/Star/worktrees/req");
    expect(created?.labels).toContain("waterfall");
  });

  it("关联技能的任务卡出现在该技能的子任务列表", () => {
    const skill = IPA_SKILL_CATALOG[0];
    useStore.getState().addWorkItem({
      tenant_id: PROPS.tenantId,
      project_id: PROPS.projectId,
      title: "LinkedTask",
      kind: "task",
      status: "todo",
      priority: "p2",
      reporter_id: "usr-001",
      ipa_skill_ids: [skill.id],
    });
    renderWithI18n(<IpaSkillWorkflowBoard {...PROPS} />);
    fireEvent.click(screen.getByTestId(`ipa-skill-slot-toggle-${skill.id}`));
    const subtasks = screen.getByTestId(`ipa-skill-subtasks-${skill.id}`);
    expect(subtasks.textContent).toContain("LinkedTask");
  });

  // per WBS §23.32-D: 三语切换下瀑布式流程板块文案走字典
  it("switches Waterfall Flow board labels with the language dictionary (zh/en/ja)", () => {
    const { unmount } = renderWithI18n(<IpaSkillWorkflowBoard {...PROPS} />);
    expect(screen.getByTestId("waterfall-board-title")).toHaveTextContent("瀑布式流程");
    expect(screen.getByText(`流程步骤 ${IPA_SKILL_CATALOG.length}`)).toBeInTheDocument();
    unmount();

    const { unmount: unmountEn } = render(
      <I18nProvider initialLanguage="en">
        <IpaSkillWorkflowBoard {...PROPS} />
      </I18nProvider>,
    );
    expect(screen.getByTestId("waterfall-board-title")).toHaveTextContent("Waterfall Flow");
    expect(screen.getByText(/steps total/)).toBeInTheDocument();
    unmountEn();

    render(
      <I18nProvider initialLanguage="ja">
        <IpaSkillWorkflowBoard {...PROPS} />
      </I18nProvider>,
    );
    expect(screen.getByTestId("waterfall-board-title")).toHaveTextContent("ウォーターフォールフロー");
    expect(screen.getByText(/全工程/)).toBeInTheDocument();
  });

  it("supports filtering by linked cards and cross-cutting PX columns", () => {
    const linkedSkill = IPA_SKILL_CATALOG[0];
    const unlinkedSkill = IPA_SKILL_CATALOG[1];
    useStore.getState().addWorkItem({
      tenant_id: "ten-001",
      project_id: "prj-001",
      title: "FilteredLinkedTask",
      kind: "task",
      status: "todo",
      priority: "p2",
      reporter_id: "usr-001",
      ipa_skill_ids: [linkedSkill.id],
    });

    renderWithI18n(<IpaSkillWorkflowBoard {...PROPS} />);
    expect(screen.getByTestId("ipa-phase-column-PX-MG")).toBeInTheDocument();
    expect(screen.getByTestId(`ipa-skill-slot-${unlinkedSkill.id}`)).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("ipa-filter-show-cross"));
    expect(screen.queryByTestId("ipa-phase-column-PX-MG")).toBeNull();

    fireEvent.click(screen.getByTestId("ipa-filter-only-cards"));
    expect(screen.getByTestId(`ipa-skill-slot-${linkedSkill.id}`)).toBeInTheDocument();
    expect(screen.queryByTestId(`ipa-skill-slot-${unlinkedSkill.id}`)).toBeNull();
  });
});
