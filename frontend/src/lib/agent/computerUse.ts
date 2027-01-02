// SPDX-License-Identifier: MIT OR Apache-2.0
"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  createTenantScopedStorage,
  registerTenantScopedStore,
} from "@/lib/security/tenantScopedStorage";
import {
  ALLOWED_VMIO_TOOLS,
  buildWorkerSeatAllocation,
  type VmioDeliveryMode,
} from "./vmioSwarmAdapter";

export const READ_ONLY_VMIO_TOOLS = new Set<string>([
  "vmio_screenshot",
  "vmio_ui_tree",
  "vmio_list_windows",
  "vmio_list_monitors",
  "vmio_list_devices",
  "vmio_status",
  "vmio_assert",
  "vmio_agents",
  "vmio_events",
  "vmio_release",
]);

export type ComputerUseGateDecision =
  | { status: "allow"; readOnly: boolean }
  | { status: "needs_approval"; reason: string }
  | { status: "deny"; reason: string };

export interface ComputerUsePolicy {
  enabled: boolean;
  mode: VmioDeliveryMode;
  targetTitle: string;
  requireApprovalForActions: boolean;
  maxActionsPerRun: number;
}

export interface ComputerUseStatusResult {
  reachable: boolean;
  available: boolean;
  binaryPath?: string;
  supportedModes: VmioDeliveryMode[];
  allowlistedToolCount: number;
  error?: string;
}

export interface ComputerUseResult {
  ok: boolean;
  data?: unknown;
  error?: string;
  /** Why it was refused: `claimed`, `changed`, `assertion_failed`, `Stopped`, … */
  code?: string;
  /** Somebody was in the way and nothing was done: trying again later may work. */
  retriable?: boolean;
}

export interface ComputerUseActionLog {
  id: string;
  at: string;
  tool: string;
  mode: VmioDeliveryMode;
  target?: string;
  outcome: "allowed" | "pending_approval" | "denied" | "executed" | "failed";
  detail: string;
}

/**
 * Pure fail-closed safety gate for agent Computer Use actions.
 * Reuses `ALLOWED_VMIO_TOOLS` from `vmioSwarmAdapter.ts`.
 */
export function evaluateComputerUseAction(
  policy: ComputerUsePolicy,
  action: {
    tool: string;
    actionsExecutedSoFar?: number;
    approvedByHuman?: boolean;
  },
): ComputerUseGateDecision {
  if (!policy.enabled) {
    return { status: "deny", reason: "computer_use_disabled" };
  }

  const normalizedTool = action.tool.startsWith("vmio_")
    ? action.tool
    : `vmio_${action.tool}`;
  if (!ALLOWED_VMIO_TOOLS.has(normalizedTool)) {
    return { status: "deny", reason: "tool_not_allowed" };
  }

  if (READ_ONLY_VMIO_TOOLS.has(normalizedTool)) {
    return { status: "allow", readOnly: true };
  }

  const executed = action.actionsExecutedSoFar ?? 0;
  if (executed >= policy.maxActionsPerRun) {
    return { status: "deny", reason: "action_budget_exceeded" };
  }

  if (
    !action.approvedByHuman &&
    (policy.requireApprovalForActions || policy.mode !== "window")
  ) {
    return {
      status: "needs_approval",
      reason:
        policy.mode !== "window"
          ? "non_window_mode_requires_approval"
          : "mutating_action_requires_approval",
    };
  }

  return { status: "allow", readOnly: false };
}

export const VMIO_DIRECT_DEFAULT_URL = "http://127.0.0.1:8765";

function isLocalBrowserHost(): boolean {
  if (typeof window === "undefined") return false;
  const host = window.location?.hostname?.toLowerCase() ?? "";
  return host === "localhost" || host === "127.0.0.1" || host === "::1";
}

export interface LocalSystemOpsStatus {
  ok: boolean;
  localRuntime: boolean;
  vmio: {
    reachable: boolean;
    available: boolean;
    endpoint: string;
    version: string | null;
    engine: string | null;
    allowlistedToolCount: number;
    supportedModes: VmioDeliveryMode[];
  };
  desktopApp: {
    installed: boolean;
    installDir: string;
    startBatPath: string;
    running: boolean;
    endpoint: string;
    health: Record<string, unknown> | null;
  };
  manifest: Record<string, unknown> | null;
}

export async function probeLocalSystemOps(): Promise<LocalSystemOpsStatus | null> {
  if (!isLocalBrowserHost()) return null;
  try {
    const res = await fetch("/api/runtime/computer-use", {
      method: "GET",
      cache: "no-store",
      signal: AbortSignal.timeout(3500),
    });
    if (!res.ok) return null;
    const data = (await res.json().catch(() => null)) as LocalSystemOpsStatus | null;
    return data?.ok ? data : null;
  } catch {
    return null;
  }
}

export async function invokeLocalSystemOp(params: {
  action: "build_msi" | "install_msi" | "launch_app" | "vmio_call";
  approvedByHuman?: boolean;
  tool?: string;
  arguments?: Record<string, unknown>;
  workerId?: string;
  timeoutMs?: number;
}): Promise<{ ok: boolean; data?: Record<string, unknown>; error?: string }> {
  if (!isLocalBrowserHost()) {
    return {
      ok: false,
      error: "当前运行在云端浏览器，本地系统操作需在本地 STAR 实例 (http://127.0.0.1:3000) 或本地 Runtime 桥接下执行",
    };
  }
  try {
    const res = await fetch("/api/runtime/computer-use", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params),
      signal: AbortSignal.timeout(params.timeoutMs ?? 95_000),
    });
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok || !data?.ok) {
      return {
        ok: false,
        data: data ?? undefined,
        error: String(data?.message ?? data?.error ?? `系统操作失败 (HTTP ${res.status})`),
      };
    }
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "调用本地系统操作桥失败",
    };
  }
}

/**
 * Probes real local Computer Use (VMIO) availability:
 *  1. Same-origin Next.js local bridge (`/api/runtime/computer-use`, avoids browser CORS to 8765)
 *  2. Local Rust Runtime (`http://127.0.0.1:8081/api/v1/runtime/computer-use/status`)
 *  3. Direct F:\MMK VMIO HTTP (`http://127.0.0.1:8765/health`)
 */
export async function probeComputerUseStatus(
  endpointUrl = "http://127.0.0.1:8081",
  vmioDirectUrl = VMIO_DIRECT_DEFAULT_URL,
): Promise<ComputerUseStatusResult> {
  const baseUrl = endpointUrl.trim().replace(/\/+$/, "");
  const probeDirectVmio = async (): Promise<ComputerUseStatusResult | null> => {
    const localOps = await probeLocalSystemOps();
    if (localOps?.vmio?.available) {
      return {
        reachable: true,
        available: true,
        binaryPath: `${localOps.vmio.endpoint} (同源桥接 · VMIO v${localOps.vmio.version ?? "1.0.0"})`,
        supportedModes: localOps.vmio.supportedModes,
        allowlistedToolCount: localOps.vmio.allowlistedToolCount,
      };
    }
    const direct = vmioDirectUrl.trim().replace(/\/+$/, "");
    try {
      const directRes = await fetch(`${direct}/health`, {
        method: "GET",
        signal: AbortSignal.timeout(2500),
      });
      if (!directRes.ok) return null;
      const info = (await directRes.json().catch(() => null)) as {
        ok?: boolean;
        service?: string;
        version?: string;
      } | null;
      if (info?.ok && info?.service === "vmio") {
        return {
          reachable: true,
          available: true,
          binaryPath: `${direct} (F:\\MMK VMIO v${info.version ?? "1.0.0"})`,
          supportedModes: ["window", "focus", "global"],
          allowlistedToolCount: ALLOWED_VMIO_TOOLS.size,
        };
      }
      return null;
    } catch {
      return null;
    }
  };

  try {
    const res = await fetch(`${baseUrl}/api/v1/runtime/computer-use/status`, {
      method: "GET",
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) {
      // Never bypass runtime auth (401/403) by falling back to direct VMIO
      if (res.status !== 401 && res.status !== 403) {
        const direct = await probeDirectVmio();
        if (direct) return direct;
      }
      return {
        reachable: true,
        available: false,
        supportedModes: ["window", "focus", "global"],
        allowlistedToolCount: ALLOWED_VMIO_TOOLS.size,
        error: `HTTP ${res.status}`,
      };
    }
    const data = (await res.json()) as {
      available?: boolean;
      binary_path?: string | null;
      supported_modes?: VmioDeliveryMode[];
      allowlisted_tool_count?: number;
    };
    if (!data.available) {
      const direct = await probeDirectVmio();
      if (direct) return direct;
    }
    return {
      reachable: true,
      available: Boolean(data.available),
      binaryPath: data.binary_path ?? undefined,
      supportedModes: Array.isArray(data.supported_modes)
        ? data.supported_modes
        : ["window", "focus", "global"],
      allowlistedToolCount:
        typeof data.allowlisted_tool_count === "number"
          ? data.allowlisted_tool_count
          : ALLOWED_VMIO_TOOLS.size,
    };
  } catch (err) {
    const direct = await probeDirectVmio();
    if (direct) return direct;
    return {
      reachable: false,
      available: false,
      supportedModes: ["window", "focus", "global"],
      allowlistedToolCount: ALLOWED_VMIO_TOOLS.size,
      error: err instanceof Error ? err.message : "连接本地 Runtime 失败",
    };
  }
}

/**
 * Executes a policy-gated Computer Use action via the local Runtime backend,
 * falling back to direct F:\MMK VMIO HTTP (`POST /call`) when Runtime 8081 is offline.
 */
export async function executeComputerUseAction(params: {
  endpointUrl?: string;
  vmioDirectUrl?: string;
  tool: string;
  arguments?: Record<string, unknown>;
  mode: VmioDeliveryMode;
  targetTitle?: string;
  approvedByHuman?: boolean;
  /** Which sub-agent acts; it owns its devices and claims. */
  workerId?: string;
  timeoutMs?: number;
}): Promise<ComputerUseResult> {
  // The backend names agents itself, from the tenant and `worker_id`.
  const { agent: _agent, ...toolArguments } = params.arguments ?? {};
  const baseUrl = (params.endpointUrl ?? "http://127.0.0.1:8081")
    .trim()
    .replace(/\/+$/, "");
  try {
    const res = await fetch(`${baseUrl}/api/v1/runtime/computer-use/action`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tool: params.tool,
        arguments: toolArguments,
        mode: params.mode,
        target_title: params.targetTitle || undefined,
        approved: Boolean(params.approvedByHuman),
        worker_id: params.workerId || undefined,
      }),
      // VMIO itself may wait up to two minutes for a claim or a check.
      signal: AbortSignal.timeout(params.timeoutMs ?? 130_000),
    });
    const payload = (await res.json().catch(() => null)) as
      | {
          ok?: boolean;
          result?: { output?: unknown };
          error?: { message?: string; source_kind?: string; retriable?: boolean };
          message?: string;
        }
      | null;
    if (!res.ok) {
      return {
        ok: false,
        error:
          payload?.error?.message ||
          payload?.message ||
          `Computer Use 请求失败 (HTTP ${res.status})`,
        code: payload?.error?.source_kind,
        retriable: Boolean(payload?.error?.retriable),
      };
    }
    return { ok: true, data: payload?.result?.output ?? payload?.result ?? payload };
  } catch (err) {
    // Never replay mutating actions on timeout/abort — only fall back on connection failure
    if (
      err instanceof Error &&
      (err.name === "TimeoutError" || err.name === "AbortError")
    ) {
      return {
        ok: false,
        error: "Computer Use 请求超时（为防止重复桌面输入，未自动重试）",
        code: "TIMEOUT",
      };
    }
    const normalizedTool = params.tool.startsWith("vmio_")
      ? params.tool
      : `vmio_${params.tool}`;
    if (!ALLOWED_VMIO_TOOLS.has(normalizedTool)) {
      return { ok: false, error: `工具不在白名单中: ${normalizedTool}`, code: "DENIED" };
    }
    if (!READ_ONLY_VMIO_TOOLS.has(normalizedTool) && !params.approvedByHuman) {
      return { ok: false, error: "变更类桌面操作需要人工批准 (approvedByHuman=true)", code: "DENIED" };
    }
    // Prefer same-origin local Next.js VMIO bridge on localhost (avoids browser CORS to 127.0.0.1:8765)
    if (isLocalBrowserHost()) {
      const viaBridge = await invokeLocalSystemOp({
        action: "vmio_call",
        tool: normalizedTool,
        arguments: toolArguments,
        approvedByHuman: Boolean(params.approvedByHuman),
        workerId: params.workerId,
        timeoutMs: params.timeoutMs ?? 30_000,
      });
      if (viaBridge.ok) {
        return { ok: true, data: viaBridge.data?.result ?? viaBridge.data };
      }
    }
    // Fallback to direct F:\MMK VMIO HTTP service (/call)
    const direct = (params.vmioDirectUrl ?? VMIO_DIRECT_DEFAULT_URL)
      .trim()
      .replace(/\/+$/, "");
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (params.workerId) {
        headers["x-vmio-agent"] = encodeURIComponent(`star/local/${params.workerId}`);
      }
      const res = await fetch(`${direct}/call`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          method: params.tool,
          params: params.arguments ?? {},
        }),
        signal: AbortSignal.timeout(params.timeoutMs ?? 30_000),
      });
      const payload = (await res.json().catch(() => null)) as {
        ok?: boolean;
        result?: unknown;
        error?: string;
        code?: string;
      } | null;
      if (!res.ok || !payload?.ok) {
        return {
          ok: false,
          error: payload?.error ?? `VMIO Direct HTTP ${res.status}`,
          code: payload?.code,
        };
      }
      return { ok: true, data: payload.result };
    } catch (directErr) {
      return {
        ok: false,
        error: directErr instanceof Error ? directErr.message : "连接 VMIO 本地服务失败",
      };
    }
  }
}

/**
 * Switches all desktop control of this computer's Star runtime off or on.
 * Off also ends what is under way; the answer says whether that worked.
 */
export async function switchComputerUse(
  to: "stop" | "resume",
  endpointUrl = "http://127.0.0.1:8081",
): Promise<{ ok: boolean; ended: string[]; error?: string }> {
  try {
    const res = await fetch(`${endpointUrl.trim().replace(/\/+$/, "")}/api/v1/runtime/computer-use/${to}`, {
      method: "POST",
      signal: AbortSignal.timeout(10_000),
    });
    const body = (await res.json().catch(() => null)) as
      | { ended?: { released?: string[] }; error?: { message?: string } }
      | null;
    return res.ok
      ? { ok: true, ended: body?.ended?.released ?? [] }
      : { ok: false, ended: [], error: body?.error?.message ?? `HTTP ${res.status}` };
  } catch (err) {
    return { ok: false, ended: [], error: err instanceof Error ? err.message : "连接本地 Runtime 失败" };
  }
}

export function previewComputerUseSeat(policy: ComputerUsePolicy, workerId = "agent-1") {
  return buildWorkerSeatAllocation({
    tenantId: "local",
    workerId,
    mode: policy.mode,
    targetTitle: policy.targetTitle || undefined,
  });
}

interface ComputerUseStoreState {
  policy: ComputerUsePolicy;
  history: ComputerUseActionLog[];
  updatePolicy: (patch: Partial<ComputerUsePolicy>) => void;
  recordAction: (entry: Omit<ComputerUseActionLog, "id" | "at">) => void;
  emergencyStop: (reason?: string) => void;
  clearHistory: () => void;
}

const DEFAULT_POLICY: ComputerUsePolicy = {
  enabled: false,
  mode: "window",
  targetTitle: "",
  requireApprovalForActions: true,
  maxActionsPerRun: 30,
};

export const useComputerUseStore = create<ComputerUseStoreState>()(
  persist(
    (set) => ({
      policy: DEFAULT_POLICY,
      history: [],
      updatePolicy: (patch) =>
        set((s) => ({
          policy: {
            ...s.policy,
            ...patch,
            maxActionsPerRun:
              typeof patch.maxActionsPerRun === "number"
                ? Math.min(200, Math.max(1, Math.round(patch.maxActionsPerRun)))
                : s.policy.maxActionsPerRun,
          },
        })),
      recordAction: (entry) =>
        set((s) => ({
          history: [
            {
              id: `cu-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
              at: new Date().toLocaleTimeString(),
              ...entry,
            },
            ...s.history,
          ].slice(0, 50),
        })),
      emergencyStop: (reason = "用户触发全局紧急急停 (Kill Switch)") =>
        set((s) => ({
          policy: { ...s.policy, enabled: false },
          history: [
            {
              id: `cu-stop-${Date.now().toString(36)}`,
              at: new Date().toLocaleTimeString(),
              tool: "vmio_kill_switch",
              mode: s.policy.mode,
              target: s.policy.targetTitle || undefined,
              outcome: "denied" as const,
              detail: reason,
            },
            ...s.history,
          ].slice(0, 50),
        })),
      clearHistory: () => set({ history: [] }),
    }),
    {
      name: "star-computer-use-v1",
      storage: createTenantScopedStorage(),
      partialize: (s) => ({ policy: s.policy }),
    },
  ),
);

registerTenantScopedStore({
  resetToInitial: () => {
    useComputerUseStore.setState({
      policy: DEFAULT_POLICY,
      history: [],
    });
  },
  rehydrate: () => useComputerUseStore.persist.rehydrate(),
});
