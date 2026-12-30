import { beforeEach, describe, expect, it } from "vitest";
import { useDeliveryStore } from "./deliveryStore";
import type { WorkItem } from "@/types/ids";

describe("deliveryStore", () => {
  beforeEach(() => {
    useDeliveryStore.setState({ records: [], selectedDeliveryId: null });
  });

  it("records completed work items and supports compile + deploy lifecycle", () => {
    const item: WorkItem = {
      id: "wi-a2a-4",
      key: "A2A-4",
      project_id: "proj-a2a",
      title: "Writer 富文本与 Markdown 引擎开发",
      kind: "task",
      status: "done",
      priority: "P1",
      labels: ["office", "writer"],
      created_at: "2026-12-28T00:00:00.000Z",
      updated_at: "2026-12-28T00:00:00.000Z",
    };

    const synced = useDeliveryStore.getState().syncDoneWorkItems([item], "proj-a2a");
    expect(synced).toBe(1);

    const record = useDeliveryStore.getState().records[0];
    expect(record.workItemKey).toBe("A2A-4");
    expect(record.compileStatus).toBe("pending");
    expect(record.deployStatus).toBe("not_deployed");

    const recompiled = useDeliveryStore.getState().runCompileCheck(record.id, {
      passed: true,
      durationMs: 2450,
      summary: "tsc 0 errors",
    });
    expect(recompiled?.compileStatus).toBe("success");
    expect(recompiled?.compileDurationMs).toBe(2450);

    const deployed = useDeliveryStore
      .getState()
      .runDeployRelease(record.id, "production", "https://star-ca.vercel.app/office", true);
    expect(deployed?.deployEnvironment).toBe("production");
    expect(deployed?.deployStatus).toBe("live");
    expect(deployed?.deployUrl).toBe("https://star-ca.vercel.app/office");
    expect(deployed?.packageArtifact).toBeUndefined();

    const packaged = useDeliveryStore.getState().buildReleasePackage(record.id);
    expect(packaged?.packageArtifact?.fileName).toBe("a2a-4-deliverable.json");
    expect(packaged?.compileLogs.some((l) => l.includes("[package]"))).toBe(true);
  });
});
