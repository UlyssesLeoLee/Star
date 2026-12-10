// 指令配置存储的加固测试 (SRS-INSTRUCTION-PROFILE-001 FR-IP-040 / FR-IP-022 / NFR-IP-05):
// - 删除任务卡时清除其绑定, 避免孤儿绑定永久阻止所选配置被删除 (界面无法解除)。
// - 读取本地数据时校验形状, 数据被外部改坏时回退, 而不是把错误结构交给界面。
import { beforeEach, describe, expect, it } from "vitest";
import { useInstructionStore } from "./store";
import { inheritAllBinding } from "./types";
import type { SystemPromptInput } from "./types";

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

const PROMPT: SystemPromptInput = {
  name: "加固测试提示词",
  description: "",
  content: "正文",
  enabled: true,
  defaultForKinds: [],
};

describe("删除任务卡时清除其绑定 (forgetTaskBinding)", () => {
  beforeEach(resetStore);

  it("清除绑定后, 原先被引用的配置可以删除", () => {
    const created = useInstructionStore.getState().createSystemPrompt(PROMPT);
    if (!created.ok) throw new Error("fixture: createSystemPrompt");
    const profileId = created.value.id;
    const bound = useInstructionStore.getState().setTaskBinding("wi-deleted", 0, {
      ...inheritAllBinding(),
      systemPrompt: { mode: "profile", profileId },
    });
    expect(bound.ok).toBe(true);
    expect(useInstructionStore.getState().removeSystemPrompt(profileId, 1).ok).toBe(false);

    useInstructionStore.getState().forgetTaskBinding("wi-deleted");

    expect(useInstructionStore.getState().bindings["wi-deleted"]).toBeUndefined();
    expect(useInstructionStore.getState().removeSystemPrompt(profileId, 1).ok).toBe(true);
  });

  it("只清除指定任务卡的绑定; 其他任务卡的绑定保留; 不存在的任务卡无副作用", () => {
    const store = useInstructionStore.getState();
    store.setTaskBinding("wi-a", 0, inheritAllBinding());
    store.setTaskBinding("wi-b", 0, inheritAllBinding());
    const before = useInstructionStore.getState().bindings;

    store.forgetTaskBinding("wi-missing");
    expect(useInstructionStore.getState().bindings).toBe(before);

    store.forgetTaskBinding("wi-a");
    expect(Object.keys(useInstructionStore.getState().bindings)).toEqual(["wi-b"]);
  });
});

describe("读取本地数据时的形状校验 (persist merge)", () => {
  beforeEach(resetStore);

  it("数组字段被改成非数组, 或列表项缺少必要字段时回退或过滤, 不把错误结构交给界面", () => {
    const merge = useInstructionStore.persist.getOptions().merge;
    if (!merge) throw new Error("fixture: persist merge");
    const current = useInstructionStore.getState();
    const merged = merge(
      {
        systemPrompts: "被改坏的数据",
        functionCallingProfiles: [{ id: "fc_partial" }],
        turnGuidanceProfiles: [],
        functionTools: null,
        bindings: [],
      },
      current,
    ) as typeof current;

    expect(merged.systemPrompts).toEqual(current.systemPrompts);
    expect(merged.functionCallingProfiles).toEqual([]);
    expect(merged.functionTools).toEqual(current.functionTools);
    expect(merged.bindings).toEqual(current.bindings);
    expect(typeof merged.createSystemPrompt).toBe("function");
  });

  it("结构完整的项原样保留", () => {
    const merge = useInstructionStore.persist.getOptions().merge;
    if (!merge) throw new Error("fixture: persist merge");
    const current = useInstructionStore.getState();
    const profile = {
      id: "sp_ok",
      name: "完整配置",
      description: "",
      enabled: true,
      defaultForKinds: [],
      content: "正文",
      revision: 1,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    };
    const merged = merge({ systemPrompts: [profile] }, current) as typeof current;
    expect(merged.systemPrompts).toEqual([profile]);
  });
});
