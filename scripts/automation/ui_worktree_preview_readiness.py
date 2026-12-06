#!/usr/bin/env python3
# @cypher schema=1 source_sha256=b574c915066b1fdd77bc13f051d28698cea5e20611fa8004f9b519087d674cb3
# MERGE (self:File {path:"scripts/automation/ui_worktree_preview_readiness.py"})
# MERGE (main:Symbol {id:"scripts/automation/ui_worktree_preview_readiness.py::main",kind:"function"})
# MERGE (applyFiles:Symbol {id:"scripts/automation/ui_worktree_preview_readiness.py::apply_files",kind:"function"})
# MERGE (verifyFiles:Symbol {id:"scripts/automation/ui_worktree_preview_readiness.py::verify_files",kind:"function"})
# MERGE (transformPage:Symbol {id:"scripts/automation/ui_worktree_preview_readiness.py::transform_page",kind:"function"})
# MERGE (pageIsCurrent:Symbol {id:"scripts/automation/ui_worktree_preview_readiness.py::page_is_current",kind:"function"})
# MERGE (guardedBlock:Symbol {id:"scripts/automation/ui_worktree_preview_readiness.py::guarded_worktree_block",kind:"function"})
# MERGE (expectedFiles:Symbol {id:"scripts/automation/ui_worktree_preview_readiness.py::expected_files",kind:"function"})
# MERGE (pageTestSource:Variable {name:"PAGE_TEST_SOURCE",type:"variable",language:"python"})
# MERGE (page:File {path:"frontend/src/app/worktree/page.tsx"})
# MERGE (component:File {path:"frontend/src/components/worktree/WorktreePreviewUnavailable.tsx"})
# MERGE (test:File {path:"frontend/src/components/worktree/WorktreePreviewUnavailable.test.tsx"})
# MERGE (pageTest:File {path:"frontend/src/app/worktree/page.test.tsx"})
# MERGE (self)-[:DEFINES]->(main)
# MERGE (self)-[:DEFINES]->(applyFiles)
# MERGE (self)-[:DEFINES]->(verifyFiles)
# MERGE (self)-[:DEFINES]->(transformPage)
# MERGE (main)-[:CALLS]->(applyFiles)
# MERGE (main)-[:CALLS]->(verifyFiles)
# MERGE (applyFiles)-[:CALLS]->(expectedFiles)
# MERGE (verifyFiles)-[:CALLS]->(expectedFiles)
# MERGE (applyFiles)-[:CALLS]->(transformPage)
# MERGE (transformPage)-[:CALLS]->(pageIsCurrent)
# MERGE (pageIsCurrent)-[:CALLS]->(guardedBlock)
# MERGE (expectedFiles)-[:CALLS]->(pageIsCurrent)
# MERGE (expectedFiles)-[:READS]->(pageTestSource)
# MERGE (applyFiles)-[:WRITES]->(page)
# MERGE (applyFiles)-[:WRITES]->(component)
# MERGE (applyFiles)-[:WRITES]->(test)
# MERGE (applyFiles)-[:WRITES]->(pageTest)
# MERGE (verifyFiles)-[:READS]->(page)
# MERGE (verifyFiles)-[:READS]->(component)
# MERGE (verifyFiles)-[:READS]->(test)
# MERGE (verifyFiles)-[:READS]->(pageTest)
# @endcypher
"""Deterministically replace the Worktree page's local Monaco sample with an unavailable state."""

from __future__ import annotations

import argparse
import difflib
import re
import subprocess
import sys
from pathlib import Path

BASE_REVISION = "5b17a069e972505186819291f4f525e58fe81fc8"
PAGE_PATH = "frontend/src/app/worktree/page.tsx"
COMPONENT_PATH = "frontend/src/components/worktree/WorktreePreviewUnavailable.tsx"
TEST_PATH = "frontend/src/components/worktree/WorktreePreviewUnavailable.test.tsx"
OLD_DYNAMIC_IMPORT = 'import dynamic from "next/dynamic";\n'
NEW_COMPONENT_IMPORT = 'import { WorktreePreviewUnavailable } from "@/components/worktree/WorktreePreviewUnavailable";\n'
DYNAMIC_MARKER = "// ULYS-98-W1.1 — Monaco editor (loaded client-side only).\n"
PREVIEW_START = "                            {/* ULYS-98-W1.1 — Monaco editor preview."
PREVIEW_END = "                            </div>\n                          </div>\n                        )}"
PREVIEW_CLOSE = "                            </div>\n"

COMPONENT_SOURCE = """/*
__CGG_HEADER_START__ schema=1 source_sha256=0000000000000000000000000000000000000000000000000000000000000000
MERGE (self:File {path:"frontend/src/components/worktree/WorktreePreviewUnavailable.tsx"})
MERGE (component:Symbol {id:"frontend/src/components/worktree/WorktreePreviewUnavailable.tsx::WorktreePreviewUnavailable",kind:"component"})
MERGE (i18nFile:File {path:"frontend/src/lib/i18n/index.ts"})
MERGE (useTranslation:Symbol {id:"frontend/src/lib/i18n/useTranslation.ts::useTranslation",kind:"function"})
MERGE (self)-[:DEFINES]->(component)
MERGE (self)-[:IMPORTS]->(i18nFile)
MERGE (component)-[:CALLS]->(useTranslation)
__CGG_HEADER_END__
*/
"use client";

import { AlertCircle } from "lucide-react";
import { useTranslation } from "@/lib/i18n";

export function WorktreePreviewUnavailable() {
  const { t } = useTranslation();

  return (
    <section
      className="mt-4 border-t border-line pt-3"
      data-testid="worktree-preview-unavailable"
    >
      <div
        className="flex items-center gap-2 rounded border border-warning/30 bg-warning/5 p-3 text-xs text-warning"
        role="status"
        aria-live="polite"
      >
        <AlertCircle size={14} aria-hidden="true" />
        <span>{t.chatScope.backendNotConnected}</span>
      </div>
    </section>
  );
}
"""

TEST_SOURCE = """/*
__CGG_HEADER_START__ schema=1 source_sha256=0000000000000000000000000000000000000000000000000000000000000000
MERGE (self:File {path:"frontend/src/components/worktree/WorktreePreviewUnavailable.test.tsx"})
MERGE (suite:Symbol {id:"frontend/src/components/worktree/WorktreePreviewUnavailable.test.tsx::WorktreePreviewUnavailable",kind:"suite"})
MERGE (component:Symbol {id:"frontend/src/components/worktree/WorktreePreviewUnavailable.tsx::WorktreePreviewUnavailable",kind:"component"})
MERGE (provider:File {path:"frontend/src/lib/i18n/index.ts"})
MERGE (self)-[:DEFINES]->(suite)
MERGE (self)-[:IMPORTS]->(provider)
MERGE (self)-[:TESTS]->(component)
__CGG_HEADER_END__
*/
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { I18nProvider } from "@/lib/i18n";
import { WorktreePreviewUnavailable } from "./WorktreePreviewUnavailable";

afterEach(cleanup);

describe("WorktreePreviewUnavailable", () => {
  it.each([
    { language: "zh-CN", label: "未接入" },
    { language: "en", label: "Not connected" },
    { language: "ja", label: "未接続" },
  ] as const)("renders a localized unavailable state for $language", ({ language, label }) => {
    const { container } = render(
      <I18nProvider initialLanguage={language}>
        <WorktreePreviewUnavailable />
      </I18nProvider>,
    );

    expect(screen.getByRole("status").textContent).toBe(label);
    expect(container.textContent).not.toContain("src/lib/store.ts");
    expect(container.textContent).not.toContain("Monaco editor stub preview");
    expect(container.textContent).not.toContain("export interface Worktree");
    expect(container.querySelector('[data-testid="monaco-preview"]')).toBeNull();
  });
});
"""

HEADER_START = chr(64) + "cypher"
HEADER_END = chr(64) + "endcypher"
COMPONENT_SOURCE = COMPONENT_SOURCE.replace("__CGG_HEADER_START__", HEADER_START).replace(
    "__CGG_HEADER_END__", HEADER_END
)
TEST_SOURCE = TEST_SOURCE.replace("__CGG_HEADER_START__", HEADER_START).replace(
    "__CGG_HEADER_END__", HEADER_END
)
TEST_ADDITIONAL_ABSENCE_ASSERTIONS = (
    '    expect(container.textContent).not.toContain("Monaco editor stub preview");\n'
    '    expect(container.textContent).not.toContain("export interface Worktree");\n'
)
if TEST_SOURCE.count(TEST_ADDITIONAL_ABSENCE_ASSERTIONS) != 1:
    raise RuntimeError("expected exactly one generated preview absence assertion block")
LEGACY_TEST_SOURCE = TEST_SOURCE.replace(TEST_ADDITIONAL_ABSENCE_ASSERTIONS, "", 1)

PREVIOUS_COMPONENT_SOURCE = COMPONENT_SOURCE
PREVIOUS_TEST_SOURCE = TEST_SOURCE

PAGE_TEST_PATH = "frontend/src/app/worktree/page.test.tsx"
FALLBACK_GUARD = "{!worktreeGroupApi && wt && ("
FALLBACK_CLOSE = "\n                        )}"
PREVIEW_COMPONENT = "<WorktreePreviewUnavailable worktreeName={wt.name} branch={wt.branch} />"

COMPONENT_SOURCE = r'''/*
__CGG_HEADER_START__ schema=1 source_sha256=0000000000000000000000000000000000000000000000000000000000000000
MERGE (self:File {path:"frontend/src/components/worktree/WorktreePreviewUnavailable.tsx"})
MERGE (component:Symbol {id:"frontend/src/components/worktree/WorktreePreviewUnavailable.tsx::WorktreePreviewUnavailable",kind:"component"})
MERGE (copy:Variable {name:"PREVIEW_COPY",type:"variable",language:"typescript"})
MERGE (props:Type {id:"frontend/src/components/worktree/WorktreePreviewUnavailable.tsx::WorktreePreviewUnavailableProps",kind:"interface"})
MERGE (language:Type {id:"frontend/src/lib/i18n/config.ts::Language",kind:"type"})
MERGE (i18nFile:File {path:"frontend/src/lib/i18n/index.ts"})
MERGE (useTranslation:Symbol {id:"frontend/src/lib/i18n/useTranslation.ts::useTranslation",kind:"function"})
MERGE (self)-[:DEFINES]->(component)
MERGE (self)-[:DEFINES]->(copy)
MERGE (self)-[:DEFINES]->(props)
MERGE (self)-[:IMPORTS]->(i18nFile)
MERGE (component)-[:CALLS]->(useTranslation)
MERGE (component)-[:READS]->(copy)
MERGE (component)-[:USES_TYPE]->(props)
MERGE (component)-[:USES_TYPE]->(language)
@endcypher
*/
"use client";

import { AlertCircle } from "lucide-react";
import { useTranslation, type Language } from "@/lib/i18n";

const PREVIEW_COPY: Record<Language, {
  title: string;
  worktreeContext: (name: string, branch: string) => string;
  capabilityState: string;
  status: string;
}> = {
  "zh-CN": {
    title: "Worktree 文件预览",
    worktreeContext: (name, branch) => `当前 Worktree 记录：${name} · 分支 ${branch}`,
    capabilityState: "checkout 文件访问尚未接入；此页没有读取 checkout 文件内容。",
    status: "未接入",
  },
  en: {
    title: "Worktree file preview",
    worktreeContext: (name, branch) => `Worktree record: ${name} · branch ${branch}`,
    capabilityState: "Checkout file access is not connected; no checkout content was loaded.",
    status: "Not connected",
  },
  ja: {
    title: "Worktree ファイルプレビュー",
    worktreeContext: (name, branch) => `Worktree レコード: ${name} · ブランチ ${branch}`,
    capabilityState: "checkout ファイルアクセスは未接続です。このページでは checkout の内容を読み込んでいません。",
    status: "未接続",
  },
};

interface WorktreePreviewUnavailableProps {
  worktreeName: string;
  branch: string;
}

export function WorktreePreviewUnavailable({
  worktreeName,
  branch,
}: WorktreePreviewUnavailableProps) {
  const { language } = useTranslation();
  const copy = PREVIEW_COPY[language];

  return (
    <section
      className="mt-4 border-t border-line pt-3"
      data-testid="worktree-preview-unavailable"
      aria-labelledby="worktree-preview-unavailable-title"
    >
      <h3 id="worktree-preview-unavailable-title" className="mb-1 text-xs font-semibold text-ink">
        {copy.title}
      </h3>
      <p data-testid="worktree-preview-source" className="text-[10px] text-ink-mute">
        {copy.worktreeContext(worktreeName, branch)}
      </p>
      <p data-testid="worktree-preview-capability" className="mt-1 text-[10px] text-ink-mute">
        {copy.capabilityState}
      </p>
      <div
        className="flex items-center gap-2 rounded border border-warning/30 bg-warning/5 p-3 text-xs text-warning"
        role="status"
        aria-live="polite"
      >
        <AlertCircle size={14} aria-hidden="true" />
        <span>{copy.status}</span>
      </div>
    </section>
  );
}
'''

TEST_SOURCE = r'''/*
__CGG_HEADER_START__ schema=1 source_sha256=0000000000000000000000000000000000000000000000000000000000000000
MERGE (self:File {path:"frontend/src/components/worktree/WorktreePreviewUnavailable.test.tsx"})
MERGE (suite:Symbol {id:"frontend/src/components/worktree/WorktreePreviewUnavailable.test.tsx::WorktreePreviewUnavailable",kind:"suite"})
MERGE (component:Symbol {id:"frontend/src/components/worktree/WorktreePreviewUnavailable.tsx::WorktreePreviewUnavailable",kind:"component"})
MERGE (provider:File {path:"frontend/src/lib/i18n/index.ts"})
MERGE (self)-[:DEFINES]->(suite)
MERGE (self)-[:IMPORTS]->(provider)
MERGE (self)-[:TESTS]->(component)
@endcypher
*/
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { I18nProvider } from "@/lib/i18n";
import { WorktreePreviewUnavailable } from "./WorktreePreviewUnavailable";

afterEach(cleanup);

describe("WorktreePreviewUnavailable", () => {
  it.each([
    {
      language: "zh-CN",
      title: "Worktree 文件预览",
      source: "当前 Worktree 记录：story · 分支 feature/story",
      capability: "checkout 文件访问尚未接入；此页没有读取 checkout 文件内容。",
      label: "未接入",
    },
    {
      language: "en",
      title: "Worktree file preview",
      source: "Worktree record: story · branch feature/story",
      capability: "Checkout file access is not connected; no checkout content was loaded.",
      label: "Not connected",
    },
    {
      language: "ja",
      title: "Worktree ファイルプレビュー",
      source: "Worktree レコード: story · ブランチ feature/story",
      capability: "checkout ファイルアクセスは未接続です。このページでは checkout の内容を読み込んでいません。",
      label: "未接続",
    },
  ] as const)("renders localized Worktree source and capability state for $language", ({ language, title, source, capability, label }) => {
    const { container } = render(
      <I18nProvider initialLanguage={language}>
        <WorktreePreviewUnavailable worktreeName="story" branch="feature/story" />
      </I18nProvider>,
    );

    expect(screen.getByRole("heading", { name: title })).toBeInTheDocument();
    expect(screen.getByTestId("worktree-preview-source")).toHaveTextContent(source);
    expect(screen.getByTestId("worktree-preview-capability")).toHaveTextContent(capability);
    expect(screen.getByRole("status").textContent).toBe(label);
    expect(container.textContent).not.toContain("src/lib/store.ts");
    expect(container.textContent).not.toContain("Monaco editor stub preview");
    expect(container.textContent).not.toContain("export interface Worktree");
    expect(container.querySelector('[data-testid="monaco-preview"]')).toBeNull();
  });
});
'''

PAGE_TEST_SOURCE = r'''/*
__CGG_HEADER_START__ schema=1 source_sha256=0000000000000000000000000000000000000000000000000000000000000000
MERGE (self:File {path:"frontend/src/app/worktree/page.test.tsx"})
MERGE (suite:Symbol {id:"frontend/src/app/worktree/page.test.tsx::WorktreePreviewPlacement",kind:"suite"})
MERGE (page:File {path:"frontend/src/app/worktree/page.tsx"})
MERGE (self)-[:DEFINES]->(suite)
MERGE (suite)-[:TESTS]->(page)
@endcypher
*/
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const pageSource = readFileSync(resolve(process.cwd(), "src/app/worktree/page.tsx"), "utf8");
const fallbackGuard = "{!worktreeGroupApi && wt && (";
const fallbackClose = "\n                        )}";
const previewComponent = "<WorktreePreviewUnavailable worktreeName={wt.name} branch={wt.branch} />";

describe("Worktree preview placement", () => {
  it("keeps the unavailable preview within the disconnected Worktree detail guard", () => {
    const guardStart = pageSource.indexOf(fallbackGuard);
    const guardEnd = pageSource.indexOf(fallbackClose, guardStart);
    expect(guardStart).toBeGreaterThanOrEqual(0);
    expect(pageSource.indexOf(fallbackGuard, guardStart + fallbackGuard.length)).toBe(-1);
    expect(guardEnd).toBeGreaterThan(guardStart);

    const guardedBlock = pageSource.slice(guardStart, guardEnd + fallbackClose.length);
    expect(guardedBlock.match(/<WorktreePreviewUnavailable\b/g)).toHaveLength(1);
    expect(guardedBlock).toContain(previewComponent);
    expect(guardedBlock).not.toContain("nemaTasks");
    expect(guardedBlock).not.toContain("IdeFileWorkspace");
    expect(pageSource).not.toContain("nemaTasks");
    expect(pageSource).not.toContain("IdeFileWorkspace");
  });
});
'''

for source_name in ("COMPONENT_SOURCE", "TEST_SOURCE", "PAGE_TEST_SOURCE"):
    globals()[source_name] = globals()[source_name].replace(
        "__CGG_HEADER_START__", HEADER_START
    ).replace("__CGG_HEADER_END__", HEADER_END)

class RemediationError(RuntimeError):
    """Raised when the current source does not match the expected change anchors."""


def normalized(text: str) -> str:
    return text.replace("\r\n", "\n").replace("\r", "\n")


def normalized_stamps(text: str) -> str:
    return re.sub(r"source_sha256=[0-9a-f]{64}", "source_sha256=<stamp>", normalized(text))


def run_git(root: Path, *args: str) -> str:
    result = subprocess.run(
        ["git", "-C", str(root), *args],
        check=False,
        capture_output=True,
        text=True,
        encoding="utf-8",
    )
    if result.returncode != 0:
        detail = result.stderr.strip() or result.stdout.strip()
        raise RemediationError(f"git {' '.join(args)} failed: {detail}")
    return result.stdout


def replace_once(text: str, old: str, new: str, label: str) -> str:
    count = text.count(old)
    if count != 1:
        raise RemediationError(f"expected exactly one {label} anchor, found {count}")
    return text.replace(old, new, 1)


def transform_page(text: str) -> str:
    if NEW_COMPONENT_IMPORT in text and OLD_DYNAMIC_IMPORT not in text:
        if text.count("<WorktreePreviewUnavailable />") == 1:
            text = replace_once(
                text,
                "<WorktreePreviewUnavailable />",
                PREVIEW_COMPONENT,
                "Worktree preview context props",
            )
        elif text.count(PREVIEW_COMPONENT) != 1:
            raise RemediationError("expected one unavailable-state component for the guarded Worktree preview")
        if not page_is_current(text):
            raise RemediationError("unavailable-state component is not inside the guarded Worktree detail block")
        return text

    text = replace_once(text, OLD_DYNAMIC_IMPORT, NEW_COMPONENT_IMPORT, "Monaco dynamic import")

    if text.count(DYNAMIC_MARKER) != 1:
        raise RemediationError(
            f"expected exactly one Monaco declaration marker, found {text.count(DYNAMIC_MARKER)}"
        )
    dynamic_start = text.index(DYNAMIC_MARKER)
    dynamic_end = text.find("\n);\n", dynamic_start + len(DYNAMIC_MARKER))
    if dynamic_end < 0:
        raise RemediationError("Monaco dynamic declaration end anchor is missing")
    text = text[:dynamic_start] + text[dynamic_end + len("\n);\n") :]

    if text.count(PREVIEW_START) != 1:
        raise RemediationError(f"expected exactly one Monaco preview start, found {text.count(PREVIEW_START)}")
    preview_start = text.index(PREVIEW_START)
    if text.count(PREVIEW_END) != 1:
        raise RemediationError(f"expected exactly one Monaco preview end, found {text.count(PREVIEW_END)}")
    preview_end = text.find(PREVIEW_END, preview_start)
    if preview_end < 0:
        raise RemediationError("Monaco preview end anchor occurs before its start")
    text = (
        text[:preview_start]
        + "                            " + PREVIEW_COMPONENT + "\n"
        + text[preview_end + len(PREVIEW_CLOSE) :]
    )

    text = replace_once(
        text,
        '  (editor:Variable {name:"MonacoEditor", type:"variable", language:"typescript"}),\n',
        '  (previewComponent:File {path:"frontend/src/components/worktree/WorktreePreviewUnavailable.tsx"}),\n',
        "stale Monaco graph symbol",
    )
    text = replace_once(
        text,
        '  (self)-[:CONTAINS]->(editor),\n',
        '  (self)-[:IMPORTS]->(previewComponent),\n',
        "stale Monaco graph edge",
    )
    text = replace_once(
        text,
        '  (page)-[:USES]->(apps),(page)-[:USES]->(editor),(page)-[:USES]->(productionIndex),\n',
        '  (page)-[:USES]->(apps),(page)-[:USES]->(productionIndex),\n',
        "stale Monaco page usage edge",
    )

    for stale in ("MonacoEditor", "src/lib/store.ts", "monaco-preview", "ULYS-98-W1.1"):
        if stale in text:
            raise RemediationError(f"Worktree page still contains stale preview reference: {stale}")
    if not page_is_current(text):
        raise RemediationError("Worktree page must render the preview state with context inside the guarded details block")
    return text


def guarded_worktree_block(text: str) -> str | None:
    if text.count(FALLBACK_GUARD) != 1:
        return None
    start = text.index(FALLBACK_GUARD)
    end = text.find(FALLBACK_CLOSE, start + len(FALLBACK_GUARD))
    if end < 0:
        return None
    return text[start : end + len(FALLBACK_CLOSE)]


def page_is_current(text: str) -> bool:
    fallback = guarded_worktree_block(text)
    return fallback is not None and (
        text.count(NEW_COMPONENT_IMPORT) == 1
        and OLD_DYNAMIC_IMPORT not in text
        and text.count(PREVIEW_COMPONENT) == 1
        and PREVIEW_COMPONENT in fallback
        and "nemaTasks" not in text
        and "IdeFileWorkspace" not in text
        and all(stale not in text for stale in ("MonacoEditor", "src/lib/store.ts", "monaco-preview", "ULYS-98-W1.1"))
        and '(self)-[:IMPORTS]->(previewComponent)' in text
    )


def expected_files(root: Path) -> dict[str, str]:
    page = (root / PAGE_PATH).read_text(encoding="utf-8")
    if page_is_current(page):
        expected_page = page
    else:
        expected_page = transform_page(page)
    return {
        PAGE_PATH: expected_page,
        COMPONENT_PATH: COMPONENT_SOURCE,
        TEST_PATH: TEST_SOURCE,
        PAGE_TEST_PATH: PAGE_TEST_SOURCE,
    }


def write_if_missing_or_identical(
    root: Path,
    path: str,
    expected: str,
    *,
    allowed_prior: tuple[str, ...] = (),
) -> bool:
    target = root / path
    if target.exists():
        actual = target.read_text(encoding="utf-8")
        if normalized_stamps(actual) != normalized_stamps(expected):
            if any(
                normalized_stamps(actual) == normalized_stamps(prior)
                for prior in allowed_prior
            ):
                target.write_text(expected, encoding="utf-8")
                print(f"updated {path}")
                return True
            diff = "".join(
                difflib.unified_diff(
                    normalized_stamps(expected).splitlines(keepends=True),
                    normalized_stamps(actual).splitlines(keepends=True),
                    fromfile=f"expected/{path}",
                    tofile=f"current/{path}",
                )
            )
            raise RemediationError(f"{path}: existing file differs from deterministic output\n{diff}")
        return False
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(expected, encoding="utf-8")
    print(f"created {path}")
    return True


def apply_files(root: Path) -> None:
    outputs = expected_files(root)
    # Create consumers before changing the page import.
    allowed_prior = {
        COMPONENT_PATH: (PREVIOUS_COMPONENT_SOURCE,),
        TEST_PATH: (PREVIOUS_TEST_SOURCE, LEGACY_TEST_SOURCE),
        PAGE_TEST_PATH: (),
    }
    for path in (COMPONENT_PATH, TEST_PATH, PAGE_TEST_PATH):
        prior = allowed_prior[path]
        write_if_missing_or_identical(root, path, outputs[path], allowed_prior=prior)

    page = root / PAGE_PATH
    current = page.read_text(encoding="utf-8")
    expected = outputs[PAGE_PATH]
    if normalized_stamps(current) != normalized_stamps(expected):
        page.write_text(expected, encoding="utf-8")
        print(f"updated {PAGE_PATH}")
    else:
        print(f"already current {PAGE_PATH}")


def verify_files(root: Path) -> None:
    outputs = expected_files(root)
    for path, expected in outputs.items():
        target = root / path
        if not target.exists():
            raise RemediationError(f"required file is missing: {path}")
        actual = target.read_text(encoding="utf-8")
        if normalized_stamps(actual) != normalized_stamps(expected):
            diff = "".join(
                difflib.unified_diff(
                    normalized_stamps(expected).splitlines(keepends=True),
                    normalized_stamps(actual).splitlines(keepends=True),
                    fromfile=f"expected/{path}",
                    tofile=f"current/{path}",
                )
            )
            raise RemediationError(f"{path}: current file differs from deterministic output\n{diff}")
    print("preview readiness files match deterministic output")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--apply", action="store_true", help="apply the deterministic preview correction")
    mode.add_argument("--verify", action="store_true", help="verify all generated files")
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[2])
    args = parser.parse_args()
    root = args.root.resolve()

    try:
        run_git(root, "merge-base", "--is-ancestor", BASE_REVISION, "HEAD")
        if args.verify:
            verify_files(root)
        else:
            apply_files(root)
    except (OSError, RemediationError) as exc:
        print(f"ui_worktree_preview_readiness: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
