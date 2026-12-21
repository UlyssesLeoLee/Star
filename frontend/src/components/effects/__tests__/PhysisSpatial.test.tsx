/*
@cypher schema=1 source_sha256=48d681b9e53061ae02bb6e0864e0a378ec0b03138cae7a5b1e465cd117b19c3f
MERGE (self:File {path:"frontend/src/components/effects/__tests__/PhysisSpatial.test.tsx"})
MERGE (hud:File {path:"frontend/src/components/effects/PhysisHud.tsx"})
MERGE (backdrop:File {path:"frontend/src/components/effects/PhysisBackdrop.tsx"})
MERGE (shell:File {path:"frontend/src/components/AppShell.tsx"})
MERGE (userMenu:File {path:"frontend/src/components/UserMenu.tsx"})
MERGE (self)-[:TESTS]->(hud)
MERGE (self)-[:TESTS]->(backdrop)
MERGE (self)-[:TESTS]->(shell)
MERGE (self)-[:TESTS]->(userMenu)
@endcypher
*/
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { I18nProvider } from "@/lib/i18n";
import { ThemeProvider } from "@/components/theme/ThemeProvider";
import { AppShell } from "@/components/AppShell";
import { UserMenu } from "@/components/UserMenu";
import { usePhysisSpatialStore } from "@/lib/theme/physisSpatialStore";
import { useStore } from "@/lib/store";

const mockPush = vi.fn();

vi.mock("next/navigation", () => ({
  usePathname: () => "/kanban",
  useSearchParams: () => new URLSearchParams(""),
  useRouter: () => ({ replace: vi.fn(), push: mockPush }),
}));

function stubBrowserGlobals() {
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({
      matches: false,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
}

describe("Physis 3D graph-theory theme", () => {
  beforeEach(() => {
    stubBrowserGlobals();
    mockPush.mockReset();
    window.localStorage.clear();
    document.documentElement.className = "";
    usePhysisSpatialStore.getState().resetSpatial();
    useStore.setState({
      projects: [],
      lanes: [],
      worktrees: [],
      workItems: [],
      agentSessions: [],
      relations: [],
    });
  });

  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    document.documentElement.className = "";
    usePhysisSpatialStore.getState().resetSpatial();
    vi.unstubAllGlobals();
  });

  it("does not mount Physis 3D backdrop or HUD under non-physis themes", async () => {
    window.localStorage.setItem("star-theme", "dark");
    render(
      <I18nProvider initialLanguage="zh-CN">
        <ThemeProvider defaultTheme="dark">
          <AppShell>
            <div>2d content</div>
          </AppShell>
        </ThemeProvider>
      </I18nProvider>,
    );

    await waitFor(() => expect(document.documentElement.classList.contains("dark")).toBe(true));
    expect(screen.queryByTestId("physis-backdrop")).not.toBeInTheDocument();
    expect(screen.queryByTestId("physis-hud")).not.toBeInTheDocument();
    expect(screen.getByTestId("app-shell")).not.toHaveAttribute("data-physis-mode");
  });

  it("mounts interactive spatial shell, preserves UserMenu custom theme, and supports topology + view switches", async () => {
    window.localStorage.setItem("star-theme", "physis");
    render(
      <I18nProvider initialLanguage="zh-CN">
        <ThemeProvider defaultTheme="light">
          <AppShell>
            <div data-testid="stage-child">workspace feature</div>
          </AppShell>
        </ThemeProvider>
      </I18nProvider>,
    );

    await waitFor(() => expect(screen.getByTestId("physis-hud")).toBeInTheDocument(), { timeout: 10_000 });
    // UserMenu inside AppHeader must NOT overwrite physis with dark class
    expect(document.documentElement.classList.contains("physis")).toBe(true);
    expect(document.documentElement.classList.contains("dark")).toBe(false);

    expect(await screen.findByTestId("physis-backdrop")).toBeInTheDocument();
    expect(screen.getByTestId("physis-axis-gizmo")).toBeInTheDocument();
    expect(screen.getByTestId("physis-empty-live-badge")).toHaveTextContent("0 LIVE");
    // 默认纯 node-edge 全景: 不显示其他功能窗口
    expect(screen.getByTestId("app-shell")).toHaveAttribute("data-physis-mode", "universe");

    // Switch graph topology lens to k-core
    fireEvent.click(screen.getByTestId("physis-topo-kcore"));
    expect(usePhysisSpatialStore.getState().topologyMode).toBe("kcore");

    // Switch view mode to split, then close via clicking navigation area or blank area
    fireEvent.click(screen.getByTestId("physis-view-split"));
    expect(screen.getByTestId("app-shell")).toHaveAttribute("data-physis-mode", "split");

    fireEvent.click(screen.getByTestId("app-header-nav-wrapper"));
    expect(screen.getByTestId("app-shell")).toHaveAttribute("data-physis-mode", "universe");

    fireEvent.click(screen.getByTestId("physis-view-stage"));
    expect(screen.getByTestId("app-shell")).toHaveAttribute("data-physis-mode", "stage");
    fireEvent.click(screen.getByTestId("physis-workspace-frame"));
    expect(screen.getByTestId("app-shell")).toHaveAttribute("data-physis-mode", "universe");

    // Axis gizmo snap +X
    const prevNonce = usePhysisSpatialStore.getState().cameraSnapRequest.nonce;
    fireEvent.click(screen.getByLabelText("Snap +X view"));
    expect(usePhysisSpatialStore.getState().cameraSnapRequest.preset).toBe("posX");
    expect(usePhysisSpatialStore.getState().cameraSnapRequest.nonce).toBeGreaterThan(prevNonce);
  }, 15_000);

  it("supports GOS command execution, Tab vector insertion, node inspection, and feature route navigation", async () => {
    window.localStorage.setItem("star-theme", "physis");
    useStore.setState({
      projects: [{ id: "p1", name: "StarCore", key: "STR", tenant_id: "t1", visibility: "private", owner_id: "u1", member_count: 1, created_at: "" }],
      lanes: [{ id: "l1", name: "CoreLane", tenant_id: "t1", project_id: "p1", created_at: "" }],
      worktrees: [{ id: "w1", name: "wt-main", tenant_id: "t1", project_id: "p1", lane_id: "l1", branch: "dev", base_branch: "main", status: "active", lock_version: 1, last_event_at: "", created_at: "" }],
      workItems: [],
      agentSessions: [],
      relations: [],
    });

    render(
      <I18nProvider initialLanguage="zh-CN">
        <ThemeProvider defaultTheme="light">
          <AppShell>
            <div>workspace</div>
          </AppShell>
        </ThemeProvider>
      </I18nProvider>,
    );

    await waitFor(() => expect(screen.getByTestId("physis-command-input")).toBeInTheDocument(), { timeout: 10_000 });
    expect(screen.queryByTestId("physis-empty-live-badge")).not.toBeInTheDocument();

    const input = screen.getByTestId("physis-command-input");
    fireEvent.change(input, { target: { value: "focus 1.1.1.0" } });
    fireEvent.submit(input.closest("form")!);

    expect(screen.getByTestId("physis-selected-inspector")).toHaveTextContent("wt-main (dev)");
    expect(screen.getByTestId("physis-selected-inspector")).toHaveTextContent("vec 1.1.1.0");

    // Tab inserts lastClickedVector
    fireEvent.keyDown(input, { key: "Tab" });
    expect((input as HTMLInputElement).value).toBe("focus 1.1.1.0");

    // Clicking Open switches back from universe and routes to the module
    fireEvent.click(screen.getByTestId("physis-view-universe"));
    fireEvent.click(screen.getByTestId("physis-open-node-route"));
    expect(mockPush).toHaveBeenCalledWith("/worktree");
    expect(usePhysisSpatialStore.getState().viewMode).toBe("stage");

    // Stage/Split quick toggle in the floating window bar works
    fireEvent.click(screen.getByTestId("physis-window-toggle-layout"));
    expect(usePhysisSpatialStore.getState().viewMode).toBe("split");

    // Expand toggle fills workspace cleanly
    fireEvent.click(screen.getByTestId("physis-window-expand"));
    expect(screen.getByTestId("app-shell")).toHaveAttribute("data-physis-expanded", "true");

    // Help & legend popover toggles cleanly
    fireEvent.click(screen.getByTestId("physis-help-toggle"));
    expect(screen.getByTestId("physis-help-popover")).toBeInTheDocument();

    // Closing via window close button returns to universe
    fireEvent.click(screen.getByTestId("physis-window-close"));
    expect(usePhysisSpatialStore.getState().viewMode).toBe("universe");
    expect(screen.getByTestId("physis-universe-hint")).toBeInTheDocument();

    // Selecting an edge opens SelectedEdgeInspector
    const { buildStarSpatialGraph } = await import("@/lib/graph3d/graphTheory");
    const g = buildStarSpatialGraph({
      projects: useStore.getState().projects,
      lanes: useStore.getState().lanes,
      worktrees: useStore.getState().worktrees,
      workItems: [],
      agentSessions: [],
      relations: [],
      includeModules: true,
    });
    const firstEdge = g.edges[0];
    usePhysisSpatialStore.getState().setSelectedEdgeId(firstEdge.id);
    await waitFor(() => expect(screen.getByTestId("physis-selected-edge-inspector")).toBeInTheDocument(), { timeout: 10_000 });
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByTestId("physis-selected-edge-inspector")).not.toBeInTheDocument();
  }, 15_000);

  it("allows UserMenu dark/light toggle to clean up custom theme classes safely", async () => {
    window.localStorage.setItem("star-theme", "physis");
    document.documentElement.classList.add("physis");

    render(
      <I18nProvider initialLanguage="zh-CN">
        <UserMenu />
      </I18nProvider>,
    );

    // Mount leaves physis untouched
    expect(document.documentElement.classList.contains("physis")).toBe(true);
    expect(document.documentElement.classList.contains("dark")).toBe(false);
  });
});
