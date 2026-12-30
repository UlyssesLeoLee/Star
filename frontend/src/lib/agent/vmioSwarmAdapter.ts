// SPDX-License-Identifier: MIT OR Apache-2.0
// =====================================================================
// vmioSwarmAdapter.ts — STAR Harness Integration for F:\MMK (VMIO MCP)
// =====================================================================
//
// Bridges STAR's Swarm Parallel Wave Planner (`swarmGovernance.ts`) with
// the registered `vmio` MCP server (`F:\MMK\vmio-rs\vmio.exe mcp`):
//   - Allocates one isolated virtual mouse + keyboard set per swarm worker
//     (`vmio_create_set`), namespaced by tenant & workerId.
//   - Builds focus-contention-aware `vmio_parallel` batches:
//       * `window` mode calls on distinct devices execute in true parallel.
//       * `focus` / `global` mode calls share the OS foreground focus and
//         are serialized across batches to prevent focus-stealing / dropped keys.
//       * Calls targeting the same device are ordered sequentially.
//   - Enforces MCP tool allowlisting and tenant/worker ownership checks.

export type VmioDeliveryMode = "window" | "focus" | "global";

export const ALLOWED_VMIO_TOOLS = new Set<string>([
  "vmio_create_device",
  "vmio_create_set",
  "vmio_delete_device",
  "vmio_bind_window",
  "vmio_activate_window",
  "vmio_mouse_move",
  "vmio_mouse_click",
  "vmio_mouse_down",
  "vmio_mouse_up",
  "vmio_mouse_drag",
  "vmio_mouse_scroll",
  "vmio_key_press",
  "vmio_key_down",
  "vmio_key_up",
  "vmio_keyboard_type",
  "vmio_ui_tree",
  "vmio_ui_action",
  "vmio_screenshot",
  "vmio_list_devices",
  "vmio_list_windows",
  "vmio_list_monitors",
  "vmio_status",
  "vmio_parallel",
]);

export interface VmioMcpCall {
  tool: string;
  arguments: Record<string, unknown>;
}

export interface VmioWorkerSeat {
  seatName: string;
  tenantId: string;
  workerId: string;
  mode: VmioDeliveryMode;
  targetHwnd?: number;
  targetTitle?: string;
  monitor?: number;
  mouseDevice: string;
  keyboardDevice: string;
}

export interface VmioSwarmAction {
  tenantId: string;
  workerId: string;
  deviceKind: "mouse" | "keyboard";
  tool: string;
  arguments: Record<string, unknown>;
}

export interface VmioParallelBatch {
  batchIndex: number;
  modeSummary: "parallel_window" | "serialized_focus" | "mixed";
  calls: Array<{
    tool: string;
    device: string;
    arguments: Record<string, unknown>;
  }>;
  mcpPayload: {
    tool: "vmio_parallel";
    arguments: {
      calls: Array<{
        tool: string;
        device: string;
        arguments: Record<string, unknown>;
      }>;
    };
  };
}

export interface VmioBatchPlan {
  batches: VmioParallelBatch[];
  rejected: Array<{
    workerId: string;
    tool: string;
    reason: string;
  }>;
  metrics: {
    totalActions: number;
    batchCount: number;
    parallelWindowCalls: number;
    serializedFocusCalls: number;
    rejectedCount: number;
  };
}

function sanitizeIdentifier(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 24);
}

function stripControlChars(raw: string): string {
  return raw.replace(/[\u0000-\u001f\u007f]/g, "").trim();
}

/**
 * Computes a deterministic, tenant-namespaced virtual device seat for a swarm worker
 * and returns the `vmio_create_set` MCP call descriptor.
 */
export function buildWorkerSeatAllocation(params: {
  tenantId: string;
  workerId: string;
  mode?: VmioDeliveryMode;
  targetHwnd?: number;
  targetTitle?: string;
  monitor?: number;
}): { seat: VmioWorkerSeat; createCall: VmioMcpCall } {
  const safeTenant = sanitizeIdentifier(params.tenantId) || "tenant";
  const safeWorker = sanitizeIdentifier(params.workerId) || "worker";
  const tenantTag = safeTenant.slice(0, 8);
  const seatName = `star-${tenantTag}-${safeWorker}`;
  const mode: VmioDeliveryMode = params.mode ?? "window";

  const args: Record<string, unknown> = {
    name: seatName,
    mode,
  };
  if (typeof params.targetHwnd === "number" && Number.isInteger(params.targetHwnd) && params.targetHwnd > 0) {
    args.target_hwnd = params.targetHwnd;
  } else if (typeof params.targetTitle === "string") {
    const cleanTitle = stripControlChars(params.targetTitle);
    if (cleanTitle.length > 0) {
      args.target_title = cleanTitle;
    }
  }
  if (typeof params.monitor === "number" && Number.isInteger(params.monitor) && params.monitor >= 0) {
    args.monitor = params.monitor;
  }

  const seat: VmioWorkerSeat = {
    seatName,
    tenantId: params.tenantId,
    workerId: params.workerId,
    mode,
    targetHwnd: typeof args.target_hwnd === "number" ? args.target_hwnd : undefined,
    targetTitle: typeof args.target_title === "string" ? args.target_title : undefined,
    monitor: typeof args.monitor === "number" ? args.monitor : undefined,
    mouseDevice: `${seatName}-mouse`,
    keyboardDevice: `${seatName}-keyboard`,
  };

  return {
    seat,
    createCall: {
      tool: "vmio_create_set",
      arguments: args,
    },
  };
}

/**
 * Generates `vmio_delete_device` teardown calls for a worker's virtual mouse
 * and keyboard so finished/failed swarm waves never leak OS threads.
 */
export function buildSeatTeardownCalls(seat: VmioWorkerSeat): VmioMcpCall[] {
  return [
    { tool: "vmio_delete_device", arguments: { device: seat.mouseDevice } },
    { tool: "vmio_delete_device", arguments: { device: seat.keyboardDevice } },
  ];
}

/**
 * Plans focus-contention-aware `vmio_parallel` batches across swarm worker seats.
 *
 * Guarantees:
 * - Only allowlisted VMIO tools are emitted.
 * - Cross-tenant or unassigned worker actions are rejected explicitly.
 * - Same-device actions preserve ordering across separate batches.
 * - `focus` / `global` actions never collide on the single OS foreground focus
 *   within the same batch; `window` mode actions run fully in parallel.
 */
export function planVmioParallelBatches(
  seats: readonly VmioWorkerSeat[],
  actions: readonly VmioSwarmAction[],
): VmioBatchPlan {
  const seatByWorker = new Map<string, VmioWorkerSeat>();
  for (const seat of seats) {
    seatByWorker.set(`${seat.tenantId}::${seat.workerId}`, seat);
  }

  const rejected: VmioBatchPlan["rejected"] = [];
  interface QueuedAction {
    seat: VmioWorkerSeat;
    device: string;
    tool: string;
    arguments: Record<string, unknown>;
    needsFocusLock: boolean;
  }

  const queue: QueuedAction[] = [];
  let parallelWindowCalls = 0;
  let serializedFocusCalls = 0;

  for (const action of actions) {
    const normalizedTool = action.tool.startsWith("vmio_")
      ? action.tool
      : `vmio_${action.tool}`;
    if (!ALLOWED_VMIO_TOOLS.has(normalizedTool) || normalizedTool === "vmio_parallel") {
      rejected.push({
        workerId: action.workerId,
        tool: action.tool,
        reason: "tool_not_allowed",
      });
      continue;
    }

    const seat = seatByWorker.get(`${action.tenantId}::${action.workerId}`);
    if (!seat) {
      rejected.push({
        workerId: action.workerId,
        tool: normalizedTool,
        reason: "unauthorized_or_missing_seat",
      });
      continue;
    }

    const device =
      action.deviceKind === "keyboard" ? seat.keyboardDevice : seat.mouseDevice;
    const isReadOnlyUi =
      normalizedTool === "vmio_ui_tree" ||
      normalizedTool === "vmio_screenshot" ||
      normalizedTool === "vmio_list_windows" ||
      normalizedTool === "vmio_list_devices" ||
      normalizedTool === "vmio_list_monitors" ||
      normalizedTool === "vmio_status";

    const needsFocusLock =
      !isReadOnlyUi && (seat.mode === "focus" || seat.mode === "global");
    if (needsFocusLock) {
      serializedFocusCalls += 1;
    } else {
      parallelWindowCalls += 1;
    }

    queue.push({
      seat,
      device,
      tool: normalizedTool,
      arguments: { ...action.arguments },
      needsFocusLock,
    });
  }

  const batches: VmioParallelBatch[] = [];
  let remaining = queue;

  while (remaining.length > 0) {
    const usedDevices = new Set<string>();
    let focusLockTaken = false;
    let hasWindow = false;
    let hasFocus = false;

    const batchCalls: VmioParallelBatch["calls"] = [];
    const nextRemaining: QueuedAction[] = [];

    for (const item of remaining) {
      if (usedDevices.has(item.device)) {
        nextRemaining.push(item);
        continue;
      }
      if (item.needsFocusLock && focusLockTaken) {
        nextRemaining.push(item);
        continue;
      }

      usedDevices.add(item.device);
      if (item.needsFocusLock) {
        focusLockTaken = true;
        hasFocus = true;
      } else {
        hasWindow = true;
      }

      batchCalls.push({
        tool: item.tool,
        device: item.device,
        arguments: item.arguments,
      });
    }

    const modeSummary: VmioParallelBatch["modeSummary"] =
      hasWindow && hasFocus
        ? "mixed"
        : hasFocus
          ? "serialized_focus"
          : "parallel_window";

    batches.push({
      batchIndex: batches.length,
      modeSummary,
      calls: batchCalls,
      mcpPayload: {
        tool: "vmio_parallel",
        arguments: { calls: batchCalls },
      },
    });

    remaining = nextRemaining;
  }

  return {
    batches,
    rejected,
    metrics: {
      totalActions: actions.length,
      batchCount: batches.length,
      parallelWindowCalls,
      serializedFocusCalls,
      rejectedCount: rejected.length,
    },
  };
}
