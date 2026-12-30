import crypto from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";

const execFileMock = vi.fn();

vi.mock("node:child_process", () => ({
  execFile: (
    file: string,
    args: string[],
    opts: Record<string, unknown>,
    cb: (err: Error | null, result?: { stdout: string; stderr: string }) => void,
  ) => {
    execFileMock(file, args, opts, cb);
  },
}));

import { GET, POST } from "../route";

function makeAuthHeaders() {
  const secret = crypto
    .createHash("sha256")
    .update("STAR:star-local-dev-session-secret")
    .digest("hex");
  const nowSec = Math.floor(Date.now() / 1000);
  const h = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const p = Buffer.from(
    JSON.stringify({ sub: "usr-dev", user_id: "usr-dev", tenant_id: "ten-dev", exp: nowSec + 3600 }),
  ).toString("base64url");
  const sig = crypto.createHmac("sha256", secret).update(`${h}.${p}`).digest("base64url");
  return { Authorization: `Bearer ${h}.${p}.${sig}` };
}

describe("/api/magos read-only proxy route", () => {
  afterEach(() => {
    execFileMock.mockReset();
  });

  it("blocks unauthenticated calls (401), non-readonly commands (403), and proxies allowlisted GET commands", async () => {
    const unauth = await GET(new Request("http://localhost:3000/api/magos?cmd=list"));
    expect(unauth.status).toBe(401);

    const headers = makeAuthHeaders();
    const blocked = await GET(new Request("http://localhost:3000/api/magos?cmd=release", { headers }));
    expect(blocked.status).toBe(403);

    execFileMock.mockImplementationOnce((_f, _a, _o, cb) => {
      cb(null, { stdout: JSON.stringify({ lanes: ["dev"] }), stderr: "" });
    });
    const okRes = await GET(
      new Request("http://localhost:3000/api/magos?cmd=list&repo=D%3A%5CStar&arg=--all", { headers }),
    );
    expect(okRes.status).toBe(200);
    expect(await okRes.json()).toEqual({ ok: true, data: { lanes: ["dev"] } });

    execFileMock.mockImplementationOnce((_f, _a, _o, cb) => {
      const err = new Error("cmd failed") as Error & { stderr?: string };
      err.stderr = "magos guard error";
      cb(err);
    });
    const failRes = await GET(new Request("http://localhost:3000/api/magos", { headers }));
    expect(failRes.status).toBe(502);
    expect(await failRes.json()).toEqual({ ok: false, error: "magos guard error" });
  });

  it("runs POST plan + protect-show review and handles partial/missing output", async () => {
    const headers = makeAuthHeaders();
    execFileMock
      .mockImplementationOnce((_f, _a, _o, cb) => cb(null, { stdout: JSON.stringify({ plan: "ok" }), stderr: "" }))
      .mockImplementationOnce((_f, _a, _o, cb) => cb(null, { stdout: "", stderr: "" }));

    const okPost = await POST(
      new Request("http://localhost:3000/api/magos", {
        method: "POST",
        headers,
        body: JSON.stringify({ repo: "D:\\Star", branch: "lane/test" }),
      }),
    );
    expect(okPost.status).toBe(200);
    const okJson = await okPost.json();
    expect(okJson.ok).toBe(true);
    expect(okJson.review.plan).toEqual({ plan: "ok" });
    expect(okJson.review.protect).toBeNull();

    execFileMock
      .mockImplementationOnce((_f, _a, _o, cb) => cb(new Error("no plan")))
      .mockImplementationOnce((_f, _a, _o, cb) => cb(new Error("no protect")));
    const failPost = await POST(
      new Request("http://localhost:3000/api/magos", {
        method: "POST",
        headers,
        body: "{bad-json",
      }),
    );
    expect(failPost.status).toBe(502);
    const failJson = await failPost.json();
    expect(failJson.ok).toBe(false);
    expect(failJson.review.plan_error).toContain("Error: no plan");
  });
});
