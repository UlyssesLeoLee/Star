/*
@cypher schema=1 source_sha256=387f2c25d1d36406e82c2538594b5bff6e594ca761d1d45dfe4a61ca245b610c
MERGE (self:File {path:"frontend/src/components/board/WorkItemDetailDrawer.test.tsx"})
MERGE (drawer:File {path:"frontend/src/components/board/WorkItemDetailDrawer.tsx"})
MERGE (suite:Symbol {id:"frontend/src/components/board/WorkItemDetailDrawer.test.tsx::task CLI entry",kind:"test_suite"})
MERGE (self)-[:DEFINES]->(suite)
MERGE (suite)-[:TESTS]->(drawer)
@endcypher
*/
// =====================================================================
// WorkItemDetailDrawer Test — kind 锁定 (per G-13 / DD §3.2.3)
//
// 覆盖:
//   - lockKind=true (prop): Kind 渲染为只读文本, 无下拉可切换
//   - lockKind 缺省: Kind 为可编辑下拉, prop defaultKind 生效
//   - mode 级 defaultKind / lockKind 兜底 (open.defaultKind / open.lockKind)
//   - prop 级 defaultKind 优先于 mode 级
// =====================================================================

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { WorkItemDetailDrawer, type WorkItemDetailDrawerProps } from "./WorkItemDetailDrawer";
import { I18nProvider } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import { useNavStore } from "@/lib/nav/navStore";
import { useChatStore } from "@/lib/chat/chatStore";
import { useInstructionStore } from "@/lib/instructions/store";
import { inheritAllBinding } from "@/lib/instructions/types";
import type { WorkItem } from "@/types/ids";

function renderDrawer(overrides: Partial<WorkItemDetailDrawerProps> = {}) {
  return render(
    <I18nProvider initialLanguage="zh-CN">
      <WorkItemDetailDrawer
        open={{ kind: "new", defaultStatus: "todo" }}
        onClose={() => undefined}
        projectId="prj-1"
        tenantId="tn-1"
        reporterId="usr-1"
        {...overrides}
      />
    </I18nProvider>,
  );
}

function renderRaw(ui: ReactNode) {
  return render(<I18nProvider initialLanguage="zh-CN">{ui}</I18nProvider>);
}

beforeEach(() => {
  useStore.setState({
    workItems: [],
    identities: [],
    agentSessions: [],
    worktrees: [],
    comments: [],
  });
  useNavStore.setState({ selectedProjectId: "prj-1", selectedLaneId: "lane-1", selectedWorktreeId: "wt /one" });
  useChatStore.setState({ topics: [], globalSessions: [] });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("WorkItemDetailDrawer kind 锁定 (G-13)", () => {
  it("lockKind=true: Kind 渲染为只读文本 (bug), 无下拉可切换", () => {
    renderDrawer({ defaultKind: "bug", lockKind: true });

    const locked = screen.getByTestId("work-item-drawer-kind-locked");
    expect(locked).toHaveTextContent("bug");
    expect(locked).toHaveAttribute("data-kind-locked", "true");
    // 不存在可编辑的 Kind 下拉
    expect(screen.queryByTestId("work-item-drawer-kind")).not.toBeInTheDocument();
    expect(document.querySelector('[data-testid="work-item-drawer-kind"]')).toBeNull();
  });

  it("lockKind 缺省: Kind 是可编辑下拉, prop defaultKind 生效", () => {
    renderDrawer({ defaultKind: "bug" });

    const select = screen.getByTestId("work-item-drawer-kind") as HTMLSelectElement;
    expect(select.tagName).toBe("SELECT");
    expect(select.value).toBe("bug");
    expect(screen.queryByTestId("work-item-drawer-kind-locked")).not.toBeInTheDocument();
  });

  it("mode 级 defaultKind 仍生效 (open.defaultKind 兜底)", () => {
    renderRaw(
      <WorkItemDetailDrawer
        open={{ kind: "new", defaultStatus: "todo", defaultKind: "spike" }}
        onClose={() => undefined}
        projectId="prj-1"
        tenantId="tn-1"
        reporterId="usr-1"
      />,
    );

    const select = screen.getByTestId("work-item-drawer-kind") as HTMLSelectElement;
    expect(select.value).toBe("spike");
  });

  it("prop defaultKind 优先于 mode 级 defaultKind", () => {
    renderRaw(
      <WorkItemDetailDrawer
        open={{ kind: "new", defaultStatus: "todo", defaultKind: "task" }}
        onClose={() => undefined}
        projectId="prj-1"
        tenantId="tn-1"
        reporterId="usr-1"
        defaultKind="bug"
      />,
    );

    const select = screen.getByTestId("work-item-drawer-kind") as HTMLSelectElement;
    expect(select.value).toBe("bug");
  });

  it("mode 级 lockKind=true 同样锁定 (无需 prop)", () => {
    renderRaw(
      <WorkItemDetailDrawer
        open={{ kind: "new", defaultStatus: "todo", defaultKind: "bug", lockKind: true }}
        onClose={() => undefined}
        projectId="prj-1"
        tenantId="tn-1"
        reporterId="usr-1"
      />,
    );

    expect(screen.getByTestId("work-item-drawer-kind-locked")).toHaveTextContent("bug");
    expect(screen.queryByTestId("work-item-drawer-kind")).not.toBeInTheDocument();
  });
});

describe("task CLI entry", () => {
  const task: WorkItem = {
    id: "task /one", tenant_id: "tenant-1", project_id: "prj-1", key: "P-1", title: "测试任务",
    description: "", kind: "task", status: "in_progress", priority: "p2", reporter_id: "usr-1",
    labels: [], created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z",
    worktree_id: "wt /one",
    branch_name: "task-branch",
  };

  it("uses an almost full-screen dialog and opens the bound task through its Worktree", () => {
    useStore.setState({ workItems: [task] });
    renderDrawer({ open: { kind: "view", workItemId: task.id } });
    const dialog = screen.getByRole("dialog", { name: "任务卡详情" });
    expect(dialog).toBeInTheDocument();
    const panelStyle = getComputedStyle(screen.getByTestId("work-item-drawer-panel"));
    expect(parseFloat(panelStyle.width)).toBeGreaterThan(window.innerWidth * 0.95);
    expect(parseFloat(panelStyle.height)).toBeGreaterThan(window.innerHeight * 0.95);
    expect(screen.getByTestId("work-item-drawer-panel").style.maxWidth).toBe("");
    expect(screen.queryByTestId("work-item-cli-panel")).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId("work-item-drawer-tab-cli"));
    expect(screen.getAllByTestId("work-item-cli-panel")).toHaveLength(1);
    expect(screen.getByTestId("work-item-cli-surface")).toHaveTextContent("服务端会校验");
    const href = screen.getByTestId("work-item-cli-open").getAttribute("href");
    const url = new URL(href!, "http://localhost");
    expect(url.pathname).toBe("/worktree/wt%20%2Fone/group");
    expect(url.searchParams.get("work_item_id")).toBe(task.id);
    expect(url.searchParams.get("scope")).toBe("WORKTREE");
    expect(url.searchParams.get("cli")).toBe("1");
  });

  it("删除任务卡时清除其指令绑定, 被引用的配置随即可以删除", () => {
    useStore.setState({ workItems: [task] });
    window.localStorage.clear();
    useInstructionStore.setState({ systemPrompts: [], bindings: {}, persistenceError: null });
    const created = useInstructionStore.getState().createSystemPrompt({
      name: "删除联动配置",
      description: "",
      content: "正文",
      enabled: true,
      defaultForKinds: [],
    });
    if (!created.ok) throw new Error("fixture: createSystemPrompt");
    const bound = useInstructionStore.getState().setTaskBinding(task.id, 0, {
      ...inheritAllBinding(),
      systemPrompt: { mode: "profile", profileId: created.value.id },
    });
    if (!bound.ok) throw new Error("fixture: setTaskBinding");
    expect(useInstructionStore.getState().removeSystemPrompt(created.value.id, 1).ok).toBe(false);

    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    renderDrawer({ open: { kind: "view", workItemId: task.id } });
    fireEvent.click(screen.getByTestId("work-item-drawer-delete"));
    confirm.mockRestore();

    expect(useInstructionStore.getState().bindings[task.id]).toBeUndefined();
    expect(useInstructionStore.getState().removeSystemPrompt(created.value.id, 1).ok).toBe(true);
  });

  it("does not offer a CLI session without a bound Worktree", () => {
    useStore.setState({ workItems: [{ ...task, worktree_id: undefined }] });
    renderDrawer({ open: { kind: "view", workItemId: task.id } });
    fireEvent.click(screen.getByTestId("work-item-drawer-tab-cli"));
    expect(screen.getByTestId("work-item-cli-open")).toBeDisabled();
    expect(screen.getByText("先为任务绑定 Worktree")).toBeInTheDocument();
  });

  it("blocks CLI when a different Worktree is focused", () => {
    useStore.setState({ workItems: [task] });
    useNavStore.setState({ selectedWorktreeId: "another-worktree" });
    renderDrawer({ open: { kind: "view", workItemId: task.id } });
    fireEvent.click(screen.getByTestId("work-item-drawer-tab-cli"));
    expect(screen.getByTestId("work-item-cli-open")).toBeDisabled();
    expect(screen.getByText(/任务不属于当前 Project 或 Worktree/)).toBeInTheDocument();
  });

  it("requires an explicit Lane and Worktree focus", () => {
    useStore.setState({ workItems: [task] });
    useNavStore.setState({ selectedLaneId: "", selectedWorktreeId: "" });
    renderDrawer({ open: { kind: "view", workItemId: task.id } });
    fireEvent.click(screen.getByTestId("work-item-drawer-tab-cli"));
    expect(screen.getByTestId("work-item-cli-open")).toBeDisabled();
    expect(screen.getByText("先在项目导航中选择 Lane 和 Worktree")).toBeInTheDocument();
  });

  it("keeps local notes from creating an unbound terminal pane", () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    useStore.setState({ workItems: [task] });
    renderDrawer({ open: { kind: "view", workItemId: task.id } });
    fireEvent.click(screen.getByTestId("work-item-drawer-tab-cli"));
    fireEvent.click(screen.getByText("本地记录与聊天（不会执行命令）"));
    fireEvent.change(screen.getByTestId("tcc-input"), { target: { value: "hermes" } });
    fireEvent.click(screen.getByTestId("tcc-send"));
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("binds Worktree chat to the task branch and refuses a mismatched Worktree focus", () => {
    useStore.setState({ workItems: [task] });
    useNavStore.setState({ selectedBranch: "another-branch" });
    renderDrawer({ open: { kind: "view", workItemId: task.id } });
    fireEvent.click(screen.getByTestId("work-item-drawer-tab-cli"));
    fireEvent.click(screen.getByText("本地记录与聊天（不会执行命令）"));
    fireEvent.change(screen.getByTestId("tcc-send-target"), { target: { value: "worktree" } });
    fireEvent.change(screen.getByTestId("tcc-input"), { target: { value: "on the task branch" } });
    fireEvent.click(screen.getByTestId("tcc-send"));

    expect(useChatStore.getState().topics[0]?.refId).toBe(`${task.id}@task-branch`);
    expect(useChatStore.getState().topics[0]?.messages.at(-1)?.text).toBe("on the task branch");

    useNavStore.setState({ selectedWorktreeId: "other-worktree" });
    fireEvent.change(screen.getByTestId("tcc-input"), { target: { value: "must not cross scopes" } });
    fireEvent.click(screen.getByTestId("tcc-send"));

    expect(useChatStore.getState().topics[0]?.messages.some((message) => message.text === "must not cross scopes")).toBe(false);
    expect(screen.getByTestId("work-item-task-chat-error")).toHaveTextContent("选择任务卡绑定的 Project 和 Worktree");
  });

  it("shows separate CLI, Agent GUI, and Shared Memory tabs", () => {
    useStore.setState({ workItems: [task] });
    renderDrawer({ open: { kind: "view", workItemId: task.id } });

    expect(screen.getByRole("tab", { name: "CLI" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Agent GUI" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "共享记忆" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Agent GUI" })).toHaveAttribute(
      "aria-controls",
      "work-item-drawer-panel-agent-gui",
    );
    for (const tabId of ["details", "cli", "agent-gui", "shared-memory", "comments", "history"]) {
      const tab = screen.getByTestId(`work-item-drawer-tab-${tabId}`);
      expect(document.getElementById(tab.getAttribute("aria-controls")!)).toBeInTheDocument();
    }
    expect(document.getElementById("work-item-drawer-panel-cli")).toHaveAttribute("hidden");

    fireEvent.click(screen.getByRole("tab", { name: "Agent GUI" }));
    expect(screen.getByRole("tab", { name: "Agent GUI" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByTestId("work-item-agent-gui-panel")).toBeInTheDocument();
    expect(screen.getByTestId("work-item-agent-gui-panel")).toHaveAttribute(
      "aria-labelledby",
      "work-item-drawer-tab-agent-gui",
    );
    expect(screen.queryByTestId("work-item-cli-panel")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "共享记忆" }));
    expect(screen.getByRole("tab", { name: "共享记忆" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByTestId("work-item-shared-memory-panel")).toBeInTheDocument();
    expect(screen.queryByTestId("work-item-agent-gui-panel")).not.toBeInTheDocument();
  });

  it("supports roving focus and arrow navigation across Task Card tabs", () => {
    useStore.setState({ workItems: [task] });
    renderDrawer({ open: { kind: "view", workItemId: task.id } });
    const detailsTab = screen.getByRole("tab", { name: "详情" });
    const cliTab = screen.getByRole("tab", { name: "CLI" });

    expect(detailsTab).toHaveAttribute("tabindex", "0");
    expect(cliTab).toHaveAttribute("tabindex", "-1");
    detailsTab.focus();
    fireEvent.keyDown(detailsTab, { key: "ArrowRight" });

    expect(cliTab).toHaveFocus();
    expect(cliTab).toHaveAttribute("aria-selected", "true");
    expect(cliTab).toHaveAttribute("tabindex", "0");
    expect(screen.getByTestId("work-item-cli-panel")).toHaveAttribute(
      "aria-labelledby",
      "work-item-drawer-tab-cli",
    );
  });

  it("keeps Agent GUI unavailable without a provider capability", () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    useStore.setState({ workItems: [task] });
    renderDrawer({ open: { kind: "view", workItemId: task.id } });
    fireEvent.click(screen.getByRole("tab", { name: "Agent GUI" }));

    expect(screen.getByTestId("work-item-agent-gui-panel")).toHaveTextContent("Provider adapter 尚未接通");
    expect(screen.getByTestId("work-item-agent-gui-open")).toBeDisabled();
    expect(screen.queryByRole("iframe")).not.toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("keeps Shared Memory fail-closed until Memory Owner authorizes the current scope", () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    useStore.setState({ workItems: [task] });
    renderDrawer({ open: { kind: "view", workItemId: task.id } });
    fireEvent.click(screen.getByRole("tab", { name: "共享记忆" }));

    const panel = screen.getByTestId("work-item-shared-memory-panel");
    expect(panel).toHaveTextContent("Memory Owner 当前未接通");
    expect(panel).toHaveTextContent("任务卡与 Canvas 是独立 scope");
    expect(panel).toHaveTextContent("不会自动读取 user-global 记忆");
    expect(screen.getByTestId("work-item-shared-memory-read")).toBeDisabled();
    expect(screen.getByTestId("work-item-shared-memory-write")).toBeDisabled();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("executes preset allowlisted native CLI only on explicit click and shows structured output or offline error", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: {
            tenant_id: "tenant-1",
            binary: "git",
            worktree_path: "D:/Star/.worktrees/n18-1",
            exit_code: 0,
            success: true,
            stdout: "M src/routes/runtime.rs\n",
            stderr: "",
            duration_ms: 14,
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    useStore.setState({
      workItems: [task],
      worktrees: [
        {
          id: "wt /one",
          tenant_id: "tenant-1",
          project_id: "prj-1",
          name: "wt-n18",
          branch: "lane/n18-1",
          base_branch: "dev",
          host_path: "D:/Star/.worktrees/n18-1",
          status: "active",
          lock_version: 1,
          last_event_at: "2026-01-01T00:00:00Z",
          created_at: "2026-01-01T00:00:00Z",
        },
      ],
    });
    renderDrawer({ open: { kind: "view", workItemId: task.id } });
    fireEvent.click(screen.getByTestId("work-item-drawer-tab-cli"));

    // Opening the CLI tab must NOT auto-execute any command
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByTestId("work-item-cli-quick-run")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("work-item-cli-preset-git-status"));

    await waitFor(() => {
      expect(screen.getByTestId("work-item-cli-exec-result")).toBeInTheDocument();
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/v1/runtime/cli/exec");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(init?.body as string)).toEqual({
      binary: "git",
      args: ["status", "--short"],
      worktree_path: "D:/Star/.worktrees/n18-1",
      tenant_id: "tenant-1",
    });
    expect(screen.getByTestId("work-item-cli-exec-status")).toHaveTextContent("exit_code: 0");
    expect(screen.getByTestId("work-item-cli-exec-stdout")).toHaveTextContent("M src/routes/runtime.rs");

    // Offline failure displays honest offline message
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    fireEvent.click(screen.getByTestId("work-item-cli-preset-cargo-version"));
    await waitFor(() => {
      expect(screen.getByTestId("work-item-cli-exec-error")).toBeInTheDocument();
    });
    expect(screen.getByTestId("work-item-cli-exec-error")).toHaveTextContent("本地运行时离线或未连接");
  });
});
