/*
@cypher schema=1 source_sha256=445b6566fff920677b263355f46e61b132963a593f87851a3948ac2d675f6a88
MERGE (self:File {path:"frontend/src/components/remote/FileBrowser.test.tsx"})
MERGE (suite:Symbol {id:"frontend/src/components/remote/FileBrowser.test.tsx::FileBrowser preview modal bounds",kind:"test_suite"})
MERGE (appMainTest:Symbol {id:"frontend/src/components/remote/FileBrowser.test.tsx::portals_preview_into_app_main",kind:"test"})
MERGE (fallbackTest:Symbol {id:"frontend/src/components/remote/FileBrowser.test.tsx::uses_viewport_fallback_without_app_main",kind:"test"})
MERGE (component:Symbol {id:"frontend/src/components/remote/FileBrowser.tsx::FileBrowser",kind:"component"})
MERGE (self)-[:DEFINES]->(suite)
MERGE (suite)-[:CONTAINS]->(appMainTest)
MERGE (suite)-[:CONTAINS]->(fallbackTest)
MERGE (appMainTest)-[:TESTS]->(component)
MERGE (fallbackTest)-[:TESTS]->(component)
@endcypher
*/
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { FileBrowser } from "./FileBrowser";

vi.mock("@/lib/remote/wsClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/remote/wsClient")>()),
  isRemoteMockMode: () => true,
}));

describe("FileBrowser preview modal bounds", () => {
  beforeEach(() => {
    document.querySelectorAll('[data-testid="app-main"]').forEach((host) => host.remove());
  });

  afterEach(() => {
    cleanup();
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
  });

  it("uses a viewport-sized fallback when app-main is absent", async () => {
    await openPreview();

    const modal = await screen.findByTestId("file-preview-modal");
    expect(modal.parentElement).toBe(document.body);
    expect(modal).toHaveAttribute("data-modal-host", "viewport");
    expect(modal).toHaveClass("fixed", "inset-0");
    expect(within(modal).getByTestId("file-preview-modal-content")).toHaveClass("max-w-2xl");
  });
});
