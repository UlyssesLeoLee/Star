"""Tests for the Rust toolchain and workspace lint validator."""

from __future__ import annotations

import sys
import tempfile
import unittest
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SCRIPT_DIR))

import validate_rust_baseline as validator


class RustBaselineValidatorTests(unittest.TestCase):
    def write_fixture(self, root: Path) -> None:
        (root / "scripts" / "quality").mkdir(parents=True)
        (root / "crates" / "example" / "src").mkdir(parents=True)
        (root / ".github" / "workflows").mkdir(parents=True)
        (root / "Cargo.toml").write_text(
            """[workspace]
members = ["crates/example"]
resolver = "2"

[workspace.package]
rust-version = "1.99.1"

[workspace.lints.rust]
unsafe_code = "forbid"
rust_2018_idioms = { level = "deny", priority = -1 }
unreachable_pub = "deny"
missing_docs = "deny"
""",
            encoding="utf-8",
        )
        (root / "rust-toolchain.toml").write_text(
            '[toolchain]\nchannel = "1.99.1"\n', encoding="utf-8"
        )
        (root / "crates" / "example" / "Cargo.toml").write_text(
            """[package]
name = "example"
version = "0.1.0"
edition = "2024"
rust-version.workspace = true

[lints]
workspace = true
""",
            encoding="utf-8",
        )
        (root / "crates" / "example" / "src" / "lib.rs").write_text(
            "//! Fixture crate.\n", encoding="utf-8"
        )
        (root / "scripts" / "quality" / "rust_lint_exceptions.toml").write_text(
            "allowed_missing_workspace_lints = []\n", encoding="utf-8"
        )
        (root / ".github" / "workflows" / "ci.yml").write_text(
            """jobs:
  rust:
    with:
      toolchain: 1.99.1
    env:
      RUSTUP_TOOLCHAIN: "1.99.1"
    steps:
      - run: rustup toolchain install 1.99.1 --profile minimal
""",
            encoding="utf-8",
        )
        digest = "a" * 64
        (root / "Dockerfile").write_text(
            f"FROM rust:1.99.1-bookworm@sha256:{digest} AS builder\nFROM debian:bookworm\n",
            encoding="utf-8",
        )

    def test_consistent_workspace_passes(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            self.write_fixture(root)
            local_state = root / ".star-local"
            local_state.mkdir()
            (local_state / "Dockerfile").write_text("FROM rust:latest\n", encoding="utf-8")

            self.assertEqual(validator.validate_repository(root), [])

    def test_mismatched_toolchains_lints_and_container_image_fail(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            self.write_fixture(root)
            toolchain = root / "rust-toolchain.toml"
            toolchain.write_text('[toolchain]\nchannel = "stable"\n', encoding="utf-8")
            workflow = root / ".github" / "workflows" / "ci.yml"
            workflow.write_text(
                workflow.read_text(encoding="utf-8").replace("toolchain: 1.99.1", "toolchain: 1.95.0"),
                encoding="utf-8",
            )
            cargo = root / "Cargo.toml"
            cargo.write_text(
                cargo.read_text(encoding="utf-8")
                .replace('unsafe_code = "forbid"', 'unsafe_code = "warn"')
                .replace('missing_docs = "deny"', 'missing_docs = "warn"'),
                encoding="utf-8",
            )
            dockerfile = root / "Dockerfile"
            dockerfile.write_text("FROM rust:latest AS builder\n", encoding="utf-8")

            errors = validator.validate_repository(root)

        combined = "\n".join(errors)
        self.assertIn("differs from Cargo MSRV", combined)
        self.assertIn("toolchain pin '1.95.0'", combined)
        self.assertIn("workspace lint unsafe_code", combined)
        self.assertIn("workspace lint missing_docs", combined)
        self.assertIn("Rust image tag 'latest'", combined)
        self.assertIn("must pin a sha256 digest", combined)

    def test_workspace_lint_exceptions_are_exact(self) -> None:
        errors = validator.check_lint_inheritance(
            [
                ("inherited", {"workspace": True}),
                ("known_old", {}),
                ("new_crate", {}),
            ],
            {"known_old", "stale_exception"},
        )

        self.assertEqual(
            errors,
            [
                "workspace package 'new_crate' must declare [lints] workspace = true",
                "lint exception 'stale_exception' is stale; remove it from the exception list",
            ],
        )


if __name__ == "__main__":
    unittest.main()
