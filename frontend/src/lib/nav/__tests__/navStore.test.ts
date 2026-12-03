/*
@cypher schema=1 source_sha256=5da9ff6f6257203c74ee23fe51a39389d376734f6ea5b0cc5a03a249591a168c
MERGE (self:File {path:"frontend/src/lib/nav/__tests__/navStore.test.ts"})
MERGE (store:Symbol {id:"frontend/src/lib/nav/navStore.ts::useNavStore",kind:"hook"})
MERGE (suite:Symbol {id:"frontend/src/lib/nav/__tests__/navStore.test.ts::navStore customization",kind:"suite"})
MERGE (self)-[:DEFINES]->(suite)
MERGE (suite)-[:TESTS]->(store)
@endcypher
*/
import { describe, it, expect, beforeEach } from "vitest";
import { useNavStore, DEFAULT_SIDEBAR_ITEMS, DEFAULT_HEADER_TABS } from "../navStore";
import { ALL_MODULES, MODULE_MAP } from "../registry";

describe("navStore customization", () => {
  beforeEach(() => {
    useNavStore.getState().resetToDefault();
    useNavStore.getState().closeMatrix();
  });

  // per 2026-11-14 设计书对齐: 5 组全量承载, sidebar/pinned 默认空
  it("initializes with empty sidebar defaults (5 组全量承载) and header tabs", () => {
    const { sidebarItemIds, headerTabIds } = useNavStore.getState();
    expect(sidebarItemIds).toEqual(DEFAULT_SIDEBAR_ITEMS);
    expect(sidebarItemIds).toEqual([]);
    expect(headerTabIds).toEqual(DEFAULT_HEADER_TABS);
  });

  it("adds and removes items from sidebar dynamically", () => {
    const { addSidebarItem, removeSidebarItem } = useNavStore.getState();
    addSidebarItem("workflow");
    expect(useNavStore.getState().sidebarItemIds).toContain("workflow");

    removeSidebarItem("workflow");
    expect(useNavStore.getState().sidebarItemIds).not.toContain("workflow");
  });

  it("adds and removes tabs from header dynamically", () => {
    const { addHeaderTab, removeHeaderTab } = useNavStore.getState();
    addHeaderTab("agent-windows");
    expect(useNavStore.getState().headerTabIds).toContain("agent-windows");

    removeHeaderTab("agent-windows");
    expect(useNavStore.getState().headerTabIds).not.toContain("agent-windows");
  });

  it("toggles items in sidebar and header", () => {
    const { toggleSidebarItem, toggleHeaderTab } = useNavStore.getState();
    toggleSidebarItem("analytics");
    expect(useNavStore.getState().sidebarItemIds).toContain("analytics");
    toggleSidebarItem("analytics");
    expect(useNavStore.getState().sidebarItemIds).not.toContain("analytics");

    toggleHeaderTab("settings");
    expect(useNavStore.getState().headerTabIds).toContain("settings");
    toggleHeaderTab("settings");
    expect(useNavStore.getState().headerTabIds).not.toContain("settings");
  });

  it("opens and closes the App Matrix drawer", () => {
    expect(useNavStore.getState().isMatrixOpen).toBe(false);
    useNavStore.getState().openMatrix();
    expect(useNavStore.getState().isMatrixOpen).toBe(true);
    useNavStore.getState().closeMatrix();
    expect(useNavStore.getState().isMatrixOpen).toBe(false);
  });

  it("registry contains consolidated real modules and drops retired duplicates", () => {
    expect(ALL_MODULES.length).toBeGreaterThanOrEqual(25);
    expect(MODULE_MAP.has("inbox")).toBe(true);
    expect(MODULE_MAP.has("issues")).toBe(true);
    expect(MODULE_MAP.has("workflow")).toBe(true);
    expect(MODULE_MAP.has("scm")).toBe(false);
    expect(MODULE_MAP.has("permission")).toBe(false);
    expect(MODULE_MAP.has("tenant")).toBe(false);
  });
});

// =====================================================================
// Sidebar 折叠 / scope / selectedProjectId (per 2026-09-03 12:36 JST 拍板)
// =====================================================================
// 持久化 key: star-nav-store:v2 (bump 自 v1, 加 3 个字段)
// 初始默认值: fold=expanded / scope=main / selectedProjectId=""
// =====================================================================
describe("navStore sidebar fold/scope/selectedProjectId (v2)", () => {
  beforeEach(() => {
    // 重置: 手动设回 default, resetToDefault 不动 fold/scope/projectId
    useNavStore.setState({
      sidebarFold: "expanded",
      sidebarScope: "main",
      selectedProjectId: "",
    });
  });

  it("initializes fold=expanded, scope=main, selectedProjectId=empty", () => {
    const s = useNavStore.getState();
    expect(s.sidebarFold).toBe("expanded");
    expect(s.sidebarScope).toBe("main");
    expect(s.selectedProjectId).toBe("");
  });

  it("toggleSidebarFold: expanded ↔ collapsed", () => {
    const { toggleSidebarFold } = useNavStore.getState();
    expect(useNavStore.getState().sidebarFold).toBe("expanded");
    toggleSidebarFold();
    expect(useNavStore.getState().sidebarFold).toBe("collapsed");
    toggleSidebarFold();
    expect(useNavStore.getState().sidebarFold).toBe("expanded");
  });

  it("setSidebarFold: explicit state setting", () => {
    const { setSidebarFold } = useNavStore.getState();
    setSidebarFold("collapsed");
    expect(useNavStore.getState().sidebarFold).toBe("collapsed");
    setSidebarFold("expanded");
    expect(useNavStore.getState().sidebarFold).toBe("expanded");
  });

  it("setSidebarScope: main ↔ project", () => {
    const { setSidebarScope } = useNavStore.getState();
    setSidebarScope("project");
    expect(useNavStore.getState().sidebarScope).toBe("project");
    setSidebarScope("main");
    expect(useNavStore.getState().sidebarScope).toBe("main");
  });

  it("setSelectedProjectId: persists across reads", () => {
    const { setSelectedProjectId } = useNavStore.getState();
    setSelectedProjectId("proj-abc-123");
    expect(useNavStore.getState().selectedProjectId).toBe("proj-abc-123");
  });

  it("resetToDefault does NOT reset fold/scope/selectedProjectId (per 守门 #11 缺标比错标)", () => {
    const { setSidebarFold, setSidebarScope, setSelectedProjectId, resetToDefault } = useNavStore.getState();
    setSidebarFold("collapsed");
    setSidebarScope("project");
    setSelectedProjectId("proj-keep-me");
    // reset sidebar/pinned/header 走旧逻辑
    useNavStore.getState().toggleHeaderTab("analytics"); // 改 header 后再 reset
    resetToDefault();
    const s = useNavStore.getState();
    // header tab 已 reset
    expect(s.headerTabIds).toEqual(DEFAULT_HEADER_TABS);
    // 但 fold/scope/selectedProjectId 不动
    expect(s.sidebarFold).toBe("collapsed");
    expect(s.sidebarScope).toBe("project");
    expect(s.selectedProjectId).toBe("proj-keep-me");
  });

  it("persists fold/scope/selectedProjectId via localStorage star-nav-store:v2", () => {
      // jsdom 默认有 localStorage; 写入并模拟刷新 (重新读)
      const { setSidebarFold, setSidebarScope, setSelectedProjectId } = useNavStore.getState();
      setSidebarFold("collapsed");
      setSidebarScope("project");
      setSelectedProjectId("proj-persist-test");

      // 读 localStorage 验证
      const raw = window.localStorage.getItem("star-nav-store:v2");
      expect(raw).not.toBeNull();
      const parsed = JSON.parse(raw ?? "{}");
      expect(parsed.state.sidebarFold).toBe("collapsed");
      expect(parsed.state.sidebarScope).toBe("project");
      expect(parsed.state.selectedProjectId).toBe("proj-persist-test");
    });

    it("persists sidebarTab and taskStatusFilter via localStorage", () => {
      const { setSidebarTab, setTaskStatusFilter } = useNavStore.getState();
      setSidebarTab("aiUpdates");
      setTaskStatusFilter("review");

      const raw = window.localStorage.getItem("star-nav-store:v2");
      expect(raw).not.toBeNull();
      const parsed = JSON.parse(raw ?? "{}");
      expect(parsed.state.sidebarTab).toBe("aiUpdates");
      expect(parsed.state.taskStatusFilter).toBe("review");
    });

  it("preserves valid sidebar, pinned views, header tabs, order, and shortcut buttons from legacy <9 upgrades", async () => {
    const shortcut = {
      id: "sc-1",
      label: "Canvas Hub",
      icon: "Network",
      href: "/canvas",
      category: "custom" as const,
      createdAt: "2026-11-28T00:00:00Z",
    };
    window.localStorage.setItem(
      "star-nav-store:v2",
      JSON.stringify({
        state: {
          sidebarItemIds: ["projects", "inbox", "scm", "unknown-legacy-module", "projects"],
          pinnedViewIds: ["kanban", "worktree"],
          headerTabIds: ["projects", "workflow", "kanban"],
          sidebarFold: "collapsed",
          sidebarScope: "project",
          selectedProjectId: "proj-migration-test",
          shortcutButtons: [shortcut],
        },
        version: 0,
      })
    );

    await useNavStore.persist.rehydrate();

    const s = useNavStore.getState();
    expect(s.sidebarItemIds).toEqual(["projects", "inbox"]);
    expect(s.pinnedViewIds).toEqual(["kanban", "worktree"]);
    expect(s.headerTabIds).toEqual(["projects", "workflow", "kanban"]);
    expect(s.shortcutButtons).toEqual([shortcut]);
    expect(s.sidebarFold).toBe("collapsed");
    expect(s.sidebarScope).toBe("project");
    expect(s.selectedProjectId).toBe("proj-migration-test");
  });

  it("migrates v3 state while preserving NAV_GROUPS modules, custom pins, and header tabs", async () => {
    window.localStorage.setItem(
      "star-nav-store:v2",
      JSON.stringify({
        state: {
          sidebarItemIds: ["inbox", "projects", "worktree"],
          pinnedViewIds: ["worktree", "developer-console"],
          headerTabIds: ["projects", "inbox"],
          sidebarFold: "expanded",
          sidebarScope: "main",
          selectedProjectId: "",
        },
        version: 3,
      })
    );

    await useNavStore.persist.rehydrate();

    const s = useNavStore.getState();
    expect(s.sidebarItemIds).toEqual(["inbox", "projects", "worktree"]);
    expect(s.pinnedViewIds).toEqual(["worktree", "developer-console"]);
    expect(s.headerTabIds).toEqual(["projects", "inbox"]);
  });

  it("preserves customizations across v9 upgrade and repeat current-version reload", async () => {
    const shortcut = {
      id: "sc-reload",
      label: "Workflow Shortcut",
      icon: "Workflow",
      href: "/workflow",
      category: "custom" as const,
      createdAt: "2026-11-28T00:00:00Z",
    };
    window.localStorage.setItem(
      "star-nav-store:v2",
      JSON.stringify({
        state: {
          sidebarItemIds: ["team", "workflow"],
          pinnedViewIds: ["canvas", "analytics"],
          headerTabIds: ["workflow", "projects"],
          shortcutButtons: [shortcut],
        },
        version: 9,
      })
    );

    await useNavStore.persist.rehydrate();

    expect(useNavStore.getState().sidebarItemIds).toEqual(["team", "workflow"]);
    expect(useNavStore.getState().pinnedViewIds).toEqual(["canvas", "analytics"]);
    expect(useNavStore.getState().headerTabIds).toEqual(["workflow", "projects"]);
    expect(useNavStore.getState().shortcutButtons).toEqual([shortcut]);

    // Repeat reload at the current persisted version must also retain customizations
    const persisted = JSON.parse(window.localStorage.getItem("star-nav-store:v2") ?? "{}");
    expect(persisted.version).toBe(10);
    await useNavStore.persist.rehydrate();

    expect(useNavStore.getState().sidebarItemIds).toEqual(["team", "workflow"]);
    expect(useNavStore.getState().pinnedViewIds).toEqual(["canvas", "analytics"]);
    expect(useNavStore.getState().headerTabIds).toEqual(["workflow", "projects"]);
    expect(useNavStore.getState().shortcutButtons).toEqual([shortcut]);
  });

  it("falls back to default header tabs only when headerTabIds are missing or all invalid", async () => {
    window.localStorage.setItem(
      "star-nav-store:v2",
      JSON.stringify({
        state: {
          sidebarItemIds: ["removed-id"],
          pinnedViewIds: ["removed-pin"],
          headerTabIds: ["removed-tab"],
        },
        version: 8,
      })
    );

    await useNavStore.persist.rehydrate();

    expect(useNavStore.getState().sidebarItemIds).toEqual([]);
    expect(useNavStore.getState().pinnedViewIds).toEqual([]);
    expect(useNavStore.getState().headerTabIds).toEqual(DEFAULT_HEADER_TABS);
  });

  // per 2026-11-22: worktree 现可加入 sidebar/pinned（左侧导航树管理体系）
  it("allows adding worktree module to sidebar or pinned views", () => {
    useNavStore.getState().addSidebarItem("worktree");
    expect(useNavStore.getState().sidebarItemIds).toContain("worktree");
    useNavStore.getState().addPinnedView("worktree");
    expect(useNavStore.getState().pinnedViewIds).toContain("worktree");
    // 正常模块不受影响
    useNavStore.getState().addSidebarItem("workflow");
    expect(useNavStore.getState().sidebarItemIds).toContain("workflow");
  });
});
