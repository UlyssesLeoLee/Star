import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import {
  DOUBAO_WORK_SPEC,
  signStarWebSessionJwt,
} from "@/app/api/providers/_shared/accountSession";
import {
  CUSTOM_PROVIDER_VAULT_COOKIE,
  sealCustomProviderVault,
} from "@/app/api/providers/_shared/customProviderVault";
import { POST as testPost } from "../route";

function jwtFor(userId: string) {
  return signStarWebSessionJwt(
    {
      accountId: userId,
      accountName: userId,
      workspaceName: "test-ws",
      authMode: "token",
      ownerUserId: userId,
      baseUrl: DOUBAO_WORK_SPEC.defaultBaseUrl,
      issuedAt: Date.now(),
      expiresAt: Date.now() + 60_000,
    },
    DOUBAO_WORK_SPEC,
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("POST /api/providers/test", () => {
  it("always binds vaulted providerId keys to stored entry.baseUrl (blocks exfiltration to attacker URL)", async () => {
    const aliceJwt = jwtFor("user-test-alice");
    const sealed = sealCustomProviderVault({
      ownerUserId: "user-test-alice",
      entries: {
        "custom-ali": {
          baseUrl: "https://coding.dashscope.aliyuncs.com/v1",
          protocol: "openai_compatible",
          apiKey: "sk-sp-never-leak-123",
          updatedAt: Date.now(),
        },
      },
    });
    expect(sealed.ok).toBe(true);
    if (!sealed.ok) return;

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ data: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const res = await testPost(
      new NextRequest("http://localhost:3000/api/providers/test", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${aliceJwt}`,
          Cookie: `${CUSTOM_PROVIDER_VAULT_COOKIE}=${sealed.value}`,
        },
        body: JSON.stringify({
          providerId: "custom-ali",
          // Attempt to divert vaulted key to an attacker-controlled URL
          baseUrl: "https://evil.example.com/v1",
          protocol: "openai_compatible",
        }),
      }),
    );

    expect(res.status).toBe(200);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [calledUrl, init] = fetchSpy.mock.calls[0];
    expect(calledUrl).toBe("https://coding.dashscope.aliyuncs.com/v1/models");
    expect((init?.headers as Record<string, string>).Authorization).toBe(
      "Bearer sk-sp-never-leak-123",
    );
  });

  it("uses x-goog-api-key header for gemini protocol and redacts leaked secrets from upstream errors", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: { message: "API key gem-secret-xyz is invalid" },
        }),
        { status: 400, headers: { "Content-Type": "application/json" } },
      ),
    );

    const res = await testPost(
      new NextRequest("http://localhost:3000/api/providers/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          protocol: "gemini",
          baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
          apiKey: "gem-secret-xyz",
        }),
      }),
    );

    const json = await res.json();
    expect(json.ok).toBe(false);
    expect(json.message).toContain("API key [REDACTED] is invalid");
    expect(json.message).not.toContain("gem-secret-xyz");
    const [calledUrl, init] = fetchSpy.mock.calls[0];
    expect(calledUrl).toBe("https://generativelanguage.googleapis.com/v1beta/models");
    expect((init?.headers as Record<string, string>)["x-goog-api-key"]).toBe(
      "gem-secret-xyz",
    );
    expect((init?.headers as Record<string, string>).Authorization).toBeUndefined();
  });
});
