/*
@cypher schema=1 source_sha256=d92efd3ebf28fea1a09a2321f38f0f63895e15a66860b3dd9cc67b02a5cbaf66
MERGE (self:File {path:"frontend/src/components/refactor/RefactorDialogs.test.tsx"})
MERGE (suite:Symbol {id:"frontend/src/components/refactor/RefactorDialogs.test.tsx::RefactorDialogs tests",kind:"test_suite"})
MERGE (column:Symbol {id:"frontend/src/components/refactor/AddRefactorColumnDialog.tsx::AddRefactorColumnDialog",kind:"component"})
MERGE (cards:Symbol {id:"frontend/src/components/refactor/AddRefactorCardsDialog.tsx::AddRefactorCardsDialog",kind:"component"})
MERGE (self)-[:DEFINES]->(suite)
MERGE (suite)-[:TESTS]->(column)
MERGE (suite)-[:TESTS]->(cards)
@endcypher
*/
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AddRefactorCardsDialog } from "./AddRefactorCardsDialog";
import { AddRefactorColumnDialog } from "./AddRefactorColumnDialog";

vi.mock("@/lib/i18n", () => ({
  useTranslation: () => ({
    t: {
      refactor: new Proxy({}, { get: (_target, key) => String(key) }),
    },
  }),
  useStatusLabel: () => "Done",
}));

afterEach(() => {
  cleanup();
  document.body.replaceChildren();
});

function appendAppMain() {
  const appMain = document.createElement("main");
  appMain.dataset.testid = "app-main";
  document.body.append(appMain);
  return appMain;
}

describe("Refactor workspace dialogs", () => {
  it("renders the add-column dialog within app-main and keeps existing close behavior", async () => {
    const appMain = appendAppMain();
    const onClose = vi.fn();

    render(
      <AddRefactorColumnDialog
        open
        onClose={onClose}
        existingStatuses={[]}
        onAdd={vi.fn()}
      />,
    );

    const dialog = await screen.findByRole("dialog");
    const panel = screen.getByTestId("add-refactor-column-panel");

    expect(appMain.contains(dialog)).toBe(true);
    expect(dialog.className).toContain("absolute");
    expect(dialog.className).not.toContain("fixed");
    expect(panel.className).toContain("h-full");
    expect(panel.className).toContain("w-full");
    expect(panel.className).toContain("max-w-none");

    fireEvent.click(screen.getByRole("button", { name: "close" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("uses a bounded viewport fallback for the add-column dialog", async () => {
    render(
      <AddRefactorColumnDialog
        open
        onClose={vi.fn()}
        existingStatuses={[]}
        onAdd={vi.fn()}
      />,
    );

    const dialog = await screen.findByRole("dialog");
    const panel = screen.getByTestId("add-refactor-column-panel");

    expect(document.body.contains(dialog)).toBe(true);
    expect(dialog.className).toContain("fixed");
    expect(dialog.className).toContain("items-center");
    expect(dialog.className).toContain("justify-center");
    expect(panel.className).toContain("h-[min(88vh,860px)]");
    expect(panel.className).toContain("w-[min(94vw,1200px)]");
  });

  it("renders the add-cards dialog and scrollable list within app-main", async () => {
    const appMain = appendAppMain();
    const onClose = vi.fn();

    render(
      <AddRefactorCardsDialog
        open
        onClose={onClose}
        doneWorkItems={[]}
        alreadyInRound={new Set()}
        onAdd={vi.fn()}
      />,
    );

    const dialog = await screen.findByRole("dialog");
    const panel = screen.getByTestId("refactor-add-panel");
    const list = screen.getByTestId("refactor-add-list");

    expect(appMain.contains(dialog)).toBe(true);
    expect(dialog.className).toContain("absolute");
    expect(panel.className).toContain("h-full");
    expect(panel.className).toContain("w-full");
    expect(panel.className).toContain("max-w-none");
    expect(list.className).toContain("min-h-0");
    expect(list.className).toContain("overflow-y-auto");

    fireEvent.click(screen.getByRole("button", { name: /cancel/i }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("uses a bounded viewport fallback for the add-cards dialog", async () => {
    render(
      <AddRefactorCardsDialog
        open
        onClose={vi.fn()}
        doneWorkItems={[]}
        alreadyInRound={new Set()}
        onAdd={vi.fn()}
      />,
    );

    const dialog = await screen.findByRole("dialog");
    const panel = screen.getByTestId("refactor-add-panel");

    expect(document.body.contains(dialog)).toBe(true);
    expect(dialog.className).toContain("fixed");
    expect(dialog.className).toContain("items-center");
    expect(dialog.className).toContain("justify-center");
    expect(panel.className).toContain("h-[min(88vh,860px)]");
    expect(panel.className).toContain("w-[min(94vw,1200px)]");
  });
});
