#!/usr/bin/env python3
"""Enforce the repository root AGENTS.md byte budget."""

from __future__ import annotations

import argparse
import sys
from pathlib import Path
from typing import Sequence


MAX_AGENT_CONTEXT_BYTES = 8 * 1024


def validate_size(size: int, limit: int = MAX_AGENT_CONTEXT_BYTES) -> str | None:
    if size > limit:
        return f"AGENTS.md is {size} bytes; limit is {limit}."
    return None


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path.cwd(), help="repository root")
    args = parser.parse_args(argv)
    path = args.root.resolve() / "AGENTS.md"
    try:
        size = path.stat().st_size
    except OSError as error:
        print(f"cannot read {path}: {error}", file=sys.stderr)
        return 1

    error = validate_size(size)
    if error:
        print(error, file=sys.stderr)
        return 1
    print(f"AGENTS.md context budget passed ({size}/{MAX_AGENT_CONTEXT_BYTES} bytes).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
