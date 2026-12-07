/*
@cypher schema=1 source_sha256=bd3ecb791416003f82b0053f42e8dee8ed880f6f1477bf7afc09ea0f68a5175d
MERGE (self:File {path:"frontend/src/app/(app)/prototype/page.tsx"})
MERGE (page:Symbol {id:"frontend/src/app/(app)/prototype/page.tsx::PrototypePage",kind:"component"})
MERGE (checkGemArcStatus:Symbol {id:"frontend/src/app/(app)/prototype/page.tsx::checkGemArcStatus",kind:"function"})
MERGE (healthEndpoint:Endpoint {path:"/api/gemarc",method:"GET"})
MERGE (self)-[:DEFINES]->(page)
MERGE (page)-[:CALLS]->(checkGemArcStatus)
MERGE (checkGemArcStatus)-[:CALLS]->(healthEndpoint)
@endcypher
*/
// =====================================================================
// /prototype — 原型流程示意与静态示例预览
// 页面未绑定 Star 项目、Branch、任务卡或画布；生成和持久化操作均未接入。
// =====================================================================
"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Layout,
  Network,
  Box,
  Timer,
  FlaskConical,
  FileText,
  Wand2,
  Image as ImageIcon,
  Paperclip,
  Play,
  Share2,
  Download,
  Check,
  Minus,
  Plus,
  Smartphone,
  Monitor,
  Layers,
  Palette,
  Settings2,
  GitBranch,
  Key,
} from "lucide-react";
import { clsx } from "clsx";

const GEN_TYPES = [
  { id: "ui", icon: Layout, label: "UI 界面", sub: "可点击的多页面" },
  { id: "2d", icon: Network, label: "2D 关系", sub: "节点与连线" },
  { id: "3d", icon: Box, label: "3D 空间", sub: "建筑 · 楼层 · 房间" },
  { id: "4d", icon: Timer, label: "4D 时间", sub: "事件随时间传播" },
  { id: "5d", icon: FlaskConical, label: "5D 推演", sub: "屏蔽模块做反事实" },
  { id: "1d", icon: FileText, label: "1D 文本", sub: "结构化说明" },
  { id: "motion", icon: Wand2, label: "动效", sub: "过渡与微交互" },
  { id: "media", icon: ImageIcon, label: "图片与视频", sub: "生成配图与演示片" },
];

const PIPELINE = ["建模", "校验", "推演", "构建", "验证", "导出"] as const;

export default function PrototypePage() {
  const [genType] = useState("ui");
  const [device, setDevice] = useState<"mobile" | "desktop">("mobile");
  const [dataSource, setDataSource] = useState<"remote" | "local">("remote");
  const [gemarcHealth, setGemarcHealth] = useState<{
    source: "remote" | "local";
    status: "checking" | "up" | "down";
  }>({ source: "remote", status: "checking" });
  const selectedGemarcStatus =
    gemarcHealth.source === dataSource ? gemarcHealth.status : "checking";

  // 只读连接器健康状态；它不表示 Star 项目授权或生成能力已接通。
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

  useEffect(() => checkGemArcStatus(), [checkGemArcStatus]);

  return (
    <div className="flex flex-col h-full bg-bg">
      <div data-testid="prototype-scope-notice" role="note" className="border-b border-line bg-bg-card px-4 py-2 text-xs text-ink-dim">
        <strong className="text-ink">原型功能未接入 Star 项目</strong>
        <p className="mt-1">本页未绑定当前 Star 项目、Branch、任务卡或画布。预览和引用为静态示例；项目授权、生成和保存能力尚未接入。</p>
      </div>
      <div className="flex-1 flex min-h-0">
        {/* ============ 左: 生成类型 + 引用 ============ */}
        <aside data-testid="prototype-gen-panel" className="w-64 shrink-0 border-r border-line bg-bg-card overflow-y-auto p-3">
          <h2 className="text-xs font-bold text-ink mb-1">生成类型（未接入 GemArc）</h2>
          <p className="mb-2 text-[10px] text-ink-mute">以下选项仅为静态界面示例，不会传入生成请求。</p>
          <ul className="grid grid-cols-2 gap-1.5">
            {GEN_TYPES.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  disabled
                  title="类型选择尚未接入 GemArc"
                  data-testid={`prototype-gen-${t.id}`}
                  className={clsx(
                    "w-full text-left px-2.5 py-2 rounded-lg border transition-colors",
                    genType === t.id ? "border-accent bg-accent/10" : "border-line hover:border-line",
                  )}
                >
                  <span className={clsx("flex items-center gap-1.5 text-xs font-semibold", genType === t.id ? "text-accent" : "text-ink-dim")}>
                    <t.icon size={12} /> {t.label}
                  </span>
                  <span className="block text-[10px] text-ink-mute mt-0.5">{t.sub}</span>
                </button>
              </li>
            ))}
          </ul>

          <div data-testid="prototype-example-context" className="mt-4">
            <h3 className="text-[10px] font-mono uppercase tracking-wider text-ink-mute mb-1.5">引用上下文（示例）</h3>
            <ul className="space-y-1">
              <li className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-line text-xs">
                <Paperclip size={11} className="text-ink-mute" />
                <span className="font-mono text-ink-dim flex-1 truncate">relation-api.md（示例文件）</span>
              </li>
              <li className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-line text-xs">
                <Paperclip size={11} className="text-ink-mute" />
                <span className="font-mono text-ink-dim flex-1 truncate">画面设计（示例文档）</span>
              </li>
            </ul>
            <p className="mt-1 text-[10px] text-ink-mute">固定示例引用；页面未读取或关联对应 Star 对象。</p>
            <button type="button" disabled aria-label="添加上下文（未接入）" title="上下文导入尚未接入" className="mt-1.5 w-full text-xs py-1.5 rounded-lg border border-dashed border-line text-ink-dim opacity-60 cursor-not-allowed flex items-center justify-center gap-1">
              + 文件 / 截图 / 任务卡 · 未接入
            </button>
          </div>

          {/* GemArc 代理鉴权说明 (严格服务端环境变量, 不在浏览器存密钥) */}
          <div className="mt-4 border-t border-line pt-3">
            <h3 className="text-[10px] font-mono uppercase tracking-wider text-ink-mute mb-1.5 flex items-center gap-1">
              <Key size={11} /> GemArc 代理状态
            </h3>
            <p className="text-[10px] text-ink-mute leading-relaxed">
              远端连接凭证由服务端管理，浏览器不会保存。
            </p>
          </div>
        </aside>

        {/* ============ 中: prompt + 流水线 ============ */}
        <main className="flex-1 min-w-0 overflow-y-auto p-4">
          <div className="max-w-2xl space-y-4">
            <textarea
              data-testid="prototype-prompt"
              rows={4}
              value="做一个手机端的关系查询界面，能切换出边、入边、环路径"
              readOnly
              aria-label="静态原型提示词示例"
              className="w-full rounded-xl border border-line bg-bg-card p-3.5 text-sm text-ink focus:border-accent focus:outline-none shadow-soft"
            />
            <p data-testid="prototype-example-generation-note" className="text-xs text-ink-dim">
              静态提示词示例；不会提交到外部连接器或 Star。连接器在线只代表连接状态，不代表当前项目已获授权。
            </p>
            <div className="flex items-center gap-2">
              <span className="text-xs text-ink-dim flex-1">生成操作未接入</span>
              <button
                type="button"
                disabled
                data-testid="prototype-generate"
                aria-label="生成原型（未接入）"
                title="项目授权与生成能力尚未接入"
                className="flex items-center gap-1.5 text-xs px-4 py-2 rounded-lg bg-accent text-white font-semibold opacity-60 cursor-not-allowed"
              >
                <Play size={12} /> 生成原型 · 未接入
              </button>
              <button type="button" disabled aria-label="从模板（未接入）" title="模板选择尚未接入" className="text-xs px-3 py-2 rounded-lg border border-line text-ink-dim opacity-60 cursor-not-allowed">
                从模板 · 未接入
              </button>
            </div>

            {/* 计划流程示意；没有真实执行状态。 */}
            <div data-testid="prototype-pipeline" aria-label="生成流程示意（未接入）" className="flex items-center gap-1.5 text-xs flex-wrap">
              {PIPELINE.map((step, i) => (
                <span key={step} className="flex items-center gap-1.5">
                  <span className="px-2.5 py-1.5 rounded-lg border bg-bg-card border-line text-ink-dim">
                    {step}
                  </span>
                  {i < PIPELINE.length - 1 && <span className="text-ink-mute">→</span>}
                </span>
              ))}
              <span className="ml-2 flex items-center gap-2">
                <button type="button" disabled aria-label="交互预览（未接入）" title="交互预览尚未接入" className="flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg bg-accent text-white font-semibold opacity-60 cursor-not-allowed">
                  <Play size={12} /> 交互预览 · 未接入
                </button>
                <button type="button" disabled aria-label="导出（未接入）" title="页面导出尚未接入" className="flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg border border-line text-ink-dim opacity-60 cursor-not-allowed">
                  <Download size={12} /> 导出 · 未接入
                </button>
                <button type="button" disabled aria-label="分享（未接入）" title="分享尚未接入" className="flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg border border-line text-ink-dim opacity-60 cursor-not-allowed">
                  <Share2 size={12} /> 分享 · 未接入
                </button>
              </span>
            </div>
          </div>
        </main>

        {/* ============ 右: 固定示例预览 ============ */}
        <aside data-testid="prototype-preview" className="w-80 shrink-0 border-l border-line bg-bg-card overflow-y-auto p-3">
          <div data-testid="prototype-static-preview-label" className="mb-2 rounded-lg border border-line bg-bg-soft px-2.5 py-2">
            <h2 className="text-xs font-bold text-ink">静态示例预览</h2>
            <p className="mt-1 text-[10px] text-ink-mute">以下内容固定展示，不是本次生成结果。</p>
          </div>
          <h3 className="text-xs font-semibold text-ink mb-2">UI · 关系查询（示例）</h3>
          <div data-testid="prototype-preview-ui" className={clsx("mx-auto rounded-xl border-2 border-line bg-bg overflow-hidden", device === "mobile" ? "w-[200px]" : "w-full")}>
            <div className="bg-bg-card border-b border-line px-3 py-2 flex items-center justify-between">
              <span className="text-[11px] font-bold text-ink">关系查询</span>
              <span className="text-[10px] text-ink-mute">A → B</span>
            </div>
            <div className="p-3 space-y-2">
              {[
                { tab: "出边", rows: ["A → B 依赖", "A → D 引用"] },
                { tab: "入边", rows: ["C → A 依赖"] },
                { tab: "环路径", rows: ["查询环路径"] },
              ].map((g) => (
                <div key={g.tab} className="rounded-lg bg-bg-card border border-line p-3">
                  <div className="text-[10px] font-semibold text-accent">{g.tab}</div>
                  {g.rows.map((r) => (
                    <div key={r} className="text-[10px] font-mono text-ink-dim mt-0.5">{r}</div>
                  ))}
                </div>
              ))}
            </div>
          </div>

          <div className="mt-3 space-y-2 text-xs">
            <div className="rounded-lg border border-line p-3">
              <div className="font-semibold text-ink">2D · 节点关系</div>
              <div className="mt-1.5 flex items-center justify-center gap-3 font-mono text-[11px] text-ink-dim">
                <span className="size-7 rounded-full bg-accent/15 text-accent grid place-items-center">A</span>
                <span className="text-ink-mute">—</span>
                <span className="size-7 rounded-full bg-accent/15 text-accent grid place-items-center">B</span>
                <span className="text-ink-mute">—</span>
                <span className="size-7 rounded-full bg-accent/15 text-accent grid place-items-center">C</span>
              </div>
            </div>

            <div className="rounded-lg border border-line p-3">
              <div className="font-semibold text-ink">3D · 机房 → 机柜 → 服务</div>
              <div className="mt-1 text-[11px] text-ink-dim">机柜 A2 · canvas-realtime ×3</div>
            </div>

            <div className="rounded-lg border border-line p-3">
              <div className="font-semibold text-ink">4D · 事件随时间传播</div>
              <div className="mt-1.5 flex items-center gap-1 font-mono text-[10px]">
                {["postgres", "api", "realtime", "告警"].map((n, i) => (
                  <span key={n} className="flex items-center gap-1">
                    <span className="px-1.5 py-0.5 rounded bg-bg-soft text-ink-dim">{n}</span>
                    {i < 3 && <span className="text-ink-mute">→</span>}
                  </span>
                ))}
              </div>
              <div className="mt-1 text-[10px] text-ok">t = 0 · 正常</div>
            </div>

            <div className="rounded-lg border border-line p-3">
              <div className="font-semibold text-ink">5D · 反事实对照</div>
              <div className="mt-1 space-y-0.5 text-[11px] font-mono">
                <div className="text-ink-dim">屏蔽「队列」模块</div>
                <div className="text-ok">正常 P95 42 ms</div>
                <div className="text-err">反事实 P95 118 ms</div>
              </div>
              <div className="mt-1 text-[10px] text-ink-mute">按显式规则推演，不是一般意义的因果推断</div>
            </div>

            <div className="rounded-lg border border-line p-3">
              <div className="font-semibold text-ink">1D · 结构化说明</div>
              <ol className="mt-1 space-y-0.5 text-[11px] text-ink-dim list-decimal list-inside">
                <li>输入起点节点</li>
                <li>选择方向与深度</li>
                <li>查看环路径（示例）</li>
              </ol>
            </div>

            <div className="rounded-lg border border-line p-3">
              <div className="font-semibold text-ink">动效 · 成功提示样式（示例）</div>
              <div className="mt-1 flex items-center gap-1.5 text-[11px] text-ok">
                <Check size={12} /> 演示样式；未执行仓库操作
              </div>
            </div>
          </div>
        </aside>
      </div>

      {/* ============ 底栏 ============ */}
      <footer data-testid="prototype-footer" className="border-t border-line bg-bg-card px-3 py-2 flex items-center gap-2 text-xs flex-wrap">
        <div data-testid="prototype-footer-unavailable-tools" role="group" aria-label="编辑器工具（未接入）" className="flex items-center gap-1 flex-wrap">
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
        </div>

        <span className="mx-1 w-px h-4 bg-bg-soft" />

        <span className="flex items-center gap-1.5">
          <span className="text-ink-dim">设备</span>
          <button type="button" onClick={() => setDevice("mobile")} className={clsx("flex items-center gap-1 px-2 py-0.5 rounded border", device === "mobile" ? "border-accent text-accent" : "border-line text-ink-dim")}>
            <Smartphone size={11} /> 手机 390 × 844
          </button>
          <button type="button" onClick={() => setDevice("desktop")} className={clsx("flex items-center gap-1 px-2 py-0.5 rounded border", device === "desktop" ? "border-accent text-accent" : "border-line text-ink-dim")}>
            <Monitor size={11} /> 桌面 1440 × 900
          </button>
        </span>

        <span className="mx-1 w-px h-4 bg-bg-soft" />

        <span className="flex items-center gap-1.5">
          <span className="text-ink-dim">连接器状态</span>
          <button
            type="button"
            onClick={() => setDataSource("remote")}
            className={clsx("px-2 py-0.5 rounded border", dataSource === "remote" ? "border-accent bg-accent/10 text-accent" : "border-line text-ink-dim")}
          >
            远端 GemArc 服务状态
          </button>
          <button
            type="button"
            onClick={() => setDataSource("local")}
            className={clsx("px-2 py-0.5 rounded border flex items-center gap-1", dataSource === "local" ? "border-accent bg-accent/10 text-accent" : "border-line text-ink-dim")}
          >
            <GitBranch size={11} /> 本地 GemArc 服务状态
          </button>
          <span data-testid="prototype-gemarc-status" className={clsx("flex items-center gap-1 text-[10px] font-mono", selectedGemarcStatus === "up" ? "text-ok" : selectedGemarcStatus === "down" ? "text-err" : "text-ink-mute")}>
            {selectedGemarcStatus === "up" ? "● GemArc MCP 在线" : selectedGemarcStatus === "down" ? "○ GemArc MCP 离线" : "… GemArc 检测中"}
          </span>
        </span>

        <span className="mx-1 w-px h-4 bg-bg-soft" />

        <span data-testid="prototype-example-version" className="flex items-center gap-1.5">
          <span className="text-ink-dim">版本历史 · 未接入</span>
          <span className="text-ink-mute">此页面未提供已保存版本。</span>
        </span>

        <div className="flex-1" />

        <button type="button" disabled aria-label="附加到任务卡（未接入）" data-testid="prototype-to-task" title="任务卡关联尚未接入" className="text-xs px-2.5 py-1.5 rounded-lg border border-line text-ink-dim opacity-60 cursor-not-allowed">
          附加到任务卡 · 未接入
        </button>
        <button type="button" disabled aria-label="放进画布白板（未接入）" data-testid="prototype-to-canvas" title="画布关联尚未接入" className="text-xs px-2.5 py-1.5 rounded-lg border border-line text-ink-dim opacity-60 cursor-not-allowed">
          放进画布白板 · 未接入
        </button>
        <button type="button" disabled aria-label="导出 HTML / 视频（未接入）" title="HTML / 视频导出尚未接入" className="text-xs px-2.5 py-1.5 rounded-lg border border-line text-ink-dim opacity-60 cursor-not-allowed">
          导出 HTML / 视频 · 未接入
        </button>
      </footer>
    </div>
  );
}
