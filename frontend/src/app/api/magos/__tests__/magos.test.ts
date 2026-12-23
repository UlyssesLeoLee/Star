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

describe("/api/magos read-only proxy route", () => {
  afterEach(() => {
    execFileMock.mockReset();
  });

  it("blocks non-readonly commands with 403 and proxies allowlisted GET commands", async () => {
    const blocked = await GET(new Request("http://localhost:3000/api/magos?cmd=release"));
    expect(blocked.status).toBe(403);

    execFileMock.mockImplementationOnce((_f, _a, _o, cb) => {
      cb(null, { stdout: JSON.stringify({ lanes: ["dev"] }), stderr: "" });
    });
    const okRes = await GET(new Request("http://localhost:3000/api/magos?cmd=list&repo=D%3A%5CStar&arg=--all"));
    expect(okRes.status).toBe(200);
    expect(await okRes.json()).toEqual({ ok: true, data: { lanes: ["dev"] } });

    execFileMock.mockImplementationOnce((_f, _a, _o, cb) => {
      const err = new Error("cmd failed") as Error & { stderr?: string };
      err.stderr = "magos guard error";
      cb(err);
    });
    const failRes = await GET(new Request("http://localhost:3000/api/magos"));
    expect(failRes.status).toBe(502);
    expect(await failRes.json()).toEqual({ ok: false, error: "magos guard error" });
  });

  it("runs POST plan + protect-show review and handles partial/missing output", async () => {
    execFileMock
      .mockImplementationOnce((_f, _a, _o, cb) => cb(null, { stdout: JSON.stringify({ plan: "ok" }), stderr: "" }))
      .mockImplementationOnce((_f, _a, _o, cb) => cb(null, { stdout: "", stderr: "" }));

    const okPost = await POST(
      new Request("http://localhost:3000/api/magos", {
        method: "POST",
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
        body: "{bad-json",
      }),
    );
    expect(failPost.status).toBe(502);
    const failJson = await failPost.json();
    expect(failJson.ok).toBe(false);
    expect(failJson.review.plan_error).toContain("Error: no plan");
  });
});
