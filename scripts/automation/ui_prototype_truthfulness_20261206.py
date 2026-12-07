#!/usr/bin/env python3
"""Apply or check the fail-closed Prototype generation boundary."""

# @cypher schema=1 source_sha256=c19f7df77169adf6e9c7c9727977d83fdc6e8ff1bb41a7abb48586f92abcff14
# MERGE (self:File {path:"scripts/automation/ui_prototype_truthfulness_20261206.py"})
# MERGE (main:Symbol {id:"scripts/automation/ui_prototype_truthfulness_20261206.py::main",kind:"function"})
# MERGE (apply_page:Symbol {id:"scripts/automation/ui_prototype_truthfulness_20261206.py::apply_page",kind:"function"})
# MERGE (apply_test:Symbol {id:"scripts/automation/ui_prototype_truthfulness_20261206.py::apply_test",kind:"function"})
# MERGE (check_page:Symbol {id:"scripts/automation/ui_prototype_truthfulness_20261206.py::check_page",kind:"function"})
# MERGE (check_test:Symbol {id:"scripts/automation/ui_prototype_truthfulness_20261206.py::check_test",kind:"function"})
# MERGE (replace_between:Symbol {id:"scripts/automation/ui_prototype_truthfulness_20261206.py::replace_between",kind:"function"})
# MERGE (self)-[:DEFINES]->(main)
# MERGE (self)-[:DEFINES]->(apply_page)
# MERGE (self)-[:DEFINES]->(apply_test)
# MERGE (self)-[:DEFINES]->(check_page)
# MERGE (self)-[:DEFINES]->(check_test)
# MERGE (self)-[:DEFINES]->(replace_between)
# MERGE (main)-[:CALLS]->(apply_page)
# MERGE (main)-[:CALLS]->(apply_test)
# MERGE (main)-[:CALLS]->(check_page)
# MERGE (main)-[:CALLS]->(check_test)
# MERGE (apply_page)-[:CALLS]->(replace_between)
# MERGE (apply_test)-[:CALLS]->(replace_between)
# MERGE (main)-[:READS]->(:File {path:"frontend/src/app/(app)/prototype/page.tsx"})
# MERGE (main)-[:READS]->(:File {path:"frontend/src/app/(app)/prototype/page.test.tsx"})
# MERGE (main)-[:WRITES]->(:File {path:"frontend/src/app/(app)/prototype/page.tsx"})
# MERGE (main)-[:WRITES]->(:File {path:"frontend/src/app/(app)/prototype/page.test.tsx"})
# @endcypher

from __future__ import annotations

import argparse
import pathlib
import re
import sys

REPO = pathlib.Path(__file__).resolve().parents[2]
PAGE = REPO / "frontend/src/app/(app)/prototype/page.tsx"
TEST = REPO / "frontend/src/app/(app)/prototype/page.test.tsx"


def replace_between(source: str, start: str, end: str, replacement: str, label: str) -> str:
    if start not in source:
        return source
    start_at = source.index(start)
    end_at = source.find(end, start_at + len(start))
    if end_at < 0:
        raise ValueError(f"could not find end of {label}")
    return source[:start_at] + replacement + source[end_at:]


def apply_page(source: str) -> str:
    for pattern in (
        r"^MERGE \(runPipeline:Symbol[^\n]*\)\n",
        r"^MERGE \(callGemArc:Symbol[^\n]*\)\n",
        r"^MERGE \(generateEndpoint:Endpoint[^\n]*\)\n",
        r"^MERGE \(page\)-\[:CALLS\]->\(runPipeline\)\n",
        r"^MERGE \(runPipeline\)-\[:CALLS\]->\(callGemArc\)\n",
        r"^MERGE \(callGemArc\)-\[:CALLS\]->\(generateEndpoint\)\n",
    ):
        source = re.sub(pattern, "", source, flags=re.MULTILINE)

    source = replace_between(source, "// GemArc MCP 集成", "const GEN_TYPES = [", "", "GemArc client")
    source = source.replace("  Loader2,\n", "").replace("  XCircle,\n", "").replace("  GitBranch,\n", "")
    source = source.replace('const [genType, setGenType] = useState("ui");', 'const [genType] = useState("ui");')
    source = re.sub(r'^  const \[prompt, setPrompt\] = useState\([^\n]*\);\n', "", source, flags=re.MULTILINE)
    source = re.sub(r'^  const \[runningStep, setRunningStep\].*\n  const \[pipelineLog, setPipelineLog\].*\n', "", source, flags=re.MULTILINE)
    source = source.replace(
        "  // GemArc 健康检查：generation 与所选本地 / 远端示例端点绑定。",
        "  // 只识别明确的未接入响应；旧连接器健康数据不代表 Star 项目授权。",
    )
    source = replace_between(
        source,
        '  const [dataSource, setDataSource] = useState<"remote" | "local">("remote");',
        "  return (",
        '''  const [gemarcStatus, setGemarcStatus] = useState<
    "checking" | "not_connected" | "authorization_required" | "unknown"
  >("checking");

  // 只识别明确的未接入响应；旧连接器健康数据不代表 Star 项目授权。
  const checkGemArcStatus = useCallback(() => {
    let active = true;
    fetch("/api/gemarc", { method: "GET" })
      .then(async (response) => {
        const d = (await response.json().catch(() => null)) as {
          status?: string;
          error?: { code?: string };
          local?: { status?: string };
          remote?: { status?: string };
        } | null;
        const isNotConnected =
          d?.status === "not_connected" ||
          d?.error?.code === "GEMARC_NOT_CONNECTED" ||
          d?.local?.status === "not_connected" ||
          d?.remote?.status === "not_connected";
        if (!active) return;
        setGemarcStatus(
          isNotConnected ? "not_connected" : response.ok ? "authorization_required" : "unknown",
        );
      })
      .catch(() => {
        if (active) setGemarcStatus("unknown");
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => checkGemArcStatus(), [checkGemArcStatus]);

''',
        "connector status reader",
    )
    source = replace_between(source, "  // 真实流水线执行", "  return (", "", "generation callback")
    source = source.replace(
        "// /prototype — GemArc 示例生成流程与静态预览\n// 页面生成请求使用固定的 prototype-demo 工程；预览、上下文和版本均为示例。\n// Star 项目、Branch、任务卡与画布关联尚未接入。",
        "// /prototype — 原型流程示意与静态示例预览\n// 页面未绑定 Star 项目、Branch、任务卡或画布；生成和持久化操作均未接入。",
    )
    source = source.replace(
        '<strong className="text-ink">GemArc 原型示例 · 未绑定 Star 项目</strong>\n        <p className="mt-1">本页未绑定当前 Star 项目、Branch、任务卡或画布。固定预览、引用上下文和版本历史均为示例；GemArc 请求固定使用 project=prototype-demo，数据来源只切换本地或远端 GemArc 示例服务。</p>',
        '<strong className="text-ink">原型功能未接入 Star 项目</strong>\n        <p className="mt-1">本页未绑定当前 Star 项目、Branch、任务卡或画布。预览和引用为静态示例；项目授权、生成和保存能力尚未接入。</p>',
    )
    source = source.replace("T-142 relation-api.md（示例）", "relation-api.md（示例文件）")
    source = source.replace("ipa-s03-005 画面設計（示例）", "画面设计（示例文档）")
    source = source.replace("版本历史（示例）", "版本历史 · 未接入")
    source = source.replace("示例记录：v3", "")
    source = source.replace("示例记录：调整为手机尺寸", "此页面未提供已保存版本。")
    source = source.replace("示例记录：首次生成", "")
    source = source.replace("附加到任务卡 T-142（未接入）", "附加到任务卡（未接入）")
    source = source.replace("附加到任务卡 T-142 · 未接入", "附加到任务卡 · 未接入")
    source = re.sub(
        r'            <textarea\n              data-testid="prototype-prompt".*?\n            />',
        '''            <textarea
              data-testid="prototype-prompt"
              rows={4}
              value="做一个手机端的关系查询界面，能切换出边、入边、环路径"
              readOnly
              aria-label="静态原型提示词示例"
              className="w-full rounded-xl border border-line bg-bg-card p-3.5 text-sm text-ink focus:border-accent focus:outline-none shadow-soft"
            />''',
        source,
        count=1,
        flags=re.DOTALL,
    )
    source = source.replace(
        '本次生成会将当前提示词发送到 GemArc 示例工程 <span className="font-mono">project=prototype-demo</span>；页面不会绑定当前 Star checkout。\n              <span className="block font-mono">建模→校验→推演→构建→验证→导出 = GemArc 调用流程</span>',
        "静态提示词示例；不会提交到外部连接器或 Star。连接器状态不代表当前项目已获授权。",
    )
    source = re.sub(r'            \{pipelineLog && \(.*?\n            \)\}\n', "", source, count=1, flags=re.DOTALL)
    source = source.replace(
        '<span className="text-xs text-ink-dim flex-1">描述你要的原型</span>',
        '<span className="text-xs text-ink-dim flex-1">生成操作未接入</span>',
    )
    source = source.replace(
        '                onClick={() => void runPipeline()}\n                disabled={runningStep !== null || selectedGemarcStatus !== "up"}\n                data-testid="prototype-generate"',
        '                disabled\n                data-testid="prototype-generate"\n                aria-label="生成原型（未接入）"\n                title="项目授权与生成能力尚未接入"',
    )
    source = source.replace(
        'className="flex items-center gap-1.5 text-xs px-4 py-2 rounded-lg bg-accent text-white hover:bg-accent-soft font-semibold disabled:opacity-50"',
        'className="flex items-center gap-1.5 text-xs px-4 py-2 rounded-lg bg-accent text-white font-semibold opacity-60 cursor-not-allowed"',
    )
    source = source.replace(
        '{runningStep !== null ? <Loader2 size={12} className="animate-spin" /> : <Play size={12} />}\n                运行 GemArc 示例流水线',
        '<Play size={12} /> 生成原型 · 未接入',
    )
    source = source.replace(
        '{/* GemArc 示例调用流程；步骤状态以运行记录为准。 */}\n            <div data-testid="prototype-pipeline" aria-label="GemArc 示例调用流程"',
        '{/* 计划流程示意；没有真实执行状态。 */}\n            <div data-testid="prototype-pipeline" aria-label="生成流程示意（未接入）"',
    )
    source = source.replace('<span className="text-ink-dim">GemArc 示例服务</span>', '<span className="text-ink-dim">连接器状态</span>')
    source = source.replace("远端 GemArc 示例项目", "远端 GemArc 服务状态")
    source = source.replace("本地 GemArc 示例项目", "本地 GemArc 服务状态")
    source = source.replace("不是本次 GemArc 响应结果", "不是本次生成结果")
    source = re.sub(
        r'          <button\n            type="button"\n            onClick=\{\(\) => setDataSource\("remote"\)\}.*?\n          </span>\n        </span>',
        '''          <span
            data-testid="prototype-gemarc-status"
            data-status={gemarcStatus}
            aria-live="polite"
            className="flex items-center gap-1 text-[10px] font-mono text-ink-mute"
          >
            {gemarcStatus === "checking"
              ? "… GemArc 接入状态读取中"
              : gemarcStatus === "not_connected"
                ? "○ GemArc 未接入"
                : gemarcStatus === "authorization_required"
                  ? "○ Star 项目授权未接入"
                  : "○ 接入状态未确认；生成能力未接入"}
          </span>
        </span>''',
        source,
        count=1,
        flags=re.DOTALL,
    )
    source = source.replace("远端凭证仅由服务端环境变量（GEMARC_MCP_PAT / GEMARC_REMOTE_TOKEN）注入，浏览器不保存或发送私钥。", "远端连接凭证由服务端管理，浏览器不会保存。")
    source = source.replace("动效 · 合并成功提示", "动效 · 成功提示样式（示例）")
    source = source.replace("演示状态：已合并到 dev（示例）", "演示样式；未执行仓库操作")
    return source


def apply_test(source: str) -> str:
    source = replace_between(
        source,
        "function mockGemArcHealth(",
        "function gemArcPostCalls(",
        '''function mockGemArcResponse(body: unknown, status = 200) {
  const fetchMock = vi.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

''',
        "GemArc response mock",
    )
    source = replace_between(
        source,
        'describe("Prototype example boundary", () => {',
        "\n});",
        '''describe("Prototype example boundary", () => {
  it("labels the example scope and never submits unbound generation", async () => {
    const fetchMock = mockGemArcResponse({
      status: "not_connected",
      error: {
        code: "GEMARC_NOT_CONNECTED",
        message: "GemArc is unavailable until Star authorization is connected.",
      },
      local: { status: "not_connected" },
      remote: { status: "not_connected" },
    }, 503);
    render(<PrototypePage />);

    expect(screen.getByTestId("prototype-generate")).toBeDisabled();
    expect(screen.getByTestId("prototype-scope-notice")).toHaveTextContent("未接入 Star 项目");
    expect(screen.getByTestId("prototype-scope-notice")).not.toHaveTextContent("prototype-demo");
    expect(screen.getByTestId("prototype-example-generation-note")).toHaveTextContent("不会提交到外部连接器或 Star");
    expect(screen.queryByRole("button", { name: /远端 GemArc 服务状态|本地 GemArc 服务状态/ })).not.toBeInTheDocument();
    expect(screen.queryByText("当前 Branch 的接口")).not.toBeInTheDocument();

    expect(screen.getByTestId("prototype-static-preview-label")).toHaveTextContent("静态示例预览");
    expect(screen.getByTestId("prototype-static-preview-label")).toHaveTextContent("不是本次生成结果");
    expect(screen.getByText("演示样式；未执行仓库操作")).toBeInTheDocument();
    expect(screen.queryByText(/已合并到 dev|GEMARC_MCP_PAT|GEMARC_REMOTE_TOKEN/)).not.toBeInTheDocument();
    expect(screen.getByTestId("prototype-example-context")).toHaveTextContent("固定示例引用");
    expect(screen.getByTestId("prototype-example-version")).toHaveTextContent("版本历史 · 未接入");
    expect(screen.getByTestId("prototype-example-version")).toHaveTextContent("此页面未提供已保存版本");
    expect(screen.getByText("relation-api.md（示例文件）")).toBeInTheDocument();
    expect(screen.getByText("画面设计（示例文档）")).toBeInTheDocument();
    expect(screen.queryByText(/T-\\d+|v\\d+|ipa-s\\d+/)).not.toBeInTheDocument();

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
      /附加到任务卡.*未接入/,
      /放进画布白板.*未接入/,
      /导出 HTML \\/ 视频.*未接入/,
      /缩放 80%.*未接入/,
      /适配.*未接入/,
      /图层.*未接入/,
      /评论.*未接入/,
      /界面类型.*未接入/,
      /主色.*未接入/,
    ]) {
      expect(screen.getByRole("button", { name })).toBeDisabled();
    }

    await waitFor(() => {
      expect(screen.getByTestId("prototype-gemarc-status")).toHaveAttribute("data-status", "not_connected");
    });
    expect(screen.getByTestId("prototype-gemarc-status")).toHaveTextContent("GemArc 未接入");
    expect(fetchMock).toHaveBeenCalledWith("/api/gemarc", { method: "GET" });
    expect(screen.getByTestId("prototype-scope-notice")).not.toHaveTextContent(/已绑定|已附加|导出完成|分享完成/);

    fireEvent.click(screen.getByTestId("prototype-generate"));
    expect(screen.getByTestId("prototype-generate")).toBeDisabled();
    expect(gemArcPostCalls(fetchMock)).toHaveLength(0);
  });

  it("does not treat legacy provider health as Star authorization", async () => {
    const fetchMock = mockGemArcResponse({
      local: { status: "ok" },
      remote: { status: "ok" },
    });
    render(<PrototypePage />);

    await waitFor(() => {
      expect(screen.getByTestId("prototype-gemarc-status")).toHaveAttribute("data-status", "authorization_required");
    });
    expect(screen.getByTestId("prototype-gemarc-status")).toHaveTextContent("Star 项目授权未接入");
    expect(screen.queryByText(/GemArc MCP 在线|GemArc MCP 离线/)).not.toBeInTheDocument();
    expect(screen.getByTestId("prototype-generate")).toBeDisabled();
    fireEvent.click(screen.getByTestId("prototype-generate"));
    expect(gemArcPostCalls(fetchMock)).toHaveLength(0);
  });

  it("keeps generation disabled and issues no POST while status is checking", async () => {
    const fetchMock = vi.fn().mockReturnValue(new Promise(() => {}));
    vi.stubGlobal("fetch", fetchMock);
    render(<PrototypePage />);

    const generateButton = screen.getByTestId("prototype-generate");
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith("/api/gemarc", { method: "GET" });
    });
    expect(screen.getByTestId("prototype-gemarc-status")).toHaveTextContent("GemArc 接入状态读取中");
    expect(generateButton).toBeDisabled();
    fireEvent.click(generateButton);
    expect(gemArcPostCalls(fetchMock)).toHaveLength(0);
  });''',
        "Prototype regression cases",
    )

    source = source.replace(
        'MERGE (checkingHealth:Symbol {id:"frontend/src/app/(app)/prototype/page.test.tsx::health_check_pending_no_post",kind:"test"})\n',
        'MERGE (notConnectedResponse:Symbol {id:"frontend/src/app/(app)/prototype/page.test.tsx::not_connected_response_no_post",kind:"test"})\n'
        'MERGE (legacyHealthOnly:Symbol {id:"frontend/src/app/(app)/prototype/page.test.tsx::legacy_health_does_not_authorize_generation",kind:"test"})\n'
        'MERGE (checkingStatus:Symbol {id:"frontend/src/app/(app)/prototype/page.test.tsx::status_check_pending_no_post",kind:"test"})\n',
    )
    source = source.replace("(checkingHealth)", "(checkingStatus)")
    if "MERGE (self)-[:DEFINES]->(notConnectedResponse)" not in source:
        source = source.replace(
            'MERGE (self)-[:DEFINES]->(checkingStatus)\n',
            'MERGE (self)-[:DEFINES]->(checkingStatus)\n'
            'MERGE (self)-[:DEFINES]->(notConnectedResponse)\n'
            'MERGE (self)-[:DEFINES]->(legacyHealthOnly)\n',
        )
    if "MERGE (notConnectedResponse)-[:TESTS]->" not in source:
        source = source.replace(
            'MERGE (checkingStatus)-[:TESTS]->(healthEndpoint)\n',
            'MERGE (checkingStatus)-[:TESTS]->(healthEndpoint)\n'
            'MERGE (notConnectedResponse)-[:TESTS]->(:Symbol {id:"frontend/src/app/(app)/prototype/page.tsx::PrototypePage",kind:"component"})\n'
            'MERGE (notConnectedResponse)-[:TESTS]->(checkGemArcStatus)\n'
            'MERGE (notConnectedResponse)-[:TESTS]->(healthEndpoint)\n'
            'MERGE (legacyHealthOnly)-[:TESTS]->(:Symbol {id:"frontend/src/app/(app)/prototype/page.tsx::PrototypePage",kind:"component"})\n'
            'MERGE (legacyHealthOnly)-[:TESTS]->(checkGemArcStatus)\n'
            'MERGE (legacyHealthOnly)-[:TESTS]->(healthEndpoint)\n',
        )
    source = source.replace(
        'it("labels the GemArc demo scope and disables unconnected Star actions", async () => {',
        'it("labels the example scope and never submits unbound generation", async () => {',
    )
    source = source.replace('toHaveTextContent("未绑定 Star 项目")', 'toHaveTextContent("未接入 Star 项目")')
    source = source.replace('expect(screen.getByTestId("prototype-scope-notice")).toHaveTextContent("project=prototype-demo");', 'expect(screen.getByTestId("prototype-scope-notice")).not.toHaveTextContent("prototype-demo");')
    source = source.replace('expect(screen.getByTestId("prototype-example-generation-note")).toHaveTextContent("project=prototype-demo");', 'expect(screen.getByTestId("prototype-example-generation-note")).toHaveTextContent("不会提交到外部连接器或 Star");')
    source = source.replace('版本历史（示例）', '版本历史 · 未接入')
    if "此页面未提供已保存版本" not in source:
        source = source.replace(
            'expect(screen.getByTestId("prototype-example-version")).toHaveTextContent("版本历史 · 未接入");',
            'expect(screen.getByTestId("prototype-example-version")).toHaveTextContent("版本历史 · 未接入");\n    expect(screen.getByTestId("prototype-example-version")).toHaveTextContent("此页面未提供已保存版本");',
        )
    source = source.replace('T-142 relation-api.md（示例）', 'relation-api.md（示例文件）')
    source = source.replace('ipa-s03-005 画面設計（示例）', '画面设计（示例文档）')
    if "expect(screen.queryByText(/T-\\d+|v\\d+|ipa-s\\d+/))" not in source:
        source = source.replace(
            'expect(screen.getByText("画面设计（示例文档）")).toBeInTheDocument();',
            'expect(screen.getByText("画面设计（示例文档）")).toBeInTheDocument();\n    expect(screen.queryByText(/T-\\d+|v\\d+|ipa-s\\d+/)).not.toBeInTheDocument();',
        )
    source = source.replace('/附加到任务卡 T-142.*未接入/', '/附加到任务卡.*未接入/')
    source = source.replace("不是本次 GemArc 响应结果", "不是本次生成结果")
    first_test = source.index('it("labels the example scope')
    first_click = source.index('    fireEvent.click(screen.getByTestId("prototype-generate"));', first_test)
    first_end = source.index("\n  });", first_click)
    first_tail = source[first_click:first_end]
    if "toHaveLength(0)" not in first_tail:
        source = source[:first_click] + '''    fireEvent.click(screen.getByTestId("prototype-generate"));
    expect(screen.getByTestId("prototype-generate")).toBeDisabled();
    expect(gemArcPostCalls(fetchMock)).toHaveLength(0);''' + source[first_end:]

    old_local = '  it("runs a healthy local GemArc example with local request metadata", async () => {'
    if old_local in source:
        start = source.index(old_local)
        end = source.index("\n  });", start) + len("\n  });")
        source = source[:start] + '''  it("reports local service health without enabling generation", async () => {
    const fetchMock = mockGemArcHealth("ok", "down");
    render(<PrototypePage />);

    fireEvent.click(screen.getByRole("button", { name: "本地 GemArc 服务状态" }));
    await waitFor(() => {
      expect(screen.getByTestId("prototype-gemarc-status")).toHaveTextContent("GemArc MCP 在线");
    });
    expect(screen.getByTestId("prototype-generate")).toBeDisabled();
    fireEvent.click(screen.getByTestId("prototype-generate"));
    expect(gemArcPostCalls(fetchMock)).toHaveLength(0);
  });''' + source[end:]

    source = source.replace("远端 GemArc 示例项目", "远端 GemArc 服务状态")
    source = source.replace("本地 GemArc 示例项目", "本地 GemArc 服务状态")
    source = source.replace(
        'MERGE (exampleBoundary:Symbol {id:"frontend/src/app/(app)/prototype/page.test.tsx::example_boundary_and_disabled_actions",kind:"test"})',
        'MERGE (exampleBoundary:Symbol {id:"frontend/src/app/(app)/prototype/page.test.tsx::example_boundary_no_generation",kind:"test"})',
    )
    for pattern in (
        r"^MERGE \(runPipeline:Symbol[^\n]*\)\n",
        r"^MERGE \(callGemArc:Symbol[^\n]*\)\n",
        r"^MERGE \(exampleBoundary\)-\[:TESTS\]->\(runPipeline\)\n",
        r"^MERGE \(exampleBoundary\)-\[:TESTS\]->\(callGemArc\)\n",
    ):
        source = re.sub(pattern, "", source, flags=re.MULTILINE)
    return source


def check_page(source: str) -> list[str]:
    errors: list[str] = []
    for item in (
        "原型功能未接入 Star 项目",
        "生成原型 · 未接入",
        "静态提示词示例；不会提交到外部连接器或 Star",
        "不是本次生成结果",
        "此页面未提供已保存版本",
        "生成流程示意（未接入）",
        "GEMARC_NOT_CONNECTED",
        "not_connected",
        "GemArc 未接入",
        "Star 项目授权未接入",
        'method: "GET"',
    ):
        if item not in source:
            errors.append(f"page missing required truthfulness marker: {item}")
    for item in (
        "async function callGemArc",
        "const runPipeline",
        'method: "POST"',
        "project=prototype-demo",
        "dataSource",
        "setDataSource",
        "selectedGemarcStatus",
        "GemArc MCP 在线",
        "GemArc MCP 离线",
        "本地 GemArc 服务状态",
        "远端 GemArc 服务状态",
    ):
        if item in source:
            errors.append(f"page retains unbound generation path: {item}")
    for item in ("已合并到 dev", "GEMARC_MCP_PAT", "GEMARC_REMOTE_TOKEN"):
        if item in source:
            errors.append(f"page presents unsupported product state or internal config: {item}")
    if re.search(r"\bT-\d+\b|\bv\d+\b|ipa-s\d+", source):
        errors.append("page contains a fabricated task, version, or requirement identifier")
    if not re.search(r'<button(?=[^>]*data-testid="prototype-generate")(?=[^>]*disabled)[^>]*>', source):
        errors.append("generation button must be disabled")
    return errors


def check_test(source: str) -> list[str]:
    errors: list[str] = []
    if 'describe("Prototype example boundary", () => {' not in source:
        errors.append("missing Prototype example boundary test suite")
    if "never submits unbound generation" not in source:
        errors.append("missing regression test for unbound generation")
    if "expect(gemArcPostCalls(fetchMock)).toHaveLength(0);" not in source:
        errors.append("missing zero-POST assertion")
    for marker in (
        'code: "GEMARC_NOT_CONNECTED"',
        'status: "not_connected"',
        'toHaveAttribute("data-status", "not_connected")',
        'toHaveTextContent("GemArc 未接入")',
        "does not treat legacy provider health as Star authorization",
        'toHaveAttribute("data-status", "authorization_required")',
        "expect(screen.queryByText(/GemArc MCP 在线|GemArc MCP 离线/)).not.toBeInTheDocument();",
    ):
        if marker not in source:
            errors.append(f"missing regression assertion for connector state: {marker}")
    for item in (
        'toHaveTextContent("GemArc MCP 在线")',
        'toHaveTextContent("GemArc MCP 离线")',
        "mockGemArcHealth",
    ):
        if item in source:
            errors.append(f"test retains obsolete connector health behavior: {item}")
    if "T-142 relation-api.md（示例）" in source or "ipa-s03-005 画面設計（示例）" in source:
        errors.append("test still requires fabricated example identifiers")
    if "expect(screen.queryByText(/T-\\d+|v\\d+|ipa-s\\d+/)).not.toBeInTheDocument();" not in source:
        errors.append("missing regression assertion for fabricated identifiers")
    if 'expect(screen.getByText("演示样式；未执行仓库操作")).toBeInTheDocument();' not in source:
        errors.append("missing regression assertion for non-executed repository action")
    if "toHaveLength(6)" in source or "toBeEnabled()" in source:
        errors.append("test still expects an unbound generation request to succeed")
    for marker in ("固定示例引用", "版本历史 · 未接入", "静态示例预览", "不是本次生成结果", "此页面未提供已保存版本"):
        if marker not in source:
            errors.append(f"missing example-state regression marker: {marker}")
    return errors


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--apply", action="store_true", help="apply the fail-closed UI and regression assertions")
    mode.add_argument("--check", action="store_true", help="verify the fail-closed UI and regression assertions")
    args = parser.parse_args()

    page = PAGE.read_text(encoding="utf-8")
    test = TEST.read_text(encoding="utf-8")
    if args.apply:
        PAGE.write_text(apply_page(page), encoding="utf-8")
        TEST.write_text(apply_test(test), encoding="utf-8")
        page = PAGE.read_text(encoding="utf-8")
        test = TEST.read_text(encoding="utf-8")
    errors = check_page(page) + check_test(test)
    if errors:
        print("\n".join(errors), file=sys.stderr)
        return 1
    print("Prototype truthfulness checks passed")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
