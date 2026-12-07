/*
@cypher schema=1 source_sha256=a74065c6ee1052e56ccc3643edfcc35193c7c284dc236375521ddcba621717ce
MERGE (self:File {path:"frontend/src/components/nav/__tests__/AppMatrixDrawer.test.tsx"})
MERGE (suite:Symbol {id:"frontend/src/components/nav/__tests__/AppMatrixDrawer.test.tsx::AppMatrixDrawer navigation pin controls",kind:"suite"})
MERGE (renderMatrix:Symbol {id:"frontend/src/components/nav/__tests__/AppMatrixDrawer.test.tsx::renderMatrix",kind:"function"})
MERGE (nonePinned:Symbol {id:"frontend/src/components/nav/__tests__/AppMatrixDrawer.test.tsx::pins every group tab when none are in the header",kind:"test"})
MERGE (partialPinned:Symbol {id:"frontend/src/components/nav/__tests__/AppMatrixDrawer.test.tsx::shows mixed state and pins only missing group tabs",kind:"test"})
MERGE (allPinned:Symbol {id:"frontend/src/components/nav/__tests__/AppMatrixDrawer.test.tsx::unpins all group tabs when the group is fully in the header",kind:"test"})
MERGE (bothPinned:Symbol {id:"frontend/src/components/nav/__tests__/AppMatrixDrawer.test.tsx::keeps the group control when all group tabs are pinned in both destinations",kind:"test"})
MERGE (sidebarCrossPin:Symbol {id:"frontend/src/components/nav/__tests__/AppMatrixDrawer.test.tsx::keeps a sidebar-pinned card available for the header",kind:"test"})
MERGE (headerCrossPin:Symbol {id:"frontend/src/components/nav/__tests__/AppMatrixDrawer.test.tsx::keeps a header-pinned card available for the sidebar",kind:"test"})
MERGE (component:Symbol {id:"frontend/src/components/nav/AppMatrixDrawer.tsx::AppMatrixDrawer",kind:"component"})
MERGE (store:Symbol {id:"frontend/src/lib/nav/navStore.ts::useNavStore",kind:"variable"})
MERGE (groups:Symbol {id:"frontend/src/lib/nav/registry.ts::MODULE_GROUPS",kind:"constant"})
MERGE (provider:File {path:"frontend/src/lib/i18n/index.ts"})
MERGE (testingLibrary:ExternalService {name:"@testing-library/react"})
MERGE (vitest:ExternalService {name:"vitest"})
MERGE (nextLink:ExternalService {name:"next/link"})
MERGE (self)-[:DEFINES]->(suite)
MERGE (suite)-[:DEFINES]->(nonePinned)
MERGE (suite)-[:DEFINES]->(partialPinned)
MERGE (suite)-[:DEFINES]->(allPinned)
MERGE (suite)-[:DEFINES]->(bothPinned)
MERGE (suite)-[:DEFINES]->(sidebarCrossPin)
MERGE (suite)-[:DEFINES]->(headerCrossPin)
MERGE (self)-[:DEFINES]->(renderMatrix)
MERGE (self)-[:IMPORTS]->(component)
MERGE (self)-[:IMPORTS]->(store)
MERGE (self)-[:IMPORTS]->(groups)
MERGE (self)-[:IMPORTS]->(provider)
MERGE (self)-[:IMPORTS]->(testingLibrary)
MERGE (self)-[:IMPORTS]->(vitest)
MERGE (self)-[:IMPORTS]->(nextLink)
MERGE (suite)-[:TESTS]->(component)
MERGE (renderMatrix)-[:CALLS]->(store)
MERGE (renderMatrix)-[:WRITES]->(store)
MERGE (renderMatrix)-[:CALLS]->(:ExternalService {name:"@testing-library/react.render"})
MERGE (nonePinned)-[:READS]->(groups)
MERGE (nonePinned)-[:USES]->(store)
MERGE (partialPinned)-[:READS]->(groups)
MERGE (partialPinned)-[:USES]->(store)
MERGE (allPinned)-[:READS]->(groups)
MERGE (allPinned)-[:USES]->(store)
MERGE (bothPinned)-[:READS]->(groups)
MERGE (bothPinned)-[:USES]->(store)
MERGE (sidebarCrossPin)-[:USES]->(store)
MERGE (sidebarCrossPin)-[:TESTS]->(component)
MERGE (headerCrossPin)-[:USES]->(store)
MERGE (headerCrossPin)-[:TESTS]->(component)
MERGE (nonePinned)-[:CALLS]->(renderMatrix)
MERGE (nonePinned)-[:CALLS]->(store)
MERGE (partialPinned)-[:CALLS]->(renderMatrix)
MERGE (partialPinned)-[:CALLS]->(store)
MERGE (allPinned)-[:CALLS]->(renderMatrix)
MERGE (allPinned)-[:CALLS]->(store)
MERGE (bothPinned)-[:CALLS]->(renderMatrix)
MERGE (bothPinned)-[:CALLS]->(store)
MERGE (sidebarCrossPin)-[:CALLS]->(renderMatrix)
MERGE (sidebarCrossPin)-[:CALLS]->(store)
MERGE (headerCrossPin)-[:CALLS]->(renderMatrix)
MERGE (headerCrossPin)-[:CALLS]->(store)
MERGE (nonePinned)-[:CALLS]->(testingLibrary)
MERGE (partialPinned)-[:CALLS]->(testingLibrary)
MERGE (allPinned)-[:CALLS]->(testingLibrary)
MERGE (bothPinned)-[:CALLS]->(testingLibrary)
MERGE (sidebarCrossPin)-[:CALLS]->(testingLibrary)
MERGE (headerCrossPin)-[:CALLS]->(testingLibrary)
MERGE (nonePinned)-[:CALLS]->(vitest)
MERGE (partialPinned)-[:CALLS]->(vitest)
MERGE (allPinned)-[:CALLS]->(vitest)
MERGE (bothPinned)-[:CALLS]->(vitest)
MERGE (sidebarCrossPin)-[:CALLS]->(vitest)
MERGE (headerCrossPin)-[:CALLS]->(vitest)
@endcypher
*/
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { AnchorHTMLAttributes, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppMatrixDrawer } from "../AppMatrixDrawer";
import { I18nProvider } from "@/lib/i18n";
import { useNavStore } from "@/lib/nav/navStore";
import { MODULE_GROUPS } from "@/lib/nav/registry";

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...props
  }: AnchorHTMLAttributes<HTMLAnchorElement> & {
    href: string;
    children: ReactNode;
  }) => <a href={href} {...props}>{children}</a>,
}));

const taskGroup = MODULE_GROUPS.find((group) => group.id === "tasks");

function renderMatrix(headerTabIds: string[], sidebarItemIds: string[]) {
  if (!taskGroup) throw new Error("tasks module group is missing");
  useNavStore.getState().resetToDefault();
  useNavStore.setState({
    isMatrixOpen: true,
    headerTabIds,
    sidebarItemIds,
  });

  return render(
    <I18nProvider initialLanguage="en">
      <AppMatrixDrawer />
    </I18nProvider>,
  );
}

describe("AppMatrixDrawer navigation pin controls", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
  });

  it("pins every group tab when none are in the header and leaves sidebar pins alone", () => {
    if (!taskGroup) throw new Error("tasks module group is missing");
    renderMatrix([], ["projects"]);

    const control = screen.getByTestId("matrix-group-add-tasks");
    expect(control).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(control);

    expect(useNavStore.getState().headerTabIds).toEqual(taskGroup.tabs);
    expect(useNavStore.getState().sidebarItemIds).toEqual(["projects"]);
  });

  it("shows mixed state and pins only missing group tabs", () => {
    if (!taskGroup) throw new Error("tasks module group is missing");
    renderMatrix(["projects"], ["kanban"]);

    const control = screen.getByTestId("matrix-group-add-tasks");
    expect(control).toHaveAttribute("aria-pressed", "mixed");
    fireEvent.click(control);

    expect(useNavStore.getState().headerTabIds).toEqual(taskGroup.tabs);
    expect(useNavStore.getState().sidebarItemIds).toEqual(["kanban"]);
  });

  it("unpins all group tabs when the group is fully in the header", () => {
    if (!taskGroup) throw new Error("tasks module group is missing");
    renderMatrix(taskGroup.tabs, ["projects"]);

    const control = screen.getByTestId("matrix-group-add-tasks");
    expect(control).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(control);

    expect(useNavStore.getState().headerTabIds).toEqual([]);
    expect(useNavStore.getState().sidebarItemIds).toEqual(["projects"]);
  });

  it("keeps the group control when all group tabs are pinned in both destinations", () => {
    if (!taskGroup) throw new Error("tasks module group is missing");
    renderMatrix(taskGroup.tabs, taskGroup.tabs);

    const group = screen.getByTestId("matrix-group-tasks");
    const control = screen.getByTestId("matrix-group-add-tasks");
    expect(control).toHaveAttribute("aria-pressed", "true");
    expect(group.querySelectorAll("a")).toHaveLength(0);

    fireEvent.click(control);

    expect(useNavStore.getState().headerTabIds).toEqual([]);
    expect(useNavStore.getState().sidebarItemIds).toEqual(taskGroup.tabs);
  });

  it("keeps a sidebar-pinned card available for the header", () => {
    renderMatrix([], ["kanban"]);
    fireEvent.click(screen.getByTestId("matrix-view-all"));

    expect(screen.getByTestId("matrix-card-kanban")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("pin-header-kanban"));

    expect(useNavStore.getState().sidebarItemIds).toEqual(["kanban"]);
    expect(useNavStore.getState().headerTabIds).toEqual(["kanban"]);
    expect(screen.queryByTestId("matrix-card-kanban")).not.toBeInTheDocument();
  });

  it("keeps a header-pinned card available for the sidebar", () => {
    renderMatrix(["kanban"], []);
    fireEvent.click(screen.getByTestId("matrix-view-all"));

    expect(screen.getByTestId("matrix-card-kanban")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("pin-sidebar-kanban"));

    expect(useNavStore.getState().headerTabIds).toEqual(["kanban"]);
    expect(useNavStore.getState().sidebarItemIds).toEqual(["kanban"]);
    expect(screen.queryByTestId("matrix-card-kanban")).not.toBeInTheDocument();
  });
});
