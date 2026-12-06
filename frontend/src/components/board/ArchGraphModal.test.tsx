/*
@cypher schema=1 source_sha256=c0c9f9eee4424566ff8a48b04536cd74d5929f75e6c5eae80b5a821c69ea99cb
MERGE (self:File {path:"frontend/src/components/board/ArchGraphModal.test.tsx"})
MERGE (component:File {path:"frontend/src/components/board/ArchGraphModal.tsx"})
MERGE (suite:Symbol {id:"frontend/src/components/board/ArchGraphModal.test.tsx::ArchGraphModal main-area portal",kind:"test_suite"})
MERGE (host_test:Symbol {id:"frontend/src/components/board/ArchGraphModal.test.tsx::portals to app-main",kind:"test"})
MERGE (fallback_test:Symbol {id:"frontend/src/components/board/ArchGraphModal.test.tsx::uses viewport fallback",kind:"test"})
MERGE (escape_test:Symbol {id:"frontend/src/components/board/ArchGraphModal.test.tsx::closes on Escape",kind:"test"})
MERGE (self)-[:DEFINES]->(suite)
MERGE (suite)-[:TESTS]->(component)
MERGE (suite)-[:CONTAINS]->(host_test)
MERGE (suite)-[:CONTAINS]->(fallback_test)
MERGE (suite)-[:CONTAINS]->(escape_test)
@endcypher
*/
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ArchGraphModal } from "./ArchGraphModal";
import type { WorkItem, Uuid } from "@/types/ids";

const mocks = vi.hoisted(() => ({
  mutate: vi.fn(),
  reset: vi.fn(),
  refetch: vi.fn(),
}));

vi.mock("@tanstack/react-query", () => ({
  useMutation: () => ({ mutate: mocks.mutate, reset: mocks.reset, data: undefined, isPending: false, isError: false, error: null }),
  useQuery: () => ({ data: undefined, isError: false, error: null, refetch: mocks.refetch }),
}));

const workItem = {
  id: "work-item-1",
  key: "STAR-1",
  title: "Architecture graph boundary",
} as WorkItem;

function renderModal() {
  const onClose = vi.fn();
  render(<ArchGraphModal open onClose={onClose} workItem={workItem} tenantId={"tenant-1" as Uuid} />);
  return onClose;
}

describe("ArchGraphModal workspace boundary", () => {
  beforeEach(() => {
    mocks.mutate.mockReset();
    mocks.reset.mockReset();
    mocks.refetch.mockReset();
  });

  afterEach(() => {
    cleanup();
    document.body.innerHTML = "";
  });

  it("portals into app-main and fills its available responsive bounds", () => {
    const appMain = document.createElement("main");
    appMain.dataset.testid = "app-main";
    document.body.appendChild(appMain);

    renderModal();

    const modal = screen.getByTestId("arch-graph-modal");
    const content = screen.getByTestId("arch-graph-modal-content");

    expect(modal.parentElement).toBe(appMain);
    expect(modal.getAttribute("data-modal-host")).toBe("app-main");
    expect(modal.className).toContain("absolute");
    expect(content.style.width).toBe("100%");
    expect(content.style.height).toBe("100%");
    expect(content.style.minWidth).toBe("0px");
    expect(content.style.minHeight).toBe("0px");
  });

  it("uses a viewport-sized fallback when app-main is absent", () => {
    renderModal();

    const modal = screen.getByTestId("arch-graph-modal");
    const content = screen.getByTestId("arch-graph-modal-content");

    expect(modal.parentElement).toBe(document.body);
    expect(modal.getAttribute("data-modal-host")).toBe("viewport");
    expect(modal.className).toContain("fixed");
    expect(content.style.width).toBe("min(94vw, 1400px)");
    expect(content.style.height).toBe("min(88vh, 900px)");
    expect(content.style.minWidth).toBe("0px");
    expect(content.style.minHeight).toBe("0px");
  });

  it("closes through the existing Escape handler", () => {
    const onClose = renderModal();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
