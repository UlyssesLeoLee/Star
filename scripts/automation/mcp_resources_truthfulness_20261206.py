#!/usr/bin/env python3
"""Apply the MCP resource-list truthfulness correction deterministically."""

from __future__ import annotations

import argparse
import re
from pathlib import Path

# @cypher schema=1 source_sha256=ddb949b2d7005a9d26226eca91a58e99616db104865de5ea32a4e0d3c47bbf85
# MERGE (self:File {path:"scripts/automation/mcp_resources_truthfulness_20261206.py"})
# MERGE (apply:Symbol {id:"scripts/automation/mcp_resources_truthfulness_20261206.py::apply_updates", kind:"function"})
# MERGE (main:Symbol {id:"scripts/automation/mcp_resources_truthfulness_20261206.py::main", kind:"function"})
# MERGE (self)-[:DEFINES]->(apply)
# MERGE (self)-[:DEFINES]->(main)
# MERGE (main)-[:CALLS]->(apply)
# MERGE (apply)-[:READS]->(:File {path:"crates/star-mcp/src/transport_http.rs"})
# MERGE (apply)-[:WRITES]->(:File {path:"crates/star-mcp/src/transport_http.rs"})
# MERGE (apply)-[:READS]->(:File {path:"crates/star-mcp/src/main.rs"})
# MERGE (apply)-[:WRITES]->(:File {path:"crates/star-mcp/src/main.rs"})
# @endcypher


def cypher_header(relationships: list[str]) -> str:
    lines = [
        "/*",
        f"{chr(64)}cypher schema=1 source_sha256=0000000000000000000000000000000000000000000000000000000000000000",
        *relationships,
        f"{chr(64)}endcypher",
        "*/",
    ]
    return "\n".join(lines)


HEADER_INSERTIONS = {
    "crates/star-mcp/src/main.rs": (
        "mod d6_session;",
        cypher_header([
            'MERGE (self:File {path:"crates/star-mcp/src/main.rs"})',
            'MERGE (main:Symbol {id:"crates/star-mcp/src/main.rs::main", kind:"function"})',
            'MERGE (parseArgs:Symbol {id:"crates/star-mcp/src/main.rs::parse_args", kind:"function"})',
            'MERGE (self)-[:DEFINES]->(main)',
            'MERGE (self)-[:DEFINES]->(parseArgs)',
            'MERGE (main)-[:CALLS]->(parseArgs)',
            'MERGE (main)-[:CALLS]->(:Symbol {id:"crates/star-mcp/src/handlers/mod.rs::all_domain_handlers", kind:"function"})',
            'MERGE (main)-[:CALLS]->(:Symbol {id:"crates/star-mcp/src/resources.rs::ResourcesHandler.with_domains", kind:"method"})',
            'MERGE (main)-[:CALLS]->(:Symbol {id:"crates/star-mcp/src/resources.rs::ResourcesHandler.list", kind:"method"})',
            'MERGE (main)-[:CALLS]->(:Symbol {id:"crates/star-mcp/src/prompts.rs::PromptsHandler.new", kind:"method"})',
            'MERGE (main)-[:CALLS]->(:Symbol {id:"crates/star-mcp/src/prompts.rs::PromptsHandler.list", kind:"method"})',
            'MERGE (main)-[:CALLS]->(:Symbol {id:"crates/star-mcp/src/transport.rs::run_session", kind:"function"})',
            'MERGE (main)-[:CALLS]->(:Symbol {id:"crates/star-mcp/src/transport_http.rs::run_http_server", kind:"function"})',
        ]),
    ),
    "crates/star-mcp/src/transport_http.rs": (
        "use std::convert::Infallible;",
        cypher_header([
            'MERGE (self:File {path:"crates/star-mcp/src/transport_http.rs"})',
            'MERGE (tests:Symbol {id:"crates/star-mcp/src/transport_http.rs::tests", kind:"module"})',
            'MERGE (resourceListTest:Symbol {id:"crates/star-mcp/src/transport_http.rs::test_http_post_resources_list", kind:"function"})',
            'MERGE (self)-[:DEFINES]->(tests)',
            'MERGE (self)-[:DEFINES]->(resourceListTest)',
            'MERGE (resourceListTest)-[:CALLS]->(:Symbol {id:"crates/star-mcp/src/transport_http.rs::build_router", kind:"function"})',
            'MERGE (resourceListTest)-[:TESTS]->(:Endpoint {id:"MCP resources/list"})',
        ]),
    ),
}


def rewrite_pattern(text: str, pattern: re.Pattern[str], replacement: str, path: Path) -> str:
    updated, count = pattern.subn(replacement, text)
    if count == 1:
        return updated
    if count == 0 and replacement in text:
        return text
    raise RuntimeError(
        f"{path}: expected one old block or an already-correct block; found {count}; "
        f"pattern={pattern.pattern!r}"
    )


def apply_updates(root: Path, *, check_only: bool) -> list[str]:
    replacements: dict[str, tuple[tuple[re.Pattern[str], str], ...]] = {
        "crates/star-mcp/src/transport_http.rs": (
            (
                re.compile(
                    r"(?ms)^        assert!.*resources.*\n"
                    r"^        // Phase E 4 核心 resource URI.*\n"
                    r"^        assert!.*decision://.*$"
                ),
                r'''        assert!(
            s.contains("\"resources\":[]"),
            "unconfigured resource providers must advertise no resources: {s}"
        );''',
            ),
        ),
        "crates/star-mcp/src/main.rs": (
            (
                re.compile(r"(?m)^//! .*MCP server \(Phase E:.*\n^//! \+ Phase H:.*$"),
                "//! star-mcp MCP server with stdio, Streamable HTTP, tools, prompts, and Resources capability.\n"
                "//! Concrete resources remain unavailable until an authorized owner-backed provider is configured.",
            ),
            (
                re.compile(r"(?m)^//! - 4 个 resource.*\n^//!   - .*decision.*$"),
                "//! - resources/list advertises no concrete resources until an authorized provider is connected.",
            ),
            (
                re.compile(r"(?ms)^//! ## Phase H 实装 \(新增\)\n.*?^//!   数据标[^\n]*$"),
                "//! ## Domain resource handler status\n"
                "//!\n"
                "//! - Legacy domain handler modules remain in the internal resource-handler catalog.\n"
                "//! - No owner-backed provider is connected, so those fixtures do not advertise concrete resources.\n"
                "//! - Handler registration does not establish current authorization or access to live domain data.\n"
                "//! - Authorized owner-backed providers and their request-scoped checks remain open integration work.",
            ),
            (
                re.compile(r"(?m)^//! - Phase H: 22 domain.*$"),
                "//! - Live domain resource providers and authorization are not wired; fixture handlers are not production data sources.",
            ),
            (
                re.compile(
                    r"(?m)^    // Phase H: 22 domain handler.*\n"
                    r"^    // \(per .*?\n"
                    r"^    //   \+ .*$"
                ),
                "    // Legacy domain adapters remain registered internally. This does not advertise\n"
                "    // concrete resources until an authorized provider lists them.",
            ),
            (
                re.compile(r'(?m)^        "star-mcp: Phase E \+ H handlers ready \(resources: \{\} = 4 core \+ 22 domain, prompts: \{\}\)",$'),
                '        "star-mcp: MCP capabilities prepared (advertised resources: {}, prompts: {})",',
            ),
            (
                re.compile(
                    r'(?m)^            eprintln!\("star-mcp: stdio transport \(16 tools \+ 4 resources \+ 5 prompts \+ 22 domain handlers, JSON-RPC 2\.0, 6-field error\)"\);$'
                ),
                '            eprintln!(\n'
                '                "star-mcp: stdio transport (16 tools + {} advertised resources + {} prompts, JSON-RPC 2.0, 6-field error)",\n'
                '                resources_handler.list().len(),\n'
                '                prompts_handler.list().len()\n'
                '            );',
            ),
        ),
    }

    changed: list[str] = []
    for relative, items in replacements.items():
        path = root / relative
        raw = path.read_bytes()
        newline = "\r\n" if b"\r\n" in raw else "\n"
        text = raw.decode("utf-8").replace("\r\n", "\n")
        updated = text
        for pattern, replacement in items:
            updated = rewrite_pattern(updated, pattern, replacement, path)
        header = HEADER_INSERTIONS.get(relative)
        if header and chr(64) + "cypher" not in updated[:24576]:
            marker, block = header
            if marker not in updated:
                raise RuntimeError(f"{relative}: Cypher header insertion marker was not found")
            updated = updated.replace(marker, block + "\n\n" + marker, 1)
        if updated != text:
            if check_only:
                raise RuntimeError(f"{relative}: correction is not applied")
            path.write_bytes(updated.replace("\n", newline).encode("utf-8"))
            changed.append(relative)
    return changed


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--apply", action="store_true", help="apply registered source corrections")
    mode.add_argument("--check", action="store_true", help="verify corrections are already applied")
    parser.add_argument("--root", type=Path, default=Path.cwd(), help="Star repository/worktree root")
    args = parser.parse_args()

    root = args.root.resolve()
    if not (root / "Cargo.toml").is_file():
        parser.error(f"{root} is not a Cargo workspace root")
    changed = apply_updates(root, check_only=args.check)
    if args.check:
        print("MCP resource truthfulness corrections are applied.")
    elif changed:
        print("Updated: " + ", ".join(changed))
    else:
        print("No changes needed; corrections are already applied.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
