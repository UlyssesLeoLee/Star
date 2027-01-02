// SPDX-License-Identifier: MIT OR Apache-2.0
"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileText,
  GitBranch,
  Globe,
  Layers,
  Monitor,
  Package,
  Play,
  RefreshCw,
  Rocket,
  Terminal,
  XCircle,
} from "lucide-react";
import { useStore } from "@/lib/store";
import { useNavStore } from "@/lib/nav/navStore";
import {
  useDeliveryStore,
  type DeliveryArtifactRecord,
  type DeployEnvironment,
} from "@/lib/delivery/deliveryStore";
import {
  executeComputerUseAction,
  probeLocalSystemOps,
  type LocalSystemOpsStatus,
} from "@/lib/agent/computerUse";

type DeliveryFilter = "all" | "compiled" | "live" | "attention";

export default function DeliveryPage() {
  const projects = useStore((s) => s.projects);
  const workItems = useStore((s) => s.workItems);
  const selectedProjectId = useNavStore((s) => s.selectedProjectId);

  const records = useDeliveryStore((s) => s.records);
  const selectedDeliveryId = useDeliveryStore((s) => s.selectedDeliveryId);
  const setSelectedDeliveryId = useDeliveryStore((s) => s.setSelectedDeliveryId);
  const syncDoneWorkItems = useDeliveryStore((s) => s.syncDoneWorkItems);
  const runCompileCheck = useDeliveryStore((s) => s.runCompileCheck);
  const runDeployRelease = useDeliveryStore((s) => s.runDeployRelease);
  const compileAndPackageMsi = useDeliveryStore((s) => s.compileAndPackageMsi);
  const installAndLaunchMsi = useDeliveryStore((s) => s.installAndLaunchMsi);
  const [packagingMsi, setPackagingMsi] = useState(false);
  const [installingApp, setInstallingApp] = useState(false);
  const [localOps, setLocalOps] = useState<LocalSystemOpsStatus | null>(null);

  const [filter, setFilter] = useState<DeliveryFilter>("all");
  const [projectScope, setProjectScope] = useState<string>(() => selectedProjectId || "all");
  const [deployEnv, setDeployEnv] = useState<DeployEnvironment>("production");
  const [customDeployUrl, setCustomDeployUrl] = useState<string>("");
  const [notice, setNotice] = useState<string | null>(null);

  // 全局 ProjectSwitcher 切换项目时同步更新交付中心项目筛选，避免停留旧项目
  useEffect(() => {
    setProjectScope(selectedProjectId || "all");
  }, [selectedProjectId]);

  const refreshLocalOps = async () => {
    const status = await probeLocalSystemOps();
    setLocalOps(status);
  };

  useEffect(() => {
    void refreshLocalOps();
  }, []);

  useEffect(() => {
    if (workItems.length > 0) {
      syncDoneWorkItems(workItems, projectScope === "all" ? undefined : projectScope);
    }
  }, [workItems, projectScope, syncDoneWorkItems]);

  const scopedRecords = useMemo(() => {
    return records.filter((r) => {
      if (projectScope !== "all" && r.projectId !== projectScope) return false;
      if (filter === "compiled") return r.compileStatus === "success";
      if (filter === "live") return r.deployStatus === "live";
      if (filter === "attention") {
        return r.compileStatus !== "success" || r.deployStatus === "failed";
      }
      return true;
    });
  }, [records, projectScope, filter]);

  const selectedRecord: DeliveryArtifactRecord | null = useMemo(() => {
    if (scopedRecords.length === 0) return null;
    return (
      scopedRecords.find((r) => r.id === selectedDeliveryId) ?? scopedRecords[0] ?? null
    );
  }, [scopedRecords, selectedDeliveryId]);

  const metrics = useMemo(() => {
    const base =
      projectScope === "all" ? records : records.filter((r) => r.projectId === projectScope);
    const total = base.length;
    const compiled = base.filter((r) => r.compileStatus === "success").length;
    const live = base.filter((r) => r.deployStatus === "live").length;
    const avgMs =
      total > 0
        ? Math.round(base.reduce((acc, r) => acc + r.compileDurationMs, 0) / total)
        : 0;
    return {
      total,
      compileRate: total > 0 ? Math.round((compiled / total) * 100) : 0,
      live,
      avgMs,
    };
  }, [records, projectScope]);

  const handleSyncDone = () => {
    const imported = syncDoneWorkItems(
      workItems,
      projectScope === "all" ? undefined : projectScope,
    );
    setNotice(
      imported > 0
        ? `已从已完成任务同步 ${imported} 条交付产物记录`
        : "当前已完成任务均已同步至交付中心",
    );
  };

  const handleCompile = (id: string) => {
    const res = runCompileCheck(id);
    if (res) {
      setNotice(
        res.compileStatus === "success"
          ? `已完成 ${res.workItemKey} 的编译与校验（耗时 ${res.compileDurationMs}ms）`
          : `已记录 ${res.workItemKey} 编译校验请求，等待本地运行时 (127.0.0.1:8081) 或 CI 门禁回执`,
      );
    }
  };

  const handleDeploy = (id: string) => {
    const res = runDeployRelease(id, deployEnv, customDeployUrl || undefined);
    if (res) {
      setCustomDeployUrl("");
      setNotice(
        res.deployStatus === "live"
          ? `已将 ${res.workItemKey} 发布至 ${res.deployEnvironment.toUpperCase()} 环境`
          : `已登记 ${res.workItemKey} 目标环境 (${res.deployEnvironment.toUpperCase()})，等待部署平台回执`,
      );
    }
  };

  const handleBuildPackage = async (id: string) => {
    if (packagingMsi) return;
    setPackagingMsi(true);
    try {
      const res = await compileAndPackageMsi(id);
      await refreshLocalOps();
      if (res?.compileStatus === "success" && res.packageArtifact) {
        setNotice(
          `MSI 编译与校验通过：${res.packageArtifact.fileName} (${res.packageArtifact.sizeLabel})，可直接下载或通过系统操作安装运行`,
        );
      } else if (res) {
        setNotice(res.compileSummary);
      }
    } finally {
      setPackagingMsi(false);
    }
  };

  const handleInstallAndLaunch = async (id: string) => {
    if (installingApp) return;
    setInstallingApp(true);
    try {
      const res = await installAndLaunchMsi(id);
      await refreshLocalOps();
      if (res.ok) {
        setNotice(
          `已通过 STAR 系统操作安装至 ${res.installDir} 并启动 A2A Office Desktop (${res.desktopEndpoint}，VMIO 检出 ${res.windowCount ?? 0} 个运行窗口)`,
        );
      } else {
        setNotice(`系统操作安装/启动失败：${res.error ?? "请确认在本地 STAR 实例运行"}`);
      }
    } finally {
      setInstallingApp(false);
    }
  };

  const handleVerifyViaVmio = async () => {
    const res = await executeComputerUseAction({
      tool: "vmio_list_windows",
      arguments: { filter: "A2A Office", visible_only: true },
      mode: "window",
      approvedByHuman: true,
      workerId: "delivery-verifier",
    });
    if (res.ok) {
      const wins = Array.isArray(res.data)
        ? (res.data as Array<{ hwnd?: number; title?: string }>)
        : [];
      setNotice(
        wins.length > 0
          ? `VMIO 实测检出运行中桌面窗口：${wins.map((w) => `${w.title} (hwnd=${w.hwnd})`).join(" | ")}`
          : "VMIO 在线，但当前未发现标题包含 A2A Office 的可见窗口，请先点击「系统操作安装并运行」",
      );
    } else {
      setNotice(`VMIO 核验失败：${res.error ?? "未连接到本地 VMIO 服务"}`);
    }
  };

  return (
    <div
      data-testid="delivery-page"
      className="mx-auto flex w-full max-w-7xl flex-col gap-4 p-4 md:p-6"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800/80 bg-slate-950/75 px-4 py-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-cyan-500/40 bg-cyan-500/15 text-cyan-300">
            <Rocket className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-semibold text-slate-100">
              交付中心 · 编译与部署产物
            </h1>
            <p className="text-xs text-slate-400">
              汇集已完成任务的 TypeScript / Bundle 编译结果、检查门禁、Git 分支与线上部署地址
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="项目筛选"
            value={projectScope}
            onChange={(e) => setProjectScope(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 focus:border-cyan-500 focus:outline-none"
          >
            <option value="all">全部项目 ({records.length})</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            data-testid="delivery-sync-done-btn"
            onClick={handleSyncDone}
            className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-500/25"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            同步已完成任务
          </button>
        </div>
      </div>

      {localOps && (
        <div
          data-testid="delivery-local-ops-bar"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-cyan-500/35 bg-cyan-500/10 px-3 py-2 text-xs text-cyan-100"
        >
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1 font-semibold">
              <Monitor className="h-3.5 w-3.5 text-cyan-300" />
              STAR 本地系统操作桥：
            </span>
            <span>
              VMIO ({localOps.vmio.endpoint}):{" "}
              <strong className={localOps.vmio.available ? "text-emerald-300" : "text-amber-300"}>
                {localOps.vmio.available ? `在线 v${localOps.vmio.version}` : "离线"}
              </strong>
            </span>
            <span>
              桌面端安装:{" "}
              <strong className={localOps.desktopApp.installed ? "text-emerald-300" : "text-slate-300"}>
                {localOps.desktopApp.installed ? "已安装" : "未安装"}
              </strong>
            </span>
            <span>
              A2A 桌面服务 (19420):{" "}
              <strong className={localOps.desktopApp.running ? "text-emerald-300" : "text-slate-300"}>
                {localOps.desktopApp.running ? "运行中" : "未启动"}
              </strong>
            </span>
          </div>
          <button
            type="button"
            data-testid="delivery-vmio-verify-btn"
            onClick={() => void handleVerifyViaVmio()}
            className="rounded border border-cyan-400/50 bg-slate-900/70 px-2.5 py-1 text-[11px] font-medium text-cyan-200 hover:bg-slate-800"
          >
            VMIO 窗口核验
          </button>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="flex items-center justify-between rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200"
        >
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-emerald-300/80 hover:text-emerald-100"
          >
            关闭
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="rounded-xl border border-slate-800/80 bg-slate-900/60 p-3">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">
            已交付任务
          </div>
          <div className="mt-1 text-2xl font-bold text-slate-100">{metrics.total}</div>
        </div>
        <div className="rounded-xl border border-slate-800/80 bg-slate-900/60 p-3">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">
            编译通过率
          </div>
          <div className="mt-1 text-2xl font-bold text-emerald-400">
            {metrics.compileRate}%
          </div>
        </div>
        <div className="rounded-xl border border-slate-800/80 bg-slate-900/60 p-3">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">
            线上已部署
          </div>
          <div className="mt-1 text-2xl font-bold text-cyan-400">{metrics.live}</div>
        </div>
        <div className="rounded-xl border border-slate-800/80 bg-slate-900/60 p-3">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">
            平均编译耗时
          </div>
          <div className="mt-1 text-2xl font-bold text-amber-300">
            {metrics.avgMs > 0 ? `${(metrics.avgMs / 1000).toFixed(2)}s` : "—"}
          </div>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: "all", label: "全部交付" },
            { id: "compiled", label: "编译通过" },
            { id: "live", label: "已部署上线" },
            { id: "attention", label: "待处理 / 异常" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
              filter === tab.id
                ? "border-cyan-500/60 bg-cyan-500/20 text-cyan-100"
                : "border-slate-800 bg-slate-900/50 text-slate-400 hover:border-slate-700 hover:text-slate-200"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Main Split View */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left: Delivery List */}
        <div className="flex flex-col gap-2.5 lg:col-span-5">
          {scopedRecords.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-800 bg-slate-950/50 p-6 text-center text-xs text-slate-400">
              当前筛选下暂无交付记录。请先在看板将任务流转至「已完成」，或点击右上角「同步已完成任务」。
            </div>
          ) : (
            scopedRecords.map((rec) => {
              const active = selectedRecord?.id === rec.id;
              return (
                <button
                  key={rec.id}
                  type="button"
                  data-testid={`delivery-card-${rec.workItemKey}`}
                  onClick={() => setSelectedDeliveryId(rec.id)}
                  className={`flex flex-col gap-2 rounded-xl border p-3.5 text-left transition ${
                    active
                      ? "border-cyan-500/70 bg-slate-900/95 shadow-[0_0_16px_rgba(34,211,238,0.12)]"
                      : "border-slate-800/80 bg-slate-900/50 hover:border-slate-700"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-cyan-300">
                      {rec.workItemKey}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                          rec.compileStatus === "success"
                            ? "bg-emerald-500/15 text-emerald-300"
                            : rec.compileStatus === "failed"
                              ? "bg-rose-500/15 text-rose-300"
                              : "bg-amber-500/15 text-amber-300"
                        }`}
                      >
                        {rec.compileStatus === "success" ? (
                          <CheckCircle2 className="h-3 w-3" />
                        ) : (
                          <Clock className="h-3 w-3" />
                        )}
                        {rec.compileStatus === "success" ? "编译通过" : rec.compileStatus}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                          rec.deployStatus === "live"
                            ? "bg-cyan-500/15 text-cyan-300"
                            : "bg-slate-800 text-slate-400"
                        }`}
                      >
                        <Globe className="h-3 w-3" />
                        {rec.deployStatus === "live"
                          ? `已部署 (${rec.deployEnvironment})`
                          : "未部署"}
                      </span>
                    </div>
                  </div>
                  <div className="text-sm font-medium text-slate-100">{rec.title}</div>
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span className="inline-flex items-center gap-1 font-mono">
                      <GitBranch className="h-3 w-3 text-violet-400" />
                      {rec.branch} · {rec.commitSha}
                    </span>
                    <span>{(rec.compileDurationMs / 1000).toFixed(2)}s</span>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Right: Compile & Deploy Inspector */}
        <div className="lg:col-span-7">
          {selectedRecord ? (
            <div
              data-testid="delivery-detail-panel"
              className="flex flex-col gap-4 rounded-xl border border-slate-800/80 bg-slate-950/75 p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800/80 pb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-cyan-500/20 px-2 py-0.5 font-mono text-xs font-semibold text-cyan-300">
                      {selectedRecord.workItemKey}
                    </span>
                    <h2 className="text-base font-semibold text-slate-100">
                      {selectedRecord.title}
                    </h2>
                  </div>
                  <p className="mt-1 text-xs text-slate-400">
                    {selectedRecord.compileSummary}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    data-testid="delivery-recompile-btn"
                    onClick={() => handleCompile(selectedRecord.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25"
                  >
                    <Play className="h-3.5 w-3.5" />
                    重新编译校验
                  </button>
                  <button
                    type="button"
                    data-testid="delivery-deploy-btn"
                    onClick={() => handleDeploy(selectedRecord.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/50 bg-cyan-500/20 px-3 py-1.5 text-xs font-medium text-cyan-100 hover:bg-cyan-500/30"
                  >
                    <Rocket className="h-3.5 w-3.5" />
                    发布部署
                  </button>
                </div>
              </div>

              {/* Deploy Target Controls */}
              <div className="grid grid-cols-1 gap-2 rounded-lg border border-slate-800/80 bg-slate-900/50 p-3 md:grid-cols-12">
                <div className="md:col-span-4">
                  <label className="mb-1 block text-[11px] text-slate-400">目标环境</label>
                  <select
                    value={deployEnv}
                    onChange={(e) => setDeployEnv(e.target.value as DeployEnvironment)}
                    className="w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200"
                  >
                    <option value="production">Production (生产)</option>
                    <option value="preview">Preview (预览)</option>
                    <option value="local">Local (本地)</option>
                  </select>
                </div>
                <div className="md:col-span-8">
                  <label className="mb-1 block text-[11px] text-slate-400">
                    部署访问地址 (留空使用默认环境 URL)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={customDeployUrl}
                      onChange={(e) => setCustomDeployUrl(e.target.value)}
                      placeholder={selectedRecord.deployUrl}
                      className="w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200 placeholder:text-slate-500"
                    />
                    <a
                      href={selectedRecord.deployUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex shrink-0 items-center gap-1 rounded border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-1.5 text-xs text-cyan-200 hover:bg-cyan-500/25"
                    >
                      打开
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>
              </div>

              {/* Installer / Release Package Download */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-300">
                    <Package className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-emerald-100">
                      {selectedRecord.packageArtifact?.fileName ?? "A2A-Office-Desktop-v1.0.0.msi"}
                    </div>
                    <div className="text-[11px] text-emerald-200/80">
                      {selectedRecord.packageArtifact?.version ?? "v1.0.0"} ·{" "}
                      {selectedRecord.packageArtifact?.platform ?? "Windows Installer (.msi · perUser)"} ·{" "}
                      {selectedRecord.packageArtifact?.sizeLabel ?? "48 KB · Windows MSI 安装包"}
                    </div>
                    {selectedRecord.packageArtifact?.sha256 && (
                      <div className="font-mono text-[10px] text-emerald-300/75 mt-0.5">
                        SHA-256: {selectedRecord.packageArtifact.sha256.slice(0, 24)}…
                      </div>
                    )}
                  </div>
                </div>
                  <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={packagingMsi}
                    data-testid="delivery-build-package-btn"
                    onClick={() => void handleBuildPackage(selectedRecord.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-slate-900/80 px-2.5 py-1.5 text-xs font-medium text-emerald-200 hover:bg-slate-800 disabled:opacity-50"
                  >
                    <Package className="h-3.5 w-3.5" />
                    {packagingMsi ? "编译校验 MSI 中…" : "编译并打包 MSI"}
                  </button>
                  <button
                    type="button"
                    disabled={installingApp}
                    data-testid="delivery-install-launch-btn"
                    onClick={() => void handleInstallAndLaunch(selectedRecord.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/50 bg-cyan-500/20 px-2.5 py-1.5 text-xs font-semibold text-cyan-100 hover:bg-cyan-500/30 disabled:opacity-50"
                  >
                    <Monitor className="h-3.5 w-3.5" />
                    {installingApp ? "系统操作安装启动中…" : "系统操作安装并运行"}
                  </button>
                  <a
                    href={
                      selectedRecord.packageArtifact?.downloadUrl ??
                      "/downloads/A2A-Office-Desktop-v1.2.0.msi"
                    }
                    download={
                      selectedRecord.packageArtifact?.fileName ??
                      "A2A-Office-Desktop-v1.2.0.msi"
                    }
                    data-testid="delivery-download-package-btn"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
                  >
                    <Download className="h-3.5 w-3.5" />
                    下载 MSI 安装包
                  </a>
                </div>
              </div>

              {/* Verification Checks */}
              <div>
                <div className="mb-2 text-xs font-medium text-slate-300">编译与门禁检查</div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {selectedRecord.verificationChecks.map((chk) => (
                    <div
                      key={chk.name}
                      className="rounded-lg border border-slate-800 bg-slate-900/60 p-2.5"
                    >
                      <div className="flex items-center gap-1.5 text-xs font-medium text-slate-200">
                        {chk.status === "pass" ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                        ) : chk.status === "fail" ? (
                          <XCircle className="h-3.5 w-3.5 text-rose-400" />
                        ) : (
                          <Clock className="h-3.5 w-3.5 text-amber-400" />
                        )}
                        {chk.name}
                      </div>
                      <div className="mt-1 text-[11px] text-slate-400">{chk.detail}</div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Office / Cross-Module Links */}
              {selectedRecord.officeOutputSummary && (
                <div className="rounded-lg border border-indigo-500/30 bg-indigo-500/10 p-3 text-xs text-indigo-200">
                  <div className="mb-1 font-semibold">Office A2A 产出摘要</div>
                  <p className="text-indigo-200/90">{selectedRecord.officeOutputSummary}</p>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Link
                  href={`/work-item/${selectedRecord.workItemId}`}
                  className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-slate-200 hover:border-cyan-500/50"
                >
                  <FileText className="h-3.5 w-3.5 text-cyan-400" />
                  查看任务卡详情
                </Link>
                <Link
                  href="/office"
                  className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-slate-200 hover:border-cyan-500/50"
                >
                  <FileText className="h-3.5 w-3.5 text-emerald-400" />
                  打开 A2A Office 编辑
                </Link>
                <Link
                  href={
                    selectedRecord.canvasId
                      ? `/canvas/${selectedRecord.canvasId}`
                      : "/canvas"
                  }
                  className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-slate-200 hover:border-cyan-500/50"
                >
                  <Layers className="h-3.5 w-3.5 text-amber-400" />
                  查看无限画布
                </Link>
                <Link
                  href="/git"
                  className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-slate-200 hover:border-cyan-500/50"
                >
                  <GitBranch className="h-3.5 w-3.5 text-violet-400" />
                  Git 分支与提交
                </Link>
              </div>

              {/* Compile & Deploy Logs */}
              <div>
                <div className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-300">
                  <Terminal className="h-3.5 w-3.5 text-cyan-400" />
                  编译与部署日志
                </div>
                <pre className="max-h-56 overflow-auto rounded-lg border border-slate-800 bg-black/70 p-3 font-mono text-[11px] leading-relaxed text-emerald-300/90">
                  {selectedRecord.compileLogs.join("\n")}
                </pre>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-800/80 bg-slate-950/50 p-8 text-center text-xs text-slate-400">
              选择左侧一条交付记录查看编译详情、验证门禁与部署地址。
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
