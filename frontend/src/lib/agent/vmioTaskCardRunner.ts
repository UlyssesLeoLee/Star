// SPDX-License-Identifier: MIT OR Apache-2.0
"use client";

import type { WorkItem, WorkItemStatus } from "@/types/ids";
import {
  buildSeatTeardownCalls,
  buildWorkerSeatAllocation,
  planVmioParallelBatches,
  type VmioBatchPlan,
  type VmioDeliveryMode,
  type VmioMcpCall,
  type VmioSwarmAction,
  type VmioWorkerSeat,
} from "./vmioSwarmAdapter";
import {
  executeComputerUseAction,
  probeComputerUseStatus,
  VMIO_DIRECT_DEFAULT_URL,
} from "./computerUse";
import {
  buildWorkItemLangGraph,
  executeStarLangGraph,
} from "@/lib/langgraph/starLangGraphOrchestrator";
import { syncProjectToCanvas } from "@/lib/canvas/syncProjectCanvas";

export interface VmioTaskSeatBinding {
  workItemId: string;
  workItemKey: string;
  title: string;
  seat: VmioWorkerSeat;
  createCall: VmioMcpCall;
  teardownCalls: VmioMcpCall[];
}

export interface VmioConcurrentTaskPlan {
  bindings: VmioTaskSeatBinding[];
  batchPlan: VmioBatchPlan;
}

export interface VmioTaskRunItemResult {
  workItemId: string;
  workItemKey: string;
  seatName: string;
  agent: string;
  vmioSeatCreated: boolean;
  langGraphStatus: "completed" | "awaiting_human" | "failed";
  summary: string;
}

export interface VmioConcurrentRunReport {
  ok: boolean;
  transport: "runtime_bridge" | "vmio_direct" | "plan_only";
  vmioAvailable: boolean;
  vmioEndpoint: string;
  batchCount: number;
  parallelWindowCalls: number;
  serializedFocusCalls: number;
  seatsReleased: number;
  results: VmioTaskRunItemResult[];
}

/**
 * Pure planner: allocates one isolated F:\MMK VMIO virtual mouse+keyboard seat
 * per task card and computes focus-contention-aware `vmio_parallel` batches.
 */
export function planConcurrentTaskCardVmioRun(params: {
  items: readonly WorkItem[];
  tenantId?: string;
  mode?: VmioDeliveryMode;
  targetTitle?: string;
}): VmioConcurrentTaskPlan {
  const tenantId = params.tenantId?.trim() || "local";
  const hasTarget = Boolean(params.targetTitle && params.targetTitle.trim().length > 0);
  const requestedMode: VmioDeliveryMode = params.mode ?? "window";
  // F:\MMK VMIO requires target_hwnd or target_title for window/focus mode; fall back to global when untargeted
  const mode: VmioDeliveryMode =
    !hasTarget && (requestedMode === "window" || requestedMode === "focus")
      ? "global"
      : requestedMode;
  const bindings: VmioTaskSeatBinding[] = params.items.map((item) => {
    const workerId = item.key || item.id;
    const { seat, createCall } = buildWorkerSeatAllocation({
      tenantId,
      workerId,
      mode,
      targetTitle: params.targetTitle,
    });
    return {
      workItemId: item.id,
      workItemKey: item.key || item.id,
      title: item.title,
      seat,
      createCall,
      teardownCalls: buildSeatTeardownCalls(seat),
    };
  });

  const actions: VmioSwarmAction[] = bindings.map((b) => ({
    tenantId: b.seat.tenantId,
    workerId: b.seat.workerId,
    deviceKind: "mouse",
    tool: "vmio_status",
    arguments: {},
  }));

  const batchPlan = planVmioParallelBatches(
    bindings.map((b) => b.seat),
    actions,
  );

  return { bindings, batchPlan };
}

/**
 * Executes multiple STAR Kanban task cards concurrently using isolated F:\MMK VMIO
 * worker seats (`vmio_create_set` -> `vmio_parallel` -> parallel LangGraph runs ->
 * guaranteed `vmio_agent_release` teardown).
 */
export async function executeConcurrentTaskCardsWithVmio(params: {
  items: readonly WorkItem[];
  tenantId?: string;
  mode?: VmioDeliveryMode;
  targetTitle?: string;
  endpointUrl?: string;
  vmioDirectUrl?: string;
  onTaskTransition?: (workItemId: string, toStatus: WorkItemStatus) => void | Promise<void>;
}): Promise<VmioConcurrentRunReport> {
  const items = params.items.slice(0, 8);
  const endpointUrl = params.endpointUrl ?? "http://127.0.0.1:8081";
  const vmioDirectUrl = params.vmioDirectUrl ?? VMIO_DIRECT_DEFAULT_URL;
  const plan = planConcurrentTaskCardVmioRun({
    items,
    tenantId: params.tenantId,
    mode: params.mode ?? "window",
    targetTitle: params.targetTitle,
  });

  if (items.length === 0) {
    return {
      ok: false,
      transport: "plan_only",
      vmioAvailable: false,
      vmioEndpoint: vmioDirectUrl,
      batchCount: 0,
      parallelWindowCalls: 0,
      serializedFocusCalls: 0,
      seatsReleased: 0,
      results: [],
    };
  }

  const status = await probeComputerUseStatus(endpointUrl, vmioDirectUrl);
  const transport: VmioConcurrentRunReport["transport"] = status.available
    ? status.binaryPath?.includes("8765")
      ? "vmio_direct"
      : "runtime_bridge"
    : "plan_only";

  const seatCreatedByTask = new Map<string, boolean>();
  let report: VmioConcurrentRunReport = {
    ok: false,
    transport,
    vmioAvailable: status.available,
    vmioEndpoint: status.binaryPath ?? vmioDirectUrl,
    batchCount: plan.batchPlan.metrics.batchCount,
    parallelWindowCalls: plan.batchPlan.metrics.parallelWindowCalls,
    serializedFocusCalls: plan.batchPlan.metrics.serializedFocusCalls,
    seatsReleased: 0,
    results: [],
  };

  try {
    // 1. Allocate isolated VMIO virtual device seats in parallel when VMIO is reachable
    if (status.available) {
      await Promise.allSettled(
        plan.bindings.map(async (b) => {
          const res = await executeComputerUseAction({
            endpointUrl,
            vmioDirectUrl,
            tool: b.createCall.tool,
            arguments: b.createCall.arguments,
            mode: b.seat.mode,
            targetTitle: b.seat.targetTitle,
            approvedByHuman: true,
            workerId: b.seat.workerId,
            timeoutMs: 10_000,
          });
          seatCreatedByTask.set(b.workItemId, res.ok);
        }),
      );

      // 2. Dispatch planned `vmio_parallel` batches sequentially across waves
      for (const batch of plan.batchPlan.batches) {
        await executeComputerUseAction({
          endpointUrl,
          vmioDirectUrl,
          tool: batch.mcpPayload.tool,
          arguments: batch.mcpPayload.arguments,
          mode: params.mode ?? "window",
          approvedByHuman: true,
          timeoutMs: 15_000,
        });
      }
    }

    // 3. Concurrently transition todo tasks to in_progress & execute LangGraph workflows
    const settled = await Promise.allSettled(
      plan.bindings.map(async (b): Promise<VmioTaskRunItemResult> => {
        const item = items.find((w) => w.id === b.workItemId)!;
        if (item.status === "todo" && params.onTaskTransition) {
          await params.onTaskTransition(item.id, "in_progress");
        }
        const graph = buildWorkItemLangGraph(item, {
          agentId: b.seat.agent,
          botName: b.seat.seatName,
        });
        const graphRes = await executeStarLangGraph({
          graph,
          source: "work_item",
          workItemId: item.id,
          branchName: item.branch_name ?? undefined,
          worktreeId: item.worktree_id ?? undefined,
        });
        return {
          workItemId: b.workItemId,
          workItemKey: b.workItemKey,
          seatName: b.seat.seatName,
          agent: b.seat.agent,
          vmioSeatCreated: seatCreatedByTask.get(b.workItemId) ?? false,
          langGraphStatus:
            graphRes.status === "completed"
              ? "completed"
              : graphRes.status === "interrupted"
                ? "awaiting_human"
                : "failed",
          summary: `Seat ${b.seat.seatName} · ${graphRes.status}`,
        };
      }),
    );

    const results: VmioTaskRunItemResult[] = settled.map((s, idx) => {
      const b = plan.bindings[idx]!;
      if (s.status === "fulfilled") return s.value;
      return {
        workItemId: b.workItemId,
        workItemKey: b.workItemKey,
        seatName: b.seat.seatName,
        agent: b.seat.agent,
        vmioSeatCreated: seatCreatedByTask.get(b.workItemId) ?? false,
        langGraphStatus: "failed",
        summary: s.reason instanceof Error ? s.reason.message : "并发任务执行异常",
      };
    });

    const projectIds = Array.from(new Set(items.map((w) => w.project_id).filter(Boolean)));
    for (const pid of projectIds) {
      syncProjectToCanvas(pid);
    }

    report = {
      ok: results.some((r) => r.langGraphStatus !== "failed"),
      transport,
      vmioAvailable: status.available,
      vmioEndpoint: status.binaryPath ?? vmioDirectUrl,
      batchCount: plan.batchPlan.metrics.batchCount,
      parallelWindowCalls: plan.batchPlan.metrics.parallelWindowCalls,
      serializedFocusCalls: plan.batchPlan.metrics.serializedFocusCalls,
      seatsReleased: 0,
      results,
    };
  } finally {
    // 4. Guaranteed seat teardown so virtual mouse/keyboard sets never leak
    if (status.available) {
      const released = await Promise.allSettled(
        plan.bindings.map((b) =>
          executeComputerUseAction({
            endpointUrl,
            vmioDirectUrl,
            tool: "vmio_agent_release",
            // Omit target so VMIO releases the caller identified by x-vmio-agent across any tenant
            arguments: {},
            mode: b.seat.mode,
            approvedByHuman: true,
            workerId: b.seat.workerId,
            timeoutMs: 8_000,
          }),
        ),
      );
      report.seatsReleased = released.filter(
        (r) => r.status === "fulfilled" && r.value.ok,
      ).length;
    }
  }
  return report;
}
