import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GOOGLE_AI_SPEC, signStarWebSessionJwt } from "../../_shared/accountSession";
import { GET as sessionGet, PATCH as sessionPatch, DELETE as sessionDelete } from "../session/route";
import { GET as modelsGet } from "../models/route";

function jwtFor(userId: string) {
  return signStarWebSessionJwt(
    {
      accountId: userId,
      accountName: userId,
      workspaceName: "test",
      authMode: "token",
      ownerUserId: userId,
      baseUrl: GOOGLE_AI_SPEC.defaultBaseUrl,
      issuedAt: Date.now(),
      expiresAt: Date.now() + 60_000,
    },
    GOOGLE_AI_SPEC,
  );
}

function forgedJwtFor(userId: string) {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(JSON.stringify({ user_id: userId, sub: userId })).toString("base64url");
  return `${header}.${payload}.forged-invalid-signature`;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Google Gemini per-user encrypted API key & isolation routes", () => {
  it("rejects unauthenticated API key save (requires active Star user identity)", async () => {
    const res = await sessionPatch(
      new NextRequest("http://localhost:3000/api/providers/google/session", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ apiKey: "AIzaSy-unauth-attempt" }),
      }),
    );
    expect(res.status).toBe(401);
  });

  it("encrypts Alice's Gemini API key with AES-256-GCM and strictly blocks Bob", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline test"));
    const aliceJwt = jwtFor("google-user-alice");
    const bobJwt = jwtFor("google-user-bob");

    const patchRes = await sessionPatch(
      new NextRequest("http://localhost:3000/api/providers/google/session", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${aliceJwt}`,
        },
        body: JSON.stringify({ apiKey: "AIzaSyAlicePersonalSecretKey888" }),
      }),
    );
    expect(patchRes.status).toBe(200);
    const patchJson = await patchRes.json();
    expect(patchJson.session.connected).toBe(true);
    expect(patchJson.session.hasApiKey).toBe(true);
    expect(patchJson.session.apiKeyPreview).toBe("AIz***888");
    expect(patchJson.session.ownerBound).toBe(true);
    expect(patchJson.session.encryptedStorage).toBe("aes-256-gcm");
    expect(JSON.stringify(patchJson)).not.toContain("AIzaSyAlicePersonalSecretKey888");

    const cookieA = patchRes.cookies.get(GOOGLE_AI_SPEC.sessionCookieName)?.value ?? "";
    expect(cookieA.startsWith("v2.")).toBe(true);
    expect(cookieA).not.toContain("AIzaSyAlicePersonalSecretKey888");

    // Alice can fetch her Gemini models
    const aliceModels = await modelsGet(
      new NextRequest("http://localhost:3000/api/providers/google/models", {
        headers: {
          Cookie: `${GOOGLE_AI_SPEC.sessionCookieName}=${cookieA}`,
          Authorization: `Bearer ${aliceJwt}`,
        },
      }),
    );
    expect(aliceModels.status).toBe(200);
    const aliceModelsJson = await aliceModels.json();
    expect(aliceModelsJson.models.some((m: { id: string }) => m.id === "gemini-2.5-pro")).toBe(true);

    // Bob presenting Alice's cookie MUST be denied (disconnected / 401)
    const bobSess = await sessionGet(
      new NextRequest("http://localhost:3000/api/providers/google/session", {
        headers: {
          Cookie: `${GOOGLE_AI_SPEC.sessionCookieName}=${cookieA}`,
          Authorization: `Bearer ${bobJwt}`,
        },
      }),
    );
    const bobSessJson = await bobSess.json();
    expect(bobSessJson.session.connected).toBe(false);
    expect(bobSessJson.session.hasApiKey).toBe(false);

    const bobModels = await modelsGet(
      new NextRequest("http://localhost:3000/api/providers/google/models", {
        headers: {
          Cookie: `${GOOGLE_AI_SPEC.sessionCookieName}=${cookieA}`,
          Authorization: `Bearer ${bobJwt}`,
        },
      }),
    );
    expect(bobModels.status).toBe(401);

    const delRes = await sessionDelete();
    const delJson = await delRes.json();
    expect(delJson.session.connected).toBe(false);
  });

  it("rejects forged/unsigned JWTs and prefers HttpOnly star_session cookie over Authorization header", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline test"));
    const aliceJwt = jwtFor("google-user-alice");
    const bobJwt = jwtFor("google-user-bob");
    const forgedAliceJwt = forgedJwtFor("google-user-alice");

    // Forged JWT must be rejected on write
    const forgedPatch = await sessionPatch(
      new NextRequest("http://localhost:3000/api/providers/google/session", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${forgedAliceJwt}`,
        },
        body: JSON.stringify({ apiKey: "AIzaSyForgedAttempt999" }),
      }),
    );
    expect(forgedPatch.status).toBe(401);

    // Valid Alice session
    const patchRes = await sessionPatch(
      new NextRequest("http://localhost:3000/api/providers/google/session", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Cookie: `star_session=${aliceJwt}`,
        },
        body: JSON.stringify({ apiKey: "AIzaSyAliceHttpOnlySecret123" }),
      }),
    );
    expect(patchRes.status).toBe(200);
    const cookieA = patchRes.cookies.get(GOOGLE_AI_SPEC.sessionCookieName)?.value ?? "";

    // Forged JWT presenting Alice's cookie must be denied
    const forgedSess = await sessionGet(
      new NextRequest("http://localhost:3000/api/providers/google/session", {
        headers: {
          Cookie: `${GOOGLE_AI_SPEC.sessionCookieName}=${cookieA}`,
          Authorization: `Bearer ${forgedAliceJwt}`,
        },
      }),
    );
    expect((await forgedSess.json()).session.connected).toBe(false);

    // HttpOnly star_session (Bob) takes precedence over Authorization header (Alice)
    const conflictingSess = await sessionGet(
      new NextRequest("http://localhost:3000/api/providers/google/session", {
        headers: {
          Cookie: `${GOOGLE_AI_SPEC.sessionCookieName}=${cookieA}; star_session=${bobJwt}`,
          Authorization: `Bearer ${aliceJwt}`,
        },
      }),
    );
    expect((await conflictingSess.json()).session.connected).toBe(false);
  });
});
