#!/usr/bin/env python3
"""Apply and verify the Prototype GemArc example-scope correction."""

from __future__ import annotations

# @cypher schema=1 source_sha256=3573d7c78f7ef90bf1b2be5a599fa9c3c308dfd861f6bc3f0dce285c0d90fe38
# MERGE (self:File {path:"scripts/automation/ui_prototype_readiness.py"})
# MERGE (main:Symbol {id:"scripts/automation/ui_prototype_readiness.py::main",kind:"function"})
# MERGE (graph:Symbol {id:"scripts/automation/ui_prototype_readiness.py::set_page_graph",kind:"function"})
# MERGE (transformTest:Symbol {id:"scripts/automation/ui_prototype_readiness.py::transform_test",kind:"function"})
# MERGE (verifyPage:Symbol {id:"scripts/automation/ui_prototype_readiness.py::verify_page",kind:"function"})
# MERGE (verifyTest:Symbol {id:"scripts/automation/ui_prototype_readiness.py::verify_test",kind:"function"})
# MERGE (page:File {path:"frontend/src/app/(app)/prototype/page.tsx"})
# MERGE (test:File {path:"frontend/src/app/(app)/prototype/page.test.tsx"})
# MERGE (self)-[:DEFINES]->(main)
# MERGE (self)-[:DEFINES]->(graph)
# MERGE (self)-[:DEFINES]->(transformTest)
# MERGE (self)-[:DEFINES]->(verifyPage)
# MERGE (self)-[:DEFINES]->(verifyTest)
# MERGE (main)-[:CALLS]->(graph)
# MERGE (main)-[:CALLS]->(transformTest)
# MERGE (main)-[:CALLS]->(verifyPage)
# MERGE (main)-[:CALLS]->(verifyTest)
# MERGE (main)-[:WRITES]->(page)
# MERGE (main)-[:WRITES]->(test)
# MERGE (main)-[:READS]->(page)
# MERGE (main)-[:READS]->(test)
# @endcypher

import argparse
import pathlib
import re
import sys

REPO = pathlib.Path(__file__).resolve().parents[2]
PAGE = REPO / "frontend/src/app/(app)/prototype/page.tsx"
TEST = REPO / "frontend/src/app/(app)/prototype/page.test.tsx"

PAGE_GRAPH_BODY = """MERGE (self:File {path:"frontend/src/app/(app)/prototype/page.tsx"})
MERGE (page:Symbol {id:"frontend/src/app/(app)/prototype/page.tsx::PrototypePage",kind:"component"})
MERGE (runPipeline:Symbol {id:"frontend/src/app/(app)/prototype/page.tsx::runPipeline",kind:"function"})
MERGE (checkGemArcStatus:Symbol {id:"frontend/src/app/(app)/prototype/page.tsx::checkGemArcStatus",kind:"function"})
MERGE (callGemArc:Symbol {id:"frontend/src/app/(app)/prototype/page.tsx::callGemArc",kind:"function"})
MERGE (generateEndpoint:Endpoint {path:"/api/gemarc",method:"POST"})
MERGE (healthEndpoint:Endpoint {path:"/api/gemarc",method:"GET"})
MERGE (self)-[:DEFINES]->(page)
MERGE (page)-[:CALLS]->(runPipeline)
MERGE (page)-[:CALLS]->(checkGemArcStatus)
MERGE (runPipeline)-[:CALLS]->(callGemArc)
MERGE (callGemArc)-[:CALLS]->(generateEndpoint)
MERGE (checkGemArcStatus)-[:CALLS]->(healthEndpoint)"""

OLD_PAGE_GRAPH_BODY = """MERGE (self:File {path:"frontend/src/app/(app)/prototype/page.tsx"})
MERGE (page:Symbol {id:"frontend/src/app/(app)/prototype/page.tsx::PrototypePage",kind:"component"})
MERGE (self)-[:DEFINES]->(page)"""

PATCHES = [
    (
        """// /prototype — 2d · 原型 (per 2026-11-14 参考 mockup: Prototype.dc.html)
// 结构: 左 生成类型(1D~5D/UI/动效/图片视频) + 引用上下文; 中 描述 prompt
//      + 流水线(建模→校验→推演→构建→验证→导出); 右 交互预览(UI/2D/3D/4D/5D/1D/动效);
//      底栏 缩放/适配/图层/设备/数据来源/版本 + 附加到任务卡""",
        """// /prototype — GemArc 示例生成流程与静态预览
// 页面生成请求使用固定的 prototype-demo 工程；预览、上下文和版本均为示例。
// Star 项目、Branch、任务卡与画布关联尚未接入。""",
        "page description",
    ),
    (
        """const [dataSource, setDataSource] = useState<"sample" | "branch">("sample");""",
        """const [dataSource, setDataSource] = useState<"remote" | "local">("remote");""",
        "source state",
    ),
    (
        """const [gemarcStatus, setGemarcStatus] = useState<"checking" | "up" | "down">("checking");""",
        """const [gemarcHealth, setGemarcHealth] = useState<{
    source: "remote" | "local";
    status: "checking" | "up" | "down";
  }>({ source: "remote", status: "checking" });
  const selectedGemarcStatus =
    gemarcHealth.source === dataSource ? gemarcHealth.status : "checking";""",
        "selected GemArc source status",
    ),
    (
        """  // GemArc 健康检查 (本地 full + 远端 stateless 双通道)
  const checkGemArcStatus = useCallback(() => {
    fetch("/api/gemarc", { method: "GET" })
      .then((r) => r.json())
      .then((d: { local?: { status?: string }; remote?: { status?: string } }) => {
        const localUp = d?.local?.status === "ok";
        const remoteUp = d?.remote?.status === "ok";
        if (localUp && dataSource === "local") setGemarcStatus("up");
        else if (remoteUp && dataSource === "remote") setGemarcStatus("up");
        else if (localUp || remoteUp) setGemarcStatus("up");
        else setGemarcStatus("down");
      })
      .catch(() => setGemarcStatus("down"));
  }, [dataSource]);

  useEffect(() => {
    checkGemArcStatus();
  }, [checkGemArcStatus]);""",
        """  // GemArc 健康检查：generation 与所选本地 / 远端示例端点绑定。
  const checkGemArcStatus = useCallback(() => {
    let active = true;
    const source = dataSource;
    setGemarcHealth({ source, status: "checking" });
    fetch("/api/gemarc", { method: "GET" })
      .then((r) => r.json())
      .then((d: { local?: { status?: string }; remote?: { status?: string } }) => {
        const localUp = d?.local?.status === "ok";
        const remoteUp = d?.remote?.status === "ok";
        const selectedUp = source === "local" ? localUp : remoteUp;
        if (active) setGemarcHealth({ source, status: selectedUp ? "up" : "down" });
      })
      .catch(() => {
        if (active) setGemarcHealth({ source, status: "down" });
      });
    return () => {
      active = false;
    };
  }, [dataSource]);

  useEffect(() => checkGemArcStatus(), [checkGemArcStatus]);""",
        "selected GemArc health check",
    ),
    (
        """  const runPipeline = useCallback(async () => {
    setPipelineLog("");""",
        """  const runPipeline = useCallback(async () => {
    if (selectedGemarcStatus !== "up") return;
    setPipelineLog("");""",
        "generation availability guard",
    ),
    (
        """  }, [prompt, device, dataSource]);""",
        """  }, [prompt, device, dataSource, selectedGemarcStatus]);""",
        "generation availability dependency",
    ),
    (
        """    <div className="flex flex-col h-full bg-bg">
      <div className="flex-1 flex min-h-0">""",
        """    <div className="flex flex-col h-full bg-bg">
      <div data-testid="prototype-scope-notice" role="note" className="border-b border-line bg-bg-card px-4 py-2 text-xs text-ink-dim">
        <strong className="text-ink">GemArc 原型示例 · 未绑定 Star 项目</strong>
        <p className="mt-1">本页未绑定当前 Star 项目、Branch、任务卡或画布。固定预览、引用上下文和版本历史均为示例；GemArc 请求固定使用 project=prototype-demo，数据来源只切换本地或远端 GemArc 示例服务。</p>
      </div>
      <div className="flex-1 flex min-h-0">""",
        "explicit Star and demo boundary",
    ),
    (
        """          <h2 className="text-xs font-bold text-ink mb-2">要生成什么</h2>""",
        """          <h2 className="text-xs font-bold text-ink mb-1">生成类型（未接入 GemArc）</h2>
          <p className="mb-2 text-[10px] text-ink-mute">以下选项仅为静态界面示例，不会传入生成请求。</p>""",
        "generation type boundary",
    ),
    (
        """                  onClick={() => setGenType(t.id)}""",
        """                  disabled
                  title="类型选择尚未接入 GemArc""",
        "generation type controls",
    ),
    (
        """          <div className="mt-4">
            <h3 className="text-[10px] font-mono uppercase tracking-wider text-ink-mute mb-1.5">引用上下文</h3>""",
        """          <div data-testid="prototype-example-context" className="mt-4">
            <h3 className="text-[10px] font-mono uppercase tracking-wider text-ink-mute mb-1.5">引用上下文（示例）</h3>""",
        "context section",
    ),
    (
        """<span className="font-mono text-ink-dim flex-1 truncate">T-142 relation-api.md</span>""",
        """<span className="font-mono text-ink-dim flex-1 truncate">T-142 relation-api.md（示例）</span>""",
        "task context sample",
    ),
    (
        """<span className="font-mono text-ink-dim flex-1 truncate">ipa-s03-005 画面設計</span>""",
        """<span className="font-mono text-ink-dim flex-1 truncate">ipa-s03-005 画面設計（示例）</span>""",
        "requirement context sample",
    ),
    (
        """            </ul>
            <button type="button" className="mt-1.5 w-full text-xs py-1.5 rounded-lg border border-dashed border-line text-ink-dim hover:border-accent/60 flex items-center justify-center gap-1">
              + 文件 / 截图 / 任务卡
            </button>""",
        """            </ul>
            <p className="mt-1 text-[10px] text-ink-mute">固定示例引用；页面未读取或关联对应 Star 对象。</p>
            <button type="button" disabled aria-label="添加上下文（未接入）" title="上下文导入尚未接入" className="mt-1.5 w-full text-xs py-1.5 rounded-lg border border-dashed border-line text-ink-dim opacity-60 cursor-not-allowed flex items-center justify-center gap-1">
              + 文件 / 截图 / 任务卡 · 未接入
            </button>""",
        "context import control",
    ),
    (
        """            <p className="text-xs text-ink-dim">
              已生成 3 个页签的可点击原型，数据来自{dataSource === "sample" ? "示例" : "当前 Branch 的接口"}。
              <span className="font-mono">建模→校验→推演→构建→验证→导出 = GemArc MCP tools</span>
            </p>""",
        """            <p data-testid="prototype-example-generation-note" className="text-xs text-ink-dim">
              本次生成会将当前提示词发送到 GemArc 示例工程 <span className="font-mono">project=prototype-demo</span>；页面不会绑定当前 Star checkout。
              <span className="block font-mono">建模→校验→推演→构建→验证→导出 = GemArc 调用流程</span>
            </p>""",
        "generation scope copy",
    ),
    (
        """                生成 (GemArc 流水线)""",
        """                运行 GemArc 示例流水线""",
        "generation action label",
    ),
    (
        """              <button type="button" className="text-xs px-3 py-2 rounded-lg border border-line text-ink-dim hover:border-accent/60">
                从模板
              </button>""",
        """              <button type="button" disabled aria-label="从模板（未接入）" title="模板选择尚未接入" className="text-xs px-3 py-2 rounded-lg border border-line text-ink-dim opacity-60 cursor-not-allowed">
                从模板 · 未接入
              </button>""",
        "template action",
    ),
    (
        """            {/* 流水线 */}
            <div data-testid="prototype-pipeline" className="flex items-center gap-1.5 text-xs flex-wrap">""",
        """            {/* GemArc 示例调用流程；步骤状态以运行记录为准。 */}
            <div data-testid="prototype-pipeline" aria-label="GemArc 示例调用流程" className="flex items-center gap-1.5 text-xs flex-wrap">""",
        "pipeline sample label",
    ),
    (
        """                  <span className={clsx("px-2.5 py-1.5 rounded-lg border", i <= 3 ? "bg-accent text-white border-accent font-semibold" : "bg-bg-card border-line text-ink-dim")}>""",
        """                  <span className="px-2.5 py-1.5 rounded-lg border bg-bg-card border-line text-ink-dim">""",
        "remove false completed pipeline state",
    ),
    (
        """                <button type="button" className="flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg bg-accent text-white font-semibold">
                  <Play size={12} /> 交互预览
                </button>
                <button type="button" className="flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg border border-line text-ink-dim">
                  <Download size={12} /> 导出
                </button>
                <button type="button" className="flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg border border-line text-ink-dim">
                  <Share2 size={12} /> 分享
                </button>""",
        """                <button type="button" disabled aria-label="交互预览（未接入）" title="交互预览尚未接入" className="flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg bg-accent text-white font-semibold opacity-60 cursor-not-allowed">
                  <Play size={12} /> 交互预览 · 未接入
                </button>
                <button type="button" disabled aria-label="导出（未接入）" title="页面导出尚未接入" className="flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg border border-line text-ink-dim opacity-60 cursor-not-allowed">
                  <Download size={12} /> 导出 · 未接入
                </button>
                <button type="button" disabled aria-label="分享（未接入）" title="分享尚未接入" className="flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg border border-line text-ink-dim opacity-60 cursor-not-allowed">
                  <Share2 size={12} /> 分享 · 未接入
                </button>""",
        "preview export and share",
    ),
    (
        """        {/* ============ 右: 交互预览 ============ */}
        <aside data-testid="prototype-preview" className="w-80 shrink-0 border-l border-line bg-bg-card overflow-y-auto p-3">
          <h2 className="text-xs font-bold text-ink mb-2">UI · 关系查询（手机）</h2>""",
        """        {/* ============ 右: 固定示例预览 ============ */}
        <aside data-testid="prototype-preview" className="w-80 shrink-0 border-l border-line bg-bg-card overflow-y-auto p-3">
          <div data-testid="prototype-static-preview-label" className="mb-2 rounded-lg border border-line bg-bg-soft px-2.5 py-2">
            <h2 className="text-xs font-bold text-ink">静态示例预览</h2>
            <p className="mt-1 text-[10px] text-ink-mute">以下内容固定展示，不是本次 GemArc 响应结果。</p>
          </div>
          <h3 className="text-xs font-semibold text-ink mb-2">UI · 关系查询（示例）</h3>""",
        "static preview boundary",
    ),
    (
        """<li>查看环路径并跳到任务卡</li>""",
        """<li>查看环路径（示例）</li>""",
        "preview task association copy",
    ),
    (
        """<Check size={12} /> 已合并到 dev""",
        """<Check size={12} /> 演示状态：已合并到 dev（示例）""",
        "preview merge sample",
    ),
    (
        """        <span className="flex items-center gap-1.5">
          <span className="text-ink-dim">数据来源</span>""",
        """        <span className="flex items-center gap-1.5">
          <span className="text-ink-dim">GemArc 示例服务</span>""",
        "source selector heading",
    ),
    (
        """            示例数据（原型用）""",
        """            远端 GemArc 示例项目""",
        "remote GemArc source label",
    ),
    (
        """            <GitBranch size={11} /> 当前 Branch 的接口""",
        """            <GitBranch size={11} /> 本地 GemArc 示例项目""",
        "local GemArc source label",
    ),
    (
        """        <span className="flex items-center gap-1.5">
          <span className="text-ink-dim">版本</span>
          <span className="text-ink-dim font-semibold">刚刚 生成 v3</span>
          <span className="text-ink-mute">5 分钟前 改为手机尺寸</span>
          <span className="text-ink-mute">10 分钟前 首次生成</span>
        </span>""",
        """        <span data-testid="prototype-example-version" className="flex items-center gap-1.5">
          <span className="text-ink-dim">版本历史（示例）</span>
          <span className="text-ink-dim font-semibold">示例记录：v3</span>
          <span className="text-ink-mute">示例记录：调整为手机尺寸</span>
          <span className="text-ink-mute">示例记录：首次生成</span>
        </span>""",
        "version history samples",
    ),
    (
        """        <a href="/kanban?view=%E6%8C%89%E6%96%87%E4%BB%B6%E5%BC%80%E5%8D%A1" className="text-xs px-2.5 py-1.5 rounded-lg border border-line text-ink-dim hover:border-accent/60">
          附加到任务卡 T-142
        </a>
        <a href="/canvas/canvas-001" data-testid="prototype-to-canvas" className="text-xs px-2.5 py-1.5 rounded-lg border border-line text-ink-dim hover:border-accent/60">
          放进画布白板
        </a>
        <button type="button" className="text-xs px-2.5 py-1.5 rounded-lg border border-line text-ink-dim hover:border-accent/60">
          导出 HTML / 视频
        </button>""",
        """        <button type="button" disabled aria-label="附加到任务卡 T-142（未接入）" data-testid="prototype-to-task" title="任务卡关联尚未接入" className="text-xs px-2.5 py-1.5 rounded-lg border border-line text-ink-dim opacity-60 cursor-not-allowed">
          附加到任务卡 T-142 · 未接入
        </button>
        <button type="button" disabled aria-label="放进画布白板（未接入）" data-testid="prototype-to-canvas" title="画布关联尚未接入" className="text-xs px-2.5 py-1.5 rounded-lg border border-line text-ink-dim opacity-60 cursor-not-allowed">
          放进画布白板 · 未接入
        </button>
        <button type="button" disabled aria-label="导出 HTML / 视频（未接入）" title="HTML / 视频导出尚未接入" className="text-xs px-2.5 py-1.5 rounded-lg border border-line text-ink-dim opacity-60 cursor-not-allowed">
          导出 HTML / 视频 · 未接入
        </button>""",
        "task Canvas and export actions",
    ),
    (
        """                disabled={runningStep !== null || gemarcStatus !== "up"}""",
        """                disabled={runningStep !== null || selectedGemarcStatus !== "up"}""",
        "selected source generation button gate",
    ),
    (
        """          <span data-testid="prototype-gemarc-status" className={clsx("flex items-center gap-1 text-[10px] font-mono", gemarcStatus === "up" ? "text-ok" : gemarcStatus === "down" ? "text-err" : "text-ink-mute")}>
            {gemarcStatus === "up" ? "● GemArc MCP 在线" : gemarcStatus === "down" ? "○ GemArc MCP 离线" : "… GemArc 检测中"}
          </span>""",
        """          <span data-testid="prototype-gemarc-status" className={clsx("flex items-center gap-1 text-[10px] font-mono", selectedGemarcStatus === "up" ? "text-ok" : selectedGemarcStatus === "down" ? "text-err" : "text-ink-mute")}>
            {selectedGemarcStatus === "up" ? "● GemArc MCP 在线" : selectedGemarcStatus === "down" ? "○ GemArc MCP 离线" : "… GemArc 检测中"}
          </span>""",
        "selected source status display",
    ),
    (
        """        <span className="flex items-center gap-1 text-ink-dim">
          <Minus size={12} /> 80% <Plus size={12} />
        </span>
        <span className="flex items-center gap-1 text-ink-dim"><Settings2 size={12} /> 适配</span>
        <span className="flex items-center gap-1 text-ink-dim"><Layers size={12} /> 图层</span>
        <span className="flex items-center gap-1 text-ink-dim">评论</span>

        <span className="mx-1 w-px h-4 bg-bg-soft" />

        <span className="flex items-center gap-1 text-ink-dim"><Palette size={12} /> UI 界面 / 原型</span>
        <span className="flex items-center gap-1 text-ink-dim"><Palette size={12} /> 主色</span>""",
        """        <div data-testid="prototype-footer-unavailable-tools" role="group" aria-label="编辑器工具（未接入）" className="flex items-center gap-1 flex-wrap">
          <button type="button" disabled data-testid="prototype-footer-zoom" aria-label="缩放 80%（未接入）" title="缩放尚未接入" className="flex items-center gap-1 px-1.5 text-ink-dim opacity-60 cursor-not-allowed">
            <Minus size={12} /> 80% <Plus size={12} /> · 未接入
          </button>
          <button type="button" disabled data-testid="prototype-footer-fit" aria-label="适配（未接入）" title="适配尚未接入" className="flex items-center gap-1 px-1.5 text-ink-dim opacity-60 cursor-not-allowed">
            <Settings2 size={12} /> 适配 · 未接入
          </button>
          <button type="button" disabled data-testid="prototype-footer-layers" aria-label="图层（未接入）" title="图层尚未接入" className="flex items-center gap-1 px-1.5 text-ink-dim opacity-60 cursor-not-allowed">
            <Layers size={12} /> 图层 · 未接入
          </button>
          <button type="button" disabled data-testid="prototype-footer-comments" aria-label="评论（未接入）" title="评论尚未接入" className="flex items-center gap-1 px-1.5 text-ink-dim opacity-60 cursor-not-allowed">
            评论 · 未接入
          </button>
          <button type="button" disabled data-testid="prototype-footer-ui-color" aria-label="界面类型（未接入）" title="界面类型选择尚未接入" className="flex items-center gap-1 px-1.5 text-ink-dim opacity-60 cursor-not-allowed">
            <Palette size={12} /> UI 界面 / 原型 · 未接入
          </button>
          <button type="button" disabled data-testid="prototype-footer-primary-color" aria-label="主色（未接入）" title="主色选择尚未接入" className="flex items-center gap-1 px-1.5 text-ink-dim opacity-60 cursor-not-allowed">
            <Palette size={12} /> 主色 · 未接入
          </button>
        </div>""",
        "sample footer tools",
    ),
]
REMEDIATION_PATCH_LABELS = {
    "selected GemArc source status",
    "selected GemArc health check",
    "generation availability guard",
    "generation availability dependency",
    "selected source generation button gate",
    "selected source status display",
    "sample footer tools",
}

TEST_SOURCE = r"""/*
__CYPHER_HEADER__
MERGE (self:File {path:"frontend/src/app/(app)/prototype/page.test.tsx"})
MERGE (exampleBoundary:Symbol {id:"frontend/src/app/(app)/prototype/page.test.tsx::example_boundary_and_disabled_actions",kind:"test"})
MERGE (runPipeline:Symbol {id:"frontend/src/app/(app)/prototype/page.tsx::runPipeline",kind:"function"})
MERGE (callGemArc:Symbol {id:"frontend/src/app/(app)/prototype/page.tsx::callGemArc",kind:"function"})
MERGE (checkGemArcStatus:Symbol {id:"frontend/src/app/(app)/prototype/page.tsx::checkGemArcStatus",kind:"function"})
MERGE (healthEndpoint:Endpoint {path:"/api/gemarc",method:"GET"})
MERGE (self)-[:DEFINES]->(exampleBoundary)
MERGE (exampleBoundary)-[:TESTS]->(:Symbol {id:"frontend/src/app/(app)/prototype/page.tsx::PrototypePage",kind:"component"})
MERGE (exampleBoundary)-[:TESTS]->(runPipeline)
MERGE (exampleBoundary)-[:TESTS]->(callGemArc)
MERGE (exampleBoundary)-[:TESTS]->(checkGemArcStatus)
MERGE (exampleBoundary)-[:TESTS]->(healthEndpoint)
@endcypher
*/

import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import PrototypePage from "./page";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Prototype example boundary", () => {
  it("labels the GemArc demo scope and disables unconnected Star actions", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        local: { status: "ok" },
        remote: { status: "ok" },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<PrototypePage />);

    expect(screen.getByTestId("prototype-scope-notice")).toHaveTextContent("未绑定 Star 项目");
    expect(screen.getByTestId("prototype-scope-notice")).toHaveTextContent("project=prototype-demo");
    expect(screen.getByTestId("prototype-example-generation-note")).toHaveTextContent("project=prototype-demo");
    expect(screen.getByRole("button", { name: "远端 GemArc 示例项目" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "本地 GemArc 示例项目" })).toBeInTheDocument();
    expect(screen.queryByText("当前 Branch 的接口")).not.toBeInTheDocument();

    expect(screen.getByTestId("prototype-static-preview-label")).toHaveTextContent("静态示例预览");
    expect(screen.getByTestId("prototype-static-preview-label")).toHaveTextContent("不是本次 GemArc 响应结果");
    expect(screen.getByTestId("prototype-example-context")).toHaveTextContent("固定示例引用");
    expect(screen.getByTestId("prototype-example-version")).toHaveTextContent("版本历史（示例）");
    expect(screen.getByText("T-142 relation-api.md（示例）")).toBeInTheDocument();
    expect(screen.getByText("ipa-s03-005 画面設計（示例）")).toBeInTheDocument();

    const typeSelectors = screen.getAllByRole("button").filter((button) =>
      button.getAttribute("data-testid")?.startsWith("prototype-gen-"),
    );
    expect(typeSelectors).toHaveLength(8);
    typeSelectors.forEach((button) => expect(button).toBeDisabled());

    for (const name of [
      /添加上下文.*未接入/,
      /从模板.*未接入/,
      /交互预览.*未接入/,
      /^导出（未接入）$/,
      /分享.*未接入/,
      /附加到任务卡 T-142.*未接入/,
      /放进画布白板.*未接入/,
      /导出 HTML \/ 视频.*未接入/,
    ]) {
      expect(screen.getByRole("button", { name })).toBeDisabled();
    }

    await waitFor(() => {
      expect(screen.getByTestId("prototype-gemarc-status")).toHaveTextContent("GemArc MCP 在线");
    });
    expect(fetchMock).toHaveBeenCalledWith("/api/gemarc", { method: "GET" });
    expect(screen.getByTestId("prototype-scope-notice")).not.toHaveTextContent(/已绑定|已附加|导出完成|分享完成/);

    fireEvent.click(screen.getByTestId("prototype-generate"));
    await waitFor(() => {
      const postCalls = fetchMock.mock.calls.filter(([, init]) =>
        (init as RequestInit | undefined)?.method === "POST",
      );
      expect(postCalls).toHaveLength(6);
    });
    await waitFor(() => expect(screen.getByTestId("prototype-generate")).toBeEnabled());
    const firstPost = fetchMock.mock.calls.find(([, init]) =>
      (init as RequestInit | undefined)?.method === "POST",
    )?.[1] as RequestInit | undefined;
    const firstRequest = JSON.parse(String(firstPost?.body));
    expect(firstRequest.params.arguments).toMatchObject({ project: "prototype-demo" });
    expect(firstRequest.params._meta.source).toBe("remote");
  });
});
""".replace(
    "__CYPHER_HEADER__",
    "@" + "cypher schema=1 source_sha256=" + "0" * 64,
)

OLD_TEST_GRAPH_BODY = """MERGE (self:File {path:"frontend/src/app/(app)/prototype/page.test.tsx"})
MERGE (exampleBoundary:Symbol {id:"frontend/src/app/(app)/prototype/page.test.tsx::example_boundary_and_disabled_actions",kind:"test"})
MERGE (self)-[:DEFINES]->(exampleBoundary)
MERGE (exampleBoundary)-[:TESTS]->(:Symbol {id:"frontend/src/app/(app)/prototype/page.tsx::PrototypePage",kind:"component"})"""

INTERMEDIATE_TEST_GRAPH_BODY = """MERGE (self:File {path:"frontend/src/app/(app)/prototype/page.test.tsx"})
MERGE (exampleBoundary:Symbol {id:"frontend/src/app/(app)/prototype/page.test.tsx::example_boundary_and_disabled_actions",kind:"test"})
MERGE (runPipeline:Symbol {id:"frontend/src/app/(app)/prototype/page.tsx::runPipeline",kind:"function"})
MERGE (callGemArc:Symbol {id:"frontend/src/app/(app)/prototype/page.tsx::callGemArc",kind:"function"})
MERGE (self)-[:DEFINES]->(exampleBoundary)
MERGE (exampleBoundary)-[:TESTS]->(:Symbol {id:"frontend/src/app/(app)/prototype/page.tsx::PrototypePage",kind:"component"})
MERGE (exampleBoundary)-[:TESTS]->(runPipeline)
MERGE (exampleBoundary)-[:TESTS]->(callGemArc)"""

PREVIOUS_TEST_GRAPH_BODY = """MERGE (self:File {path:"frontend/src/app/(app)/prototype/page.test.tsx"})
MERGE (exampleBoundary:Symbol {id:"frontend/src/app/(app)/prototype/page.test.tsx::example_boundary_and_disabled_actions",kind:"test"})
MERGE (runPipeline:Symbol {id:"frontend/src/app/(app)/prototype/page.tsx::runPipeline",kind:"function"})
MERGE (callGemArc:Symbol {id:"frontend/src/app/(app)/prototype/page.tsx::callGemArc",kind:"function"})
MERGE (checkGemArcStatus:Symbol {id:"frontend/src/app/(app)/prototype/page.tsx::checkGemArcStatus",kind:"function"})
MERGE (healthEndpoint:Endpoint {path:"/api/gemarc",method:"GET"})
MERGE (self)-[:DEFINES]->(exampleBoundary)
MERGE (exampleBoundary)-[:TESTS]->(:Symbol {id:"frontend/src/app/(app)/prototype/page.tsx::PrototypePage",kind:"component"})
MERGE (exampleBoundary)-[:TESTS]->(runPipeline)
MERGE (exampleBoundary)-[:TESTS]->(callGemArc)
MERGE (exampleBoundary)-[:TESTS]->(checkGemArcStatus)
MERGE (exampleBoundary)-[:TESTS]->(healthEndpoint)"""

TEST_GRAPH_BODY = """MERGE (self:File {path:"frontend/src/app/(app)/prototype/page.test.tsx"})
MERGE (exampleBoundary:Symbol {id:"frontend/src/app/(app)/prototype/page.test.tsx::example_boundary_and_disabled_actions",kind:"test"})
MERGE (checkingHealth:Symbol {id:"frontend/src/app/(app)/prototype/page.test.tsx::health_check_pending_no_post",kind:"test"})
MERGE (runPipeline:Symbol {id:"frontend/src/app/(app)/prototype/page.tsx::runPipeline",kind:"function"})
MERGE (callGemArc:Symbol {id:"frontend/src/app/(app)/prototype/page.tsx::callGemArc",kind:"function"})
MERGE (checkGemArcStatus:Symbol {id:"frontend/src/app/(app)/prototype/page.tsx::checkGemArcStatus",kind:"function"})
MERGE (healthEndpoint:Endpoint {path:"/api/gemarc",method:"GET"})
MERGE (self)-[:DEFINES]->(exampleBoundary)
MERGE (self)-[:DEFINES]->(checkingHealth)
MERGE (exampleBoundary)-[:TESTS]->(:Symbol {id:"frontend/src/app/(app)/prototype/page.tsx::PrototypePage",kind:"component"})
MERGE (exampleBoundary)-[:TESTS]->(runPipeline)
MERGE (exampleBoundary)-[:TESTS]->(callGemArc)
MERGE (exampleBoundary)-[:TESTS]->(checkGemArcStatus)
MERGE (exampleBoundary)-[:TESTS]->(healthEndpoint)
MERGE (checkingHealth)-[:TESTS]->(:Symbol {id:"frontend/src/app/(app)/prototype/page.tsx::PrototypePage",kind:"component"})
MERGE (checkingHealth)-[:TESTS]->(checkGemArcStatus)
MERGE (checkingHealth)-[:TESTS]->(healthEndpoint)"""

LEGACY_TEST_END = """    expect(fetchMock).toHaveBeenCalledWith("/api/gemarc", { method: "GET" });
  });
});
"""

TEST_END = """    expect(fetchMock).toHaveBeenCalledWith("/api/gemarc", { method: "GET" });
    expect(screen.getByTestId("prototype-scope-notice")).not.toHaveTextContent(/已绑定|已附加|导出完成|分享完成/);

    fireEvent.click(screen.getByTestId("prototype-generate"));
    await waitFor(() => {
      const postCalls = fetchMock.mock.calls.filter(([, init]) =>
        (init as RequestInit | undefined)?.method === "POST",
      );
      expect(postCalls).toHaveLength(6);
    });
    await waitFor(() => expect(screen.getByTestId("prototype-generate")).toBeEnabled());
    const firstPost = fetchMock.mock.calls.find(([, init]) =>
      (init as RequestInit | undefined)?.method === "POST",
    )?.[1] as RequestInit | undefined;
    const firstRequest = JSON.parse(String(firstPost?.body));
    expect(firstRequest.params.arguments).toMatchObject({ project: "prototype-demo" });
    expect(firstRequest.params._meta.source).toBe("remote");
  });
});
"""

CHECKING_STATE_TEST = """  it("keeps generation disabled and issues no POST while health is checking", async () => {
    const fetchMock = vi.fn().mockReturnValue(new Promise(() => {}));
    vi.stubGlobal("fetch", fetchMock);
    render(<PrototypePage />);

    const generateButton = screen.getByTestId("prototype-generate");
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith("/api/gemarc", { method: "GET" });
    });
    expect(screen.getByTestId("prototype-gemarc-status")).toHaveTextContent("GemArc 检测中");
    expect(generateButton).toBeDisabled();
    fireEvent.click(generateButton);
    expect(gemArcPostCalls(fetchMock)).toHaveLength(0);
  });

"""

PAGE_MARKERS = (
    "GemArc 原型示例 · 未绑定 Star 项目",
    "project=prototype-demo",
    "远端 GemArc 示例项目",
    "本地 GemArc 示例项目",
    "静态示例预览",
    "引用上下文（示例）",
    "版本历史（示例）",
    "交互预览 · 未接入",
    "从模板 · 未接入",
    "导出 · 未接入",
    "分享 · 未接入",
    "导出 HTML / 视频 · 未接入",
    "附加到任务卡 T-142 · 未接入",
    "放进画布白板 · 未接入",
    "prototype-footer-unavailable-tools",
    "80% <Plus size={12} /> · 未接入",
    "适配 · 未接入",
    "图层 · 未接入",
    "评论 · 未接入",
    "UI 界面 / 原型 · 未接入",
    "主色 · 未接入",
)
FORBIDDEN_MARKERS = (
    "当前 Branch 的接口",
    "刚刚 生成 v3",
    'href="/kanban?view=',
    'href="/canvas/canvas-001"',
    "localUp || remoteUp",
)

def read_normalized(path: pathlib.Path) -> tuple[str, str]:
    raw = path.read_bytes()
    newline = "\r\n" if b"\r\n" in raw else "\n"
    return raw.decode("utf-8").replace("\r\n", "\n"), newline

def replace_once(source: str, old: str, new: str, label: str) -> str:
    old_count = source.count(old)
    new_count = source.count(new)
    if old_count == 1 and new_count == 0:
        return source.replace(old, new, 1)
    if old_count == 0 and new_count == 1:
        return source
    raise RuntimeError(
        f"anchor drift for {label}: expected exactly one old or new anchor "
        f"(old={old_count}, new={new_count})"
    )

def replace_all_expected(
    source: str,
    old: str,
    new: str,
    expected: int,
    label: str,
    stable_counts: tuple[int, ...] = (),
) -> str:
    old_count = source.count(old)
    new_count = source.count(new)
    if old_count == expected and new_count == 0:
        return source.replace(old, new)
    if old_count == 0 and new_count in (expected, *stable_counts):
        return source
    raise RuntimeError(
        f"anchor drift for {label}: expected {expected} old or new anchors "
        f"(old={old_count}, new={new_count})"
    )

def graph_body(source: str) -> tuple[re.Match[str], str] | None:
    match = re.search(
        r"/\*\n@" + r"cypher schema=1 source_sha256=([0-9a-f]{64})\n(.*?)\n@endcypher\n\*/",
        source,
        re.DOTALL,
    )
    if match is None:
        return None
    return match, match.group(2).strip()

def set_page_graph(source: str) -> str:
    found = graph_body(source)
    if found is None:
        raise RuntimeError("page Cypher header is missing or malformed")
    match, body = found
    if body == PAGE_GRAPH_BODY:
        return source
    if body != OLD_PAGE_GRAPH_BODY:
        raise RuntimeError("page Cypher graph drifted from reviewed code relationships")
    updated = (
        "/*\n@" + "cypher schema=1 source_sha256="
        + match.group(1)
        + "\n"
        + PAGE_GRAPH_BODY
        + "\n@endcypher\n*/"
    )
    return source[: match.start()] + updated + source[match.end() :]

def require_page_graph(source: str) -> None:
    found = graph_body(source)
    if found is None or found[1] != PAGE_GRAPH_BODY:
        raise RuntimeError("page Cypher header does not describe current GemArc calls")

def set_test_graph(source: str) -> str:
    found = graph_body(source)
    if found is None:
        raise RuntimeError("test Cypher header is missing or malformed")
    match, body = found
    if body == TEST_GRAPH_BODY:
        return source
    if body not in (OLD_TEST_GRAPH_BODY, INTERMEDIATE_TEST_GRAPH_BODY, PREVIOUS_TEST_GRAPH_BODY):
        raise RuntimeError("test Cypher graph drifted from reviewed page interactions")
    updated = (
        "/*\n@" + "cypher schema=1 source_sha256="
        + match.group(1)
        + "\n"
        + TEST_GRAPH_BODY
        + "\n@endcypher\n*/"
    )
    return source[: match.start()] + updated + source[match.end() :]

def verify_page(source: str) -> None:
    for marker in PAGE_MARKERS:
        if marker not in source:
            raise RuntimeError(f"page acceptance marker missing: {marker}")
    for marker in FORBIDDEN_MARKERS:
        if marker in source:
            raise RuntimeError(f"misleading page marker remains: {marker}")
    for marker in (
        'disabled aria-label="添加上下文（未接入）"',
        'disabled aria-label="从模板（未接入）"',
        'disabled aria-label="导出（未接入）"',
        'disabled aria-label="分享（未接入）"',
        'disabled aria-label="放进画布白板（未接入）"',
        'disabled aria-label="附加到任务卡 T-142（未接入）"',
        'disabled aria-label="交互预览（未接入）"',
        'disabled aria-label="导出 HTML / 视频（未接入）"',
    ):
        if marker not in source:
            raise RuntimeError(f"unconnected action is not disabled: {marker}")
    for marker in (
        'const selectedUp = source === "local" ? localUp : remoteUp;',
        'setGemarcHealth({ source, status: "checking" });',
        'gemarcHealth.source === dataSource ? gemarcHealth.status : "checking"',
        'useState<"remote" | "local">("remote")',
        'if (selectedGemarcStatus !== "up") return;',
        'disabled={runningStep !== null || selectedGemarcStatus !== "up"}',
        'disabled data-testid="prototype-footer-zoom" aria-label="缩放 80%（未接入）"',
        'disabled data-testid="prototype-footer-fit" aria-label="适配（未接入）"',
        'disabled data-testid="prototype-footer-layers" aria-label="图层（未接入）"',
        'disabled data-testid="prototype-footer-comments" aria-label="评论（未接入）"',
        'disabled data-testid="prototype-footer-ui-color" aria-label="界面类型（未接入）"',
        'disabled data-testid="prototype-footer-primary-color" aria-label="主色（未接入）"',
    ):
        if marker not in source:
            raise RuntimeError(f"selected-source readiness marker missing: {marker}")

def verify_test() -> None:
    if not TEST.is_file():
        raise RuntimeError("focused page.test.tsx is missing")
    source, _ = read_normalized(TEST)
    found = graph_body(source)
    if found is None or found[1] != TEST_GRAPH_BODY:
        raise RuntimeError("test Cypher header does not describe its exercised GemArc path")
    for marker in (
        "example_boundary_and_disabled_actions",
        "prototype-scope-notice",
        "prototype-demo",
        "fireEvent.click(screen.getByTestId(\"prototype-generate\"))",
        "expect(postCalls).toHaveLength(6)",
        'expect(screen.getByTestId("prototype-generate")).toBeDisabled()',
        'waitFor(() => expect(screen.getByTestId("prototype-generate")).toBeEnabled())',
        "^导出（未接入）$",
        "not.toHaveTextContent(/已绑定|已附加|导出完成|分享完成/)",
        'toMatchObject({ project: "prototype-demo" })',
        'firstRequest.params._meta.source).toBe("remote")',
        "远端 GemArc 示例项目",
        "prototype-static-preview-label",
        "版本历史（示例）",
        "toBeDisabled()",
        "GemArc MCP 在线",
        'fetchMock).toHaveBeenCalledWith("/api/gemarc", { method: "GET" })',
        "/缩放 80%.*未接入/",
        "/适配.*未接入/",
        "/图层.*未接入/",
        "/评论.*未接入/",
        "/界面类型.*未接入/",
        "/主色.*未接入/",
        "keeps remote generation disabled when remote is down and local is healthy",
        "keeps local generation disabled when local is down and remote is healthy",
        "runs a healthy local GemArc example with local request metadata",
        'firstRequest.params._meta.source).toBe("local")',
        "keeps generation disabled and issues no POST while health is checking",
        "function mockGemArcHealth(",
    ):
        if marker not in source:
            raise RuntimeError(f"focused test anchor drifted: {marker}")
    health_scenarios = (
        (
            "keeps remote generation disabled when remote is down and local is healthy",
            (
                'mockGemArcHealth("ok", "down")',
                'toHaveTextContent("GemArc MCP 离线")',
                "expect(generateButton).toBeDisabled();",
                "fireEvent.click(generateButton);",
                "expect(gemArcPostCalls(fetchMock)).toHaveLength(0);",
            ),
        ),
        (
            "keeps local generation disabled when local is down and remote is healthy",
            (
                'mockGemArcHealth("down", "ok")',
                'name: "本地 GemArc 示例项目"',
                'toHaveTextContent("GemArc MCP 在线")',
                'toHaveTextContent("GemArc MCP 离线")',
                "expect(generateButton).toBeDisabled();",
                "fireEvent.click(generateButton);",
                "expect(gemArcPostCalls(fetchMock)).toHaveLength(0);",
            ),
        ),
        (
            "keeps generation disabled and issues no POST while health is checking",
            (
                "new Promise(() => {})",
                'fetchMock).toHaveBeenCalledWith("/api/gemarc", { method: "GET" })',
                'prototype-gemarc-status")).toHaveTextContent("GemArc 检测中")',
                "expect(generateButton).toBeDisabled();",
                "fireEvent.click(generateButton);",
                "expect(gemArcPostCalls(fetchMock)).toHaveLength(0);",
            ),
        ),
    )
    for title, markers in health_scenarios:
        start = source.find(f'it("{title}"')
        if start < 0:
            raise RuntimeError(f"selected-source test case missing: {title}")
        next_case = source.find('\n  it("', start + 1)
        end = next_case if next_case >= 0 else source.rfind("\n});")
        case_source = source[start:end]
        for marker in markers:
            if marker not in case_source:
                raise RuntimeError(f"selected-source assertion missing from {title}: {marker}")

def transform_test(source: str) -> str:
    source = set_test_graph(source)
    if "expect(postCalls).toHaveLength(6);" not in source:
        source = replace_once(
            source,
            'import { render, screen, waitFor } from "@testing-library/react";',
            'import { fireEvent, render, screen, waitFor } from "@testing-library/react";',
            "GemArc interaction-test import",
        )
        source = replace_once(source, LEGACY_TEST_END, TEST_END, "GemArc request coverage")
    if 'await waitFor(() => expect(screen.getByTestId("prototype-generate")).toBeEnabled());' not in source:
        source = replace_once(
            source,
            "expect(postCalls).toHaveLength(6);\n    });",
            'expect(postCalls).toHaveLength(6);\n    });\n    await waitFor(() => expect(screen.getByTestId("prototype-generate")).toBeEnabled());',
            "settled sample pipeline assertion",
        )
    if "function mockGemArcHealth(" not in source:
        source = replace_once(
            source,
            """afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Prototype example boundary", () => {""",
            """afterEach(() => {
  vi.unstubAllGlobals();
});

function mockGemArcHealth(localStatus: "ok" | "down", remoteStatus: "ok" | "down") {
  const fetchMock = vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({
      local: { status: localStatus },
      remote: { status: remoteStatus },
    }),
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function gemArcPostCalls(fetchMock: ReturnType<typeof vi.fn>) {
  return fetchMock.mock.calls.filter(([, init]) =>
    (init as RequestInit | undefined)?.method === "POST",
  );
}

describe("Prototype example boundary", () => {""",
            "selected-source health test helpers",
        )
    if 'expect(screen.getByTestId("prototype-generate")).toBeDisabled();' not in source:
        source = replace_once(
            source,
            """    render(<PrototypePage />);

    expect(screen.getByTestId("prototype-scope-notice"))""",
            """    render(<PrototypePage />);

    expect(screen.getByTestId("prototype-generate")).toBeDisabled();
    expect(screen.getByTestId("prototype-scope-notice"))""",
            "checking-state generation assertion",
        )
    if "prototype-footer-zoom" not in source:
        source = replace_once(
            source,
            """      /导出 HTML \\/ 视频.*未接入/,
    ])""",
            """      /导出 HTML \\/ 视频.*未接入/,
      /缩放 80%.*未接入/,
      /适配.*未接入/,
      /图层.*未接入/,
      /评论.*未接入/,
      /界面类型.*未接入/,
      /主色.*未接入/,
    ])""",
            "disabled footer affordance assertions",
        )
    if "keeps remote generation disabled when remote is down and local is healthy" not in source:
        source = replace_once(
            source,
            """    expect(firstRequest.params._meta.source).toBe("remote");
  });
});
""",
            """    expect(firstRequest.params._meta.source).toBe("remote");
  });

  it("keeps remote generation disabled when remote is down and local is healthy", async () => {
    const fetchMock = mockGemArcHealth("ok", "down");
    render(<PrototypePage />);

    const generateButton = screen.getByTestId("prototype-generate");
    expect(generateButton).toBeDisabled();
    await waitFor(() => {
      expect(screen.getByTestId("prototype-gemarc-status")).toHaveTextContent("GemArc MCP 离线");
    });
    expect(generateButton).toBeDisabled();
    fireEvent.click(generateButton);
    expect(gemArcPostCalls(fetchMock)).toHaveLength(0);
  });

  it("keeps local generation disabled when local is down and remote is healthy", async () => {
    const fetchMock = mockGemArcHealth("down", "ok");
    render(<PrototypePage />);

    const generateButton = screen.getByTestId("prototype-generate");
    await waitFor(() => {
      expect(screen.getByTestId("prototype-gemarc-status")).toHaveTextContent("GemArc MCP 在线");
    });
    fireEvent.click(screen.getByRole("button", { name: "本地 GemArc 示例项目" }));
    expect(generateButton).toBeDisabled();
    await waitFor(() => {
      expect(screen.getByTestId("prototype-gemarc-status")).toHaveTextContent("GemArc MCP 离线");
    });
    expect(generateButton).toBeDisabled();
    fireEvent.click(generateButton);
    expect(gemArcPostCalls(fetchMock)).toHaveLength(0);
  });

  it("runs a healthy local GemArc example with local request metadata", async () => {
    const fetchMock = mockGemArcHealth("ok", "down");
    render(<PrototypePage />);

    await waitFor(() => {
      expect(screen.getByTestId("prototype-gemarc-status")).toHaveTextContent("GemArc MCP 离线");
    });
    fireEvent.click(screen.getByRole("button", { name: "本地 GemArc 示例项目" }));
    await waitFor(() => {
      expect(screen.getByTestId("prototype-gemarc-status")).toHaveTextContent("GemArc MCP 在线");
    });

    fireEvent.click(screen.getByTestId("prototype-generate"));
    await waitFor(() => expect(gemArcPostCalls(fetchMock)).toHaveLength(6));
    await waitFor(() => expect(screen.getByTestId("prototype-generate")).toBeEnabled());
    const firstPost = gemArcPostCalls(fetchMock)[0][1] as RequestInit;
    const firstRequest = JSON.parse(String(firstPost.body));
    expect(firstRequest.params.arguments).toMatchObject({ project: "prototype-demo" });
    expect(firstRequest.params._meta.source).toBe("local");
  });
});
""",
            "selected-source health scenarios",
        )
    if "keeps generation disabled and issues no POST while health is checking" not in source:
        source = replace_once(
            source,
            """    expect(firstRequest.params._meta.source).toBe("local");
  });
});
""",
            """    expect(firstRequest.params._meta.source).toBe("local");
  });

""" + CHECKING_STATE_TEST + """});
""",
            "unresolved health checking no-POST scenario",
        )
    source = replace_once(source, "/导出.*未接入/", "/^导出（未接入）$/", "unique export action query")
    return source

def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group(required=True)
    modes.add_argument("--apply", action="store_true", help="apply reviewed anchor-checked edits")
    modes.add_argument("--check", action="store_true", help="verify page and test without writing")
    args = parser.parse_args()

    if not PAGE.is_file():
        print(f"FAIL: page not found: {PAGE}", file=sys.stderr)
        return 2

    source, newline = read_normalized(PAGE)
    original_source = source
    if args.apply:
        try:
            for old, new, label in PATCHES:
                if label not in REMEDIATION_PATCH_LABELS:
                    source = replace_once(source, old, new, label)
            source = replace_all_expected(
                source,
                'dataSource === "branch"',
                'dataSource === "local"',
                2,
                "local GemArc source",
                stable_counts=(1,),
            )
            source = replace_all_expected(
                source,
                'dataSource === "sample"',
                'dataSource === "remote"',
                3,
                "remote GemArc source",
                stable_counts=(2,),
            )
            source = replace_once(source, 'onClick={() => setDataSource("sample")}', 'onClick={() => setDataSource("remote")}', "remote GemArc source button")
            source = replace_once(source, 'onClick={() => setDataSource("branch")}', 'onClick={() => setDataSource("local")}', "local GemArc source button")
            for old, new, label in PATCHES:
                if label in REMEDIATION_PATCH_LABELS:
                    source = replace_once(source, old, new, label)
            source = set_page_graph(source)
            verify_page(source)

            if TEST.exists():
                current_test, test_newline = read_normalized(TEST)
                expected_test = transform_test(current_test)
                if expected_test != current_test:
                    TEST.write_bytes(expected_test.replace("\n", test_newline).encode("utf-8"))
                verify_test()
            else:
                test_source = transform_test(TEST_SOURCE)
                TEST.write_bytes(test_source.replace("\n", newline).encode("utf-8"))
                verify_test()
            if source != original_source:
                PAGE.write_bytes(source.replace("\n", newline).encode("utf-8"))
        except (OSError, RuntimeError) as exc:
            print(f"FAIL: {exc}", file=sys.stderr)
            return 1
        print(f"PASS: applied idempotent updates to {PAGE.relative_to(REPO)}")
        print(f"PASS: focused test is present at {TEST.relative_to(REPO)}")
        return 0

    try:
        require_page_graph(source)
        verify_page(source)
        verify_test()
    except (OSError, RuntimeError) as exc:
        print(f"FAIL: {exc}", file=sys.stderr)
        return 1
    print("PASS: Prototype example boundary and disabled-action anchors verified")
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
