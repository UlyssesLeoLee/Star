# @cypher schema=1 source_sha256=95c494290873395294d2aca4e2d158f064414f4a43401d128628a5d8c377559e
# MERGE (self:File {path:"scripts/automation/guardian/tests/test_rule_database.py"})
# MERGE (target:File {path:"scripts/automation/guardian/rule_database.py"})
# MERGE (self)-[:TESTS]->(target)
# @endcypher
"""T2.2 单元测试 - RuleDatabase (per WBS-002 T2.2 + DD §7.2).

8+ TC, 覆盖加载/熱更新/schema 校驗失敗/thread safety.
"""
# SPDX-License-Identifier: MIT OR Apache-2.0

import json
import sys
import threading
import time
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from guardian.rule_database import RuleDatabase, _validate_schema

GUARDIAN_DIR = Path(__file__).resolve().parents[1]
RULES_PATH = GUARDIAN_DIR / "rules" / "pre_tool_use_rules.json"


@pytest.fixture
def tmp_rules(tmp_path):
    """临时规则文件, init 写入 15 条 + 末尾空行."""
    p = tmp_path / "rules.json"
    data = json.loads(RULES_PATH.read_text(encoding="utf-8"))
    p.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    return p


# ============ Schema validation ============

def test_schema_valid_real_rules():
    """15 条真规则 schema 校验通过."""
    data = json.loads(RULES_PATH.read_text(encoding="utf-8"))
    errors = _validate_schema(data)
    assert errors == [], f"schema errors: {errors}"


def test_schema_rejects_missing_id():
    errors = _validate_schema({"schema_version": "1.0", "rules": [{"name": "x", "level": "BLOCK", "tool_class": "bash", "pattern": "x", "reason": "x"}]})
    assert any("id" in e for e in errors)


def test_schema_rejects_invalid_level():
    errors = _validate_schema({"schema_version": "1.0", "rules": [{"id": "R-BLOCK-999", "name": "x", "level": "FOO", "tool_class": "bash", "pattern": "x", "reason": "x"}]})
    assert any("level" in e for e in errors)


def test_schema_rejects_duplicate_id():
    data = {
        "schema_version": "1.0",
        "rules": [
            {"id": "R-BLOCK-001", "name": "a", "level": "BLOCK", "tool_class": "bash", "pattern": "x", "reason": "a"},
            {"id": "R-BLOCK-001", "name": "b", "level": "BLOCK", "tool_class": "bash", "pattern": "y", "reason": "b"},
        ]
    }
    errors = _validate_schema(data)
    assert any("duplicate" in e for e in errors)


def test_schema_rejects_bad_id_format():
    data = {"schema_version": "1.0", "rules": [{"id": "BAD-ID", "name": "x", "level": "BLOCK", "tool_class": "bash", "pattern": "x", "reason": "x"}]}
    errors = _validate_schema(data)
    assert any("id" in e for e in errors)


# ============ RuleDatabase load/reload ============

def test_load_valid_rules(tmp_rules):
    db = RuleDatabase(tmp_rules, enable_watcher=False)
    rules = db.get_rules()
    assert len(rules) == 15
    db.stop()


def test_load_invalid_json_keeps_old(tmp_path):
    """FR-6.1: 坏 JSON 触发 RuleLoadError → fail-closed (0 rules)."""
    p = tmp_path / "bad.json"
    p.write_text("{ invalid", encoding="utf-8")
    db = RuleDatabase(p, enable_watcher=False)
    rules = db.get_rules()
    # fail-closed: 规则加载失败 → 0 rules (无旧规则可保留)
    assert rules == [], f"坏 JSON 应 0 规则, 实际 {len(rules)}"
    db.stop()


def test_load_schema_violation_keeps_old(tmp_path):
    """schema 不通过, 触发 RuleLoadError, 0 规则加载."""
    p = tmp_path / "bad_schema.json"
    p.write_text(json.dumps({"schema_version": "1.0", "rules": [{"id": "BAD", "name": "x"}]}), encoding="utf-8")
    db = RuleDatabase(p, enable_watcher=False)
    rules = db.get_rules()
    assert rules == []
    db.stop()


def test_reload_after_modify(tmp_rules):
    """FR-5.1: 修改文件后 reload 拿到新规则."""
    db = RuleDatabase(tmp_rules, enable_watcher=False)
    assert len(db.get_rules()) == 15
    # 修改: 加 1 条规则
    data = json.loads(tmp_rules.read_text(encoding="utf-8"))
    data["rules"].append({
        "id": "R-BLOCK-099",
        "name": "test_extra",
        "level": "BLOCK",
        "tool_class": "bash",
        "pattern": "test_extra_xxx",
        "reason": "test"
    })
    tmp_rules.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    # 手动 reload (不依赖 watcher)
    n = db.reload()
    assert n == 16
    db.stop()


def test_bad_pattern_fails_closed(tmp_path):
    """任一规则 regex 编译失败即整库 fail-closed (不保留半套规则, per commit 588da0a4)."""
    p = tmp_path / "mixed.json"
    p.write_text(json.dumps({
        "schema_version": "1.0",
        "rules": [
            {"id": "R-BLOCK-001", "name": "good", "level": "BLOCK", "tool_class": "bash", "pattern": "rm\\s+", "reason": "r"},
            {"id": "R-BLOCK-002", "name": "bad", "level": "BLOCK", "tool_class": "bash", "pattern": "[unclosed", "reason": "r"},
        ]
    }), encoding="utf-8")
    db = RuleDatabase(p, enable_watcher=False)
    assert db.get_rules() == []
    assert not db.is_healthy()
    db.stop()


def test_watcher_reload_failure_clears_rules_and_marks_unhealthy(tmp_rules):
    """热更新写入损坏 JSON 时, 清空已加载规则并进入不健康态 (fail-closed)."""
    db = RuleDatabase(tmp_rules, enable_watcher=False)
    assert db.is_healthy()
    assert len(db.get_rules()) == 15

    tmp_rules.write_text("{ broken", encoding="utf-8")
    db._handle_path_modified(tmp_rules)
    assert db.get_rules() == []
    assert not db.is_healthy()

    # 修复规则文件后重载恢复健康
    valid = json.loads(RULES_PATH.read_text(encoding="utf-8"))
    tmp_rules.write_text(json.dumps(valid, ensure_ascii=False), encoding="utf-8")
    db._handle_path_modified(tmp_rules)
    assert db.is_healthy()
    assert len(db.get_rules()) == 15
    db.stop()


def test_reload_latency_under_100ms(tmp_rules):
    """NFR-P-4: reload < 100ms."""
    db = RuleDatabase(tmp_rules, enable_watcher=False)
    t0 = time.perf_counter()
    db.reload()
    elapsed = (time.perf_counter() - t0) * 1000
    assert elapsed < 100, f"reload 耗时 {elapsed:.1f}ms 违反 NFR-P-4"
    db.stop()


def test_get_rules_returns_copy(tmp_rules):
    """返回 list 拷贝, 外部修改不影响内部."""
    db = RuleDatabase(tmp_rules, enable_watcher=False)
    rules1 = db.get_rules()
    rules1.clear()
    rules2 = db.get_rules()
    assert len(rules2) == 15
    db.stop()


def test_concurrent_get_rules_thread_safe(tmp_rules):
    """多线程并发 get_rules 0 异常."""
    db = RuleDatabase(tmp_rules, enable_watcher=False)
    errors = []
    def worker():
        try:
            for _ in range(100):
                _ = db.get_rules()
        except Exception as e:
            errors.append(e)
    threads = [threading.Thread(target=worker) for _ in range(8)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert errors == [], f"thread errors: {errors}"
    db.stop()
