#!/usr/bin/env python3
"""Validate the Rust version and workspace lint contract from source config."""

from __future__ import annotations

import argparse
import os
import re
import sys
import tomllib
from pathlib import Path
from typing import Any, Iterable, Sequence


SKIP_DIRS = {
    ".git",
    ".worktrees",
    ".star-local",
    "target",
    "node_modules",
    ".next",
    ".venv",
    "venv",
}
EXPECTED_LINTS = {
    "unsafe_code": "forbid",
    "rust_2018_idioms": "deny",
    "unreachable_pub": "deny",
    "missing_docs": "deny",
}
CI_PIN_PATTERNS = (
    ("toolchain", re.compile(r"^\s*toolchain\s*:\s*['\"]?([^'\"\s#]+)")),
    ("RUSTUP_TOOLCHAIN", re.compile(r"^\s*RUSTUP_TOOLCHAIN\s*:\s*['\"]?([^'\"\s#]+)")),
    (
        "rustup toolchain install",
        re.compile(r"\brustup\s+toolchain\s+install\s+['\"]?([^\s'\"\\]+)"),
    ),
)
RUST_FROM_RE = re.compile(r"^\s*FROM\s+(?:--platform=\S+\s+)?(\S+)", re.IGNORECASE)
RUST_IMAGE_RE = re.compile(r"^rust:(?P<tag>[^@]+)(?:@sha256:(?P<digest>[0-9a-fA-F]{64}))?$")


def lint_level(value: Any) -> Any:
    return value.get("level") if isinstance(value, dict) else value


def check_workspace_lints(lints: dict[str, Any]) -> list[str]:
    errors = []
    for lint, expected in EXPECTED_LINTS.items():
        actual = lint_level(lints.get(lint))
        if actual != expected:
            errors.append(f"workspace lint {lint} must be {expected!r}; found {actual!r}")
    return errors


def check_lint_inheritance(
    packages: Iterable[tuple[str, dict[str, Any]]],
    allowed_missing: set[str],
) -> list[str]:
    missing = {
        name
        for name, lints in packages
        if lints.get("workspace") is not True
    }
    errors = [
        f"workspace package {name!r} must declare [lints] workspace = true"
        for name in sorted(missing - allowed_missing)
    ]
    errors.extend(
        f"lint exception {name!r} is stale; remove it from the exception list"
        for name in sorted(allowed_missing - missing)
    )
    return errors


def walk_files(root: Path) -> Iterable[Path]:
    for current, directories, files in os.walk(root, topdown=True, followlinks=False):
        current_path = Path(current)
        directories[:] = sorted(
            name
            for name in directories
            if name.casefold() not in SKIP_DIRS and not (current_path / name).is_symlink()
        )
        for name in sorted(files):
            yield current_path / name


def workspace_packages(root: Path) -> tuple[list[tuple[str, dict[str, Any]]], list[str]]:
    try:
        workspace = tomllib.loads((root / "Cargo.toml").read_text(encoding="utf-8")).get(
            "workspace", {}
        )
    except (OSError, tomllib.TOMLDecodeError) as error:
        return [], [f"cannot read workspace members: {error}"]

    packages = []
    errors = []
    for member in workspace.get("members", []):
        try:
            matches = sorted(root.glob(member))
        except (OSError, ValueError) as error:
            errors.append(f"invalid workspace member pattern {member!r}: {error}")
            continue
        if not matches:
            errors.append(f"workspace member pattern {member!r} matched no path")
            continue
        for match in matches:
            manifest = match if match.name == "Cargo.toml" else match / "Cargo.toml"
            if not manifest.is_file():
                errors.append(f"workspace member {member!r} has no Cargo.toml")
                continue
            try:
                document = tomllib.loads(manifest.read_text(encoding="utf-8"))
            except (OSError, tomllib.TOMLDecodeError) as error:
                errors.append(f"cannot read package manifest {manifest}: {error}")
                continue
            package = document.get("package")
            if package is not None:
                packages.append((package["name"], document.get("lints", {})))
    if not packages:
        errors.append("no Cargo workspace package manifests found")
    return packages, errors


def check_ci_pins(root: Path, baseline: str) -> list[str]:
    workflow_root = root / ".github" / "workflows"
    if not workflow_root.is_dir():
        return ["missing .github/workflows directory"]

    errors = []
    found = 0
    for path in sorted(workflow_root.rglob("*")):
        if not path.is_file() or path.suffix.casefold() not in {".yml", ".yaml"}:
            continue
        try:
            lines = path.read_text(encoding="utf-8-sig").splitlines()
        except OSError as error:
            errors.append(f"cannot read {path.relative_to(root)}: {error}")
            continue
        for number, line in enumerate(lines, 1):
            if line.lstrip().startswith("#"):
                continue
            for label, pattern in CI_PIN_PATTERNS:
                match = pattern.search(line)
                if not match:
                    continue
                found += 1
                version = match.group(1)
                if version != baseline:
                    relative = path.relative_to(root).as_posix()
                    errors.append(
                        f"{relative}:{number}: {label} pin {version!r} differs from {baseline!r}"
                    )
    if found == 0:
        errors.append("no Rust toolchain pins found in CI workflows")
    return errors


def check_rust_container_images(root: Path, baseline: str) -> list[str]:
    errors = []
    found = 0
    for path in walk_files(root):
        if path.name.casefold() not in {"dockerfile", "containerfile"} and not path.name.casefold().endswith(
            (".dockerfile", ".containerfile")
        ):
            continue
        try:
            lines = path.read_text(encoding="utf-8-sig").splitlines()
        except OSError as error:
            errors.append(f"cannot read {path.relative_to(root)}: {error}")
            continue
        for number, line in enumerate(lines, 1):
            match = RUST_FROM_RE.match(line)
            if not match:
                continue
            image = match.group(1)
            if not image.casefold().startswith("rust:"):
                continue
            found += 1
            parsed = RUST_IMAGE_RE.fullmatch(image)
            relative = path.relative_to(root).as_posix()
            if not parsed:
                errors.append(f"{relative}:{number}: malformed Rust base image {image!r}")
                continue
            tag = parsed.group("tag")
            if tag != baseline and not tag.startswith(baseline + "-"):
                errors.append(
                    f"{relative}:{number}: Rust image tag {tag!r} differs from baseline {baseline!r}"
                )
            if parsed.group("digest") is None:
                errors.append(f"{relative}:{number}: Rust base image must pin a sha256 digest")
    if found == 0:
        errors.append("no Rust base images found in Dockerfiles or Containerfiles")
    return errors


def validate_repository(root: Path) -> list[str]:
    errors: list[str] = []
    cargo_path = root / "Cargo.toml"
    toolchain_path = root / "rust-toolchain.toml"
    exception_path = root / "scripts" / "quality" / "rust_lint_exceptions.toml"
    try:
        cargo = tomllib.loads(cargo_path.read_text(encoding="utf-8"))
    except (OSError, tomllib.TOMLDecodeError) as error:
        return [f"cannot read root Cargo.toml: {error}"]
    try:
        toolchain = tomllib.loads(toolchain_path.read_text(encoding="utf-8"))
    except (OSError, tomllib.TOMLDecodeError) as error:
        return [f"cannot read rust-toolchain.toml: {error}"]

    baseline = cargo.get("workspace", {}).get("package", {}).get("rust-version")
    channel = toolchain.get("toolchain", {}).get("channel")
    if not isinstance(baseline, str) or not baseline:
        errors.append("Cargo.toml must define [workspace.package].rust-version")
    if not isinstance(channel, str) or not channel:
        errors.append("rust-toolchain.toml must define [toolchain].channel")
    if baseline and channel and baseline != channel:
        errors.append(
            f"rust-toolchain.toml channel {channel!r} differs from Cargo MSRV {baseline!r}"
        )
    if not baseline:
        return errors

    errors.extend(check_workspace_lints(cargo.get("workspace", {}).get("lints", {}).get("rust", {})))
    try:
        exceptions = tomllib.loads(exception_path.read_text(encoding="utf-8"))
        allowed_missing = set(exceptions.get("allowed_missing_workspace_lints", []))
    except (OSError, tomllib.TOMLDecodeError, TypeError) as error:
        return errors + [f"cannot read lint exception list: {error}"]

    packages, package_errors = workspace_packages(root)
    errors.extend(package_errors)
    if packages:
        errors.extend(check_lint_inheritance(packages, allowed_missing))
    errors.extend(check_ci_pins(root, baseline))
    errors.extend(check_rust_container_images(root, baseline))
    return errors


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path.cwd(), help="repository root")
    args = parser.parse_args(argv)
    root = args.root.resolve()
    errors = validate_repository(root)
    if errors:
        print("Rust baseline validation failed:", file=sys.stderr)
        for error in errors:
            print(f"- {error}", file=sys.stderr)
        return 1
    print("Rust baseline and workspace lint configuration are consistent.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
