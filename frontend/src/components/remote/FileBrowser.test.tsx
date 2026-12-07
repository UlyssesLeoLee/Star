/*
@cypher schema=1 source_sha256=8e16ad6932071b8fd30aeadb4fc1a7b7b1182b67a0d1ea926964910d1c6a3a28
MERGE (self:File {path:"frontend/src/components/remote/FileBrowser.test.tsx"})
MERGE (suite:Symbol {id:"frontend/src/components/remote/FileBrowser.test.tsx::FileBrowser preview modal bounds",kind:"test_suite"})
MERGE (appMainTest:Symbol {id:"frontend/src/components/remote/FileBrowser.test.tsx::portals_preview_into_app_main",kind:"test"})
MERGE (fallbackTest:Symbol {id:"frontend/src/components/remote/FileBrowser.test.tsx::uses_viewport_fallback_without_app_main",kind:"test"})
MERGE (unavailableTest:Symbol {id:"frontend/src/components/remote/FileBrowser.test.tsx::shows_unavailable_state_for_unimplemented_remote_reads",kind:"test"})
MERGE (component:Symbol {id:"frontend/src/components/remote/FileBrowser.tsx::FileBrowser",kind:"component"})
MERGE (self)-[:DEFINES]->(suite)
MERGE (suite)-[:CONTAINS]->(appMainTest)
MERGE (suite)-[:CONTAINS]->(fallbackTest)
MERGE (suite)-[:CONTAINS]->(unavailableTest)
MERGE (appMainTest)-[:TESTS]->(component)
MERGE (fallbackTest)-[:TESTS]->(component)
MERGE (unavailableTest)-[:TESTS]->(component)
@endcypher
*/
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { FileBrowser } from "./FileBrowser";

const remoteMocks = vi.hoisted(() => ({ isRemoteMockMode: vi.fn(() => true) }));

vi.mock("@/lib/remote/wsClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/remote/wsClient")>()),
  isRemoteMockMode: remoteMocks.isRemoteMockMode,
}));

describe("FileBrowser preview modal bounds", () => {
  beforeEach(() => {
    document.querySelectorAll('[data-testid="app-main"]').forEach((host) => host.remove());
    remoteMocks.isRemoteMockMode.mockReset().mockReturnValue(true);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    document.querySelectorAll('[data-testid="app-main"]').forEach((host) => host.remove());
  });

  async function openPreview() {
    render(<FileBrowser runtimeId="runtime-42" hostname="remote-host" />);
    fireEvent.click(await screen.findByTestId("files-entry-.bashrc"));
  }

  it("portals preview into app-main and fills its responsive bounds", async () => {
    const appMain = document.createElement("main");
    appMain.dataset.testid = "app-main";
    document.body.appendChild(appMain);

    await openPreview();

    const modal = await within(appMain).findByTestId("file-preview-modal");
    expect(modal).toHaveAttribute("role", "dialog");
    expect(modal).toHaveAttribute("aria-modal", "true");
    expect(modal).toHaveAttribute("data-modal-host", "app-main");
    expect(modal).toHaveClass("absolute", "inset-0", "overflow-hidden");
    expect(within(modal).getByTestId("file-preview-modal-content")).toHaveClass(
      "h-full",
      "w-full",
      "max-w-none",
      "overflow-hidden",
    );
    expect(within(modal).getByText(/Path: \/home\/user\/dev\/\.bashrc/)).toBeInTheDocument();
    expect(screen.getByTestId("files-runtime-mode")).toHaveTextContent("模拟");
  });

  it("uses a viewport-sized fallback when app-main is absent", async () => {
    await openPreview();

    const modal = await screen.findByTestId("file-preview-modal");
    expect(modal.parentElement).toBe(document.body);
    expect(modal).toHaveAttribute("data-modal-host", "viewport");
    expect(modal).toHaveClass("fixed", "inset-0");
    expect(within(modal).getByTestId("file-preview-modal-content")).toHaveClass("max-w-2xl");
  });

  it("reports remote read as unavailable and does not show live after a connection failure", async () => {
    const socketUrls: string[] = [];
    class FailingWebSocket {
      onopen: ((event: Event) => void) | null = null;
      onerror: ((event: Event) => void) | null = null;
      send = vi.fn();
      close = vi.fn();

      constructor(url: string | URL) {
        socketUrls.push(String(url));
        queueMicrotask(() => this.onerror?.(new Event("error")));
      }
    }

    await openPreview();
    remoteMocks.isRemoteMockMode.mockReturnValue(false);
    vi.stubGlobal("WebSocket", FailingWebSocket);
    fireEvent.click(screen.getByTestId("files-refresh"));

    expect(await screen.findByText("不可用")).toBeInTheDocument();
    expect(screen.getByTestId("files-runtime-mode")).toHaveTextContent("不可用");
    expect(screen.getByTestId("files-runtime-mode")).not.toHaveTextContent("实时");
    expect(screen.getByTestId("files-download")).toBeDisabled();
    expect(socketUrls).toHaveLength(1);
    expect(socketUrls[0]).toMatch(/^ws:\/\/localhost(?::\d+)?\/v1\/remote\/files\/runtime-42$/);

    fireEvent.click(screen.getByTestId("files-entry-.bashrc"));
    const modal = await screen.findByTestId("file-preview-modal");
    expect(within(modal).getByTestId("file-read-unavailable")).toHaveTextContent(
      "远程文件读取未接入，当前无法读取此文件内容。",
    );
    expect(within(modal).queryByText(/Mock preview/)).not.toBeInTheDocument();
  });
});
