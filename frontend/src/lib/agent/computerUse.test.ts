// SPDX-License-Identifier: MIT OR Apache-2.0
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  executeComputerUseAction,
  switchComputerUse,
  evaluateComputerUseAction,
  previewComputerUseSeat,
  useComputerUseStore,
  type ComputerUsePolicy,
} from "./computerUse";

const basePolicy: ComputerUsePolicy = {
  enabled: true,
  mode: "window",
  targetTitle: "VS Code",
  requireApprovalForActions: true,
  maxActionsPerRun: 5,
};

describe("computerUse safety gate", () => {
  it("denies all actions when disabled", () => {
    const res = evaluateComputerUseAction(
      { ...basePolicy, enabled: false },
      { tool: "vmio_screenshot" },
    );
    expect(res).toEqual({ status: "deny", reason: "computer_use_disabled" });
  });

  it("denies non-allowlisted tools", () => {
    const res = evaluateComputerUseAction(basePolicy, { tool: "exec_shell" });
    expect(res).toEqual({ status: "deny", reason: "tool_not_allowed" });
  });

  it("allows read-only screenshot and ui_tree without approval", () => {
    expect(evaluateComputerUseAction(basePolicy, { tool: "vmio_screenshot" })).toEqual({
      status: "allow",
      readOnly: true,
    });
    expect(evaluateComputerUseAction(basePolicy, { tool: "ui_tree" })).toEqual({
      status: "allow",
      readOnly: true,
    });
  });

  it("requires approval for mutating input actions by default and in non-window modes", () => {
    expect(
      evaluateComputerUseAction(basePolicy, { tool: "vmio_mouse_click" }),
    ).toEqual({
      status: "needs_approval",
      reason: "mutating_action_requires_approval",
    });

    expect(
      evaluateComputerUseAction(
        { ...basePolicy, mode: "global", requireApprovalForActions: false },
        { tool: "vmio_keyboard_type" },
      ),
    ).toEqual({
      status: "needs_approval",
      reason: "non_window_mode_requires_approval",
    });

    expect(
      evaluateComputerUseAction(basePolicy, {
        tool: "vmio_mouse_click",
        approvedByHuman: true,
      }),
    ).toEqual({ status: "allow", readOnly: false });
  });

  it("enforces maxActionsPerRun budget", () => {
    expect(
      evaluateComputerUseAction(basePolicy, {
        tool: "vmio_mouse_click",
        actionsExecutedSoFar: 5,
        approvedByHuman: true,
      }),
    ).toEqual({ status: "deny", reason: "action_budget_exceeded" });
  });

  it("builds deterministic seat allocation preview", () => {
    const { seat, createCall } = previewComputerUseSeat(basePolicy, "worker-a");
    expect(seat.mode).toBe("window");
    expect(seat.mouseDevice).toBe(`${seat.seatName}-mouse`);
    expect(createCall.tool).toBe("vmio_create_set");
    expect(createCall.arguments.target_title).toBe("VS Code");
  });

  describe("against the local runtime", () => {
    afterEach(() => vi.unstubAllGlobals());
    const answer = (status: number, body: unknown) => {
      const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify(body), { status }));
      vi.stubGlobal("fetch", fetchMock);
      return fetchMock;
    };

    it("sends the worker and returns what the tool returned", async () => {
      const f = answer(200, { ok: true, result: { output: { elements: [1] } } });
      const r = await executeComputerUseAction({
        tool: "vmio_ui_tree", mode: "window", workerId: "w1", arguments: { agent: "star/t/w1", filter: "ok" },
      });
      expect(r).toEqual({ ok: true, data: { elements: [1] } });
      expect(JSON.parse(String(f.mock.calls[0][1]?.body))).toMatchObject({ worker_id: "w1", arguments: { filter: "ok" } });
      expect(String(f.mock.calls[0][1]?.body)).not.toContain("star/t/w1");
    });

    it("tells a conflict from a failure", async () => {
      answer(409, { error: { message: "held by star/t/w2", source_kind: "claimed", retriable: true } });
      const r = await executeComputerUseAction({ tool: "vmio_mouse_click", mode: "window" });
      expect(r).toEqual({ ok: false, error: "held by star/t/w2", code: "claimed", retriable: true });
    });

    it("never claims to have stopped the desktop when it could not", async () => {
      const f = answer(200, { ended: { released: ["star/t/w1"] } });
      expect(await switchComputerUse("stop")).toEqual({ ok: true, ended: ["star/t/w1"] });
      expect(f.mock.calls[0][0]).toBe("http://127.0.0.1:8081/api/v1/runtime/computer-use/stop");
      answer(503, { error: { message: "service unreachable" } });
      expect(await switchComputerUse("stop")).toEqual({ ok: false, ended: [], error: "service unreachable" });
    });
  });

  it("emergencyStop disables policy immediately and records a kill-switch audit event", () => {
    useComputerUseStore.setState({
      policy: { ...basePolicy, enabled: true },
      history: [],
    });
    useComputerUseStore.getState().emergencyStop("unit test kill switch");
    const state = useComputerUseStore.getState();
    expect(state.policy.enabled).toBe(false);
    expect(state.history[0]?.tool).toBe("vmio_kill_switch");
    expect(state.history[0]?.outcome).toBe("denied");
    expect(state.history[0]?.detail).toContain("unit test kill switch");
  });
});
