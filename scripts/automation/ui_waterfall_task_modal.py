#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# @cypher schema=1 source_sha256=1d29ef485ea48c258fe5f67e31b85f79c60326e85a70085fe0c964577400dcc4
# MERGE (self:File {path:"scripts/automation/ui_waterfall_task_modal.py"})
# MERGE (transform:Symbol {id:"scripts/automation/ui_waterfall_task_modal.py::transform_component",kind:"function"})
# MERGE (run:Symbol {id:"scripts/automation/ui_waterfall_task_modal.py::run",kind:"function"})
# MERGE (main:Symbol {id:"scripts/automation/ui_waterfall_task_modal.py::main",kind:"function"})
# MERGE (self)-[:DEFINES]->(transform)
# MERGE (self)-[:DEFINES]->(run)
# MERGE (self)-[:DEFINES]->(main)
# MERGE (main)-[:CALLS]->(run)
# MERGE (run)-[:CALLS]->(transform)
# @endcypher
"""Idempotently update the Waterfall task modal workspace boundary."""

from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
COMPONENT = Path("frontend/src/components/ipa-skills/WaterfallTaskCreateModal.tsx")
TEST = Path("frontend/src/components/ipa-skills/WaterfallTaskCreateModal.test.tsx")

HEADER_OLD = """MERGE (self:File {path:"frontend/src/components/ipa-skills/WaterfallTaskCreateModal.tsx"})
MERGE (modal:Function {name:"WaterfallTaskCreateModal", language:"typescript", visibility:"public"})
MERGE (self)-[:DEFINES]->(modal)"""
HEADER_NEW = """MERGE (self:File {path:"frontend/src/components/ipa-skills/WaterfallTaskCreateModal.tsx"})
MERGE (reactDom:ExternalService {name:"react-dom"})
MERGE (modal:Function {name:"WaterfallTaskCreateModal", language:"typescript", visibility:"public"})
MERGE (self)-[:IMPORTS]->(reactDom)
MERGE (self)-[:DEFINES]->(modal)"""

IMPORT_OLD = 'import { useEffect, useMemo, useState } from "react";\n'
IMPORT_NEW = IMPORT_OLD + 'import { createPortal } from "react-dom";\n'
HOOK_OLD = '  const { t, tx, language } = useTranslation();\n'
HOOK_NEW = HOOK_OLD + '''\n  const [portalRoot, setPortalRoot] = useState<{\n    target: HTMLElement;\n    inAppMain: boolean;\n  } | null>(null);\n  useEffect(() => {\n    const appMain = document.querySelector<HTMLElement>(\'[data-testid="app-main"]\');\n    setPortalRoot({ target: appMain ?? document.body, inAppMain: appMain !== null });\n  }, []);\n'''
ROOT_OLD = '''  return (\n    <div\n      data-testid="waterfall-create-task-modal"\n      role="dialog"\n      aria-modal="true"\n      aria-labelledby="waterfall-create-modal-title"\n      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"\n    >\n      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl border border-line bg-bg-card shadow-2xl">\n'''
ROOT_NEW = '''  if (!portalRoot) return null;\n\n  return createPortal(\n    <div\n      data-testid="waterfall-create-task-modal"\n      role="dialog"\n      aria-modal="true"\n      aria-labelledby="waterfall-create-modal-title"\n      className={`${portalRoot.inAppMain ? "absolute" : "fixed"} inset-0 z-50 flex min-h-0 items-center justify-center overflow-hidden bg-black/60 p-1 backdrop-blur-xs sm:p-2`}\n    >\n      <div className="flex h-full min-h-0 w-full max-w-none flex-col overflow-hidden rounded-xl border border-line bg-bg-card shadow-2xl">\n'''
FORM_OLD = '<form onSubmit={handleSubmit} className="space-y-4 px-5 py-4">'
FORM_NEW = '<form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col space-y-4 overflow-y-auto px-3 py-3 sm:px-5 sm:py-4">'
CLOSE_OLD = '''    </div>\n  );\n}\n'''
CLOSE_NEW = '''    </div>,\n    portalRoot.target,\n  );\n}\n'''

TEST_SOURCE = "/*\n@" + """cypher schema=1 source_sha256=0000000000000000000000000000000000000000000000000000000000000000
MERGE (self:File {path:"frontend/src/components/ipa-skills/WaterfallTaskCreateModal.test.tsx"})
MERGE (mainArea:Symbol {id:"frontend/src/components/ipa-skills/WaterfallTaskCreateModal.test.tsx::renders_in_app_main_and_uses_a_scrollable_workspace_frame",kind:"test"})
MERGE (fallback:Symbol {id:"frontend/src/components/ipa-skills/WaterfallTaskCreateModal.test.tsx::falls_back_to_viewport_without_app_main",kind:"test"})
MERGE (modal:Symbol {id:"frontend/src/components/ipa-skills/WaterfallTaskCreateModal.tsx::WaterfallTaskCreateModal",kind:"component"})
MERGE (self)-[:DEFINES]->(mainArea)
MERGE (self)-[:DEFINES]->(fallback)
MERGE (mainArea)-[:TESTS]->(modal)
MERGE (fallback)-[:TESTS]->(modal)
""" + "@" + """endcypher\n*/\nimport { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { I18nProvider } from "@/lib/i18n";
import type { IpaSkillEntry } from "@/lib/ipa-skills/catalog";
import type { WaterfallDirectoryStatus } from "@/lib/ipa-skills/waterfallPrompts";
import { WaterfallTaskCreateModal } from "./WaterfallTaskCreateModal";

const skill: IpaSkillEntry = {
  id: "skill-001",
  group: "planning",
  phase: "P1",
  phaseJa: "P1",
  phaseZh: "阶段一",
  index: 0,
  titleJa: "测试任务",
  type: "workflow",
  mode: "manual",
  purpose: "测试主区弹窗",
  inputs: [],
  outputs: [],
  hasHumanGate: false,
};

const directoryStatus: WaterfallDirectoryStatus = {
  kind: "ready",
  hasDirectory: true,
  directoryPath: "D:/Star/checkout",
  worktreeId: "worktree-001",
  worktreeName: "Example",
  branchName: "feature/example",
};

function renderModal() {
  return render(
    <I18nProvider initialLanguage="zh-CN">
      <WaterfallTaskCreateModal
        skill={skill}
        directoryStatus={directoryStatus}
        availableAis={[]}
        projectName="Test Project"
        onDirectoryOverride={vi.fn()}
        onCustomAiAdded={vi.fn()}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
      />
    </I18nProvider>,
  );
}

describe("WaterfallTaskCreateModal workspace bounds", () => {
  beforeEach(() => {
    document.querySelectorAll('[data-testid="app-main"]').forEach((host) => host.remove());
  });

  afterEach(() => {
    cleanup();
    document.querySelectorAll('[data-testid="app-main"]').forEach((host) => host.remove());
  });

  it("renders in app-main and uses a scrollable workspace frame", () => {
    const appMain = document.createElement("main");
    appMain.setAttribute("data-testid", "app-main");
    document.body.appendChild(appMain);

    renderModal();

    const modal = within(appMain).getByTestId("waterfall-create-task-modal");
    expect(modal).toHaveClass("absolute", "inset-0", "overflow-hidden");
    expect(modal).toHaveAttribute("aria-modal", "true");

    const frame = modal.firstElementChild;
    expect(frame).not.toBeNull();
    expect(frame).toHaveClass("h-full", "w-full", "max-w-none", "overflow-hidden");

    const form = modal.querySelector("form");
    expect(form).not.toBeNull();
    expect(form).toHaveClass("min-h-0", "flex-1", "overflow-y-auto");
  });

  it("falls back to viewport without app-main", () => {
    renderModal();

    const modal = screen.getByTestId("waterfall-create-task-modal");
    expect(modal.parentElement).toBe(document.body);
    expect(modal).toHaveClass("fixed", "inset-0");
  });
});
"""

STAMP_RE = re.compile(r"source_sha256=(?:pending|[0-9a-f]{64})")


def normalize(text: str) -> str:
    text = text.replace("\r\n", "\n")
    return STAMP_RE.sub("source_sha256=<stamp>", text)


def replace_once(text: str, old: str, new: str, label: str) -> str:
    if new in text:
        return text
    count = text.count(old)
    if count != 1:
        raise RuntimeError(f"{label}: expected one exact baseline block, found {count}")
    return text.replace(old, new, 1)


def transform_component(source: str) -> str:
    result = source
    result = replace_once(result, HEADER_OLD, HEADER_NEW, "React DOM graph import")
    result = replace_once(result, IMPORT_OLD, IMPORT_NEW, "React DOM import")
    result = replace_once(result, HOOK_OLD, HOOK_NEW, "app-main portal host")
    result = replace_once(result, ROOT_OLD, ROOT_NEW, "modal workspace frame")
    result = replace_once(result, FORM_OLD, FORM_NEW, "scrollable modal form")
    result = replace_once(result, CLOSE_OLD, CLOSE_NEW, "portal target close")
    return result


def run(apply: bool) -> None:
    component_path = ROOT / COMPONENT
    test_path = ROOT / TEST
    current = component_path.read_text(encoding="utf-8")
    expected = transform_component(current)

    existing_test = test_path.read_text(encoding="utf-8") if test_path.exists() else None
    if existing_test is not None and normalize(existing_test) != normalize(TEST_SOURCE):
        raise RuntimeError("test file exists with unexpected content; refusing to overwrite")

    if apply:
        if current != expected:
            component_path.write_text(expected, encoding="utf-8")
        if existing_test is None:
            test_path.write_text(TEST_SOURCE, encoding="utf-8")
        print("APPLY: Waterfall modal workspace boundary is current")
        return

    if current != expected:
        raise RuntimeError("component is not at the expected workspace-modal state")
    if not test_path.exists():
        raise RuntimeError("focused modal test is missing")
    if normalize(test_path.read_text(encoding="utf-8")) != normalize(TEST_SOURCE):
        raise RuntimeError("focused modal test differs from expected generated contract")
    print("CHECK: Waterfall modal workspace boundary and test are current")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--apply", action="store_true")
    mode.add_argument("--check", action="store_true")
    args = parser.parse_args()
    try:
        run(apply=args.apply)
    except (OSError, RuntimeError) as exc:
        print(f"FAIL: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
