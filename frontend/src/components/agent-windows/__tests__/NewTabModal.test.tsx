/*
@cypher schema=1 source_sha256=864740657bfe49accd2017f5b354b1c55f1ed1ab5e284b0ec58499aed8960884
MERGE (self:File {path:"frontend/src/components/agent-windows/__tests__/NewTabModal.test.tsx"})
MERGE (suite:Symbol {id:"frontend/src/components/agent-windows/__tests__/NewTabModal.test.tsx::NewTabModal tests",kind:"test_suite"})
MERGE (component:Symbol {id:"frontend/src/components/agent-windows/NewTabModal.tsx::NewTabModal",kind:"component"})
MERGE (self)-[:DEFINES]->(suite)
MERGE (suite)-[:TESTS]->(component)
@endcypher
*/
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NewTabModal } from "../NewTabModal";

afterEach(() => {
  cleanup();
  document.body.replaceChildren();
});

describe("NewTabModal", () => {
  it("portals into the app main region and keeps the dialog constrained to that host", async () => {
    const appMain = document.createElement("main");
    appMain.dataset.testid = "app-main";
    document.body.append(appMain);
    const onClose = vi.fn();

    render(<NewTabModal onClose={onClose} onCreate={vi.fn()} />);

    const dialog = await screen.findByRole("dialog");
    const backdrop = screen.getByTestId("new-tab-modal-backdrop");

    expect(appMain.contains(backdrop)).toBe(true);
    expect(backdrop.className).toContain("absolute");
    expect(backdrop.className).not.toContain("fixed");
    expect(dialog.className).toContain("w-full");
    expect(dialog.className).toContain("max-w-2xl");
    expect(dialog.className).toContain("max-h-full");

    fireEvent.click(dialog);
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(backdrop);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("uses a fixed viewport fallback when app main is unavailable", async () => {
    render(<NewTabModal onClose={vi.fn()} onCreate={vi.fn()} />);

    const dialog = await screen.findByRole("dialog");
    const backdrop = screen.getByTestId("new-tab-modal-backdrop");

    expect(document.body.contains(backdrop)).toBe(true);
    expect(backdrop.className).toContain("fixed");
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(dialog.getAttribute("aria-labelledby")).toBe("new-tab-modal-title");
  });
});
