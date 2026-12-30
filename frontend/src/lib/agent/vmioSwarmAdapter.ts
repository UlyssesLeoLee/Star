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
//   - Names every worker (`star/<tenant>/<worker>`), so VMIO itself keeps
//     workers apart: claims, device ownership, conflict reports, cleanup.
//   - Builds `vmio_sequence` calls that claim, act and assert as one unit.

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
  "vmio_claim",
  "vmio_release",
  "vmio_assert",
  "vmio_sequence",
  "vmio_agents",
  "vmio_agent_release",
  "vmio_events",
]);

/** Tools about the desktop as a whole; VMIO rejects a `device` for them. */
const DEVICELESS_VMIO_TOOLS = new Set<string>([
  "vmio_list_devices",
  "vmio_list_windows",
  "vmio_list_monitors",
  "vmio_status",
  "vmio_activate_window",
  "vmio_claim",
  "vmio_release",
  "vmio_sequence",
  "vmio_agents",
  "vmio_agent_release",
  "vmio_events",
  "vmio_create_device",
  "vmio_create_set",
]);

/** Looking is about a window: the seat's own unless the call names another. */
function takesSeatDevice(tool: string, args: Record<string, unknown>): boolean {
  if (DEVICELESS_VMIO_TOOLS.has(tool) || "device" in args) return false;
  const looks = tool === "vmio_ui_tree" || tool === "vmio_screenshot" || tool === "vmio_assert";
  return !(looks && ("target_hwnd" in args || "target_title" in args || "monitor" in args));
}

/** What a worker reserves: a window, part of it, an element, the foreground, or any agreed name. */
export type VmioResource =
  | { target_hwnd: number; rect?: VmioRect }
  | { target_title: string; rect?: VmioRect }
  | { device: string; rect?: VmioRect }
  | { ref: string }
  | { foreground: true }
  | { name: string };

export interface VmioRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** One check of `vmio_assert`; `not` inverts it. */
export interface VmioCheck {
  that:
    | "window_open"
    | "window_closed"
    | "title"
    | "foreground"
    | "element"
    | "text"
    | "unchanged"
    | "claimed"
    | "device_idle";
  not?: boolean;
  [condition: string]: unknown;
}

export interface VmioMcpCall {
  tool: string;
  arguments: Record<string, unknown>;
}

export interface VmioWorkerSeat {
  seatName: string;
  /** Who the worker is to VMIO. */
  agent: string;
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

export interface VmioBatchCall {
  tool: string;
  agent: string;
  device?: string;
  arguments: Record<string, unknown>;
}

export interface VmioParallelBatch {
  batchIndex: number;
  modeSummary: "parallel_window" | "serialized_focus" | "mixed";
  calls: VmioBatchCall[];
  mcpPayload: {
    tool: "vmio_parallel";
    arguments: {
      calls: VmioBatchCall[];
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

/** One part of an agent name; mirrors `star_vmio::name_part`. */
function agentNamePart(raw: string): string {
  const clean = Array.from(raw.replace(/[\u0000-\u001f\u007f-\u009f/]/g, "-")).slice(0, 80).join("").trim();
  return clean || "unnamed";
}

/** `star/<tenant>/<worker>`; unlike seat names never shortened, so never shared. */
export function vmioAgentName(tenantId: string, workerId: string): string {
  return `star/${agentNamePart(tenantId)}/${agentNamePart(workerId)}`;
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

  const agent = vmioAgentName(params.tenantId, params.workerId);
  const args: Record<string, unknown> = {
    name: seatName,
    mode,
    agent,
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
    agent,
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
 * Ends a finished, failed or cancelled worker: whatever it is still doing
 * stops, its claims are freed and its virtual mouse and keyboard deleted.
 */
export function buildSeatTeardownCalls(seat: VmioWorkerSeat): VmioMcpCall[] {
  return [{ tool: "vmio_agent_release", arguments: { target: seat.agent } }];
}

/**
 * Steps nobody may interrupt: claims `claim`, runs `steps` until one fails,
 * proves the result with `checks`, then frees the claim. With the same
 * `idempotencyKey` a retry returns the first result instead of acting again.
 */
export function buildWorkerSequence(params: {
  seat: VmioWorkerSeat;
  claim: readonly VmioResource[];
  steps: readonly VmioMcpCall[];
  checks: readonly VmioCheck[];
  purpose?: string;
  waitMs?: number;
  checkTimeoutMs?: number;
  idempotencyKey?: string;
}): VmioMcpCall {
  if (params.checks.length === 0) {
    throw new Error("a desktop sequence needs at least one check that proves its result");
  }
  const forbidden = params.steps.find(
    (s) => !ALLOWED_VMIO_TOOLS.has(s.tool) || s.tool === "vmio_sequence" || s.tool === "vmio_parallel",
  );
  if (forbidden) {
    throw new Error(`tool not allowed in a desktop sequence: ${forbidden.tool}`);
  }
  return {
    tool: "vmio_sequence",
    arguments: {
      agent: params.seat.agent,
      ...(params.claim.length > 0 ? { claim: [...params.claim] } : {}),
      wait_ms: params.waitMs ?? 30_000,
      purpose: params.purpose ?? `worker ${params.seat.workerId}`,
      ...(params.idempotencyKey ? { idempotency_key: params.idempotencyKey } : {}),
      steps: [
        ...params.steps,
        {
          tool: "vmio_assert",
          arguments: { checks: [...params.checks], timeout_ms: params.checkTimeoutMs ?? 5_000 },
        },
      ],
    },
  };
}

/**
 * Plans focus-contention-aware `vmio_parallel` batches across swarm worker seats.
 *
 * Guarantees:
 * - Only allowlisted VMIO tools are emitted.
 * - Cross-tenant or unassigned worker actions are rejected explicitly.
 * - A worker's actions keep their order across separate batches: typing never
 *   starts before the click that chose the field.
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
      normalizedTool === "vmio_status" ||
      normalizedTool === "vmio_assert" ||
      normalizedTool === "vmio_agents" ||
      normalizedTool === "vmio_events";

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
    const usedSeats = new Set<VmioWorkerSeat>();
    let focusLockTaken = false;
    let hasWindow = false;
    let hasFocus = false;

    const batchCalls: VmioParallelBatch["calls"] = [];
    const nextRemaining: QueuedAction[] = [];

    for (const item of remaining) {
      if (usedSeats.has(item.seat)) {
        nextRemaining.push(item);
        continue;
      }
      usedSeats.add(item.seat);
      if (item.needsFocusLock && focusLockTaken) {
        nextRemaining.push(item);
        continue;
      }

      if (item.needsFocusLock) {
        focusLockTaken = true;
        hasFocus = true;
      } else {
        hasWindow = true;
      }

      batchCalls.push({
        tool: item.tool,
        agent: item.seat.agent,
        ...(takesSeatDevice(item.tool, item.arguments) ? { device: item.device } : {}),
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
