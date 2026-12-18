"""Tests for the changed-report structure validator."""

from __future__ import annotations

import sys
import tempfile
import unittest
from unittest.mock import patch
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SCRIPT_DIR))

import validate_report_structure as validator


VALID_REPORT = """# Sample report
## 0. 报告目的
## 1. 改动矩阵
## 2. 验证摘要
## 3. 已知缺口
## 4. 子代理失败接手清单
## 5. 守门规则
## 6. 签字栏
| 角色 | 审批 |
| 架构负责人 | 完成 |
| SRE Lead | 完成 |
| 平台工程师 | 完成 |
| 评审主持人 | 完成 |
| 项目负责人（PM） | 完成 |
## 7. 修订历史
"""


class ReportStructureTests(unittest.TestCase):
    def test_complete_report_passes(self) -> None:
        self.assertEqual(validator.validate_report_text(VALID_REPORT), [])

    def test_missing_section_and_role_fail(self) -> None:
        report = VALID_REPORT.replace("## 3. 已知缺口\n", "")
        report = report.replace("| SRE Lead | 完成 |\n", "")

        errors = validator.validate_report_text(report)

        self.assertIn("missing required known gaps heading", errors)
        self.assertIn("sign-off section is missing the SRE lead role", errors)

    def test_sections_must_be_ordered(self) -> None:
        report = VALID_REPORT.replace(
            "## 2. 验证摘要\n## 3. 已知缺口",
            "## 3. 已知缺口\n## 2. 验证摘要",
        )

        self.assertIn(
            "required report headings must appear in the prescribed order",
            validator.validate_report_text(report),
        )

    def test_only_report_documents_are_selected(self) -> None:
        self.assertTrue(validator.is_project_report("docs/reports/PHASE-D9-REPORT.md"))
        self.assertTrue(validator.is_project_report("docs/reports/rgs-review.md"))
        self.assertFalse(validator.is_project_report("docs/requirements/STAR-REQ.md"))
        self.assertFalse(validator.is_project_report("docs/reports/AGENT-TEXT-ABLATION-001.md"))

    def test_all_zero_base_skips_changed_report_diff(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            with patch.object(validator, "changed_paths") as changed_paths:
                result = validator.main(
                    ["--root", temporary, "--base", "0" * 40, "--head", "HEAD"]
                )

        self.assertEqual(result, 0)
        changed_paths.assert_not_called()


if __name__ == "__main__":
    unittest.main()
