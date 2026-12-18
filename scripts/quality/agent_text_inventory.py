#!/usr/bin/env python3
"""Inventory Markdown-like agent guidance and classify prose blocks for review.

The classifications are triage candidates, not semantic proof. Every non-code
Markdown block is emitted with a confidence and reason so uncertain rows can be
reviewed instead of silently disappearing.
"""

from __future__ import annotations

import argparse
import csv
import gzip
import hashlib
import os
import re
import sys
from collections import Counter
from dataclasses import dataclass
from pathlib import Path
from typing import Iterable, Iterator, Sequence


DOC_SUFFIXES = {".md", ".markdown", ".mdx", ".mdc", ".rst", ".adoc", ".txt"}
SPECIAL_NAMES = {".cursorrules", ".windsurfrules"}
PRUNED_DIRS = {
    ".git",
    ".worktrees",
    "target",
    "node_modules",
    ".next",
    ".turbo",
    ".venv",
    "venv",
    ".star-local",
    "dist",
    "build",
    "coverage",
}

FENCE_RE = re.compile(r"^\s*(`{3,}|~{3,})")
HEADING_RE = re.compile(r"^\s{0,3}#{1,6}\s+")
LIST_RE = re.compile(r"^\s*(?:[-+*]|\d+[.)])\s+")
TABLE_RE = re.compile(r"^\s*\|")

NORMATIVE_RE = re.compile(
    r"\b(must|shall|required|always|never|only|forbid|forbidden|do not|don't|"
    r"should not|must not|cannot|can only)\b|必须|不得|禁止|不允许|只允许|必須|してはならない|"
    r"禁止|要件|強制",
    re.IGNORECASE,
)
JUDGMENT_RE = re.compile(
    r"\b(judg(?:e)?ment|review|consider|prefer|choose|decide|appropriate|"
    r"recommend|assess|evaluate|trade-?off)\b|判断|審査|レビュー|選択|選ぶ|優先|評価|裁量|取舍",
    re.IGNORECASE,
)
CODE_REFERENCE_RE = re.compile(
    r"`[^`]+`|\b(?:struct|enum|trait|interface|type|class|function|method|field|"
    r"endpoint|API|crate|module|route|schema|table|column)\b|::|\w+\s*:\s*(?:String|Uuid|bool|u\d+|Option|Vec)",
    re.IGNORECASE,
)
FACTUAL_VERB_RE = re.compile(
    r"\b(is|are|has|have|contains|returns|accepts|requires|defines|exposes|"
    r"implements|stores|uses|maps|creates|belongs)\b|默认|目前|当前|包含|字段|类型|接口|实现|返回|属于|提供"
    ,
    re.IGNORECASE,
)


@dataclass(frozen=True)
class Claim:
    start_line: int
    end_line: int
    text: str


def is_document(path: Path) -> bool:
    lowered = path.name.casefold()
    relative_parts = {part.casefold() for part in path.parts}
    return (
        path.suffix.casefold() in DOC_SUFFIXES
        or lowered in SPECIAL_NAMES
        or lowered in {"agents.md", "skill.md"}
        or ".cursor" in relative_parts
    )


def iter_document_paths(root: Path) -> Iterator[Path]:
    """Yield repository documents, including hidden and untracked files."""
    root = root.resolve()
    for current, directories, files in os.walk(root, topdown=True, followlinks=False):
        current_path = Path(current)
        directories[:] = sorted(
            name
            for name in directories
            if name.casefold() not in PRUNED_DIRS
            and not (current_path / name).is_symlink()
        )
        for name in sorted(files):
            path = current_path / name
            if path.is_symlink() or not is_document(path.relative_to(root)):
                continue
            yield path


def decode_document(raw: bytes) -> tuple[str, bool]:
    """Decode UTF-8 text while reporting whether strict decoding succeeded."""
    try:
        return raw.decode("utf-8-sig"), True
    except UnicodeDecodeError:
        return raw.decode("utf-8-sig", errors="replace"), False


def extract_claims(text: str) -> list[Claim]:
    """Extract prose blocks, headings, list items, and table rows.

    Fenced code is excluded because it is already executable or structured
    content. Paragraph continuations are joined, so hard-wrapped prose remains
    one candidate claim.
    """
    claims: list[Claim] = []
    pending: list[str] = []
    pending_start = 0
    in_fence: str | None = None

    def flush(end_line: int) -> None:
        nonlocal pending, pending_start
        if pending:
            value = " ".join(part.strip() for part in pending if part.strip()).strip()
            if value:
                claims.append(Claim(pending_start, end_line, value))
        pending = []
        pending_start = 0

    lines = text.splitlines()
    for line_number, line in enumerate(lines, 1):
        fence = FENCE_RE.match(line)
        if fence:
            flush(line_number - 1)
            marker = fence.group(1)[0]
            if in_fence is None:
                in_fence = marker
            elif in_fence == marker:
                in_fence = None
            continue
        if in_fence:
            continue
        if not line.strip():
            flush(line_number - 1)
            continue

        if HEADING_RE.match(line) or LIST_RE.match(line) or TABLE_RE.match(line):
            flush(line_number - 1)
            pending = [line.strip()]
            pending_start = line_number
            flush(line_number)
            continue

        if not pending:
            pending_start = line_number
        pending.append(line)

    flush(len(lines))
    return claims


def classify_claim(text: str) -> tuple[str, str, str]:
    """Return (candidate category, confidence, rationale)."""
    normative = bool(NORMATIVE_RE.search(text))
    judgment = bool(JUDGMENT_RE.search(text))
    technical = bool(CODE_REFERENCE_RE.search(text))
    factual = bool(FACTUAL_VERB_RE.search(text))

    if normative and not judgment:
        if re.search(
            r"\b(\d+|exactly|at least|at most|only|must|shall|required|never|forbidden)\b|"
            r"必须|不得|禁止|只允许|`[^`]+`|\b(?:HTTP|SQL|Rust|Cargo|JSON|CI)\b",
            text,
            re.IGNORECASE,
        ):
            return (
                "mechanically_enforceable",
                "medium",
                "Normative wording has a command, limit, type, or other testable marker.",
            )
        return (
            "mechanically_enforceable",
            "low",
            "Normative wording detected; confirm an executable check can express it.",
        )

    if judgment:
        return (
            "irreducible_judgment_call",
            "medium",
            "Contains explicit selection, review, preference, or evaluation language.",
        )

    if technical and factual:
        return (
            "restates_code_or_types",
            "low",
            "Technical identifier plus descriptive wording; compare with current source/types.",
        )

    return (
        "irreducible_judgment_call",
        "low",
        "No reliable mechanical or code-restatement signal; human review required.",
    )


def document_kind(path: Path) -> str:
    parts = {part.casefold() for part in path.parts}
    name = path.name.casefold()
    if name in {
        "agents.md",
        "skill.md",
        ".cursorrules",
        ".windsurfrules",
        "claude.md",
        "gemini.md",
        "codex.md",
        "copilot-instructions.md",
    } or ".cursor" in parts:
        return "agent_instruction"
    if parts.intersection({"architecture", "requirements", "basic-design", "detailed-design", "test-design", "spec"}):
        return "architecture_or_spec"
    if re.search(
        r"(?:^|[-_])(adr|srs|bas|dd|td)(?:[-_.]|$)|"
        r"requirement|architecture|design|spec(?:ification)?|interface[-_]review",
        name,
        re.IGNORECASE,
    ):
        return "architecture_or_spec"
    return "other_document"


def inventory(root: Path) -> tuple[list[dict[str, object]], list[dict[str, object]]]:
    root = root.resolve()
    documents: list[dict[str, object]] = []
    claims_out: list[dict[str, object]] = []

    for absolute_path in iter_document_paths(root):
        relative = absolute_path.relative_to(root).as_posix()
        raw = absolute_path.read_bytes()
        content, valid_utf8 = decode_document(raw)
        claims = extract_claims(content)
        digest = hashlib.sha256(raw).hexdigest()
        counts: Counter[str] = Counter()

        for index, claim in enumerate(claims, 1):
            category, confidence, rationale = classify_claim(claim.text)
            counts[category] += 1
            claims_out.append(
                {
                    "path": relative,
                    "document_bytes": len(raw),
                    "document_sha256": digest,
                    "claim_index": index,
                    "start_line": claim.start_line,
                    "end_line": claim.end_line,
                    "candidate_classification": category,
                    "confidence": confidence,
                    "human_review_required": confidence != "high",
                    "rationale": rationale,
                    "claim_text": claim.text,
                }
            )

        documents.append(
            {
                "path": relative,
                "bytes": len(raw),
                "sha256": digest,
                "kind": document_kind(Path(relative)),
                "claims": len(claims),
                "restates_code_or_types": counts["restates_code_or_types"],
                "mechanically_enforceable": counts["mechanically_enforceable"],
                "irreducible_judgment_call": counts["irreducible_judgment_call"],
                "valid_utf8": valid_utf8,
            }
        )

    documents.sort(key=lambda row: str(row["path"]).casefold())
    claims_out.sort(key=lambda row: (str(row["path"]).casefold(), int(row["claim_index"])))
    return documents, claims_out


def write_csv(path: Path, rows: Sequence[dict[str, object]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    if rows:
        fields = list(rows[0])
    else:
        fields = []
    opener = gzip.open if path.suffix.casefold() == ".gz" else open
    with opener(path, "wt", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=fields, lineterminator="\n")
        if fields:
            writer.writeheader()
            writer.writerows(rows)


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path.cwd(), help="repository root")
    parser.add_argument("--docs-out", type=Path, default=Path("agent-doc-inventory.csv"))
    parser.add_argument("--claims-out", type=Path, default=Path("agent-claim-inventory.csv"))
    args = parser.parse_args(argv)

    root = args.root.resolve()
    if not root.is_dir():
        parser.error(f"repository root is not a directory: {root}")
    documents, claims = inventory(root)
    write_csv(args.docs_out if args.docs_out.is_absolute() else root / args.docs_out, documents)
    write_csv(args.claims_out if args.claims_out.is_absolute() else root / args.claims_out, claims)
    print(f"documents={len(documents)} claims={len(claims)}")
    print(f"documents_csv={args.docs_out if args.docs_out.is_absolute() else root / args.docs_out}")
    print(f"claims_csv={args.claims_out if args.claims_out.is_absolute() else root / args.claims_out}")
    print("classification=heuristic; all rows require human review before deletion")
    return 0


if __name__ == "__main__":
    sys.exit(main())
