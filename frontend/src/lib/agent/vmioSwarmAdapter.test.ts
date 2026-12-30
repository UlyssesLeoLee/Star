// SPDX-License-Identifier: MIT OR Apache-2.0
import { describe, expect, it } from "vitest";
import {
  buildSeatTeardownCalls,
  buildWorkerSeatAllocation,
  planVmioParallelBatches,
} from "./vmioSwarmAdapter";

describe("vmioSwarmAdapter", () => {
  it("allocates tenant-namespaced virtual device sets and clean teardown calls", () => {
    const { seat, createCall } = buildWorkerSeatAllocation({
      tenantId: "tenant-alpha",
      workerId: "worker-1",
      mode: "window",
      targetHwnd: 123456,
      monitor: 0,
    });

    expect(seat.seatName).toBe("star-tenant-a-worker-1");
    expect(seat.mouseDevice).toBe("star-tenant-a-worker-1-mouse");
    expect(seat.keyboardDevice).toBe("star-tenant-a-worker-1-keyboard");
    expect(createCall).toEqual({
      tool: "vmio_create_set",
      arguments: {
        name: "star-tenant-a-worker-1",
        mode: "window",
        target_hwnd: 123456,
        monitor: 0,
      },
    });

    const teardown = buildSeatTeardownCalls(seat);
    expect(teardown).toHaveLength(2);
    expect(teardown[0].tool).toBe("vmio_delete_device");
  });

  it("parallelizes window-mode devices and serializes focus-mode contention", () => {
    const w1 = buildWorkerSeatAllocation({
      tenantId: "t1",
      workerId: "win-a",
      mode: "window",
      targetHwnd: 101,
    }).seat;
    const w2 = buildWorkerSeatAllocation({
      tenantId: "t1",
      workerId: "win-b",
      mode: "window",
      targetHwnd: 102,
    }).seat;
    const f1 = buildWorkerSeatAllocation({
      tenantId: "t1",
      workerId: "focus-a",
      mode: "focus",
      targetHwnd: 201,
    }).seat;
    const f2 = buildWorkerSeatAllocation({
      tenantId: "t1",
      workerId: "focus-b",
      mode: "focus",
      targetHwnd: 202,
    }).seat;

    const plan = planVmioParallelBatches(
      [w1, w2, f1, f2],
      [
        {
          tenantId: "t1",
          workerId: "win-a",
          deviceKind: "mouse",
          tool: "vmio_mouse_click",
          arguments: { x: 10, y: 20 },
        },
        {
          tenantId: "t1",
          workerId: "win-b",
          deviceKind: "mouse",
          tool: "mouse_click",
          arguments: { x: 30, y: 40 },
        },
        {
          tenantId: "t1",
          workerId: "focus-a",
          deviceKind: "keyboard",
          tool: "vmio_keyboard_type",
          arguments: { text: "hello" },
        },
        {
          tenantId: "t1",
          workerId: "focus-b",
          deviceKind: "keyboard",
          tool: "vmio_keyboard_type",
          arguments: { text: "world" },
        },
      ],
    );

    // Batch 0: both window-mode clicks + focus-a (1 focus lock)
    // Batch 1: focus-b serialized cleanly to avoid foreground contention
    expect(plan.batches).toHaveLength(2);
    expect(plan.batches[0].calls).toHaveLength(3);
    expect(plan.batches[1].calls).toHaveLength(1);
    expect(plan.batches[1].modeSummary).toBe("serialized_focus");
    expect(plan.metrics.parallelWindowCalls).toBe(2);
    expect(plan.metrics.serializedFocusCalls).toBe(2);
  });

  it("rejects unauthorized tools, cross-tenant actions, and preserves same-device order", () => {
    const w1 = buildWorkerSeatAllocation({
      tenantId: "t1",
      workerId: "worker-1",
      mode: "window",
      targetHwnd: 101,
    }).seat;

    const plan = planVmioParallelBatches(
      [w1],
      [
        {
          tenantId: "t1",
          workerId: "worker-1",
          deviceKind: "mouse",
          tool: "vmio_mouse_move",
          arguments: { x: 5, y: 5 },
        },
        {
          tenantId: "t1",
          workerId: "worker-1",
          deviceKind: "mouse",
          tool: "vmio_mouse_click",
          arguments: { x: 5, y: 5 },
        },
        {
          tenantId: "t2", // cross-tenant
          workerId: "worker-1",
          deviceKind: "mouse",
          tool: "vmio_mouse_click",
          arguments: { x: 0, y: 0 },
        },
        {
          tenantId: "t1",
          workerId: "worker-1",
          deviceKind: "mouse",
          tool: "vmio_exec_shell", // not allowlisted
          arguments: {},
        },
      ],
    );

    expect(plan.batches).toHaveLength(2);
    expect(plan.batches[0].calls[0].tool).toBe("vmio_mouse_move");
    expect(plan.batches[1].calls[0].tool).toBe("vmio_mouse_click");
    expect(plan.rejected).toHaveLength(2);
    expect(plan.rejected[0].reason).toBe("unauthorized_or_missing_seat");
    expect(plan.rejected[1].reason).toBe("tool_not_allowed");
  });
});
