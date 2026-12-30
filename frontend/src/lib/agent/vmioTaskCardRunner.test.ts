import { afterEach, describe, expect, it, vi } from "vitest";
import type { WorkItem } from "@/types/ids";
import {
  executeConcurrentTaskCardsWithVmio,
  planConcurrentTaskCardVmioRun,
} from "./vmioTaskCardRunner";

const MOCK_ITEMS: WorkItem[] = [
  {
    id: "wi-1",
    key: "A2A-1",
    project_id: "proj-a2a",
    title: "并发任务一：Writer 引擎",
    kind: "task",
    status: "todo",
    priority: "p1",
    labels: ["vmio"],
    created_at: "2026-12-29T00:00:00.000Z",
    updated_at: "2026-12-29T00:00:00.000Z",
  },
  {
    id: "wi-2",
    key: "A2A-2",
    project_id: "proj-a2a",
    title: "并发任务二：Calc 表格",
    kind: "task",
    status: "todo",
    priority: "p1",
    labels: ["vmio"],
    created_at: "2026-12-29T00:00:00.000Z",
    updated_at: "2026-12-29T00:00:00.000Z",
  },
];

describe("vmioTaskCardRunner", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("allocates isolated VMIO seats per task card and plans parallel batches", () => {
    const plan = planConcurrentTaskCardVmioRun({
      items: MOCK_ITEMS,
      tenantId: "tenant-1",
      mode: "window",
      targetTitle: "STAR — Vibe Coding",
    });

    expect(plan.bindings).toHaveLength(2);
    expect(plan.bindings[0].seat.seatName).not.toBe(plan.bindings[1].seat.seatName);
    expect(plan.bindings[0].createCall.tool).toBe("vmio_create_set");
    expect(plan.bindings[0].teardownCalls[0].tool).toBe("vmio_agent_release");
    expect(plan.batchPlan.metrics.batchCount).toBe(1);
    expect(plan.batchPlan.metrics.parallelWindowCalls).toBe(2);
  });

  it("connects directly to F:\\MMK VMIO (127.0.0.1:8765) and runs task cards concurrently", async () => {
    const calledMethods: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === "http://127.0.0.1:8765/health") {
        return new Response(
          JSON.stringify({ engine: "rust", ok: true, service: "vmio", version: "1.0.0" }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url === "http://127.0.0.1:8765/call") {
        const body = JSON.parse(String(init?.body ?? "{}")) as { method?: string };
        if (body.method) calledMethods.push(body.method);
        return new Response(
          JSON.stringify({ ok: true, result: { status: "ok" } }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      throw new Error("ECONNREFUSED");
    });

    const transitioned: string[] = [];
    const report = await executeConcurrentTaskCardsWithVmio({
      items: MOCK_ITEMS,
      tenantId: "tenant-1",
      onTaskTransition: (id) => {
        transitioned.push(id);
      },
    });

    expect(report.vmioAvailable).toBe(true);
    expect(report.transport).toBe("vmio_direct");
    expect(report.seatsReleased).toBe(2);
    expect(report.results).toHaveLength(2);
    expect(transitioned).toEqual(["wi-1", "wi-2"]);
    expect(calledMethods).toContain("vmio_create_set");
    expect(calledMethods).toContain("vmio_parallel");
    expect(calledMethods).toContain("vmio_agent_release");
  });
});
