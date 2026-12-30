// SPDX-License-Identifier: MIT OR Apache-2.0
import { describe, expect, it } from "vitest";
import {
  buildSeatTeardownCalls,
  buildWorkerSeatAllocation,
  buildWorkerSequence,
  planVmioParallelBatches,
  vmioAgentName,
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
        agent: "star/tenant-alpha/worker-1",
        target_hwnd: 123456,
        monitor: 0,
      },
    });

    expect(buildSeatTeardownCalls(seat)).toEqual([
      { tool: "vmio_agent_release", arguments: { target: "star/tenant-alpha/worker-1" } },
    ]);
  });

  it("never gives two workers one identity, however similar their names", () => {
    const names = [
      ["tenant-alpha", "w"],
      ["tenant-albert", "w"],
      ["tenant-alpha", "W"],
      ["tenant-alpha", "a-very-long-worker-name-number-1"],
      ["tenant-alpha", "a-very-long-worker-name-number-2"],
    ].map(([t, w]) => vmioAgentName(t, w));
    expect(new Set(names).size).toBe(names.length);
    expect(vmioAgentName("t1", "../t2/x")).toBe("star/t1/..-t2-x");
  });

  it("builds a sequence that claims, acts and proves its result", () => {
    const { seat } = buildWorkerSeatAllocation({ tenantId: "t1", workerId: "w1", targetHwnd: 5 });
    const call = buildWorkerSequence({
      seat,
      claim: [{ ref: "e1" }],
      steps: [{ tool: "vmio_ui_action", arguments: { ref: "e1", action: "set_text", text: "a" } }],
      checks: [{ that: "element", ref: "e1", value: "a" }],
      idempotencyKey: "task-1",
    });
    expect(call.tool).toBe("vmio_sequence");
    expect(call.arguments).toMatchObject({ agent: "star/t1/w1", claim: [{ ref: "e1" }], idempotency_key: "task-1" });
    const steps = call.arguments.steps as Array<{ tool: string }>;
    expect(steps.map((s) => s.tool)).toEqual(["vmio_ui_action", "vmio_assert"]);
    expect(() => buildWorkerSequence({ seat, claim: [], steps: [], checks: [] })).toThrow(/check/);
    expect(() =>
      buildWorkerSequence({ seat, claim: [], steps: [{ tool: "exec_shell", arguments: {} }], checks: [{ that: "claimed" }] }),
    ).toThrow(/not allowed/);
  });

  it("keeps a worker's click before its typing, and names no device where VMIO takes none", () => {
    const { seat } = buildWorkerSeatAllocation({ tenantId: "t1", workerId: "w1", mode: "focus", targetHwnd: 5 });
    const other = buildWorkerSeatAllocation({ tenantId: "t1", workerId: "w2", mode: "focus", targetHwnd: 6 }).seat;
    const act = (workerId: string, deviceKind: "mouse" | "keyboard", tool: string) => ({
      tenantId: "t1",
      workerId,
      deviceKind,
      tool,
      arguments: {},
    });
    const plan = planVmioParallelBatches(
      [seat, other],
      [
        act("w1", "mouse", "vmio_mouse_click"),
        act("w2", "mouse", "vmio_mouse_click"),
        act("w2", "keyboard", "vmio_list_windows"),
        act("w1", "keyboard", "vmio_keyboard_type"),
      ],
    );
    const order = (agent: string) =>
      plan.batches.flatMap((b) => b.calls.filter((c) => c.agent === agent).map((c) => `${b.batchIndex}:${c.tool}`));
    for (const [agent, tools] of [
      [seat.agent, ["vmio_mouse_click", "vmio_keyboard_type"]],
      [other.agent, ["vmio_mouse_click", "vmio_list_windows"]],
    ] as const) {
      const steps = order(agent);
      expect(steps.map((s) => s.slice(2))).toEqual(tools);
      expect(Number(steps[0][0])).toBeLessThan(Number(steps[1][0]));
    }
    const listing = plan.batches.flatMap((b) => b.calls).find((c) => c.tool === "vmio_list_windows")!;
    expect("device" in listing).toBe(false);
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
