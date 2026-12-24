import { describe, expect, it } from "vitest";
import { buildHealthPayload, GET } from "../route";

describe("/api/health", () => {
  it("prefers the Vercel commit SHA and environment", () => {
    const payload = buildHealthPayload(
      { VERCEL_GIT_COMMIT_SHA: " abc123 ", GITHUB_SHA: "def", VERCEL_ENV: "preview", NODE_ENV: "production" },
      new Date("2026-12-23T00:00:00Z"),
    );
    expect(payload).toEqual({
      status: "ok",
      service: "star-frontend",
      commit: "abc123",
      environment: "preview",
      time: "2026-12-23T00:00:00.000Z",
    });
  });

  it("falls back through GITHUB_SHA, STAR_BUILD_SHA and local", () => {
    expect(buildHealthPayload({ GITHUB_SHA: "gh1" }).commit).toBe("gh1");
    expect(buildHealthPayload({ STAR_BUILD_SHA: "b1" }).commit).toBe("b1");
    expect(buildHealthPayload({}).commit).toBe("local");
    expect(buildHealthPayload({}).environment).toBe("unknown");
    expect(buildHealthPayload({ NODE_ENV: "test" }).environment).toBe("test");
  });

  it("GET responds 200 with no-store caching", async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = (await res.json()) as { status: string; service: string };
    expect(body.status).toBe("ok");
    expect(body.service).toBe("star-frontend");
  });
});
