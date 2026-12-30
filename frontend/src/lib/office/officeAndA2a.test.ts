import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  evaluateSheetCell,
  exportSheetToCsv,
  useOfficeStore,
} from "./officeEngine";
import { GET as getAgentCard } from "@/app/api/a2a/agent-card/route";
import { GET as getA2aTasks, POST as postA2aTask } from "@/app/api/a2a/tasks/route";

const TEST_SECRET = "test-a2a-office-secret";

function mintJwt(userId: string, tenantId: string): string {
  const now = Math.floor(Date.now() / 1000);
  const b64u = (o: Record<string, unknown>) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const h = b64u({ alg: "HS256", typ: "JWT" });
  const p = b64u({ sub: userId, user_id: userId, tenant_id: tenantId, iat: now, exp: now + 3600 });
  const sig = crypto.createHmac("sha256", TEST_SECRET).update(`${h}.${p}`).digest("base64url");
  return `${h}.${p}.${sig}`;
}

describe("STAR A2A Office Suite (Writer / Calc / Deck + A2A Protocol)", () => {
  beforeEach(() => {
    vi.stubEnv("STAR_SESSION_SECRET", TEST_SECRET);
    useOfficeStore.setState({ documents: [], activeDocId: null });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("evaluates spreadsheet formulas safely (SUM, AVG, MIN, MAX, arithmetic, cycle, div0)", () => {
    const cells: Record<string, string> = {
      A1: "10",
      A2: "20",
      A3: "30",
      B1: "=SUM(A1:A3)",
      B2: "=AVG(A1:A3)",
      B3: "=MIN(A1:A3)+MAX(A1:A3)",
      B4: "=(B1+10)/2",
      B5: "=IF(B1>50, ROUND(B2/3, 2), 0)",
      B6: "=ABS(-42)",
      C1: "=C2+1",
      C2: "=C1+1",
      D1: "=10/0",
    };

    expect(evaluateSheetCell("B1", cells)).toBe("60");
    expect(evaluateSheetCell("B2", cells)).toBe("20");
    expect(evaluateSheetCell("B3", cells)).toBe("40");
    expect(evaluateSheetCell("B4", cells)).toBe("35");
    expect(evaluateSheetCell("B5", cells)).toBe("6.67");
    expect(evaluateSheetCell("B6", cells)).toBe("42");
    expect(evaluateSheetCell("C1", cells)).toBe("#CYCLE!");
    expect(evaluateSheetCell("D1", cells)).toBe("#DIV/0!");

    const csv = exportSheetToCsv(cells);
    expect(csv).toContain("10,60");
  });

  it("manages Writer, Calc, and Deck documents in useOfficeStore", () => {
    const writer = useOfficeStore.getState().createDocument("writer", "需求规格书");
    const calc = useOfficeStore.getState().createDocument("calc", "研发预算");
    const deck = useOfficeStore.getState().createDocument("deck", "发布汇报");

    expect(useOfficeStore.getState().documents).toHaveLength(3);
    expect(writer.content).toContain("# 需求规格书");
    expect(evaluateSheetCell("B5", calc.cells)).toBe("10");
    expect(deck.slides).toHaveLength(1);

    useOfficeStore.getState().setSheetCell(calc.id, "B2", "5");
    const updatedCalc = useOfficeStore.getState().documents.find((d) => d.id === calc.id)!;
    expect(evaluateSheetCell("B5", updatedCalc.cells)).toBe("12");
  });

  it("publishes A2A Agent Card and executes fail-closed, tenant-isolated A2A tasks", async () => {
    const cardRes = await getAgentCard();
    expect(cardRes.status).toBe(200);
    const card = (await cardRes.json()) as { skills: Array<{ id: string }> };
    expect(card.skills.map((s) => s.id)).toEqual([
      "office_writer",
      "office_calc",
      "office_deck",
      "a2a_handoff_to_pm",
    ]);

    const unauth = await postA2aTask(
      new NextRequest("http://localhost:3000/api/a2a/tasks", {
        method: "POST",
        body: JSON.stringify({ method: "tasks/send", params: { prompt: "hi" } }),
      }),
    );
    expect(unauth.status).toBe(401);

    const jwtA = mintJwt("usr-a", "tenant-a");
    const jwtB = mintJwt("usr-b", "tenant-b");

    // SSRF guard on external peerUrl
    const ssrfRes = await postA2aTask(
      new NextRequest("http://localhost:3000/api/a2a/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: `star_session=${jwtA}` },
        body: JSON.stringify({
          method: "tasks/send",
          params: { prompt: "draft", peerUrl: "http://127.0.0.1:8080/a2a" },
        }),
      }),
    );
    expect(ssrfRes.status).toBe(400);

    // Execute A2A Calc task in tenant-a
    const sendRes = await postA2aTask(
      new NextRequest("http://localhost:3000/api/a2a/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: `star_session=${jwtA}` },
        body: JSON.stringify({
          method: "tasks/send",
          params: {
            fromAgentId: "planner-agent",
            toAgentId: "calc-agent",
            skillId: "office_calc",
            prompt: "估算 A2A Office 研发工时与预算",
          },
        }),
      }),
    );
    expect(sendRes.status).toBe(201);
    const sendBody = (await sendRes.json()) as {
      task: { id: string; status: string; artifacts: Array<{ parts: Array<{ data: { cells: Record<string, string> } }> }> };
    };
    expect(sendBody.task.status).toBe("completed");
    const a2aCells = sendBody.task.artifacts[0]?.parts[0]?.data?.cells;
    expect(evaluateSheetCell("D5", a2aCells)).toBe("3200");

    // Cross-tenant isolation check
    const crossTenantGet = await getA2aTasks(
      new NextRequest(`http://localhost:3000/api/a2a/tasks?id=${sendBody.task.id}`, {
        headers: { Cookie: `star_session=${jwtB}` },
      }),
    );
    expect(crossTenantGet.status).toBe(404);
  });
});
