// SPDX-License-Identifier: MIT OR Apache-2.0
import { describe, expect, it } from "vitest";
import type { CanvasConnector, CanvasElement } from "@/types/ids";
import { executeUnifiedCanvasFlow, runUnifiedCanvasFlow } from "./unifiedFlowRunner";

function makeNode(
  id: string,
  kind: CanvasElement["kind"],
  x: number,
  text: string,
  flowKind?: CanvasElement["content"]["flow_kind"],
): CanvasElement {
  return {
    id,
    canvas_id: "c-1",
    kind,
    x,
    y: 100,
    width: 220,
    height: 82,
    rotation: 0,
    z_index: 1,
    content: { text, flow_kind: flowKind },
    locked: false,
    hidden: false,
    created_by: "u-1",
    created_at: "2026-12-26T00:00:00Z",
    updated_at: "2026-12-26T00:00:00Z",
  };
}

function makeEdge(id: string, from: string, to: string): CanvasConnector {
  return {
    id,
    canvas_id: "c-1",
    kind: "dependency",
    from_element_id: from,
    to_element_id: to,
    from_port: "output",
    to_port: "input",
    routing: "curved",
    arrow_start: false,
    arrow_end: true,
    color: "#a855f7",
    width: 2,
  };
}

describe("runUnifiedCanvasFlow", () => {
  it("executes a valid DAG in topological order and marks all nodes passed", () => {
    const nodes = [
      makeNode("n1", "automation_node", 60, "触发器", "trigger"),
      makeNode("n2", "automation_node", 320, "AI 执行", "agent"),
      makeNode("n3", "automation_node", 580, "验证门禁", "verify"),
    ];
    const edges = [makeEdge("e1", "n1", "n2"), makeEdge("e2", "n2", "n3")];

    const res = runUnifiedCanvasFlow(nodes, edges);
    expect(res.ok).toBe(true);
    expect(res.issues).toHaveLength(0);
    expect(res.steps.map((s) => s.elementId)).toEqual(["n1", "n2", "n3"]);
    expect(res.nodeStatus).toEqual({ n1: "passed", n2: "passed", n3: "passed" });
  });

  it("detects cyclic dependencies and blocks infinite execution", () => {
    const nodes = [
      makeNode("n1", "automation_node", 60, "节点A", "agent"),
      makeNode("n2", "automation_node", 320, "节点B", "verify"),
    ];
    const edges = [makeEdge("e1", "n1", "n2"), makeEdge("e2", "n2", "n1")];

    const res = runUnifiedCanvasFlow(nodes, edges);
    expect(res.ok).toBe(false);
    expect(res.issues.some((i) => i.level === "error" && i.message.includes("循环依赖"))).toBe(true);
    expect(res.nodeStatus.n1).toBe("failed");
    expect(res.nodeStatus.n2).toBe("failed");
  });

  it("returns warning when canvas has no executable nodes", () => {
    const res = runUnifiedCanvasFlow([makeNode("s1", "sticky_note", 0, "便签")], []);
    expect(res.ok).toBe(false);
    expect(res.issues[0]?.level).toBe("warning");
  });
});

describe("executeUnifiedCanvasFlow", () => {
  it("evaluates if-else conditions honestly and supports checkpoint resume", async () => {
    const condNode = makeNode("n1", "automation_node", 60, "条件判断", "if-else");
    condNode.content.flow_config = { field: "status", operator: "equals", value: "ok" };
    const verifyNode = makeNode("n2", "automation_node", 320, "验证门禁", "verify");
    const edges = [makeEdge("e1", "n1", "n2")];

    const events: Array<{ id: string; status: string }> = [];
    const full = await executeUnifiedCanvasFlow([condNode, verifyNode], edges, {
      initialPayload: { status: "ok" },
      onNodeStatus: (id, status) => events.push({ id, status }),
    });
    expect(full.ok).toBe(true);
    expect(full.mode).toBe("live");
    expect(full.steps).toHaveLength(2);
    expect(full.steps[0]?.summary).toContain("True 分支");
    expect(events.some((e) => e.id === "n1" && e.status === "running")).toBe(true);
    expect(events.some((e) => e.id === "n2" && e.status === "passed")).toBe(true);

    const falseBranch = await executeUnifiedCanvasFlow([condNode], [], {
      initialPayload: { status: "failed" },
    });
    expect(falseBranch.ok).toBe(true);
    expect(falseBranch.steps[0]?.summary).toContain("False 分支");

    // Resume from checkpoint n2 skips n1
    const resumed = await executeUnifiedCanvasFlow([condNode, verifyNode], edges, {
      startFromElementId: "n2",
    });
    expect(resumed.ok).toBe(true);
    expect(resumed.steps.map((s) => s.elementId)).toEqual(["n2"]);
  });

  it("blocks honestly when live agent execution fails instead of fabricating pass", async () => {
    const agentNode = makeNode("n1", "automation_node", 60, "本地执行", "agent");
    agentNode.content.flow_config = {
      liveExecute: true,
      botId: "claude-code",
      prompt: "run smoke",
    };

    const res = await executeUnifiedCanvasFlow([agentNode], [], {
      liveAgentExecutor: async () => ({
        ok: false,
        reply: "",
        error: "local runtime offline",
      }),
    });
    expect(res.ok).toBe(false);
    expect(res.mode).toBe("live");
    expect(res.nodeStatus.n1).toBe("failed");
    expect(res.steps[0]?.summary).toContain("local runtime offline");
  });
});
