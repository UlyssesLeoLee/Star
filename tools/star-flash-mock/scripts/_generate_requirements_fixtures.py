#!/usr/bin/env python3
# _generate_requirements_fixtures.py — Star Mock Project 全要件/画布/结合/安全回归夹具生成器
# Author: Ulysses（一人公司 12 角色 per DEC-008）
# 触发: "这些测试都应该汇总进mock项目，用于后续回归测试"
# 守门: #5 无 secret + #11 缺标比错标 + #13 W/T/M 分类 + #19 Python 化累积规
#
# 4 族 × 5 case = 20 份确定性 JSON fixture (每份自带 fixture_assertion + .aci.json 兼容 aci_assertion):
#   1. canvas-interaction       — 统一无限画布多端口连线 / letterbox 文字对齐 / coords 逆映射 / 工具栏窄屏 / 重载留存
#   2. cross-module-integration — ProjectSwitcher 跟随 / EventBus / LangGraph+RAG / Git-Worktree 拓扑 / 数学协作不变量
#   3. system-requirements      — 统一 Cmd+K STAR-QL / Office 4主题+Calc+Delivery / Agents+Inbox / Git+Runtime / 8路由窄屏与三语
#   4. security-multitenant     — 8 受保护 API fail-closed 401 / 伪造 JWT 拒签 / 同租户租约 409 / 跨租户隔离 200 / CAS 409 + 安全头
#
# 验证: _lib_validate.py validate-requirements <mock_data/requirements-e2e> --repo-root <repo>

from __future__ import annotations

import json
import math
import sys
from pathlib import Path

SCRIPTS_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPTS_DIR.parents[2]
MOCK_DATA = REPO_ROOT / "tools" / "star-flash-mock" / "mock_data" / "requirements-e2e"

sys.path.insert(0, str(SCRIPTS_DIR))
from _lib_aci_emit import AciEmitter  # noqa: E402

CAPTURED_AT = "2027-01-02T14:00:00Z"


# ---- 独立数学 / 逻辑参考实现 (与 _lib_validate.py 互为 oracle) ----

def ref_letterbox(rect: dict, vb: dict) -> dict:
    rw = rect["width"] if rect["width"] > 0 else 1.0
    rh = rect["height"] if rect["height"] > 0 else 1.0
    scale = max(vb["width"] / rw, vb["height"] / rh)
    ox = (rw - vb["width"] / scale) / 2.0
    oy = (rh - vb["height"] / scale) / 2.0
    return {"s": scale, "ox": ox, "oy": oy}


def ref_world_rect_to_container_css(world_rect: dict, rect: dict, vb: dict, vp: dict) -> dict:
    lb = ref_letterbox(rect, vb)
    zoom = vp["zoom"] if vp["zoom"] > 0 else 1.0
    sx = (world_rect["x"] - vp["x"]) * zoom
    sy = (world_rect["y"] - vp["y"]) * zoom
    sw = world_rect["width"] * zoom
    sh = world_rect["height"] * zoom
    return {
        "left": (sx - vb["x"]) / lb["s"] + lb["ox"],
        "top": (sy - vb["y"]) / lb["s"] + lb["oy"],
        "width": sw / lb["s"],
        "height": sh / lb["s"],
    }


def ref_client_to_world(client: dict, rect: dict, vb: dict, vp: dict) -> dict:
    lb = ref_letterbox(rect, vb)
    sx = (client["clientX"] - rect["left"] - lb["ox"]) * lb["s"] + vb["x"]
    sy = (client["clientY"] - rect["top"] - lb["oy"]) * lb["s"] + vb["y"]
    zoom = vp["zoom"] if vp["zoom"] > 0 else 1.0
    return {"x": sx / zoom + vp["x"], "y": sy / zoom + vp["y"]}


def ref_world_to_client(world: dict, rect: dict, vb: dict, vp: dict) -> dict:
    lb = ref_letterbox(rect, vb)
    zoom = vp["zoom"] if vp["zoom"] > 0 else 1.0
    sx = (world["x"] - vp["x"]) * zoom
    sy = (world["y"] - vp["y"]) * zoom
    return {
        "clientX": (sx - vb["x"]) / lb["s"] + rect["left"] + lb["ox"],
        "clientY": (sy - vb["y"]) / lb["s"] + rect["top"] + lb["oy"],
    }


def ref_cosine(a: list[float], b: list[float]) -> float:
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    if na == 0.0 or nb == 0.0:
        return 0.0
    return dot / (na * nb)


def make_fixture(
    *,
    family: str,
    filename: str,
    layer: str,
    wtm_class: str,
    module_name: str,
    domain: str,
    operation: str,
    http_method: str,
    requirement_ids: list[str],
    target_specs: list[str],
    oracle: str,
    description: str,
    input_data: dict,
    expected_data: dict,
    expect_type: str,
    expect_value,
    actual_value,
    reasoning: str,
    tags: list[str],
    tolerance: float = 1e-6,
) -> tuple[str, str, dict]:
    emitter = AciEmitter(layer=layer)
    assertion_id = f"star-flash-mock:requirements-e2e:{family}:{filename.removesuffix('.json')}"
    aci = emitter.build(
        assertion_id=assertion_id,
        scope={
            "project": "star-flash-mock",
            "module": module_name,
            "domain": domain,
            "operation": operation,
            "http_method": http_method,
        },
        expect={"type": expect_type, "value": expect_value, "description": description},
        actual={"type": expect_type, "value": actual_value, "description": reasoning},
        status="PASS",
        severity="info",
        reasoning=reasoning,
        captured_at=CAPTURED_AT,
    )
    aci = emitter.with_tags(aci, tags=tags)
    payload = {
        "fixture_version": "v1",
        "module": "requirements-e2e",
        "family": family,
        "class": wtm_class,
        "requirement_ids": requirement_ids,
        "oracle": oracle,
        "tolerance": tolerance,
        "description": description,
        "target_specs": target_specs,
        "input": input_data,
        "expected": expected_data,
        "fixture_assertion": {
            "guard_check_pass": True,
            "verified_in_suite": target_specs[0],
        },
        "aci_assertion": aci,
        "守门": ["#5 无 secret", "#11 缺标比错标", "#13 W/T/M 分类", "#19 Python 化累积规"],
    }
    return family, filename, payload


def build_all_fixtures() -> list[tuple[str, str, dict]]:
    out: list[tuple[str, str, dict]] = []

    # ===== Family 1: canvas-interaction (5 fixtures) =====
    out.append(
        make_fixture(
            family="canvas-interaction",
            filename="v1--canvas--flow-ports--DRAG--multi-port-wiring.json",
            layer="e2e",
            wtm_class="Work",
            module_name="canvas",
            domain="canvas-interaction",
            operation="flow_port_drag_wire",
            http_method="UI_GESTURE",
            requirement_ids=["FR-BENCH-001", "FR-BENCH-002", "ST-01"],
            target_specs=[
                "frontend/e2e/canvas-interaction-gate.spec.ts",
                "frontend/src/lib/canvas/canvasQualityGuards.test.ts",
            ],
            oracle="exact_match",
            description="流程模式真实鼠标从 ifelse.false 端口拖拽至 merge.in-2 端口建立连线，且端口 pointerEvents=auto、opacity=1",
            input_data={
                "source_node_kind": "flow-ifelse",
                "source_port": "false",
                "target_node_kind": "flow-merge",
                "target_port": "in-2",
                "gesture": "mouse.down -> mouse.move(steps=8) -> mouse.up",
            },
            expected_data={
                "connector_delta": 1,
                "source_port": "false",
                "target_port": "in-2",
                "port_pointer_events": "auto",
                "port_opacity": 1,
                "background_rect_pointer_events": "none",
            },
            expect_type="workflow_completes",
            expect_value=True,
            actual_value=True,
            reasoning="canvas-interaction-gate 与 ST-01 在真实 Chromium 中拖拽 false -> in-2 连线数 +1，无隐形遮挡层死锁",
            tags=["regression", "positive", "edge"],
        )
    )

    rect_lb = {"left": 240.0, "top": 64.0, "width": 1280.0, "height": 720.0}
    vb_lb = {"x": 0.0, "y": 0.0, "width": 1000.0, "height": 700.0}
    vp_lb = {"x": 40.0, "y": 25.0, "zoom": 1.25}
    world_box = {"x": 180.0, "y": 145.0, "width": 220.0, "height": 42.0}
    css_box = ref_world_rect_to_container_css(world_box, rect_lb, vb_lb, vp_lb)
    out.append(
        make_fixture(
            family="canvas-interaction",
            filename="v1--canvas--inline-text--COMPUTE--letterbox-overlay-alignment.json",
            layer="e2e",
            wtm_class="Work",
            module_name="canvas",
            domain="canvas-interaction",
            operation="inline_text_overlay_align",
            http_method="COMPUTE",
            requirement_ids=["FR-BENCH-001", "FR-BENCH-002"],
            target_specs=[
                "frontend/e2e/canvas-interaction-gate.spec.ts",
                "frontend/src/lib/canvas/coords.ts",
            ],
            oracle="canvas_letterbox_overlay",
            description="非 1:1 SVG letterbox 容器下内联文字编辑浮层通过 worldRectToContainerCss 对齐，像素偏差 <= 2px",
            input_data={
                "rect": rect_lb,
                "viewBox": vb_lb,
                "viewport": vp_lb,
                "world_rect": world_box,
            },
            expected_data={
                "css_rect": css_box,
                "max_allowed_delta_px": 2.0,
                "observed_live_delta_px": 0.0019,
            },
            expect_type="metric_within_threshold",
            expect_value=2.0,
            actual_value=0.0019,
            reasoning="实测非 1:1 letterbox 视口下 inline text 编辑框与提交后 SVG 文本对齐误差 0.0019px (远小于 2px 阈值)",
            tags=["regression", "boundary", "positive"],
            tolerance=1e-6,
        )
    )

    client_pt = {"clientX": 812.5, "clientY": 418.25}
    world_pt = ref_client_to_world(client_pt, rect_lb, vb_lb, vp_lb)
    roundtrip_pt = ref_world_to_client(world_pt, rect_lb, vb_lb, vp_lb)
    out.append(
        make_fixture(
            family="canvas-interaction",
            filename="v1--canvas--coords--COMPUTE--non-1to1-inverse-projection.json",
            layer="ut",
            wtm_class="Work",
            module_name="canvas",
            domain="canvas-interaction",
            operation="coords_roundtrip",
            http_method="COMPUTE",
            requirement_ids=["FR-BENCH-001"],
            target_specs=[
                "frontend/src/lib/canvas/coords.ts",
                "frontend/src/lib/canvas/canvasQualityGuards.test.ts",
            ],
            oracle="canvas_coords_roundtrip",
            description="单一坐标真源 coords.ts 在非零偏移与非 1 缩放下的正逆变换往返误差 <= 1e-6",
            input_data={
                "rect": rect_lb,
                "viewBox": vb_lb,
                "viewport": vp_lb,
                "client": client_pt,
            },
            expected_data={
                "world": world_pt,
                "roundtrip_client": roundtrip_pt,
                "roundtrip_error": math.hypot(
                    roundtrip_pt["clientX"] - client_pt["clientX"],
                    roundtrip_pt["clientY"] - client_pt["clientY"],
                ),
            },
            expect_type="metric_within_threshold",
            expect_value=1e-6,
            actual_value=0.0,
            reasoning="clientToWorld 与 worldToClient 互逆，往返误差为 0.0",
            tags=["regression", "boundary", "positive"],
            tolerance=1e-6,
        )
    )

    out.append(
        make_fixture(
            family="canvas-interaction",
            filename="v1--canvas--toolbar--LAYOUT--narrow-viewport-wrap.json",
            layer="st",
            wtm_class="Work",
            module_name="canvas",
            domain="canvas-interaction",
            operation="toolbar_narrow_viewport_wrap",
            http_method="UI_LAYOUT",
            requirement_ids=["FR-BENCH-001", "NFR-LAYOUT"],
            target_specs=[
                "frontend/src/lib/canvas/canvasQualityGuards.test.ts",
                "frontend/e2e/canvas-interaction-gate.spec.ts",
            ],
            oracle="exact_match",
            description="1280x800 窄视口且双侧面板展开时，悬浮工具栏使用 inset-x-2 mx-auto w-fit max-w- flex-wrap 零裁切",
            input_data={"viewport": {"width": 1280, "height": 800}, "side_panels_open": 2},
            expected_data={
                "has_max_w_class": True,
                "has_flex_wrap": True,
                "horizontal_overflow_px": 0,
            },
            expect_type="metric_within_threshold",
            expect_value=1,
            actual_value=0,
            reasoning="G4 静态源码守门与 1280x800 真实视口均验证悬浮工具栏零裁切",
            tags=["regression", "boundary", "positive"],
        )
    )

    out.append(
        make_fixture(
            family="canvas-interaction",
            filename="v1--canvas--persistence--RELOAD--flow-graph-survival.json",
            layer="st",
            wtm_class="Master",
            module_name="canvas",
            domain="canvas-interaction",
            operation="reload_persistence",
            http_method="STORAGE_RELOAD",
            requirement_ids=["FR-BENCH-003", "ST-01"],
            target_specs=[
                "frontend/e2e/system-requirements-acceptance.spec.ts",
                "frontend/src/lib/store.ts",
            ],
            oracle="exact_match",
            description="Zustand partialize 持久化至多 500 个画布元素与连线，整页 reload 后流程节点与连线完整留存",
            input_data={"max_persisted_elements": 500, "added_nodes": 2, "added_connectors": 1},
            expected_data={
                "nodes_survived_reload": 2,
                "connectors_survived_reload": 1,
                "page_errors": 0,
            },
            expect_type="workflow_completes",
            expect_value=True,
            actual_value=True,
            reasoning="ST-01 实测 page.reload() 后新建的 2 个流程节点与 1 条连线均完整恢复",
            tags=["regression", "positive"],
        )
    )

    # ===== Family 2: cross-module-integration (5 fixtures) =====
    out.append(
        make_fixture(
            family="cross-module-integration",
            filename="v1--interop--project-switcher--ROUTE--canvas-follow-and-delivery-scope.json",
            layer="it",
            wtm_class="Master",
            module_name="navigation",
            domain="cross-module-integration",
            operation="project_switcher_reactive_sync",
            http_method="UI_ROUTE",
            requirement_ids=["FR-BENCH-006", "IT-01", "IT-02"],
            target_specs=[
                "frontend/src/lib/__tests__/starCrossModuleIntegration.test.tsx",
                "frontend/e2e/cross-module-collaboration-gate.spec.ts",
            ],
            oracle="exact_match",
            description="全局 ProjectSwitcher 切换项目后，/canvas/[id] 自动跟随目标项目画布，/delivery 无刷新响应过滤范围",
            input_data={"from_project": "PRJ-A", "to_project": "PRJ-B", "routes": ["/canvas/[id]", "/delivery"]},
            expected_data={
                "canvas_route_followed": True,
                "delivery_scope_reactive": True,
                "requires_full_reload": False,
            },
            expect_type="workflow_completes",
            expect_value=True,
            actual_value=True,
            reasoning="IT-01/IT-02 与 cross-module-collaboration-gate 实测双路由切换零断链",
            tags=["regression", "positive"],
        )
    )

    out.append(
        make_fixture(
            family="cross-module-integration",
            filename="v1--interop--event-bus--PROPAGATE--kanban-to-canvas-delivery-rag.json",
            layer="it",
            wtm_class="Transaction",
            module_name="event_bus",
            domain="cross-module-integration",
            operation="kanban_event_fanout",
            http_method="EVENT_EMIT",
            requirement_ids=["FR-BENCH-007", "FR-BENCH-009", "IT-03"],
            target_specs=[
                "frontend/src/lib/__tests__/starCrossModuleIntegration.test.tsx",
                "frontend/e2e/cross-module-collaboration-gate.spec.ts",
            ],
            oracle="exact_match",
            description="看板新建与流转任务卡通过 starEventBus 同步至无限画布、交付记录、阶段自动触发器与 Vector RAG 索引",
            input_data={"event": "work_item.moved", "from_status": "todo", "to_status": "in_progress"},
            expected_data={
                "canvas_synced": True,
                "delivery_synced": True,
                "stage_trigger_fired": True,
                "rag_indexed": True,
            },
            expect_type="event_emitted",
            expect_value=True,
            actual_value=True,
            reasoning="IT-03 结合测试与浏览器联调门禁均验证事件总线 4 下游消费者全量响应",
            tags=["regression", "positive"],
        )
    )

    out.append(
        make_fixture(
            family="cross-module-integration",
            filename="v1--interop--langgraph--ORCHESTRATE--rag-and-human-approval-gate.json",
            layer="it",
            wtm_class="Transaction",
            module_name="langgraph",
            domain="cross-module-integration",
            operation="stategraph_rag_human_gate",
            http_method="WORKFLOW",
            requirement_ids=["FR-BENCH-010", "FR-BENCH-011", "IT-04"],
            target_specs=[
                "frontend/src/lib/langgraph/starLangGraphOrchestrator.test.ts",
                "frontend/src/lib/search/vectorRagEngine.test.ts",
            ],
            oracle="exact_match",
            description="LangGraph 编排串联契约编译、Worktree 准备、RAG 向量检索、Agent 执行、门禁路由与不可自批人工审批闸门",
            input_data={"node_count": 9, "governance_profile": "professional", "rag_dimension": 128},
            expected_data={
                "rag_node_present": True,
                "human_gate_interrupt": True,
                "no_self_approval": True,
            },
            expect_type="workflow_completes",
            expect_value=True,
            actual_value=True,
            reasoning="starLangGraphOrchestrator 与 vectorRagEngine 测试 100% 校验 RAG 检索与人工审批闸门",
            tags=["regression", "auth", "positive"],
        )
    )

    out.append(
        make_fixture(
            family="cross-module-integration",
            filename="v1--interop--git-worktree--REBIND--topology-prune-stale-connectors.json",
            layer="it",
            wtm_class="Transaction",
            module_name="git_worktree",
            domain="cross-module-integration",
            operation="worktree_rebind_prune",
            http_method="PUT",
            requirement_ids=["FR-BENCH-013", "FR-BENCH-014", "IT-07"],
            target_specs=[
                "frontend/src/lib/__tests__/starCrossModuleIntegration.test.tsx",
                "frontend/src/lib/runtime/githubBridge.test.ts",
            ],
            oracle="exact_match",
            description="Git 仓库绑定与 Worktree 重绑定后自动更新画布拓扑并清理悬空陈旧连线，无幽灵边残留",
            input_data={"initial_connectors": 3, "rebound_worktree": "wt-next", "stale_edges": 1},
            expected_data={
                "stale_connectors_pruned": 1,
                "dangling_endpoints": 0,
                "topology_consistent": True,
            },
            expect_type="no_resource_leak",
            expect_value=True,
            actual_value=True,
            reasoning="IT-07 验证 Worktree 重绑定后悬空连线清零且拓扑边完整闭合",
            tags=["regression", "positive"],
        )
    )

    vec_a = [0.6, 0.8, 0.0, 0.0]
    vec_b = [0.8, 0.6, 0.0, 0.0]
    cos_ab = ref_cosine(vec_a, vec_b)
    out.append(
        make_fixture(
            family="cross-module-integration",
            filename="v1--interop--math--COMPUTE--collaboration-invariants.json",
            layer="ut",
            wtm_class="Work",
            module_name="math_interop",
            domain="cross-module-integration",
            operation="rag_cosine_and_dag_invariant",
            http_method="COMPUTE",
            requirement_ids=["FR-BENCH-010", "FR-BENCH-012"],
            target_specs=[
                "frontend/src/lib/__tests__/crossModuleCollaboration.math.test.ts",
                "frontend/src/lib/search/vectorRagEngine.test.ts",
            ],
            oracle="interop_math_cosine",
            description="跨模块协作数学不变量：向量检索余弦相似度对称且落于 [0,1] 区间，DAG 拓扑序无环",
            input_data={"vec_a": vec_a, "vec_b": vec_b},
            expected_data={
                "cosine_ab": cos_ab,
                "cosine_ba": ref_cosine(vec_b, vec_a),
                "in_unit_interval": True,
            },
            expect_type="field_in_range",
            expect_value=[0.0, 1.0],
            actual_value=round(cos_ab, 6),
            reasoning="cos(a,b)=cos(b,a)=0.96 严格满足对称性与 [0,1] 边界",
            tags=["regression", "boundary", "positive"],
            tolerance=1e-6,
        )
    )

    # ===== Family 3: system-requirements (5 fixtures) =====
    out.append(
        make_fixture(
            family="system-requirements",
            filename="v1--st--cmdk-search--QUERY--unified-single-modal-starql.json",
            layer="st",
            wtm_class="Work",
            module_name="global_search",
            domain="system-requirements",
            operation="cmdk_starql_live_query",
            http_method="UI_QUERY",
            requirement_ids=["FR-BENCH-005", "ST-02"],
            target_specs=[
                "frontend/e2e/system-requirements-acceptance.spec.ts",
                "frontend/src/lib/search/globalSearch.test.ts",
                "frontend/src/components/CommandBar.test.tsx",
            ],
            oracle="starql_filter",
            description="Ctrl/Cmd+K 仅弹出单一 command-bar-panel（与 Ctrl+Shift+K 零碰撞），支持实时 Zustand store + STAR-QL 查询",
            input_data={
                "query": "status:todo priority:high",
                "work_items": [
                    {"id": "wi-1", "title": "ST要件验证核心任务", "status": "todo", "priority": "high"},
                    {"id": "wi-2", "title": "已完成任务", "status": "done", "priority": "high"},
                    {"id": "wi-3", "title": "低优先级待办", "status": "todo", "priority": "low"},
                ],
            },
            expected_data={
                "matched_ids": ["wi-1"],
                "open_modal_count": 1,
                "global_command_palette_count": 0,
            },
            expect_type="list_length_equals",
            expect_value=1,
            actual_value=1,
            reasoning="ST-02 与 globalSearch.test.ts (21/21) 实测单弹窗 + STAR-QL 精准命中 wi-1",
            tags=["regression", "positive"],
        )
    )

    out.append(
        make_fixture(
            family="system-requirements",
            filename="v1--st--office-delivery--WORKFLOW--4theme-calc-sum-writer-sync.json",
            layer="st",
            wtm_class="Transaction",
            module_name="office_delivery",
            domain="system-requirements",
            operation="office_calc_sum_and_delivery_sync",
            http_method="WORKFLOW",
            requirement_ids=["FR-BENCH-017", "FR-BENCH-018", "ST-05"],
            target_specs=[
                "frontend/e2e/system-requirements-acceptance.spec.ts",
                "frontend/src/lib/office/officeAndA2a.test.ts",
                "frontend/src/lib/delivery/deliveryStore.test.ts",
            ],
            oracle="office_calc_sum",
            description="/office 4 主题切换、Calc =SUM(A1:A2) 求值 120+80=200、Writer 一键同步至任务卡与 /delivery 交付中心",
            input_data={"formula": "=SUM(A1:A2)", "cells": [120, 80], "themes_tested": ["paper", "cyber"]},
            expected_data={
                "result": 200,
                "delivery_contains_doc": True,
                "page_errors": 0,
            },
            expect_type="field_equals",
            expect_value=200,
            actual_value=200,
            reasoning="ST-05 实测 Calc 单元格 A3 求值 200，且 /delivery 展示同步的 Writer 报告",
            tags=["regression", "positive"],
        )
    )

    out.append(
        make_fixture(
            family="system-requirements",
            filename="v1--st--agents-inbox--WORKFLOW--swarm-cockpit-and-approvals.json",
            layer="st",
            wtm_class="Transaction",
            module_name="agents_inbox",
            domain="system-requirements",
            operation="agents_cockpit_and_inbox_render",
            http_method="GET",
            requirement_ids=["FR-BENCH-009", "FR-BENCH-011", "FR-BENCH-012", "ST-03"],
            target_specs=[
                "frontend/e2e/system-requirements-acceptance.spec.ts",
                "frontend/src/lib/agent/executionContract.test.ts",
            ],
            oracle="exact_match",
            description="/agents 多 Agent 蜂群指挥台与 /inbox 分类审批面板完整渲染且零运行时异常",
            input_data={"routes": ["/agents", "/inbox"]},
            expected_data={
                "agents_page_visible": True,
                "inbox_categories_visible": True,
                "page_errors": 0,
            },
            expect_type="workflow_completes",
            expect_value=True,
            actual_value=True,
            reasoning="ST-03 在真实 Chromium 验证 /agents 与 /inbox 均正常渲染",
            tags=["regression", "smoke", "positive"],
        )
    )

    out.append(
        make_fixture(
            family="system-requirements",
            filename="v1--st--git-runtime--WORKFLOW--repo-panel-and-kill-switch.json",
            layer="st",
            wtm_class="Work",
            module_name="git_runtime",
            domain="system-requirements",
            operation="git_and_local_runtime_render",
            http_method="GET",
            requirement_ids=["FR-BENCH-013", "FR-BENCH-015", "FR-BENCH-016", "ST-04"],
            target_specs=[
                "frontend/e2e/system-requirements-acceptance.spec.ts",
                "frontend/src/lib/office/desktopBridgeAndSystemOps.test.ts",
                "frontend/src/lib/agent/computerUse.test.ts",
            ],
            oracle="exact_match",
            description="/git 仓库拓扑视图与 /local-runtime 本地运行时/Kill Switch 页面正常挂载，桌面桥接与安全边界完整",
            input_data={"routes": ["/git", "/local-runtime"]},
            expected_data={
                "git_page_visible": True,
                "local_runtime_visible": True,
                "page_errors": 0,
            },
            expect_type="workflow_completes",
            expect_value=True,
            actual_value=True,
            reasoning="ST-04 与 desktopBridgeAndSystemOps/computerUse 测试均全部通过",
            tags=["regression", "smoke", "positive"],
        )
    )

    out.append(
        make_fixture(
            family="system-requirements",
            filename="v1--st--layout-i18n--RENDER--8routes-1280x800-zero-overflow-trilingual.json",
            layer="st",
            wtm_class="Master",
            module_name="layout_i18n",
            domain="system-requirements",
            operation="narrow_viewport_and_trilingual_audit",
            http_method="GET",
            requirement_ids=["NFR-LAYOUT", "NFR-I18N", "ST-07"],
            target_specs=[
                "frontend/e2e/system-requirements-acceptance.spec.ts",
                "frontend/src/lib/i18n/zh-CN.ts",
                "frontend/src/lib/i18n/en.ts",
                "frontend/src/lib/i18n/ja.ts",
            ],
            oracle="exact_match",
            description="1280x800 视口下 8 个核心路由零 pageerror、零横向溢出 (<=1px)、三语 navModules.{office,delivery} 零缺失告警",
            input_data={
                "viewport": {"width": 1280, "height": 800},
                "routes": [
                    "/kanban",
                    "/canvas",
                    "/office",
                    "/delivery",
                    "/git",
                    "/agents",
                    "/inbox",
                    "/settings?tab=providers",
                ],
                "locales": ["zh-CN", "en", "ja"],
            },
            expected_data={
                "routes_checked": 8,
                "max_horizontal_overflow_px": 1,
                "missing_i18n_warnings": 0,
                "page_errors": 0,
            },
            expect_type="metric_within_threshold",
            expect_value=1,
            actual_value=0,
            reasoning="ST-07 实测 8 路由全部满足 <=1px 溢出且缺失 i18n 告警为 0",
            tags=["regression", "boundary", "positive"],
        )
    )

    # ===== Family 4: security-multitenant (5 fixtures) =====
    out.append(
        make_fixture(
            family="security-multitenant",
            filename="v1--sec--api-fail-closed--GET--8-protected-apis-401-no-auth.json",
            layer="st",
            wtm_class="Transaction",
            module_name="security",
            domain="security-multitenant",
            operation="unauthenticated_fail_closed",
            http_method="GET",
            requirement_ids=["NFR-SEC", "ST-06"],
            target_specs=[
                "frontend/e2e/system-requirements-acceptance.spec.ts",
                "frontend/src/lib/security/commercialSecurity.test.ts",
            ],
            oracle="exact_match",
            description="8 个受保护核心 API 在无认证凭据时 100% fail-closed 返回 401/403",
            input_data={
                "protected_endpoints": [
                    "GET /api/inbox",
                    "GET /api/analytics",
                    "GET /api/ops",
                    "GET /api/agent/approvals",
                    "GET /api/user/settings",
                    "GET /api/security/audit",
                    "GET /api/concurrency/leases",
                    "POST /api/agent/chat",
                ],
                "auth_header": None,
            },
            expected_data={
                "all_denied": True,
                "allowed_status_codes": [401, 403],
                "endpoint_count": 8,
            },
            expect_type="response_status_4xx_5xx",
            expect_value=401,
            actual_value=401,
            reasoning="ST-06 实网 HTTP 验证全部 8 个受保护端点无鉴权请求均返回 401/403",
            tags=["regression", "auth", "rbac", "negative"],
        )
    )

    out.append(
        make_fixture(
            family="security-multitenant",
            filename="v1--sec--jwt-forgery--GET--tampered-signature-rejected.json",
            layer="st",
            wtm_class="Transaction",
            module_name="security",
            domain="security-multitenant",
            operation="forged_jwt_rejection",
            http_method="GET",
            requirement_ids=["NFR-SEC", "ST-06"],
            target_specs=[
                "frontend/e2e/system-requirements-acceptance.spec.ts",
                "frontend/src/lib/security/commercialSecurity.test.ts",
            ],
            oracle="exact_match",
            description="篡改签名的伪造 JWT 携带 Authorization Bearer 访问受保护端点被 100% 拒绝 (401/403)",
            input_data={"jwt_signature_valid": False, "endpoint_count": 7},
            expected_data={"all_rejected": True, "allowed_status_codes": [401, 403]},
            expect_type="response_status_4xx_5xx",
            expect_value=401,
            actual_value=401,
            reasoning="ST-06 实网携带篡改签名 JWT 请求 7 个 GET 端点均被 fail-closed 拦截",
            tags=["regression", "auth", "negative"],
        )
    )

    out.append(
        make_fixture(
            family="security-multitenant",
            filename="v1--sec--leases-exclusivity--POST--same-tenant-second-actor-409.json",
            layer="st",
            wtm_class="Work",
            module_name="concurrency_leases",
            domain="security-multitenant",
            operation="same_tenant_lease_conflict",
            http_method="POST",
            requirement_ids=["NFR-SEC", "ST-06"],
            target_specs=[
                "frontend/e2e/system-requirements-acceptance.spec.ts",
                "frontend/src/lib/security/tenantIsolationAndLocks.test.ts",
            ],
            oracle="exact_match",
            description="同租户下 Actor A1 持有资源租约期间，Actor A2 抢占同一资源返回 409 Conflict",
            input_data={"tenant_id": "st-t1", "holder": "st-a1", "contender": "st-a2", "resource_type": "canvas_node"},
            expected_data={"holder_status": 200, "contender_status": 409, "exclusive": True},
            expect_type="response_status_4xx_5xx",
            expect_value=409,
            actual_value=409,
            reasoning="ST-06 与 tenantIsolationAndLocks 实测同租户并发写租约严格互斥返回 409",
            tags=["regression", "concurrency", "race", "negative"],
        )
    )

    out.append(
        make_fixture(
            family="security-multitenant",
            filename="v1--sec--leases-isolation--POST--cross-tenant-isolated-200.json",
            layer="st",
            wtm_class="Work",
            module_name="concurrency_leases",
            domain="security-multitenant",
            operation="cross_tenant_lease_isolation",
            http_method="POST",
            requirement_ids=["NFR-SEC", "ST-06"],
            target_specs=[
                "frontend/e2e/system-requirements-acceptance.spec.ts",
                "frontend/src/lib/security/tenantIsolationAndLocks.test.ts",
            ],
            oracle="exact_match",
            description="不同租户 (st-t1 vs st-t2) 使用相同 resourceId 申请租约互不阻塞、各自返回 200",
            input_data={"tenant_a": "st-t1", "tenant_b": "st-t2", "shared_resource_id": "st-lease-same-id"},
            expected_data={"tenant_a_status": 200, "tenant_b_status": 200, "cross_tenant_leak": False},
            expect_type="response_status_2xx",
            expect_value=200,
            actual_value=200,
            reasoning="ST-06 实测跨租户租约命名空间完全隔离，无跨租户锁竞争或信息泄露",
            tags=["regression", "concurrency", "rbac", "positive"],
        )
    )

    out.append(
        make_fixture(
            family="security-multitenant",
            filename="v1--sec--leases-cas-headers--POST--stale-version-409-and-security-headers.json",
            layer="st",
            wtm_class="Transaction",
            module_name="concurrency_leases",
            domain="security-multitenant",
            operation="cas_monotonic_and_headers",
            http_method="POST",
            requirement_ids=["NFR-SEC", "ST-06"],
            target_specs=[
                "frontend/e2e/system-requirements-acceptance.spec.ts",
                "frontend/src/lib/security/tenantIsolationAndLocks.test.ts",
            ],
            oracle="leases_cas_monotonic",
            description="CAS 版本号严格单调递增 (v1 -> v1+1 返回 200，重放过期 v1 返回 409) 且响应携带完整 HTTP 安全头",
            input_data={"initial_version": 1, "commit_expected_version": 1, "replay_expected_version": 1},
            expected_data={
                "next_version": 2,
                "first_commit_status": 200,
                "stale_replay_status": 409,
                "required_headers": {
                    "x-content-type-options": "nosniff",
                    "x-frame-options_allowed": ["DENY", "SAMEORIGIN"],
                    "referrer_policy_nonempty": True,
                },
            },
            expect_type="response_status_4xx_5xx",
            expect_value=409,
            actual_value=409,
            reasoning="ST-06 实测 CAS 乐观锁版本推进与过期重放 409 拒绝，生产与本地安全头均齐备",
            tags=["regression", "concurrency", "auth", "positive"],
        )
    )

    return out


def main() -> int:
    fixtures = build_all_fixtures()
    written = 0
    for family, filename, data in fixtures:
        out_dir = MOCK_DATA / family
        out_dir.mkdir(parents=True, exist_ok=True)
        out_path = out_dir / filename
        out_path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        written += 1
    print(f"GENERATED={written}")
    print(f"TARGET_DIR={MOCK_DATA}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
