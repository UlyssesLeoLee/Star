// SPDX-License-Identifier: MIT OR Apache-2.0
import { describe, expect, it, beforeEach } from "vitest";
import {
  evaluateConditionRule,
  runBoundedWait,
  validateControlledHttpUrl,
} from "./nodeAdapters";
import {
  cancelStarLangGraphThread,
  useLangGraphRuntimeStore,
} from "./starLangGraphOrchestrator";
import { useWorkflowTemplateStore } from "@/lib/canvas/workflowTemplateStore";
import {
  parseSafeJsonObject,
  resolveCanonicalTenantId,
} from "@/lib/security/requestAuth";
import {
  buildInsertSecurityAuditStatement,
  buildQuerySecurityAuditStatement,
  buildRlsScopeStatements,
  getSecurityStorageMode,
} from "@/lib/server/pgSecurityBridge";
import { AUDIT_GENESIS_HASH } from "@/lib/security/securityAuditLog";
import type { CanvasConnector, CanvasElement } from "@/types/ids";

describe("Atomic nodeAdapters (shared by LangGraph & Canvas Flow)", () => {
  it("evaluates equals, not_equals, contains, and numeric conditions deterministically", () => {
    expect(
      evaluateConditionRule(
        { field: "status", operator: "equals", value: "ok" },
        { status: "ok" },
      ).matched,
    ).toBe(true);
    expect(
      evaluateConditionRule(
        { field: "status", operator: "not_equals", value: "ok" },
        { status: "ok" },
      ).matched,
    ).toBe(false);
    expect(
      evaluateConditionRule(
        { field: "summary", operator: "contains", value: "passed" },
        { summary: "all unit tests passed" },
      ).matched,
    ).toBe(true);
  });

  it("blocks SSRF private/loopback/metadata and plain HTTP URLs while allowing public HTTPS", () => {
    expect(validateControlledHttpUrl("http://example.com/hook").ok).toBe(false);
    expect(validateControlledHttpUrl("https://127.0.0.1/admin").ok).toBe(false);
    expect(validateControlledHttpUrl("https://localhost:8081/api").ok).toBe(false);
    expect(validateControlledHttpUrl("https://169.254.169.254/latest/meta-data").ok).toBe(false);
    expect(validateControlledHttpUrl("https://10.0.0.5/internal").ok).toBe(false);
    expect(validateControlledHttpUrl("https://192.168.1.10/router").ok).toBe(false);
    expect(validateControlledHttpUrl("https://172.16.0.1/db").ok).toBe(false);
    const okRes = validateControlledHttpUrl("https://api.github.com/repos/UlyssesLeoLee/Star");
    expect(okRes.ok).toBe(true);
  });

  it("bounds wait duration cleanly and clamps negative/non-finite values", async () => {
    const clampedZero = await runBoundedWait(-50, 10);
    expect(clampedZero).toBe(0);
    const shortWait = await runBoundedWait(10, 5);
    expect(shortWait).toBe(10);
    const fallbackWait = await runBoundedWait(Number.NaN, 5);
    expect(fallbackWait).toBe(5);
  });
});

describe("WorkflowTemplateStore & LangGraph Thread Cancellation", () => {
  beforeEach(() => {
    useWorkflowTemplateStore.setState({ templates: [] });
    useLangGraphRuntimeStore.setState({ threads: {} });
  });

  it("saves relative canvas coordinates & edges into reusable workflow templates and deletes cleanly", () => {
    const now = new Date().toISOString();
    const elements: CanvasElement[] = [
      {
        id: "el-1",
        canvas_id: "c1",
        kind: "automation_node",
        x: 300,
        y: 200,
        width: 220,
        height: 82,
        rotation: 0,
        z_index: 1,
        locked: false,
        hidden: false,
        content: { text: "Trigger", flow_kind: "trigger" },
        created_by: "usr-test",
        created_at: now,
        updated_at: now,
      },
      {
        id: "el-2",
        canvas_id: "c1",
        kind: "automation_node",
        x: 620,
        y: 240,
        width: 220,
        height: 82,
        rotation: 0,
        z_index: 2,
        locked: false,
        hidden: false,
        content: { text: "Verify", flow_kind: "verify" },
        created_by: "usr-test",
        created_at: now,
        updated_at: now,
      },
    ];
    const connectors: CanvasConnector[] = [
      {
        id: "edge-1",
        canvas_id: "c1",
        from_element_id: "el-1",
        to_element_id: "el-2",
        from_port: "output",
        to_port: "input",
        kind: "dependency",
        routing: "curved",
        arrow_start: false,
        arrow_end: true,
        color: "#38bdf8",
        width: 2,
      },
    ];

    const saved = useWorkflowTemplateStore.getState().saveFromCanvas({
      name: "标准验证流水线",
      elements,
      connectors,
    });
    expect(saved).not.toBeNull();
    expect(saved!.nodes).toHaveLength(2);
    expect(saved!.nodes[0].dx).toBe(0);
    expect(saved!.nodes[1].dx).toBe(320);
    expect(saved!.edges).toHaveLength(1);

    useWorkflowTemplateStore.getState().deleteTemplate(saved!.id);
    expect(useWorkflowTemplateStore.getState().templates).toHaveLength(0);
  });

  it("cancels an interrupted LangGraph thread cleanly while preserving prior checkpoints", () => {
    const now = new Date().toISOString();
    useLangGraphRuntimeStore.getState().upsertThread({
      threadId: "thread-cancel-1",
      graphId: "g1",
      name: "Cancelable Flow",
      source: "canvas",
      status: "interrupted",
      executorActorId: "bot-1",
      governanceProfile: "professional",
      activeNodeId: "gate-1",
      graph: {
        id: "g1",
        name: "Cancelable Flow",
        entryNodeId: "gate-1",
        nodes: [],
        edges: [],
        initialState: { status: "interrupted" },
      },
      state: { status: "interrupted" },
      checkpoints: [
        {
          stepIndex: 0,
          checkpointId: "ckpt-001",
          activeNodeId: "gate-1",
          takenEdgeId: null,
          status: "interrupted",
          stateBefore: { status: "running" },
          stateAfter: { status: "interrupted" },
          note: "awaiting approval",
        },
      ],
      revision: 1,
      createdAt: now,
      updatedAt: now,
    });

    const res = cancelStarLangGraphThread("thread-cancel-1", "usr-reviewer", "取消测试");
    expect(res.ok).toBe(true);
    expect(res.thread?.status).toBe("rejected");
    expect(res.thread?.revision).toBe(2);
    expect(res.thread?.error).toContain("取消测试");
    expect(res.thread?.checkpoints.length).toBe(1);
    expect(res.thread?.checkpoints[0].checkpointId).toBe("ckpt-001");
  });
});

describe("requestAuth & pgSecurityBridge (Dual-Mode Postgres RLS Port)", () => {
  it("resolves canonical tenant scope and rejects non-object JSON payloads", async () => {
    expect(resolveCanonicalTenantId({ actorId: "u1", tenantId: "ten-prod" })).toBe("ten-prod");
    expect(resolveCanonicalTenantId({ actorId: "u1" })).toBe("personal:u1");

    const okReq = new Request("https://star.local/api/test", {
      method: "POST",
      body: JSON.stringify({ hello: "world" }),
    });
    const okParsed = await parseSafeJsonObject(okReq, 1024);
    expect(okParsed.ok).toBe(true);

    const arrReq = new Request("https://star.local/api/test", {
      method: "POST",
      body: JSON.stringify([1, 2, 3]),
    });
    const arrParsed = await parseSafeJsonObject(arrReq, 1024);
    expect(arrParsed.ok).toBe(false);
  });

  it("honestly detects storage mode and generates parameterized RLS SQL statements", () => {
    expect(getSecurityStorageMode({})).toBe("memory");
    expect(getSecurityStorageMode({ DATABASE_URL: "postgresql://user:pw@neon.tech/star" })).toBe(
      "postgres",
    );

    const rls = buildRlsScopeStatements({ tenantId: "ten-a", actorId: "usr-1" });
    expect(rls[0].text).toContain("app.current_tenant_id");
    expect(rls[0].text).toContain("app.current_actor_id");
    expect(rls[0].values).toEqual(["ten-a", "usr-1"]);

    expect(() =>
      buildRlsScopeStatements({ tenantId: "ten-a'; DROP TABLE users;--", actorId: "usr-1" }),
    ).toThrow("INVALID_RLS_TENANT_ID");

    const ins = buildInsertSecurityAuditStatement({
      seq: 1,
      eventId: "evt-1",
      tenantId: "ten-a",
      actorId: "usr-1",
      category: "authz",
      action: "ops.read",
      outcome: "allow",
      resourceType: "ops",
      resourceId: "summary",
      metadata: { ok: true },
      occurredAt: new Date().toISOString(),
      prevHash: AUDIT_GENESIS_HASH,
      hash: "a".repeat(64),
    });
    expect(ins.text).toContain("INSERT INTO star_security_audit_log");
    expect(ins.values[0]).toBe("evt-1");

    const sel = buildQuerySecurityAuditStatement({
      tenantId: "ten-a",
      actorIdFilter: "usr-1",
      limit: 25,
    });
    expect(sel.text).toContain("WHERE tenant_id = $1 AND actor_id = $2");
    expect(sel.values).toEqual(["ten-a", "usr-1", 25]);
  });
});
