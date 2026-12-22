/*
@cypher schema=1 source_sha256=75582c92b05589126a5e79c90adec50d1e9aaed48516d7676712255748d4cb6b
MERGE (self:File {path:"frontend/src/app/(app)/sandbox/page.test.tsx"})
MERGE (suite:Symbol {id:"frontend/src/app/(app)/sandbox/page.test.tsx::SandboxPage modal bounds",kind:"test_suite"})
MERGE (appMainTest:Symbol {id:"frontend/src/app/(app)/sandbox/page.test.tsx::portals_attach_dialog_into_app_main",kind:"test"})
MERGE (fallbackTest:Symbol {id:"frontend/src/app/(app)/sandbox/page.test.tsx::uses_viewport_fallback_without_app_main",kind:"test"})
MERGE (submitTest:Symbol {id:"frontend/src/app/(app)/sandbox/page.test.tsx::preserves_attach_registration_flow",kind:"test"})
MERGE (component:Symbol {id:"frontend/src/app/(app)/sandbox/page.tsx::SandboxPage",kind:"component"})
MERGE (self)-[:DEFINES]->(suite)
MERGE (suite)-[:CONTAINS]->(appMainTest)
MERGE (suite)-[:CONTAINS]->(fallbackTest)
MERGE (suite)-[:CONTAINS]->(submitTest)
MERGE (appMainTest)-[:TESTS]->(component)
MERGE (fallbackTest)-[:TESTS]->(component)
MERGE (submitTest)-[:TESTS]->(component)
@endcypher
*/
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import SandboxPage from "./page";

vi.mock("@/lib/store", () => ({
  useStore: () => ({ worktrees: [], createWorktree: vi.fn() }),
}));

vi.mock("@/lib/group/groupProjection", () => ({
  useWorktreeGroupApi: () => null,
}));

describe("SandboxPage attach dialog bounds", () => {
  beforeEach(() => {
    document.querySelectorAll('[data-testid="app-main"]').forEach((host) => host.remove());
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, json: async () => null }));
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    document.querySelectorAll('[data-testid="app-main"]').forEach((host) => host.remove());
  });

  it("portals the attach dialog into app-main and fills its responsive bounds", async () => {
    const appMain = document.createElement("main");
    appMain.dataset.testid = "app-main";
    document.body.appendChild(appMain);

    render(<SandboxPage />);
    fireEvent.click(screen.getByTestId("sandbox-attach-bm"));

    const dialog = await within(appMain).findByTestId("sandbox-attach-dialog");
    expect(dialog).toHaveAttribute("role", "dialog");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAttribute("data-modal-host", "app-main");
    expect(dialog).toHaveClass("absolute", "inset-0", "overflow-hidden");
    expect(within(dialog).getByTestId("sandbox-attach-dialog-content")).toHaveClass(
      "h-full",
      "w-full",
      "max-w-none",
      "overflow-hidden",
    );
    expect(within(dialog).getByTestId("sandbox-attach-host")).toBeInTheDocument();
  });

  it("uses a viewport-sized fallback when app-main is absent", async () => {
    render(<SandboxPage />);
    fireEvent.click(screen.getByTestId("sandbox-attach-bm"));

    const dialog = await screen.findByTestId("sandbox-attach-dialog");
    expect(dialog.parentElement).toBe(document.body);
    expect(dialog).toHaveAttribute("data-modal-host", "viewport");
    expect(dialog).toHaveClass("fixed", "inset-0");
    expect(within(dialog).getByTestId("sandbox-attach-dialog-content")).toHaveClass("max-w-md");
  });

  it("preserves the existing local attach registration flow", async () => {
    render(<SandboxPage />);
    fireEvent.click(screen.getByTestId("sandbox-attach-bm"));
    fireEvent.change(await screen.findByTestId("sandbox-attach-host"), { target: { value: "host-01" } });
    fireEvent.click(screen.getByTestId("sandbox-attach-submit"));

    expect(await screen.findByTestId("sandbox-attached-list")).toHaveTextContent("host-01");
    expect(screen.getByTestId("sandbox-attach-done")).toBeInTheDocument();
  });

  it("switches selected host, renders all 5 sandbox tabs, and disables unconnected host controls", () => {
    render(<SandboxPage />);

    // 默认选中 star-k3s-1，未接入的宿主控制按钮均显式禁用
    expect(screen.getByTestId("sandbox-current-name")).toHaveTextContent("star-k3s-1");
    expect(screen.getByTestId("sandbox-new")).toBeDisabled();
    expect(screen.getByTestId("sandbox-action-snapshot")).toBeDisabled();

    // 切换左侧主机 → 右侧标题与健康状态联动
    fireEvent.click(screen.getByTestId("sandbox-res-star-k3s-2"));
    expect(screen.getByTestId("sandbox-current-name")).toHaveTextContent("star-k3s-2");
    expect(screen.getByTestId("sandbox-current-health")).toHaveTextContent("已停止");

    // 代码进入方式 3 选 1
    fireEvent.click(screen.getByTestId("sandbox-bridge-bridge"));
    expect(screen.getByTestId("sandbox-bridge-note")).toHaveTextContent("只同步选定路径");

    // 概览 / 终端 / Docker / 观测 四个此前缺失的页签全部渲染且诚实标注预览或未接入
    fireEvent.click(screen.getByTestId("sandbox-tab-概览"));
    expect(screen.getByTestId("sandbox-panel-overview")).toHaveTextContent("虚拟机（Multipass）");

    fireEvent.click(screen.getByTestId("sandbox-tab-终端"));
    expect(screen.getByTestId("sandbox-panel-terminal")).toHaveTextContent("未接入：无真实测试输出");

    fireEvent.click(screen.getByTestId("sandbox-tab-Docker"));
    expect(screen.getByTestId("sandbox-panel-docker")).toHaveTextContent("star-api-rest");
    expect(screen.getByTestId("sandbox-run-container")).toBeDisabled();

    fireEvent.click(screen.getByTestId("sandbox-tab-观测"));
    expect(screen.getByTestId("sandbox-panel-observe")).toHaveTextContent("CPU 使用");
  });

  it("probes local host sandbox capabilities via hostBrokerClient and renders readout", async () => {
    const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/api/v1/runtime/host/capabilities")) {
        return new Response(
          JSON.stringify({
            data: {
              git_available: true,
              docker_available: true,
              multipass_available: false,
              wsl_available: true,
              windows_sandbox_available: false,
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/api/host-broker")) {
        return new Response(JSON.stringify({ hosts: [], grants: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(null, { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<SandboxPage />);
    expect(screen.getByTestId("sandbox-host-capabilities-readout")).toHaveTextContent("未探测");

    fireEvent.click(screen.getByTestId("sandbox-probe-host-capabilities"));

    await waitFor(() => {
      expect(screen.getByTestId("sandbox-host-capabilities-readout")).toHaveTextContent("git: 可用");
    });
    expect(screen.getByTestId("sandbox-host-capabilities-readout")).toHaveTextContent("docker: 可用");
    expect(screen.getByTestId("sandbox-host-capabilities-readout")).toHaveTextContent("multipass: 不可用");
    expect(screen.getByTestId("sandbox-host-capabilities-readout")).toHaveTextContent("wsl: 可用");
    expect(screen.getByTestId("sandbox-host-capabilities-readout")).toHaveTextContent("Windows Sandbox: 不可用");
  });

  it("displays honest offline readout when local runtime host capabilities probe cannot reach backend", async () => {
    const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/api/v1/runtime/host/capabilities")) {
        throw new TypeError("Failed to fetch");
      }
      return { ok: false, status: 401, json: async () => null } as unknown as Response;
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<SandboxPage />);
    fireEvent.click(screen.getByTestId("sandbox-probe-host-capabilities"));

    await waitFor(() => {
      expect(screen.getByTestId("sandbox-host-capabilities-readout")).toHaveTextContent("本地运行时离线或处于云端预览模式");
    });
  });
});
