import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GOOGLE_AI_SPEC } from "../../_shared/accountSession";
import { GET as sessionGet, PATCH as sessionPatch, DELETE as sessionDelete } from "../session/route";
import { GET as modelsGet } from "../models/route";

function jwtFor(userId: string) {
  const payload = Buffer.from(JSON.stringify({ user_id: userId, sub: userId })).toString("base64url");
  return `hdr.${payload}.sig`;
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
});
