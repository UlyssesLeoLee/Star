import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const cookieGetMock = vi.fn<(name: string) => { value: string } | undefined>();

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => cookieGetMock(name),
  }),
}));

import { DELETE, GET, PATCH, POST, PUT } from "../[...path]/route";

describe("group/[...path] API proxy route", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    cookieGetMock.mockReset();
    cookieGetMock.mockReturnValue({ value: "group-access-tok" });
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("GROUP_API_BASE_URL", "https://group.example.com/base");
    vi.stubEnv("GROUP_ACCESS_TOKEN_COOKIE", "star_access_token");
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("enforces method allowlist, same-origin CSRF on mutations, cookie config, and token auth", async () => {
    const badMethod = await GET(
      new NextRequest("http://localhost:3000/api/group/api/v1/worktrees/w1", { method: "OPTIONS" }),
      { params: Promise.resolve({ path: ["api", "v1", "worktrees", "w1"] }) },
    );
    expect(badMethod.status).toBe(405);

    const crossOriginPost = await POST(
      new NextRequest("http://localhost:3000/api/group/api/v1/worktrees/w1", {
        method: "POST",
        headers: { origin: "https://evil.example.com" },
      }),
      { params: Promise.resolve({ path: ["api", "v1", "worktrees", "w1"] }) },
    );
    expect(crossOriginPost.status).toBe(403);

    vi.stubEnv("GROUP_ACCESS_TOKEN_COOKIE", "invalid cookie!");
    const badCookieCfg = await GET(
      new NextRequest("http://localhost:3000/api/group/api/v1/worktrees/w1"),
      { params: Promise.resolve({ path: ["api", "v1", "worktrees", "w1"] }) },
    );
    expect(badCookieCfg.status).toBe(500);

    vi.stubEnv("GROUP_ACCESS_TOKEN_COOKIE", "star_access_token");
    cookieGetMock.mockReturnValueOnce(undefined);
    const unauth = await GET(
      new NextRequest("http://localhost:3000/api/group/api/v1/worktrees/w1"),
      { params: Promise.resolve({ path: ["api", "v1", "worktrees", "w1"] }) },
    );
    expect(unauth.status).toBe(401);
  });

  it("validates GROUP_API_BASE_URL, path traversal, and body size limits", async () => {
    vi.stubEnv("GROUP_API_BASE_URL", "");
    expect(
      (
        await GET(new NextRequest("http://localhost:3000/api/group/api/v1/worktrees/w1"), {
          params: Promise.resolve({ path: ["api", "v1", "worktrees", "w1"] }),
        })
      ).status,
    ).toBe(503);

    vi.stubEnv("GROUP_API_BASE_URL", "not-a-url");
    expect(
      (
        await GET(new NextRequest("http://localhost:3000/api/group/api/v1/worktrees/w1"), {
          params: Promise.resolve({ path: ["api", "v1", "worktrees", "w1"] }),
        })
      ).status,
    ).toBe(500);

    vi.stubEnv("GROUP_API_BASE_URL", "https://user:pass@group.example.com");
    expect(
      (
        await GET(new NextRequest("http://localhost:3000/api/group/api/v1/worktrees/w1"), {
          params: Promise.resolve({ path: ["api", "v1", "worktrees", "w1"] }),
        })
      ).status,
    ).toBe(500);

    // Loopback http allowed in non-production
    vi.stubEnv("GROUP_API_BASE_URL", "http://127.0.0.1:8085");

    for (const badPath of [
      ["bad", "v1", "worktrees", "w1"],
      ["api", "v1", "admin", "users"],
      ["api", "v1", "worktrees", ".."],
      ["api", "v1", "worktrees", "a/b"],
    ]) {
      expect(
        (
          await GET(new NextRequest("http://localhost:3000/api/group/x"), {
            params: Promise.resolve({ path: badPath }),
          })
        ).status,
      ).toBe(400);
    }

    // Content-Length > 2MB -> 413
    const tooBigHeader = await POST(
      new NextRequest("http://localhost:3000/api/group/api/v1/worktrees/w1", {
        method: "POST",
        headers: {
          origin: "http://localhost:3000",
          "content-length": "2000001",
        },
        body: "{}",
      }),
      { params: Promise.resolve({ path: ["api", "v1", "worktrees", "w1"] }) },
    );
    expect(tooBigHeader.status).toBe(413);

    // Streaming body exceeding 2MB -> 413
    const bigStream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(1_500_000));
        controller.enqueue(new Uint8Array(600_000));
        controller.close();
      },
    });
    const tooBigStream = await PUT(
      new NextRequest("http://localhost:3000/api/group/api/v1/worktrees/w1", {
        method: "PUT",
        headers: { origin: "http://localhost:3000" },
        body: bigStream,
        duplex: "half",
      } as unknown as RequestInit),
      { params: Promise.resolve({ path: ["api", "v1", "worktrees", "w1"] }) },
    );
    expect(tooBigStream.status).toBe(413);

    // Unreadable body -> 400
    const brokenStream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.error(new Error("read failed"));
      },
    });
    const badStream = await PATCH(
      new NextRequest("http://localhost:3000/api/group/api/v1/worktrees/w1", {
        method: "PATCH",
        headers: { origin: "http://localhost:3000" },
        body: brokenStream,
        duplex: "half",
      } as unknown as RequestInit),
      { params: Promise.resolve({ path: ["api", "v1", "worktrees", "w1"] }) },
    );
    expect(badStream.status).toBe(400);
  });

  it("proxies valid GET/POST/PUT/PATCH/DELETE, strips hop-by-hop headers, and rejects 3xx/errors", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ worktrees: [] }), {
        status: 200,
        headers: {
          "content-type": "application/json",
          "set-cookie": "secret=1",
          connection: "keep-alive",
        },
      }),
    );
    const getRes = await GET(
      new NextRequest("http://localhost:3000/api/group/api/v1/projects/p1/worktrees?filter=active", {
        headers: { accept: "application/json", "x-correlation-id": "corr-1" },
      }),
      { params: Promise.resolve({ path: ["api", "v1", "projects", "p1", "worktrees"] }) },
    );
    expect(getRes.status).toBe(200);
    expect(getRes.headers.get("set-cookie")).toBeNull();
    expect(getRes.headers.get("cache-control")).toBe("no-store");
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      "https://group.example.com/base/api/v1/projects/p1/worktrees?filter=active",
    );

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 201 }));
    const postRes = await POST(
      new NextRequest("http://localhost:3000/api/group/api/v1/worktrees/w1", {
        method: "POST",
        headers: { origin: "http://localhost:3000", "content-type": "application/json" },
        body: JSON.stringify({ name: "wt" }),
      }),
      { params: Promise.resolve({ path: ["api", "v1", "worktrees", "w1"] }) },
    );
    expect(postRes.status).toBe(201);

    fetchMock.mockResolvedValueOnce(new Response(null, { status: 302 }));
    const redirRes = await DELETE(
      new NextRequest("http://localhost:3000/api/group/api/v1/worktrees/w1", {
        method: "DELETE",
        headers: { origin: "http://localhost:3000" },
      }),
      { params: Promise.resolve({ path: ["api", "v1", "worktrees", "w1"] }) },
    );
    expect(redirRes.status).toBe(502);

    fetchMock.mockRejectedValueOnce(new Error("ECONNREFUSED"));
    const errRes = await PATCH(
      new NextRequest("http://localhost:3000/api/group/api/v1/worktrees/w1", {
        method: "PATCH",
        headers: { origin: "http://localhost:3000" },
      }),
      { params: Promise.resolve({ path: ["api", "v1", "worktrees", "w1"] }) },
    );
    expect(errRes.status).toBe(502);
  });
});
