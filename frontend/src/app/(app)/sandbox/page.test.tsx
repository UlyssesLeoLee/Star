/*
@cypher schema=1 source_sha256=2ad49629687c22a8f14a385606736f4d6fbf779b9a0eb0e150db6898339c34c5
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
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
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
});
