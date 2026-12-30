import { describe, it, expect } from "vitest";
import { VIEW_TABS, parseViewTab } from "./kanbanViews";
import { zhCN } from "@/lib/i18n/zh-CN";
import { en } from "@/lib/i18n/en";
import { ja } from "@/lib/i18n/ja";

describe("kanbanViews — Waterfall Flow naming & i18n view routing", () => {
  it("uses 'waterfall' view key instead of legacy 'IPA 流程图'", () => {
    expect(VIEW_TABS).toContain("waterfall");
    expect(VIEW_TABS).not.toContain("IPA 流程图");
  });

  it("localizes all view tabs including Waterfall Flow across zh-CN / en / ja", () => {
    expect(zhCN.kanban.views.waterfall).toBe("瀑布式流程");
    expect(en.kanban.views.waterfall).toBe("Waterfall Flow");
    expect(ja.kanban.views.waterfall).toBe("ウォーターフォールフロー");
    for (const tab of VIEW_TABS) {
      expect(zhCN.kanban.views[tab].length).toBeGreaterThan(0);
      expect(en.kanban.views[tab].length).toBeGreaterThan(0);
      expect(ja.kanban.views[tab].length).toBeGreaterThan(0);
    }
  });

  it("places swimlane immediately next to burndown and resolves aliases", () => {
    const burndownIdx = VIEW_TABS.indexOf("burndown");
    const swimlaneIdx = VIEW_TABS.indexOf("swimlane");
    expect(burndownIdx).toBeGreaterThanOrEqual(0);
    expect(swimlaneIdx).toBe(burndownIdx + 1);
    expect(parseViewTab("swimlane")).toBe("swimlane");
    expect(parseViewTab("泳道")).toBe("swimlane");
    expect(parseViewTab("lane")).toBe("swimlane");
    expect(zhCN.kanban.views.swimlane).toBe("泳道");
    expect(en.kanban.views.swimlane).toBe("Swimlane");
    expect(ja.kanban.views.swimlane).toBe("スイムレーン");
  });

  it("resolves canonical, localized, and legacy query aliases safely", () => {
    expect(parseViewTab("waterfall")).toBe("waterfall");
    expect(parseViewTab("瀑布式流程")).toBe("waterfall");
    expect(parseViewTab("Waterfall Flow")).toBe("waterfall");
    expect(parseViewTab("ウォーターフォールフロー")).toBe("waterfall");
    expect(parseViewTab("IPA 流程图")).toBe("waterfall");
    expect(parseViewTab("ipa")).toBe("waterfall");
    expect(parseViewTab("按文件开卡")).toBe("files");
    expect(parseViewTab("unknown")).toBeNull();
    expect(parseViewTab(null)).toBeNull();
  });
});
