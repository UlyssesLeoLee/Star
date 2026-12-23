// SPDX-License-Identifier: MIT OR Apache-2.0
import crypto from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { GET as projectGet, POST as projectPost } from "../route";
import { GET as runsGet, POST as runsPost } from "../runs/route";
import { DELETE as caseDelete, PATCH as casePatch } from "../cases/[id]/route";
import { _resetRegressionStoreForTests } from "@/lib/regression/store";

function getDevSigningSecret(): string {
  const configured = process.env.STAR_SESSION_SECRET?.trim();
  if (configured) return configured;
  return crypto
    .createHash("sha256")
    .update("STAR:star-local-dev-session-secret")
    .digest("hex");
}

function signTestJwt(payload: {
  user_id: string;
  roles?: string[];
  exp?: number;
}): string {
  const headerB64 = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" }), "utf8").toString(
    "base64url",
  );
  const nowSec = Math.floor(Date.now() / 1000);
  const payloadB64 = Buffer.from(
    JSON.stringify({
      sub: payload.user_id,
      user_id: payload.user_id,
      iat: nowSec,
      exp: payload.exp ?? nowSec + 3600,
      roles: payload.roles ?? ["member"],
    }),
    "utf8",
  ).toString("base64url");
  const signingInput = `${headerB64}.${payloadB64}`;
  const sig = crypto
    .createHmac("sha256", getDevSigningSecret())
    .update(signingInput)
    .digest("base64url");
  return `${signingInput}.${sig}`;
}

function forgedJwt(userId: string): string {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      user_id: userId,
      sub: userId,
      exp: Math.floor(Date.now() / 1000) + 3600,
    }),
  ).toString("base64url");
  return `${header}.${payload}.forged-signature`;
}

function makeReq(
  url: string,
  method: "GET" | "POST" | "PATCH" | "DELETE",
  headers: Record<string, string> = {},
  body?: unknown,
): NextRequest {
  const init: { method: string; headers: Record<string, string>; body?: string } = {
    method,
    headers: { ...headers },
  };
  if (body !== undefined) {
    init.headers["Content-Type"] = "application/json";
    init.body = typeof body === "string" ? body : JSON.stringify(body);
  }
  return new NextRequest(`http://localhost:3000${url}`, init);
}

describe("/api/regression-project Integration Tests", () => {
  beforeEach(() => {
    _resetRegressionStoreForTests();
  });

  it("enforces fail-closed 401 UNAUTHORIZED across all endpoints for missing, forged, or expired JWTs", async () => {
    const expired = signTestJwt({
      user_id: "expired-user",
      exp: Math.floor(Date.now() / 1000) - 60,
    });
    const invalidHeadersList: Record<string, string>[] = [
      {},
      { Authorization: `Bearer ${forgedJwt("attacker")}` },
      { Cookie: `star_session=${expired}` },
    ];

    for (const headers of invalidHeadersList) {
      expect((await projectGet(makeReq("/api/regression-project", "GET", headers))).status).toBe(401);
      expect(
        (
          await projectPost(
            makeReq("/api/regression-project", "POST", headers, { action: "reset_fixtures" }),
          )
        ).status,
      ).toBe(401);
      expect((await runsGet(makeReq("/api/regression-project/runs", "GET", headers))).status).toBe(401);
      expect(
        (await runsPost(makeReq("/api/regression-project/runs", "POST", headers, {}))).status,
      ).toBe(401);
      expect(
        (
          await casePatch(
            makeReq("/api/regression-project/cases/case-1", "PATCH", headers, { status: "failing" }),
            { params: Promise.resolve({ id: "case-1" }) },
          )
        ).status,
      ).toBe(401);
      expect(
        (
          await caseDelete(
            makeReq("/api/regression-project/cases/case-1", "DELETE", headers),
            { params: Promise.resolve({ id: "case-1" }) },
          )
        ).status,
      ).toBe(401);
    }
  });

  it("returns isolated snapshot, creates custom cases, and isolates Alice from Bob", async () => {
    const aliceAuth = { Cookie: `star_session=${signTestJwt({ user_id: "alice-qa" })}` };
    const bobAuth = { Authorization: `Bearer ${signTestJwt({ user_id: "bob-qa" })}` };

    const getAlice = await projectGet(makeReq("/api/regression-project", "GET", aliceAuth));
    expect(getAlice.status).toBe(200);
    const snap = await getAlice.json();
    expect(snap.project.id).toBe("prj-regression-qa");
    expect(snap.project.isolationMode).toBe("strict-isolated");
    expect(snap.project.productionWriteBlocked).toBe(true);
    expect(snap.coverageGate.passed).toBe(true);
    expect(snap.anomalies.some((a: { code: string }) => a.code === "FEISHU-20029")).toBe(true);

    const createRes = await projectPost(
      makeReq("/api/regression-project", "POST", aliceAuth, {
        action: "create_case",
        layer: "IT",
        domain: "qa-isolation",
        title: "Alice isolated custom case",
        targetPath: "frontend/src/app/api/regression-project/__tests__/alice.test.ts",
        expectedInvariant: "Bob cannot read or mutate Alice cases",
        priority: "P0",
        lastCoveragePct: 97.5,
        notes: "added by Alice",
      }),
    );
    expect(createRes.status).toBe(201);
    const createdJson = await createRes.json();
    expect(createdJson.case.title).toBe("Alice isolated custom case");
    expect(createdJson.case.isBaseline).toBe(false);
    expect(createdJson.case.isolated).toBe(true);

    // Trigger a run for Alice
    const aliceRunRes = await runsPost(
      makeReq("/api/regression-project/runs", "POST", aliceAuth, {
        layer: "FULL",
        notes: "Alice verification run",
      }),
    );
    expect(aliceRunRes.status).toBe(201);
    const aliceRunJson = await aliceRunRes.json();
    expect(aliceRunJson.run.gatePassed).toBe(true);

    // Bob's GET snapshot and runs must NOT include Alice's custom case or run
    const bobGet = await projectGet(makeReq("/api/regression-project", "GET", bobAuth));
    expect(bobGet.status).toBe(200);
    const bobSnap = await bobGet.json();
    expect(bobSnap.cases.some((c: { id: string }) => c.id === createdJson.case.id)).toBe(false);
    expect(bobSnap.runs).toHaveLength(0);

    const bobRunsRes = await runsGet(makeReq("/api/regression-project/runs", "GET", bobAuth));
    expect(bobRunsRes.status).toBe(200);
    expect((await bobRunsRes.json()).runs).toHaveLength(0);

    // Bob cannot PATCH or DELETE Alice's custom case
    const bobPatch = await casePatch(
      makeReq(
        `/api/regression-project/cases/${createdJson.case.id}`,
        "PATCH",
        bobAuth,
        { status: "failing" },
      ),
      { params: Promise.resolve({ id: createdJson.case.id }) },
    );
    expect(bobPatch.status).toBe(404);

    const bobDel = await caseDelete(
      makeReq(`/api/regression-project/cases/${createdJson.case.id}`, "DELETE", bobAuth),
      { params: Promise.resolve({ id: createdJson.case.id }) },
    );
    expect(bobDel.status).toBe(404);

    // Alice can PATCH and DELETE her custom case
    const alicePatch = await casePatch(
      makeReq(
        `/api/regression-project/cases/${createdJson.case.id}`,
        "PATCH",
        aliceAuth,
        {
          status: "flaky",
          lastCoveragePct: 95.5,
          notes: "updated note",
          expectedInvariant: "updated invariant",
        },
      ),
      { params: Promise.resolve({ id: createdJson.case.id }) },
    );
    expect(alicePatch.status).toBe(200);
    const patchedJson = await alicePatch.json();
    expect(patchedJson.case.status).toBe("flaky");
    expect(patchedJson.case.notes).toBe("updated note");

    const aliceDel = await caseDelete(
      makeReq(`/api/regression-project/cases/${createdJson.case.id}`, "DELETE", aliceAuth),
      { params: Promise.resolve({ id: createdJson.case.id }) },
    );
    expect(aliceDel.status).toBe(200);
    expect((await aliceDel.json()).deletedId).toBe(createdJson.case.id);
  });

  it("protects core baseline cases with 409 BASELINE_PROTECTED and handles reset_fixtures", async () => {
    const auth = { Authorization: `Bearer ${signTestJwt({ user_id: "baseline-guard" })}` };

    const delBaseline = await caseDelete(
      makeReq("/api/regression-project/cases/case-base-ut-reg", "DELETE", auth),
      { params: Promise.resolve({ id: "case-base-ut-reg" }) },
    );
    expect(delBaseline.status).toBe(409);
    const delBody = await delBaseline.json();
    expect(delBody.error).toBe("BASELINE_PROTECTED");

    const resetRes = await projectPost(
      makeReq("/api/regression-project", "POST", auth, { action: "reset_fixtures" }),
    );
    expect(resetRes.status).toBe(200);
    const resetBody = await resetRes.json();
    expect(resetBody.ok).toBe(true);
    expect(resetBody.action).toBe("reset_fixtures");
    expect(resetBody.resetEvent.productionWriteBlocked).toBe(true);
    expect(resetBody.fixtures.every((f: { isolated: boolean; canResetSafely: boolean }) => f.isolated && f.canResetSafely)).toBe(true);
  });

  it("validates invalid JSON, unsafe fields, isolation violations, and >=95% gate outcomes", async () => {
    const auth = { Authorization: `Bearer ${signTestJwt({ user_id: "validator-qa" })}` };

    // Invalid JSON / non-object payloads
    expect(
      (await projectPost(makeReq("/api/regression-project", "POST", auth, "{bad-json"))).status,
    ).toBe(400);
    expect(
      (await projectPost(makeReq("/api/regression-project", "POST", auth, []))).status,
    ).toBe(400);
    expect(
      (await projectPost(makeReq("/api/regression-project", "POST", auth, { action: "drop_all" }))).status,
    ).toBe(400);

    // Isolation violations & unsafe inputs
    const unsafePayloads: Record<string, unknown>[] = [
      { layer: "UT", domain: "d", title: "t", targetPath: "a.ts", expectedInvariant: "i", isolated: false },
      { layer: "UT", domain: "d", title: "t", targetPath: "a.ts", expectedInvariant: "i", productionWriteBlocked: false },
      { layer: "UT", domain: "d", title: "t", targetPath: "a.ts", expectedInvariant: "i", projectId: "prj-prod" },
      { layer: "UT", domain: "d", title: "t", targetPath: "a.ts", expectedInvariant: "i", tenantId: "tenant-default" },
      { layer: "UT", domain: "d", title: "t", targetPath: "a.ts", expectedInvariant: "i", workspaceId: "ws-default" },
      { layer: "INVALID", domain: "d", title: "t", targetPath: "a.ts", expectedInvariant: "i" },
      { layer: "UT", domain: "", title: "t", targetPath: "a.ts", expectedInvariant: "i" },
      { layer: "UT", domain: "d", title: "", targetPath: "a.ts", expectedInvariant: "i" },
      { layer: "UT", domain: "d", title: "t", targetPath: "../etc/passwd", expectedInvariant: "i" },
      { layer: "UT", domain: "prod", title: "t", targetPath: "a.ts", expectedInvariant: "i" },
      { layer: "UT", domain: "d", title: "t", targetPath: "a.ts", expectedInvariant: "" },
      { layer: "UT", domain: "d", title: "t", targetPath: "a.ts", expectedInvariant: "i", priority: "P9" },
      { layer: "UT", domain: "d", title: "t", targetPath: "a.ts", expectedInvariant: "i", lastCoveragePct: 105 },
      { layer: "UT", domain: "d", title: "t", targetPath: "a.ts", expectedInvariant: "i", notes: 123 },
      { layer: "UT", domain: 1, title: 2, targetPath: 3, expectedInvariant: 4 },
      { layer: "UT", domain: "d", title: "t", targetPath: "src/prod/db.ts", expectedInvariant: "i" },
    ];
    for (const payload of unsafePayloads) {
      const res = await projectPost(makeReq("/api/regression-project", "POST", auth, payload));
      expect(res.status, `Expected 400 for payload ${JSON.stringify(payload)}`).toBe(400);
    }

    // Valid minimal case with whitespace-only notes trims cleanly
    const minimalCase = await projectPost(
      makeReq("/api/regression-project", "POST", auth, {
        layer: "UT",
        domain: "qa-minimal",
        title: "Minimal case",
        targetPath: "frontend/src/lib/regression/__tests__/min.test.ts",
        expectedInvariant: "Validates defaults and blank notes trim",
        notes: "   ",
      }),
    );
    expect(minimalCase.status).toBe(201);
    expect((await minimalCase.json()).case.notes).toBeUndefined();

    // Runs validation & >=95% gate check
    expect(
      (await runsPost(makeReq("/api/regression-project/runs", "POST", auth, "{bad"))).status,
    ).toBe(400);
    expect(
      (await runsPost(makeReq("/api/regression-project/runs", "POST", auth, []))).status,
    ).toBe(400);
    expect(
      (await runsPost(makeReq("/api/regression-project/runs", "POST", auth, { layer: "BOGUS" }))).status,
    ).toBe(400);
    expect(
      (
        await runsPost(
          makeReq("/api/regression-project/runs", "POST", auth, { coverageOverride: {} }),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await runsPost(
          makeReq("/api/regression-project/runs", "POST", auth, {
            coverageOverride: { unknownKey: 99 },
          }),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await runsPost(
          makeReq("/api/regression-project/runs", "POST", auth, {
            coverageOverride: { statements: 150 },
          }),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await runsPost(
          makeReq("/api/regression-project/runs", "POST", auth, {
            simulateFailureCaseId: "",
          }),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await runsPost(
          makeReq("/api/regression-project/runs", "POST", auth, {
            simulateFailureCaseId: "non-existent-case",
          }),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await runsPost(
          makeReq("/api/regression-project/runs", "POST", auth, { notes: 42 }),
        )
      ).status,
    ).toBe(400);

    // Gate blocked when coverageOverride < 95%
    const blockedRun = await runsPost(
      makeReq("/api/regression-project/runs", "POST", auth, {
        layer: "UT",
        coverageOverride: { statements: 98, branches: 94.1, functions: 96, lines: 97 },
      }),
    );
    expect(blockedRun.status).toBe(201);
    const blockedBody = await blockedRun.json();
    expect(blockedBody.run.gatePassed).toBe(false);
    expect(blockedBody.coverageGate.failingMetrics).toEqual(["branches"]);

    // Gate blocked when simulateFailureCaseId is triggered
    const simRun = await runsPost(
      makeReq("/api/regression-project/runs", "POST", auth, {
        layer: "IT",
        simulateFailureCaseId: "case-base-it-auth",
      }),
    );
    expect(simRun.status).toBe(201);
    const simBody = await simRun.json();
    expect(simBody.run.gatePassed).toBe(false);
    expect(simBody.run.failedCases).toBe(1);

    // PATCH validation cases
    const badCaseContext = { params: Promise.resolve({ id: "case-base-ut-reg" }) };
    expect(
      (
        await casePatch(
          makeReq("/api/regression-project/cases/ ", "PATCH", auth, { status: "passing" }),
          { params: Promise.resolve({ id: " " }) },
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await casePatch(
          makeReq("/api/regression-project/cases/case-base-ut-reg", "PATCH", auth, "{bad"),
          badCaseContext,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await casePatch(
          makeReq("/api/regression-project/cases/case-base-ut-reg", "PATCH", auth, []),
          badCaseContext,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await casePatch(
          makeReq("/api/regression-project/cases/case-base-ut-reg", "PATCH", auth, {}),
          badCaseContext,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await casePatch(
          makeReq("/api/regression-project/cases/case-base-ut-reg", "PATCH", auth, {
            isBaseline: false,
          }),
          badCaseContext,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await casePatch(
          makeReq("/api/regression-project/cases/case-base-ut-reg", "PATCH", auth, {
            status: "bad",
          }),
          badCaseContext,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await casePatch(
          makeReq("/api/regression-project/cases/case-base-ut-reg", "PATCH", auth, {
            lastCoveragePct: -1,
          }),
          badCaseContext,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await casePatch(
          makeReq("/api/regression-project/cases/case-base-ut-reg", "PATCH", auth, { notes: 99 }),
          badCaseContext,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await casePatch(
          makeReq("/api/regression-project/cases/case-base-ut-reg", "PATCH", auth, {
            expectedInvariant: "",
          }),
          badCaseContext,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await caseDelete(makeReq("/api/regression-project/cases/ ", "DELETE", auth), {
          params: Promise.resolve({ id: " " }),
        })
      ).status,
    ).toBe(400);
  });
});
