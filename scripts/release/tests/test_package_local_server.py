"""Unit tests for scripts/release/package_local_server.py."""

from __future__ import annotations

import contextlib
from datetime import datetime
import hashlib
import importlib.util
import io
import json
import tarfile
import tempfile
import unittest
from pathlib import Path
import zipfile


REPOSITORY = Path(__file__).resolve().parents[3]
MODULE_PATH = REPOSITORY / "scripts" / "release" / "package_local_server.py"
SPEC = importlib.util.spec_from_file_location("package_local_server", MODULE_PATH)
assert SPEC is not None and SPEC.loader is not None
PACKAGER = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(PACKAGER)


class PackageLocalServerTests(unittest.TestCase):
    def _sha256(self, path: Path) -> str:
        return hashlib.sha256(path.read_bytes()).hexdigest()

    def test_packages_windows_zip_sha256_and_manifest_json(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            root = Path(tmpdir)
            fake_bin = root / "star-api-rest.exe"
            fake_bin.write_bytes(b"MZ-fake-windows-binary-payload")
            out_dir = root / "dist"

            with contextlib.redirect_stdout(io.StringIO()):
                rc = PACKAGER.main(
                    [
                        "--target",
                        "windows-x86_64",
                        "--binary",
                        str(fake_bin),
                        "--version",
                        "0.2.0",
                        "--out-dir",
                        str(out_dir),
                    ]
                )

            self.assertEqual(rc, 0)
            archive = out_dir / "star-local-server-0.2.0-windows-x86_64.zip"
            sha_file = out_dir / f"{archive.name}.sha256"
            manifest_file = out_dir / "star-local-server-manifest-0.2.0-windows-x86_64.json"

            self.assertTrue(archive.is_file())
            self.assertTrue(sha_file.is_file())
            self.assertTrue(manifest_file.is_file())

            expected_digest = self._sha256(archive)
            self.assertEqual(
                sha_file.read_text(encoding="utf-8"),
                f"{expected_digest}  {archive.name}\n",
            )

            with zipfile.ZipFile(archive, "r") as zf:
                names = set(zf.namelist())
                self.assertIn(
                    "star-local-server-0.2.0-windows-x86_64/star-api-rest.exe",
                    names,
                )
                self.assertIn(
                    "star-local-server-0.2.0-windows-x86_64/start-local-backend.ps1",
                    names,
                )
                self.assertIn(
                    "star-local-server-0.2.0-windows-x86_64/start-local-backend.sh",
                    names,
                )
                self.assertIn(
                    "star-local-server-0.2.0-windows-x86_64/README-LOCAL-BACKEND.md",
                    names,
                )

            manifest = json.loads(manifest_file.read_text(encoding="utf-8"))
            self.assertEqual(manifest["version"], "0.2.0")
            self.assertEqual(manifest["target"], "windows-x86_64")
            self.assertEqual(manifest["artifact_name"], archive.name)
            self.assertEqual(manifest["sha256"], expected_digest)
            self.assertEqual(manifest["size_bytes"], archive.stat().st_size)
            self.assertTrue(manifest["created_at"].endswith("Z"))
            parsed_ts = datetime.fromisoformat(manifest["created_at"].replace("Z", "+00:00"))
            self.assertIsNotNone(parsed_ts.tzinfo)

    def test_packages_linux_targz_sha256_and_manifest_json(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            root = Path(tmpdir)
            fake_bin = root / "star-api-rest"
            fake_bin.write_bytes(b"\x7fELF-fake-linux-binary-payload")
            out_dir = root / "dist"

            with contextlib.redirect_stdout(io.StringIO()):
                rc = PACKAGER.main(
                    [
                        "--target",
                        "linux-x86_64",
                        "--binary",
                        str(fake_bin),
                        "--version",
                        "v1.3.4-rc1",
                        "--out-dir",
                        str(out_dir),
                    ]
                )

            self.assertEqual(rc, 0)
            archive = out_dir / "star-local-server-v1.3.4-rc1-linux-x86_64.tar.gz"
            sha_file = out_dir / f"{archive.name}.sha256"
            manifest_file = out_dir / "star-local-server-manifest-v1.3.4-rc1-linux-x86_64.json"

            self.assertTrue(archive.is_file())
            self.assertTrue(sha_file.is_file())
            self.assertTrue(manifest_file.is_file())

            expected_digest = self._sha256(archive)
            self.assertEqual(
                sha_file.read_text(encoding="utf-8"),
                f"{expected_digest}  {archive.name}\n",
            )

            with tarfile.open(archive, "r:gz") as tf:
                names = set(tf.getnames())
                self.assertIn(
                    "star-local-server-v1.3.4-rc1-linux-x86_64/star-api-rest",
                    names,
                )
                self.assertIn(
                    "star-local-server-v1.3.4-rc1-linux-x86_64/start-local-backend.sh",
                    names,
                )

            manifest = json.loads(manifest_file.read_text(encoding="utf-8"))
            self.assertEqual(manifest["version"], "v1.3.4-rc1")
            self.assertEqual(manifest["target"], "linux-x86_64")
            self.assertEqual(manifest["artifact_name"], archive.name)
            self.assertEqual(manifest["sha256"], expected_digest)
            self.assertEqual(manifest["size_bytes"], archive.stat().st_size)
            self.assertTrue(manifest["created_at"].endswith("Z"))

    def test_rejects_traversal_version_and_missing_binary(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            root = Path(tmpdir)
            fake_bin = root / "star-api-rest.exe"
            fake_bin.write_bytes(b"binary")
            out_dir = root / "dist"

            with self.assertRaises(ValueError):
                PACKAGER.package_local_server(
                    target="windows-x86_64",
                    binary=fake_bin,
                    version="../evil",
                    out_dir=out_dir,
                )

            with self.assertRaises(FileNotFoundError):
                PACKAGER.package_local_server(
                    target="windows-x86_64",
                    binary=root / "does-not-exist.exe",
                    version="0.2.0",
                    out_dir=out_dir,
                )


if __name__ == "__main__":
    unittest.main()
