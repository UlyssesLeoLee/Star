// 任务卡绑定区的组件测试 (SRS-INSTRUCTION-PROFILE-001 AC-IP-07 / AC-IP-08)。
// E2E-IP-06 需要真实任务卡; 网页访客模式下任务卡创建会被拒绝 (缺少租户与报告人上下文),
// 因此绑定、停用阻止、不回退与重新启用的界面语义由本组件测试覆盖 (见 SRS §8 的前置条件说明)。
import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useInstructionStore } from "@/lib/instructions/store";
import type { SystemPromptInput } from "@/lib/instructions/types";
import { TaskInstructionBindingSection } from "./TaskInstructionBindingSection";

function resetStore(): void {
  window.localStorage.clear();
  useInstructionStore.setState({
    systemPrompts: [],
    functionCallingProfiles: [],
    turnGuidanceProfiles: [],
    functionTools: [],
    bindings: {},
    persistenceError: null,
  });
}

function promptInput(overrides: Partial<SystemPromptInput> & { name: string }): SystemPromptInput {
  return { description: "", content: "正文", enabled: true, defaultForKinds: [], ...overrides };
}

function createPrompt(input: SystemPromptInput) {
  const result = useInstructionStore.getState().createSystemPrompt(input);
  if (!result.ok) throw new Error(`fixture: ${input.name}`);
  return result.value;
}

describe("任务卡绑定区 (AC-IP-07 / AC-IP-08)", () => {
  beforeEach(resetStore);

  it("指定的系统提示词生效: 保存后显示“指定”, 并包含在快照的任务层", async () => {
    const profile = createPrompt(promptInput({ name: "绑定提示词" }));
    render(<TaskInstructionBindingSection workItemId="wi-bind" kind="task" />);

    const select = await screen.findByTestId("task-binding-select-system-prompt");
    fireEvent.change(select, { target: { value: `profile:${profile.id}` } });
    fireEvent.click(screen.getByTestId("task-binding-save"));

    expect(screen.getByTestId("task-binding-notice")).toHaveTextContent("已保存绑定（版本 1）");
    expect(screen.getByTestId("task-binding-resolution-system-prompt")).toHaveTextContent("指定：绑定提示词");
    expect(screen.getByTestId("task-binding-layer-task_system_prompt")).toHaveTextContent("已包含");
    expect(screen.getByTestId("task-binding-execution")).toHaveTextContent("执行适配器未接入");
  });

  it("停用被绑定的配置时阻止且不回退到默认; 重新启用后恢复", async () => {
    const bound = createPrompt(promptInput({ name: "绑定提示词" }));
    createPrompt(promptInput({ name: "默认任务提示词", defaultForKinds: ["task"] }));
    render(<TaskInstructionBindingSection workItemId="wi-stop" kind="task" />);

    const select = await screen.findByTestId("task-binding-select-system-prompt");
    fireEvent.change(select, { target: { value: `profile:${bound.id}` } });
    fireEvent.click(screen.getByTestId("task-binding-save"));
    expect(screen.getByTestId("task-binding-notice")).toHaveTextContent("已保存绑定（版本 1）");

    act(() => {
      const result = useInstructionStore
        .getState()
        .updateSystemPrompt(bound.id, 1, promptInput({ name: "绑定提示词", enabled: false }));
      if (!result.ok) throw new Error("fixture: disable");
    });
    const resolution = screen.getByTestId("task-binding-resolution-system-prompt");
    expect(resolution).toHaveAttribute("data-status", "blocked");
    expect(resolution).not.toHaveTextContent("跟随默认");
    expect(screen.getByTestId("task-binding-section")).toHaveTextContent("指定的配置已停用");
    expect(screen.getByTestId("task-binding-validity")).toHaveTextContent("已阻止");

    act(() => {
      const result = useInstructionStore
        .getState()
        .updateSystemPrompt(bound.id, 2, promptInput({ name: "绑定提示词", enabled: true }));
      if (!result.ok) throw new Error("fixture: enable");
    });
    expect(screen.getByTestId("task-binding-resolution-system-prompt")).toHaveAttribute("data-status", "explicit");
    expect(screen.getByTestId("task-binding-validity")).toHaveTextContent("校验通过");
  });
});
