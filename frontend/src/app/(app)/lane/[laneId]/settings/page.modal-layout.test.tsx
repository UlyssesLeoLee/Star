/*
@cypher schema=1 source_sha256=290726a54abc92dffb14fd7d182e06957457a844052668d8beb952b88c0cad22
MERGE (self:File {path:"frontend/src/app/(app)/lane/[laneId]/settings/page.modal-layout.test.tsx"})
MERGE (suite:Symbol {id:"frontend/src/app/(app)/lane/[laneId]/settings/page.modal-layout.test.tsx::laneSettingsModalLayout", kind:"function"})
MERGE (portalTest:Symbol {id:"frontend/src/app/(app)/lane/[laneId]/settings/page.modal-layout.test.tsx::assertPortalHost", kind:"function"})
MERGE (sizeTest:Symbol {id:"frontend/src/app/(app)/lane/[laneId]/settings/page.modal-layout.test.tsx::assertWorkspaceSize", kind:"function"})
MERGE (missingHostTest:Symbol {id:"frontend/src/app/(app)/lane/[laneId]/settings/page.modal-layout.test.tsx::assertMissingHostFailsClosed", kind:"function"})
MERGE (automationBriefTest:Symbol {id:"frontend/src/app/(app)/lane/[laneId]/settings/page.modal-layout.test.tsx::assertAutomationAndBrief", kind:"function"})
MERGE (route:File {path:"frontend/src/app/(app)/lane/[laneId]/settings/page.tsx"})
MERGE (self)-[:DEFINES]->(suite)
MERGE (self)-[:DEFINES]->(portalTest)
MERGE (self)-[:DEFINES]->(sizeTest)
MERGE (self)-[:DEFINES]->(missingHostTest)
MERGE (self)-[:DEFINES]->(automationBriefTest)
MERGE (self)-[:TESTS]->(route)
@endcypher
*/
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const routeSource = readFileSync(
  resolve(process.cwd(), "src/app/(app)/lane/[laneId]/settings/page.tsx"),
  "utf8",
);
const modalStart = routeSource.indexOf("function GitOperationModal(");
const modalEnd = routeSource.indexOf("// Main Page", modalStart);
const modalSource = routeSource.slice(modalStart, modalEnd);
const automationSource = readFileSync(
  resolve(process.cwd(), "../scripts/automation/ui_lane_settings_modal_layout.py"),
  "utf8",
);
const briefSource = readFileSync(
  resolve(process.cwd(), "../docs/briefs/ui-lane-settings-modal-layout-20261206.md"),
  "utf8",
);

function assertPortalHost() {
  expect(routeSource.match(/^import \{ createPortal \} from "react-dom";$/gm)).toHaveLength(1);
  expect(routeSource).toContain("document.querySelector<HTMLElement>('[data-testid=\"app-main\"]')");
  expect(routeSource).toContain("return createPortal(");
  expect(routeSource).toMatch(/@cypher schema=1 source_sha256=[0-9a-f]{64}/);
  expect(routeSource).toContain("modalHost,");
  expect(modalSource).not.toContain("fixed inset-0");
}

function assertWorkspaceSize() {
  expect(routeSource).toContain('className="absolute inset-0 z-50 flex min-h-0 w-full bg-black/60"');
  expect(modalSource).not.toContain("h-[calc(100vh-76px)]");
  expect(routeSource).toContain("anime-panel anime-chamfer flex h-full min-h-0 w-full max-w-none flex-col overflow-hidden");
  expect(routeSource).toContain("min-h-0 flex-1 overflow-auto p-4");
  expect(routeSource).not.toContain("max-w-2xl");
  expect(routeSource).not.toContain("max-h-[70vh]");
}

function assertMissingHostFailsClosed() {
  expect(routeSource).toContain("if (!open || !modalHost) return null;");
  expect(routeSource).toContain("setModalHost(document.querySelector<HTMLElement>('[data-testid=\"app-main\"]'));");
}

function assertAutomationAndBrief() {
  expect(automationSource).toContain("REQUIRED_AUTOMATION_MARKERS");
  expect(automationSource).toContain("REQUIRED_BRIEF_MARKERS");
  expect(automationSource).toContain("missing_automation");
  expect(automationSource).toContain("missing_brief");
  expect(briefSource).toContain("## Verification limits");
  expect(briefSource).toContain("OPEN / NOT_RUN");
}

function laneSettingsModalLayout() {
  it("portals to the central AppShell workspace", assertPortalHost);
  it("fills the workspace height and keeps scrolling inside the dialog", assertWorkspaceSize);
  it("fails closed when the central host is unavailable", assertMissingHostFailsClosed);
  it("checks its automation and documents verification limits", assertAutomationAndBrief);
}

describe("Lane Settings Git result modal layout", laneSettingsModalLayout);
