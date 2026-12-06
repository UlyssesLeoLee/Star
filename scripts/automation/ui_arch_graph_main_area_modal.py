#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# @cypher schema=1 source_sha256=08a2d29d3d0e4eefbda1bc2d8c7ed0497ecaa6137d51b18ec6c513f68de29780
# MERGE (self:File {path:"scripts/automation/ui_arch_graph_main_area_modal.py"})
# MERGE (main:Symbol {id:"scripts/automation/ui_arch_graph_main_area_modal.py::main",kind:"function"})
# MERGE (patch_source:Symbol {id:"scripts/automation/ui_arch_graph_main_area_modal.py::patch_source",kind:"function"})
# MERGE (replace_once:Symbol {id:"scripts/automation/ui_arch_graph_main_area_modal.py::replace_once",kind:"function"})
# MERGE (main)-[:CALLS]->(patch_source)
# MERGE (patch_source)-[:CALLS]->(replace_once)
# MERGE (self)-[:DEFINES]->(main)
# MERGE (self)-[:DEFINES]->(patch_source)
# MERGE (self)-[:DEFINES]->(replace_once)
# @endcypher
"""Idempotent Architecture Graph modal main-area integration."""

from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "frontend/src/components/board/ArchGraphModal.tsx"
TEST = ROOT / "frontend/src/components/board/ArchGraphModal.test.tsx"
ZERO_HASH = "0" * 64

CYPHER_MARKER = "@" + "cypher"
END_CYPHER_MARKER = "@" + "endcypher"

SOURCE_HEADER = """/*
""" + CYPHER_MARKER + " schema=1 source_sha256=" + ZERO_HASH + """
MERGE (self:File {path:"frontend/src/components/board/ArchGraphModal.tsx"})
MERGE (component:Symbol {id:"frontend/src/components/board/ArchGraphModal.tsx::ArchGraphModal",kind:"component"})
MERGE (props:Symbol {id:"frontend/src/components/board/ArchGraphModal.tsx::ArchGraphModalProps",kind:"interface"})
MERGE (trigger:Symbol {id:"frontend/src/components/board/ArchGraphModal.tsx::useArchGraphTrigger",kind:"hook"})
MERGE (build_stylesheet:Symbol {id:"frontend/src/components/board/ArchGraphModal.tsx::buildStylesheet",kind:"function"})
MERGE (build_elements:Symbol {id:"frontend/src/components/board/ArchGraphModal.tsx::buildElements",kind:"function"})
MERGE (refresh_button:Symbol {id:"frontend/src/components/board/ArchGraphModal.tsx::RefreshButton",kind:"component"})
MERGE (query_selector:ExternalService {name:"document.querySelector"})
MERGE (react_portal:ExternalService {name:"react-dom.createPortal"})
MERGE (store_hook:ExternalService {name:"useStore"})
MERGE (app_main:Element {id:"AppShell::app-main",kind:"dom_element"})
MERGE (self)-[:DEFINES]->(component)
MERGE (self)-[:DEFINES]->(props)
MERGE (self)-[:DEFINES]->(trigger)
MERGE (self)-[:DEFINES]->(build_stylesheet)
MERGE (self)-[:DEFINES]->(build_elements)
MERGE (self)-[:DEFINES]->(refresh_button)
MERGE (component)-[:CALLS]->(query_selector)
MERGE (component)-[:CALLS]->(react_portal)
MERGE (trigger)-[:CALLS]->(store_hook)
MERGE (component)-[:USES]->(app_main)
""" + END_CYPHER_MARKER + """
*/
"""
TEST_SOURCE = """/*
""" + CYPHER_MARKER + " schema=1 source_sha256=" + ZERO_HASH + """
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
""" + END_CYPHER_MARKER + """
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
"""

def replace_once(text: str, old: str, new: str, label: str) -> str:
    new_count = text.count(new) if new else 0
    if new and new_count == 1:
        return text
    if new_count > 1:
        raise ValueError("{}: new anchor is duplicated ({})".format(label, new_count))
    count = text.count(old)
    if count == 1:
        return text.replace(old, new, 1)
    if count == 0 and not new:
        return text
    raise ValueError("{}: expected exactly one old or new anchor; old={}, new={}".format(label, count, new_count))


def patch_source(text: str) -> str:
    if text.startswith('"use client";'):
        text = SOURCE_HEADER + "\n" + text
    elif not text.startswith("/*\n" + CYPHER_MARKER + " schema=1 ") or "ArchGraphModal.tsx::ArchGraphModal" not in text[:2200]:
        raise ValueError("ArchGraphModal header/source drift")
    text = replace_once(
        text,
        "// ---- size (per ADR-0041 §2.3.2) ----\nconst MODAL_W_RATIO = 0.8;\nconst MODAL_H_RATIO = 0.8;\nconst MIN_W = 800;\nconst MIN_H = 600;",
        "// ---- portal host and viewport fallback sizing ----\nconst APP_MAIN_SELECTOR = '[data-testid=\"app-main\"]';",
        "replace viewport-only size constants",
    )
    text = replace_once(
        text,
        "  const lastFingerprintRef = useRef<string | null>(null);\n",
        """  const lastFingerprintRef = useRef<string | null>(null);
  const [portalRoot, setPortalRoot] = useState<{ target: HTMLElement; inAppMain: boolean } | null>(null);

  useEffect(() => {
    const appMain = document.querySelector<HTMLElement>(APP_MAIN_SELECTOR);
    setPortalRoot({ target: appMain ?? document.body, inAppMain: appMain !== null });
  }, []);
""",
        "resolve main-area portal host",
    )
    text = replace_once(text, 'if (!open || typeof window === "undefined") return null;', 'if (!open || typeof window === "undefined" || !portalRoot) return null;', "wait for portal host")
    text = replace_once(
        text,
        '      data-testid="arch-graph-modal"\n',
        '      data-testid="arch-graph-modal"\n      data-modal-host={portalRoot.inAppMain ? "app-main" : "viewport"}\n',
        "expose selected portal host",
    )
    text = replace_once(
        text,
        '      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm"',
        '      className={clsx(portalRoot.inAppMain ? "absolute" : "fixed", "inset-0 z-50 flex min-h-0 min-w-0 items-center justify-center overflow-hidden bg-black/70 p-2 backdrop-blur-sm sm:p-3")}',
        "contain overlay within selected host",
    )
    old_style = (
        '        className="card flex flex-col shadow-2xl"\n'
        "        style={{\n"
        '          width: ' + chr(96) + "min($" + "{MODAL_W_RATIO * 100}vw, 1400px)" + chr(96) + ",\n"
        '          height: ' + chr(96) + "min($" + "{MODAL_H_RATIO * 100}vh, 900px)" + chr(96) + ",\n"
        "          minWidth: MIN_W, minHeight: MIN_H,\n"
        "        }}"
    )
    new_style = """        className="card flex min-h-0 min-w-0 flex-col overflow-hidden shadow-2xl"
        style={{
          width: portalRoot.inAppMain ? "100%" : "min(94vw, 1400px)",
          height: portalRoot.inAppMain ? "100%" : "min(88vh, 900px)",
          minWidth: 0,
          minHeight: 0,
          maxWidth: "100%",
          maxHeight: "100%",
        }}"""
    text = replace_once(text, old_style, new_style, "fit dialog to selected host")
    text = replace_once(text, "    document.body,\n", "    portalRoot.target,\n", "portal into selected host")
    return text


def normalize_hash(text: str) -> str:
    return re.sub(r"source_sha256=[0-9a-f]{64}", "source_sha256=" + ZERO_HASH, text)


def write_if_changed(path: Path, text: str) -> bool:
    if path.exists():
        current = path.read_text(encoding="utf-8")
        if normalize_hash(current) == normalize_hash(text):
            return False
        raise ValueError("{} exists but differs from expected content".format(path))
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8", newline="\n")
    return True


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group(required=True)
    modes.add_argument("--apply", action="store_true")
    modes.add_argument("--check", action="store_true")
    args = parser.parse_args()

    current = SOURCE.read_text(encoding="utf-8")
    expected = patch_source(current)
    if args.apply:
        if expected != current:
            SOURCE.write_text(expected, encoding="utf-8", newline="\n")
        test_created = write_if_changed(TEST, TEST_SOURCE)
        print("Architecture Graph modal main-area patch applied; test_created={}".format(test_created))
        return 0

    test_matches = TEST.exists() and normalize_hash(TEST.read_text(encoding="utf-8")) == normalize_hash(TEST_SOURCE)
    if expected != current or not test_matches:
        print("Architecture Graph modal patch is incomplete; run --apply", file=sys.stderr)
        return 1
    print("Architecture Graph modal main-area patch check passed")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
