// SPDX-License-Identifier: MIT OR Apache-2.0
"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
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

/**
 * Probes real local Computer Use (VMIO) availability from `star-api-rest`.
 */
export async function probeComputerUseStatus(
  endpointUrl = "http://127.0.0.1:8081",
): Promise<ComputerUseStatusResult> {
  const baseUrl = endpointUrl.trim().replace(/\/+$/, "");
  try {
    const res = await fetch(`${baseUrl}/api/v1/runtime/computer-use/status`, {
      method: "GET",
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) {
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
 * Executes a policy-gated Computer Use action via the local Runtime backend.
 */
export async function executeComputerUseAction(params: {
  endpointUrl?: string;
  tool: string;
  arguments?: Record<string, unknown>;
  mode: VmioDeliveryMode;
  targetTitle?: string;
  approvedByHuman?: boolean;
}): Promise<{ ok: boolean; data?: unknown; error?: string }> {
  const baseUrl = (params.endpointUrl ?? "http://127.0.0.1:8081")
    .trim()
    .replace(/\/+$/, "");
  const res = await fetch(`${baseUrl}/api/v1/runtime/computer-use/action`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      tool: params.tool,
      arguments: params.arguments ?? {},
      mode: params.mode,
      target_title: params.targetTitle || undefined,
      approved: Boolean(params.approvedByHuman),
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const payload = (await res.json().catch(() => null)) as
    | { ok?: boolean; result?: unknown; error?: { message?: string }; message?: string }
    | null;
  if (!res.ok) {
    return {
      ok: false,
      error:
        payload?.error?.message ||
        payload?.message ||
        `Computer Use 请求失败 (HTTP ${res.status})`,
    };
  }
  return { ok: true, data: payload?.result ?? payload };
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
      partialize: (s) => ({ policy: s.policy }),
    },
  ),
);
