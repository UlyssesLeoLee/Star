#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# @cypher schema=1 source_sha256=5460772352e3f948b58f4f655c32b4759105d0e30fde1cdf03153d13ebec557a
# MERGE (self:File {path:"scripts/automation/ui_agent_new_tab_modal.py"})
# MERGE (transform:Function {id:"scripts/automation/ui_agent_new_tab_modal.py::transform",language:"python",visibility:"private"})
# MERGE (replace_once:Function {id:"scripts/automation/ui_agent_new_tab_modal.py::replace_once_or_done",language:"python",visibility:"private"})
# MERGE (main:Function {id:"scripts/automation/ui_agent_new_tab_modal.py::main",language:"python",visibility:"private"})
# MERGE (self)-[:DEFINES]->(transform)
# MERGE (self)-[:DEFINES]->(replace_once)
# MERGE (self)-[:DEFINES]->(main)
# MERGE (main)-[:CALLS]->(transform)
# MERGE (transform)-[:CALLS]->(replace_once)
# @endcypher
"""Idempotently move NewTabModal into the app-main host and size it to that host."""

from __future__ import annotations

import argparse
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[2]
TARGET = ROOT / "frontend/src/components/agent-windows/NewTabModal.tsx"
HEADER = "\n".join([
    "/" + "*",
    "@" + "cypher schema=1 source_sha256=0000000000000000000000000000000000000000000000000000000000000000",
    'MERGE (self:File {path:"frontend/src/components/agent-windows/NewTabModal.tsx"})',
    'MERGE (component:Symbol {id:"frontend/src/components/agent-windows/NewTabModal.tsx::NewTabModal",kind:"component"})',
    'MERGE (portalRoot:Variable {id:"frontend/src/components/agent-windows/NewTabModal.tsx::portalRoot",kind:"state"})',
    'MERGE (appMain:DomBoundary {id:"data-testid=app-main",kind:"portal-host"})',
    'MERGE (createPortal:ExternalService {name:"react-dom/createPortal"})',
    'MERGE (useEffect:ExternalService {name:"react/useEffect"})',
    'MERGE (self)-[:DEFINES]->(component)',
    'MERGE (self)-[:DEFINES]->(portalRoot)',
    'MERGE (component)-[:CALLS]->(createPortal)',
    'MERGE (component)-[:CALLS]->(useEffect)',
    'MERGE (component)-[:READS]->(appMain)',
    'MERGE (component)-[:USES]->(portalRoot)',
    "@" + "endcypher",
    "*" + "/",
    "",
])

def replace_once_or_done(source: str, old: str, new: str, marker: str, label: str) -> str:
    if marker in source:
        return source
    count = source.count(old)
    if count != 1:
        raise ValueError(f"{label}: expected one exact source block, found {count}")
    return source.replace(old, new, 1)


def insert_after_once(source: str, anchor: str, addition: str, marker: str, label: str) -> str:
    if marker in source:
        return source
    count = source.count(anchor)
    if count != 1:
        raise ValueError(f"{label}: expected one insertion anchor, found {count}")
    return source.replace(anchor, anchor + addition, 1)


def transform(source: str) -> str:
    if "@cypher schema=1" not in source:
        source = HEADER + source
    elif "NewTabModal.tsx::NewTabModal" not in source:
        raise ValueError("NewTabModal has an unrelated Cypher header; refusing to replace it")

    source = replace_once_or_done(
        source,
        'import { useState } from "react";',
        'import { useEffect, useState } from "react";\nimport { createPortal } from "react-dom";',
        'import { createPortal } from "react-dom";',
        "React imports",
    )

    source = insert_after_once(
        source,
        '  const [label, setLabel] = useState("");\n',
        """  const [portalRoot, setPortalRoot] = useState<{ target: HTMLElement; inAppMain: boolean } | null>(null);
  useEffect(() => {
    const appMain = document.querySelector<HTMLElement>('[data-testid="app-main"]');
    setPortalRoot({ target: appMain ?? document.body, inAppMain: appMain !== null });
  }, []);

""",
        "const [portalRoot, setPortalRoot]",
        "portal host discovery",
    )

    old_open = """  return (
    <div
      className="fixed inset-0 bg-black/40 flex items-center justify-center z-50"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-[480px] border-2 border-[var(--cel-ink)] bg-[color:var(--color-surface)] shadow-[8px_8px_0px_0px_var(--cel-ink),0_25px_50px_-12px_rgba(0,0,0,0.4)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
"""
    new_open = """  if (!portalRoot) return null;

  return createPortal(
    <div
      data-testid="new-tab-modal-backdrop"
      className={portalRoot.inAppMain ? "absolute inset-0 z-50 flex items-center justify-center bg-black/40 p-3 sm:p-6" : "fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-3 sm:p-6"}
      onClick={onClose}
    >
      <div
        data-testid="new-tab-modal-dialog"
        className="flex max-h-full w-full max-w-2xl flex-col overflow-hidden border-2 border-[var(--cel-ink)] bg-[color:var(--color-surface)] shadow-[8px_8px_0px_0px_var(--cel-ink),0_25px_50px_-12px_rgba(0,0,0,0.4)]"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-tab-modal-title"
      >
"""
    source = replace_once_or_done(source, old_open, new_open, 'data-testid="new-tab-modal-backdrop"', "modal portal boundary")

    source = replace_once_or_done(
        source,
        '<h2 className="text-sm font-semibold">{step === "select" ? "选择 CLI Agent" : "命名 Tab"}</h2>',
        '<h2 id="new-tab-modal-title" className="text-sm font-semibold">{step === "select" ? "选择 CLI Agent" : "命名 Tab"}</h2>',
        'id="new-tab-modal-title"',
        "accessible dialog title",
    )

    source = replace_once_or_done(
        source,
        'className="p-3 max-h-[400px] overflow-y-auto"',
        'className="min-h-0 flex-1 overflow-y-auto p-3"',
        'className="min-h-0 flex-1 overflow-y-auto p-3"',
        "profile list sizing",
    )
    source = replace_once_or_done(
        source,
        '<div className="p-4">',
        '<div className="min-h-0 flex-1 overflow-y-auto p-4">',
        '<div className="min-h-0 flex-1 overflow-y-auto p-4">',
        "name form sizing",
    )
    source = replace_once_or_done(
        source,
        """      </div>
    </div>
  );
}
""",
        """      </div>
    </div>,
    portalRoot.target,
  );
}
""",
        "portalRoot.target,",
        "portal mount",
    )
    return source


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--apply", action="store_true", help="apply the guarded source transformation")
    mode.add_argument("--check", action="store_true", help="verify the transformation is already applied")
    args = parser.parse_args()

    source = TARGET.read_text(encoding="utf-8")
    transformed = transform(source)
    if args.check:
        if transformed != source:
            print("NewTabModal workspace-boundary change is not applied.", file=sys.stderr)
            return 1
        print("NewTabModal workspace-boundary change is current.")
        return 0

    if transformed == source:
        print("NewTabModal workspace-boundary change already applied.")
        return 0
    TARGET.write_text(transformed, encoding="utf-8")
    print(f"Updated {TARGET.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

