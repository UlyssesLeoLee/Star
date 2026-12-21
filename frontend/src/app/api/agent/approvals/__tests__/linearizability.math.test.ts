import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import {
  GOOGLE_AI_SPEC,
  signStarWebSessionJwt,
} from "@/app/api/providers/_shared/accountSession";
import { POST } from "../route";
import { _resetApprovalStoreForTests } from "../_store";
import { EdgeStateStore } from "@/lib/server/edgeStateStore";

function jwtFor(userId: string): string {
  return signStarWebSessionJwt(
    {
      accountId: userId,
      accountName: userId,
      workspaceName: "lin-ws",
      authMode: "token",
      ownerUserId: userId,
      baseUrl: GOOGLE_AI_SPEC.defaultBaseUrl,
      issuedAt: Date.now(),
      expiresAt: Date.now() + 60_000,
    },
    GOOGLE_AI_SPEC,
  );
}

describe("IT Mathematical Invariants: Concurrent Linearizability & Atomic Persistence", () => {
  const prevSecret = process.env.STAR_SESSION_SECRET;
  const prevEdgeDir = process.env.STAR_EDGE_STATE_DIR;
  let tmpDir = "";

  beforeEach(() => {
    process.env.STAR_SESSION_SECRET = "lin-test-secret-32-chars-minimum-key";
    _resetApprovalStoreForTests();
  });

  afterEach(() => {
    if (prevSecret === undefined) delete process.env.STAR_SESSION_SECRET;
    else process.env.STAR_SESSION_SECRET = prevSecret;
    if (prevEdgeDir === undefined) delete process.env.STAR_EDGE_STATE_DIR;
    else process.env.STAR_EDGE_STATE_DIR = prevEdgeDir;
    if (tmpDir && fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
      tmpDir = "";
    }
  });

  it("IT-MATH-01: 15x16 concurrent consume calls satisfy exact linearizability (sum I[200] == 1)", async () => {
    const token = jwtFor("lin-actor");
    const concurrency = 16;

    for (let trial = 0; trial < 15; trial++) {
      const reqRes = await POST(
        new NextRequest("http://localhost:3000/api/agent/approvals", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            action: "request",
            sessionId: `lin-session-${trial}`,
            tool: "delete_file",
            targetPath: `tmp/lin-${trial}.txt`,
            reason: "linearizability proof",
          }),
        }),
      );
      expect(reqRes.status).toBe(201);
      const { ticket } = (await reqRes.json()) as { ticket: { ticketId: string } };

      const appRes = await POST(
        new NextRequest("http://localhost:3000/api/agent/approvals", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ action: "approve", ticketId: ticket.ticketId }),
        }),
      );
      expect(appRes.status).toBe(200);
      const { oneTimeToken } = (await appRes.json()) as { oneTimeToken: string };

      const results = await Promise.all(
        Array.from({ length: concurrency }, () =>
          POST(
            new NextRequest("http://localhost:3000/api/agent/approvals", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify({
                action: "consume",
                ticketId: ticket.ticketId,
                sessionId: `lin-session-${trial}`,
                tool: "delete_file",
                targetPath: `tmp/lin-${trial}.txt`,
                token: oneTimeToken,
              }),
            }),
          ),
        ),
      );

      const okCount = results.filter((r) => r.status === 200).length;
      const conflictCount = results.filter((r) => r.status === 409).length;
      expect(okCount).toBe(1);
      expect(conflictCount).toBe(concurrency - 1);
    }
  });

  it("IT-MATH-02: concurrent local_file EdgeStateStore writes never produce torn/corrupted JSON", async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "star-edge-lin-"));
    const store = new EdgeStateStore<{ writer: number; seq: number }>("concurrent-ns", {
      baseDir: tmpDir,
    });
    const writers = 12;

    await Promise.all(
      Array.from({ length: writers }, (_, idx) =>
        store.save(Array.from({ length: 20 }, (__, j) => ({ writer: idx, seq: j }))),
      ),
    );

    const loaded = await store.load();
    expect(loaded).toHaveLength(20);
    const writerIds = new Set(loaded.map((item) => item.writer));
    expect(writerIds.size).toBe(1);
    const onlyWriter = loaded[0].writer;
    expect(onlyWriter).toBeGreaterThanOrEqual(0);
    expect(onlyWriter).toBeLessThan(writers);
  });
});
