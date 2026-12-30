import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "../route";
import {
  CUSTOM_PROVIDER_VAULT_COOKIE,
  sealCustomProviderVault,
} from "@/app/api/providers/_shared/customProviderVault";

const TEST_SECRET = "test-secret-custom-provider-models";

function mintJwt(userId = "user-models-1"): string {
  const now = Math.floor(Date.now() / 1000);
  const b64u = (obj: Record<string, unknown>) =>
    Buffer.from(JSON.stringify(obj)).toString("base64url");
  const header = b64u({ alg: "HS256", typ: "JWT" });
  const payload = b64u({
    sub: userId,
    user_id: userId,
    tenant_id: "ten-1",
    role: "admin",
    iat: now,
    exp: now + 3600,
  });
  const sig = crypto
    .createHmac("sha256", TEST_SECRET)
    .update(`${header}.${payload}`)
    .digest("base64url");
  return `${header}.${payload}.${sig}`;
}

describe("POST /api/providers/custom/models", () => {
  beforeEach(() => {
    vi.stubEnv("STAR_SESSION_SECRET", TEST_SECRET);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("rejects unauthenticated requests with 401", async () => {
    const req = new NextRequest("http://localhost:3000/api/providers/custom/models", {
      method: "POST",
      body: JSON.stringify({ providerId: "openai" }),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it("fetches and normalizes live models using vaulted provider credentials", async () => {
    const jwt = mintJwt("user-models-1");
    const sealed = sealCustomProviderVault({
      ownerUserId: "user-models-1",
      entries: {
        openai: {
          baseUrl: "https://api.openai.com/v1",
          protocol: "openai_compatible",
          apiKey: "sk-live-secret-value",
          updatedAt: Date.now(),
        },
      },
    });
    expect(sealed.ok).toBe(true);
    if (!sealed.ok) return;

    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: [
            { id: "gpt-4.1", object: "model" },
            { id: "o4-mini", object: "model" },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const req = new NextRequest("http://localhost:3000/api/providers/custom/models", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: `star_session=${jwt}; ${CUSTOM_PROVIDER_VAULT_COOKIE}=${sealed.value}`,
      },
      body: JSON.stringify({ providerId: "openai" }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      ok: boolean;
      count: number;
      models: Array<{ id: string; name: string }>;
    };
    expect(body.ok).toBe(true);
    expect(body.count).toBe(2);
    expect(body.models.map((m) => m.id)).toEqual(["gpt-4.1", "o4-mini"]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe("https://api.openai.com/v1/models");
  });

  it("blocks private/SSRF base URLs and redacts secrets on upstream error", async () => {
    const jwt = mintJwt("user-models-1");
    const ssrfReq = new NextRequest("http://localhost:3000/api/providers/custom/models", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: `star_session=${jwt}`,
      },
      body: JSON.stringify({
        baseUrl: "http://127.0.0.1:8080/v1",
        protocol: "openai_compatible",
        apiKey: "sk-secret",
      }),
    });
    const ssrfRes = await POST(ssrfReq);
    expect(ssrfRes.status).toBe(400);

    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response("Unauthorized token sk-very-secret-key", { status: 401 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const errReq = new NextRequest("http://localhost:3000/api/providers/custom/models", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: `star_session=${jwt}`,
      },
      body: JSON.stringify({
        baseUrl: "https://api.example.com/v1",
        protocol: "openai_compatible",
        apiKey: "sk-very-secret-key",
      }),
    });
    const errRes = await POST(errReq);
    expect(errRes.status).toBe(502);
    const errBody = (await errRes.json()) as { message: string };
    expect(errBody.message).not.toContain("sk-very-secret-key");
    expect(errBody.message).toContain("[REDACTED]");
  });
});
