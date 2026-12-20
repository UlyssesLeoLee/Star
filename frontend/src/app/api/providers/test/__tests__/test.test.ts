import { describe, expect, it, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { POST as testProviderPost } from "../route";

describe("POST /api/providers/test", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("rejects non-https baseUrl with 400", async () => {
    for (const url of ["file:///etc/passwd", "http://api.openai.com/v1"]) {
      const req = new NextRequest("http://localhost:3000/api/providers/test", {
        method: "POST",
        body: JSON.stringify({ baseUrl: url }),
        headers: { "Content-Type": "application/json" },
      });
      const res = await testProviderPost(req);
      expect(res.status).toBe(400);
      const body = await res.json();
      expect(body.error).toBe("INVALID_BASE_URL");
    }
  });

  it("blocks cloud metadata, loopback, private IPv4, IPv6, and obfuscated SSRF targets", async () => {
    const blockedUrls = [
      "https://169.254.169.254/latest/meta-data",
      "https://metadata.google.internal/computeMetadata/v1",
      "https://localhost/v1",
      "https://127.0.0.1/v1",
      "https://10.0.0.1/v1",
      "https://172.16.0.1/v1",
      "https://192.168.1.1/v1",
      "https://0.0.0.0/v1",
      "https://[::1]/v1",
      "https://[::ffff:127.0.0.1]/v1",
      "https://2130706433/v1",
    ];

    for (const baseUrl of blockedUrls) {
      const req = new NextRequest("http://localhost:3000/api/providers/test", {
        method: "POST",
        body: JSON.stringify({ baseUrl }),
        headers: { "Content-Type": "application/json" },
      });
      const res = await testProviderPost(req);
      expect(res.status).toBe(400);
      const body = await res.json();
      expect(body.error).toBe("BLOCKED_HOST");
    }
  });

  it("never forwards server env vars and disables redirect following", async () => {
    const envKey = "STAR_TEST_SECRET_DO_NOT_LEAK";
    process.env[envKey] = "super-secret-server-value";
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response("", { status: 302, headers: { Location: "http://127.0.0.1/secret" } }),
    );

    try {
      const req = new NextRequest("http://localhost:3000/api/providers/test", {
        method: "POST",
        body: JSON.stringify({
          baseUrl: "https://api.example.com/v1",
          envVarName: envKey,
        }),
        headers: { "Content-Type": "application/json" },
      });
      const res = await testProviderPost(req);
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      const [, init] = fetchSpy.mock.calls[0];
      expect(init?.redirect).toBe("manual");
      expect(JSON.stringify(init?.headers ?? {})).not.toContain("super-secret-server-value");

      const body = await res.json();
      expect(body.ok).toBe(false);
      expect(body.status).toBe(302);
    } finally {
      delete process.env[envKey];
    }
  });
});
