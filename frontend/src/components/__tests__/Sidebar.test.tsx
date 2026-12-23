/*
@cypher schema=1 source_sha256=25f398226f90b99580357ca2bb400611f603268d8aefc8e16271f005beb36db0
MERGE (self:File {path:"frontend/src/components/__tests__/Sidebar.test.tsx"})
MERGE (sidebar:Symbol {id:"frontend/src/components/Sidebar.tsx::Sidebar",kind:"component"})
MERGE (matrix:Symbol {id:"frontend/src/components/nav/AppMatrixDrawer.tsx::AppMatrixDrawer",kind:"component"})
MERGE (projectViews:Symbol {id:"frontend/src/components/__tests__/Sidebar.test.tsx::keeps the directory mounted and the filter shared between views",kind:"test"})
MERGE (hover:Symbol {id:"frontend/src/components/__tests__/Sidebar.test.tsx::opens the shortcuts on hover and keeps them outside the Project panels",kind:"test"})
MERGE (pin:Symbol {id:"frontend/src/components/__tests__/Sidebar.test.tsx::keeps a module available until both navigation destinations are pinned",kind:"test"})
MERGE (curation:Symbol {id:"frontend/src/components/__tests__/Sidebar.test.tsx::curates the matrix while preserving existing pins",kind:"test"})
MERGE (groupPin:Symbol {id:"frontend/src/components/__tests__/Sidebar.test.tsx::reports a partial group state and pins only missing header tabs",kind:"test"})
MERGE (matrixLocale:Symbol {id:"frontend/src/components/__tests__/Sidebar.test.tsx::localizes curated matrix content",kind:"test"})
MERGE (self)-[:IMPORTS]->(sidebar)
MERGE (self)-[:IMPORTS]->(matrix)
MERGE (self)-[:DEFINES]->(projectViews)
MERGE (self)-[:DEFINES]->(hover)
MERGE (self)-[:DEFINES]->(pin)
MERGE (self)-[:DEFINES]->(curation)
MERGE (self)-[:DEFINES]->(groupPin)
MERGE (self)-[:DEFINES]->(matrixLocale)
MERGE (projectViews)-[:TESTS]->(sidebar)
MERGE (hover)-[:TESTS]->(sidebar)
MERGE (pin)-[:TESTS]->(sidebar)
MERGE (pin)-[:TESTS]->(matrix)
MERGE (curation)-[:TESTS]->(matrix)
MERGE (groupPin)-[:TESTS]->(matrix)
MERGE (matrixLocale)-[:TESTS]->(matrix)
@endcypher
*/
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { Sidebar } from "../Sidebar";
import { AppMatrixDrawer } from "../nav/AppMatrixDrawer";
import { useNavStore } from "@/lib/nav/navStore";
import { MATRIX_MODULES } from "@/lib/nav/registry";
import { I18nProvider } from "@/lib/i18n";

vi.mock("next/navigation", () => ({
  usePathname: () => "/inbox",
  useSearchParams: () => new URLSearchParams(""),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));

function renderSidebar(language: "zh-CN" | "en" | "ja" = "zh-CN") {
  return render(
    <I18nProvider initialLanguage={language}>
      <Sidebar />
      <AppMatrixDrawer />
    </I18nProvider>,
  );
}

describe("Sidebar Project navigation", () => {
  beforeEach(() => {
    window.localStorage.clear();
    useNavStore.setState({
      sidebarItemIds: [],
      sidebarFold: "expanded",
      sidebarTab: "directory",
      taskStatusFilter: "all",
      isMatrixOpen: false,
    });
  });

  afterEach(() => {
    cleanup();
    useNavStore.getState().resetToDefault();
  });

  it("keeps the directory mounted and the filter shared between views", () => {
    renderSidebar();

    const tree = screen.getByTestId("project-run-directory");
    const directory = screen.getByTestId("sidebar-directory-panel");
    const directoryTab = screen.getByTestId("sidebar-tab-directory");
    const updates = screen.getByTestId("sidebar-ai-updates-panel");
    const blocked = screen.getByTestId("sidebar-status-blocked");
    expect(directory).toBeVisible();
    expect(screen.getByTestId("sidebar-brand")).toHaveAttribute("href", "/worktree");

    fireEvent.click(blocked);
    fireEvent.keyDown(directoryTab, { key: "ArrowRight" });
    expect(updates).toBeVisible();
    expect(directory).not.toBeVisible();
    expect(screen.getByTestId("sidebar-tab-ai-updates")).toHaveFocus();
    expect(blocked).toBeVisible();
    expect(blocked).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByTestId("sidebar-status-review"));
    fireEvent.click(directoryTab);
    expect(screen.getByTestId("project-run-directory")).toBe(tree);
    expect(directory).toBeVisible();
    expect(screen.getByTestId("sidebar-status-review")).toHaveAttribute("aria-pressed", "true");
  });

  it("opens the shortcuts on hover and keeps them outside the Project panels", () => {
    useNavStore.setState({ sidebarItemIds: ["workflow"] });
    renderSidebar();

    const trigger = screen.getByTestId("sidebar-shortcuts-trigger");
    const panel = screen.getByTestId("sidebar-shortcuts-panel");
    expect(panel).not.toBeVisible();
    fireEvent.pointerOver(trigger, { pointerType: "mouse" });
    expect(panel).toBeVisible();
    expect(within(panel).getByTestId("sidebar-item-workflow")).toBeVisible();
    expect(within(panel).getByTestId("sidebar-item-inbox")).toHaveAttribute("aria-current", "page");
    expect(within(panel).getByTestId("sidebar-item-agents")).not.toHaveAttribute("aria-current");

    fireEvent.pointerOut(trigger, { relatedTarget: panel, pointerType: "mouse" });
    expect(panel).toBeVisible();
    expect(within(screen.getByTestId("sidebar-directory-panel")).queryByTestId("sidebar-item-workflow")).toBeNull();
    expect(within(screen.getByTestId("sidebar-bottom-fixed")).queryByTestId("sidebar-item-inbox")).toBeNull();
    fireEvent.pointerOut(panel, { relatedTarget: document.body, pointerType: "mouse" });
    expect(panel).not.toBeVisible();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
  });

  it("keeps a module available until both navigation destinations are pinned", () => {
    renderSidebar();

    const trigger = screen.getByTestId("sidebar-shortcuts-trigger");
    fireEvent.click(trigger);
    fireEvent.click(screen.getByTestId("sidebar-add-shortcut"));
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByRole("textbox"), { target: { value: "Prototype" } });
    fireEvent.click(within(dialog).getByTestId("pin-sidebar-prototype"));
    expect(useNavStore.getState().sidebarItemIds).toContain("prototype");
    // 两个导航目的地分别管理；只在两处都固定后，模块卡片才从 Matrix 消失。
    expect(within(dialog).getByTestId("matrix-card-prototype")).toBeVisible();
    expect(within(dialog).getByTestId("pin-header-prototype")).toBeVisible();
    fireEvent.click(within(dialog).getByTestId("pin-header-prototype"));
    expect(useNavStore.getState().headerTabIds).toContain("prototype");
    expect(within(dialog).queryByTestId("matrix-card-prototype")).toBeNull();
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(trigger);
    expect(screen.getByTestId("sidebar-item-prototype")).toBeVisible();
    fireEvent.click(screen.getByTestId("sidebar-remove-prototype"));
    expect(useNavStore.getState().sidebarItemIds).not.toContain("prototype");
    expect(useNavStore.getState().headerTabIds).toContain("prototype");

    // 默认全局入口与显式侧栏固定是不同状态；解除侧栏固定后仍保留顶栏固定，Matrix 卡片重新可用。
    fireEvent.click(screen.getByTestId("sidebar-add-shortcut"));
    const reopened = screen.getByRole("dialog");
    fireEvent.change(within(reopened).getByRole("textbox"), { target: { value: "Prototype" } });
    expect(within(reopened).getByTestId("matrix-card-prototype")).toBeVisible();
    expect(within(reopened).getByTestId("pin-sidebar-prototype")).toBeVisible();
    expect(within(reopened).getByTestId("pin-header-prototype")).toBeVisible();
  });

  it("curates the matrix while preserving existing pins", () => {
    useNavStore.setState({ headerTabIds: ["validation"] });
    renderSidebar();
    fireEvent.click(screen.getByTestId("sidebar-shortcuts-trigger"));
    fireEvent.click(screen.getByTestId("sidebar-add-shortcut"));
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByTestId("matrix-view-all"));

    expect(within(dialog).getAllByTestId(/^matrix-card-(?!icon-tile-)/)).toHaveLength(MATRIX_MODULES.length);
    expect(within(dialog).getByTestId("matrix-card-qa")).toBeVisible();
    expect(within(dialog).getByTestId("matrix-card-prototype")).toBeVisible();
    expect(within(dialog).queryByTestId("matrix-card-validation")).toBeNull();
    expect(within(dialog).queryByTestId("matrix-card-development")).toBeNull();
    expect(within(dialog).queryByTestId("matrix-card-scm")).toBeNull();
    fireEvent.change(within(dialog).getByRole("textbox"), { target: { value: "Backlog" } });
    expect(within(dialog).getByTestId("matrix-card-projects")).toBeVisible();
    expect(within(dialog).queryByTestId("matrix-card-backlog")).toBeNull();
    fireEvent.change(within(dialog).getByRole("textbox"), { target: { value: "Webhook" } });
    expect(within(dialog).getByTestId("matrix-card-settings")).toBeVisible();
    fireEvent.change(within(dialog).getByRole("textbox"), { target: { value: "no-such-module" } });
    expect(within(dialog).getByText("没有找到匹配的模块。")).toBeVisible();
    expect(useNavStore.getState().headerTabIds).toContain("validation");
  });

  it("reports a partial group state and pins only missing header tabs", () => {
    useNavStore.setState({ headerTabIds: ["team"] });
    renderSidebar();
    fireEvent.click(screen.getByTestId("sidebar-shortcuts-trigger"));
    fireEvent.click(screen.getByTestId("sidebar-add-shortcut"));
    const button = within(screen.getByRole("dialog")).getByTestId("matrix-group-add-agents");
    expect(screen.getByTestId("matrix-group-tab-plugins-settings")).toHaveAttribute("href", "/settings");
    expect(button).toHaveAttribute("aria-pressed", "mixed");
    const sidebarPinsBefore = [...useNavStore.getState().sidebarItemIds];
    fireEvent.click(button);
    expect(useNavStore.getState().headerTabIds).toEqual(["team", "agents", "inbox"]);
    expect(useNavStore.getState().sidebarItemIds).toEqual(sidebarPinsBefore);
  });

  it.each([
    ["en", "Projects & Tasks", "Manage the task board, sprints, and task cards."],
    ["ja", "プロジェクトとタスク", "タスク看板、スプリント、タスクカードを管理します。"],
  ] as const)("localizes curated matrix content in %s", (language, groupLabel, kanbanDescription) => {
    useNavStore.setState({ headerTabIds: [] });
    renderSidebar(language);
    fireEvent.click(screen.getByTestId("sidebar-shortcuts-trigger"));
    fireEvent.click(screen.getByTestId("sidebar-add-shortcut"));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("heading", { name: groupLabel })).toBeVisible();
    fireEvent.click(within(dialog).getByTestId("matrix-view-all"));
    expect(within(dialog).getByText(kanbanDescription)).toBeVisible();
  });

  it("keeps shortcuts available when the Project sidebar is folded", () => {
    renderSidebar();

    const sidebar = screen.getByTestId("app-sidebar");
    fireEvent.click(screen.getByTestId("sidebar-fold-toggle"));
    expect(sidebar).toHaveAttribute("data-fold", "collapsed");
    expect(screen.queryByTestId("sidebar-top-tabs")).toBeNull();

    const trigger = screen.getByTestId("sidebar-shortcuts-trigger");
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    const link = screen.getByTestId("sidebar-item-agents");
    link.focus();
    fireEvent.keyDown(link, { key: "Escape" });
    expect(trigger).toHaveFocus();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
  });
});
