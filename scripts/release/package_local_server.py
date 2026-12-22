#!/usr/bin/env python3
"""
@cypher schema=1 source_sha256=057713fee46998d6bcc78792b60bb74516db9029d6ba6d63fc8faa6a23aacb11
MERGE (self:File {path:"scripts/release/package_local_server.py"})
MERGE (mainFn:Symbol {id:"scripts/release/package_local_server.py::main",kind:"function"})
MERGE (shaFn:Symbol {id:"scripts/release/package_local_server.py::sha256_file",kind:"function"})
MERGE (self)-[:DEFINES]->(mainFn)
MERGE (self)-[:DEFINES]->(shaFn)
@endcypher
Package star-api-rest binary + one-click launcher into a GitHub Release archive and JSON manifest.
"""

from __future__ import annotations

import argparse
from datetime import datetime, timezone
import hashlib
import json
import shutil
import tarfile
import tempfile
from typing import Any
import zipfile
from pathlib import Path

README_CONTENT = """# Star Local Backend Startup Package

1. Ensure PostgreSQL is running and set `DATABASE_URL` (e.g. in `.env.local` or shell env).
2. Run the startup script for your OS:
   - Windows (PowerShell):
     `powershell -ExecutionPolicy Bypass -File ./start-local-backend.ps1 -GenerateDevKeys`
   - Linux / macOS:
     `bash ./start-local-backend.sh --generate-dev-keys`
3. In Star Web Settings -> `开发者 -> 后端连接（云端/本地）`, select `本地后端` (`http://127.0.0.1:8081`) and click `探测连接`.
"""


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def _validate_version(version: str) -> str:
    if (
        not version
        or len(version) > 64
        or ".." in version
        or "/" in version
        or "\\" in version
        or any(ch.isspace() or ord(ch) < 32 for ch in version)
    ):
        raise ValueError(f"invalid release version: {version!r}")
    return version


def package_local_server(
    *,
    target: str,
    binary: Path,
    version: str,
    out_dir: Path,
    repo_root: Path | None = None,
) -> dict[str, Any]:
    validated_version = _validate_version(version)
    resolved_repo_root = repo_root if repo_root is not None else Path(__file__).resolve().parents[2]
    binary_path = Path(binary).resolve()
    if not binary_path.is_file():
        raise FileNotFoundError(f"star-api-rest binary not found: {binary_path}")

    resolved_out_dir = Path(out_dir).resolve()
    resolved_out_dir.mkdir(parents=True, exist_ok=True)

    bundle_name = f"star-local-server-{validated_version}-{target}"
    with tempfile.TemporaryDirectory(dir=resolved_out_dir) as tmp:
        stage_dir = Path(tmp) / bundle_name
        stage_dir.mkdir(parents=True, exist_ok=True)

        bin_name = "star-api-rest.exe" if target.startswith("windows") else "star-api-rest"
        shutil.copy2(binary_path, stage_dir / bin_name)

        ps_src = resolved_repo_root / "scripts" / "start-local-backend.ps1"
        sh_src = resolved_repo_root / "scripts" / "start-local-backend.sh"
        shutil.copy2(ps_src, stage_dir / "start-local-backend.ps1")
        shutil.copy2(sh_src, stage_dir / "start-local-backend.sh")
        (stage_dir / "README-LOCAL-BACKEND.md").write_text(README_CONTENT, encoding="utf-8")

        if target.startswith("windows"):
            archive_path = resolved_out_dir / f"{bundle_name}.zip"
            with zipfile.ZipFile(archive_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
                for item in stage_dir.rglob("*"):
                    if item.is_file():
                        zf.write(item, f"{bundle_name}/{item.relative_to(stage_dir).as_posix()}")
        else:
            archive_path = resolved_out_dir / f"{bundle_name}.tar.gz"
            with tarfile.open(archive_path, "w:gz") as tf:
                for item in stage_dir.rglob("*"):
                    tf.add(item, arcname=f"{bundle_name}/{item.relative_to(stage_dir).as_posix()}")

    digest = sha256_file(archive_path)
    (resolved_out_dir / f"{archive_path.name}.sha256").write_text(
        f"{digest}  {archive_path.name}\n",
        encoding="utf-8",
    )

    manifest: dict[str, Any] = {
        "version": validated_version,
        "target": target,
        "artifact_name": archive_path.name,
        "sha256": digest,
        "size_bytes": archive_path.stat().st_size,
        "created_at": datetime.now(timezone.utc)
        .replace(microsecond=0)
        .isoformat()
        .replace("+00:00", "Z"),
    }
    manifest_path = (
        resolved_out_dir / f"star-local-server-manifest-{validated_version}-{target}.json"
    )
    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    return {
        "archive_path": archive_path,
        "sha256_path": resolved_out_dir / f"{archive_path.name}.sha256",
        "manifest_path": manifest_path,
        "manifest": manifest,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--target", required=True, choices=["windows-x86_64", "linux-x86_64"])
    parser.add_argument("--binary", required=True)
    parser.add_argument("--version", required=True)
    parser.add_argument("--out-dir", required=True)
    args = parser.parse_args(argv)

    result = package_local_server(
        target=args.target,
        binary=Path(args.binary),
        version=args.version,
        out_dir=Path(args.out_dir),
    )
    archive_path = result["archive_path"]
    manifest = result["manifest"]
    print(
        f"Packaged {archive_path} (sha256={manifest['sha256']}, manifest={result['manifest_path']})"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
