// SPDX-License-Identifier: MIT OR Apache-2.0
"use client";

import { useState } from "react";
import { clsx } from "clsx";
import { AlertTriangle, Monitor, RefreshCw, ShieldCheck } from "lucide-react";
import {
  previewComputerUseSeat,
  probeComputerUseStatus,
  switchComputerUse,
  useComputerUseStore,
  type ComputerUseStatusResult,
} from "@/lib/agent/computerUse";
import { ALLOWED_VMIO_TOOLS, type VmioDeliveryMode } from "@/lib/agent/vmioSwarmAdapter";

export interface ComputerUsePanelProps {
  endpointUrl: string;
  onLog: (level: "info" | "warn" | "error", source: string, message: string) => void;
}

/**
 * Atomic VMIO Computer Use & Kill Switch management panel for `/local-runtime`.
 */
export function ComputerUsePanel({ endpointUrl, onLog }: ComputerUsePanelProps) {
  const cuPolicy = useComputerUseStore((s) => s.policy);
  const cuHistory = useComputerUseStore((s) => s.history);
  const updateCuPolicy = useComputerUseStore((s) => s.updatePolicy);
  const recordCuAction = useComputerUseStore((s) => s.recordAction);
  const emergencyStopCu = useComputerUseStore((s) => s.emergencyStop);
  const clearCuHistory = useComputerUseStore((s) => s.clearHistory);
  const [cuStatus, setCuStatus] = useState<ComputerUseStatusResult | null>(null);
  const [cuProbing, setCuProbing] = useState(false);

  const runCuProbe = async () => {
    setCuProbing(true);
    try {
      const res = await probeComputerUseStatus(endpointUrl);
      setCuStatus(res);
      recordCuAction({
        tool: "vmio_status",
        mode: cuPolicy.mode,
        outcome: res.available ? "executed" : "failed",
        detail: res.available
          ? `检测到 VMIO：${res.binaryPath ?? "PATH"}`
          : res.error ?? "未检测到 vmio 可执行文件",
      });
    } finally {
      setCuProbing(false);
    }
  };

  const seatPreview = previewComputerUseSeat(cuPolicy);

  return (
    <div className="space-y-4" data-testid="runtime-panel-computer-use">
      <div className="rounded-xl border border-line bg-bg-card p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold flex items-center gap-1.5">
              <Monitor size={14} className="text-accent" />
              Agent Computer Use（VMIO 虚拟键鼠隔离）
            </h2>
            <p className="mt-0.5 text-[11px] text-ink-mute">
              默认 fail-closed 关闭；开启后优先采用 <span className="font-mono">window</span>{" "}
              后台窗口隔离模式，不抢占用户焦点。
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                emergencyStopCu("用户点击紧急急停按钮，立即阻断所有 VMIO 桌面输入");
                onLog("warn", "computer-use", "已触发 Computer Use 紧急急停 (Kill Switch)");
                void switchComputerUse("stop", endpointUrl).then((r) => {
                  recordCuAction({
                    tool: "vmio_agent_release",
                    mode: cuPolicy.mode,
                    outcome: r.ok ? "executed" : "failed",
                    detail: r.ok
                      ? `正在执行的桌面动作已停止（${r.ended.length} 个代理）`
                      : `未能确认正在执行的动作已停止：${r.error}`,
                  });
                  if (!r.ok) onLog("error", "computer-use", `急停未送达本地 Runtime：${r.error}`);
                });
              }}
              data-testid="computer-use-kill-switch-btn"
              className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-err/50 bg-err/15 px-3 py-1.5 text-xs font-bold text-err hover:bg-err/25"
            >
              <AlertTriangle size={12} />
              紧急急停
            </button>
            <button
              type="button"
              onClick={() => void runCuProbe()}
              disabled={cuProbing}
              data-testid="computer-use-probe-btn"
              className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-line bg-bg-soft px-3 py-1.5 text-xs hover:border-accent disabled:opacity-50"
            >
              <RefreshCw size={12} className={cuProbing ? "animate-spin" : ""} />
              {cuProbing ? "探测中…" : "探测 VMIO"}
            </button>
            <label className="inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer rounded-lg border border-line bg-bg-soft px-3 py-1.5">
              <input
                type="checkbox"
                checked={cuPolicy.enabled}
                onChange={(e) => {
                  updateCuPolicy({ enabled: e.target.checked });
                  if (e.target.checked) void switchComputerUse("resume", endpointUrl);
                }}
                data-testid="computer-use-enable-toggle"
                className="rounded border-line text-accent focus:ring-accent"
              />
              {cuPolicy.enabled ? "已启用" : "已禁用"}
            </label>
          </div>
        </div>

        {cuStatus && (
          <div
            data-testid="computer-use-probe-status"
            className={clsx(
              "rounded-lg border px-3 py-2 text-xs",
              cuStatus.available
                ? "border-ok/30 bg-ok/10 text-ok"
                : "border-warn/30 bg-warn/10 text-warn",
            )}
          >
            {cuStatus.available
              ? `VMIO 可用：${cuStatus.binaryPath ?? "PATH"}（允许工具数：${cuStatus.allowlistedToolCount}）`
              : cuStatus.reachable
                ? `本地 Runtime 在线，但未检测到 vmio 可执行文件（${cuStatus.error ?? "可配置 STAR_VMIO_BIN 环境变量或加入 PATH"}）。`
                : `无法连接本地 Runtime（${cuStatus.error ?? "请先启动本地后端"}）。`}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <label className="space-y-1">
            <span className="text-[11px] text-ink-dim">输入隔离模式</span>
            <select
              value={cuPolicy.mode}
              onChange={(e) => updateCuPolicy({ mode: e.target.value as VmioDeliveryMode })}
              className="w-full rounded-lg border border-line bg-bg-soft px-2.5 py-1.5 text-xs focus:border-accent focus:outline-none"
            >
              <option value="window">window（后台窗口隔离 · 推荐）</option>
              <option value="focus">focus（前台焦点串行）</option>
              <option value="global">global（全局物理桌面 · 高风险）</option>
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-[11px] text-ink-dim">目标窗口标题（可选过滤）</span>
            <input
              type="text"
              value={cuPolicy.targetTitle}
              onChange={(e) => updateCuPolicy({ targetTitle: e.target.value })}
              placeholder="如：VS Code / Chrome"
              className="w-full rounded-lg border border-line bg-bg-soft px-2.5 py-1.5 text-xs focus:border-accent focus:outline-none"
            />
          </label>

          <label className="space-y-1">
            <span className="text-[11px] text-ink-dim">单任务最大动作预算</span>
            <input
              type="number"
              min={1}
              max={200}
              value={cuPolicy.maxActionsPerRun}
              onChange={(e) => updateCuPolicy({ maxActionsPerRun: Number(e.target.value) || 30 })}
              className="w-full rounded-lg border border-line bg-bg-soft px-2.5 py-1.5 text-xs font-mono focus:border-accent focus:outline-none"
            />
          </label>
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-ink-dim cursor-pointer">
          <input
            type="checkbox"
            checked={cuPolicy.requireApprovalForActions}
            onChange={(e) => updateCuPolicy({ requireApprovalForActions: e.target.checked })}
            className="rounded border-line text-accent focus:ring-accent"
          />
          <ShieldCheck size={13} className="text-accent" />
          点击 / 输入 / 快捷键 / UI 动作执行前必须经过人工审批（只读截图与 UI 树免审批）
        </label>
      </div>

      <div className="rounded-xl border border-line bg-bg-card p-4 space-y-2">
        <h3 className="text-xs font-bold">虚拟设备座位预览（`vmio_create_set`）</h3>
        <p className="text-[11px] text-ink-mute font-mono">
          Seat: {seatPreview.seat.seatName} · Mouse: {seatPreview.seat.mouseDevice} · Keyboard:{" "}
          {seatPreview.seat.keyboardDevice} · 白名单工具: {ALLOWED_VMIO_TOOLS.size}
        </p>
        <pre className="rounded-lg border border-line bg-bg-soft p-2.5 text-[10px] font-mono text-ink-dim overflow-x-auto">
          {JSON.stringify(seatPreview.createCall, null, 2)}
        </pre>
      </div>

      <div className="rounded-xl border border-line bg-bg-card p-4 space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold">Computer Use 审计记录 ({cuHistory.length})</h3>
          <button
            type="button"
            onClick={clearCuHistory}
            className="cursor-pointer text-[11px] text-ink-mute hover:text-ink"
          >
            清空记录
          </button>
        </div>
        {cuHistory.length === 0 ? (
          <p className="text-xs text-ink-mute">暂无 Computer Use 探测或动作记录。</p>
        ) : (
          <ul className="max-h-56 overflow-y-auto space-y-1 font-mono text-[11px]">
            {cuHistory.map((item) => (
              <li
                key={item.id}
                className={clsx(
                  "rounded px-2 py-1 flex items-center justify-between gap-2",
                  item.outcome === "denied" || item.outcome === "failed"
                    ? "bg-err/10 text-err"
                    : item.outcome === "pending_approval"
                      ? "bg-warn/10 text-warn"
                      : "bg-ok/10 text-ok",
                )}
              >
                <span className="truncate">
                  [{item.at}] {item.tool} ({item.mode}) — {item.detail}
                </span>
                <span className="shrink-0 text-[10px] uppercase">{item.outcome}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
