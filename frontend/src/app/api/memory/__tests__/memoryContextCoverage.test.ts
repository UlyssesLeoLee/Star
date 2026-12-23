import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { saveCollection } from "@/lib/server/edgeStateStore";
import {
  MAX_MEMORY_PER_ACTOR,
  MAX_MEMORY_STORE_ENTRIES,
  _resetMemoryStoreForTests,
  memoriesById,
  normalizeMemoryTags,
  pruneMemoriesIfNeeded,
} from "../_store";
import { DELETE as memoryDelete, GET as memoryGet, POST as memoryPost } from "../route";
import { POST as contextPost } from "../../context/route";

const TEST_SECRET = "test-memory-context-secret-32-chars!!";

function makeBearerJwt(actorId: string): string {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      sub: actorId,
      user_id: actorId,
      roles: ["member"],
      exp: Math.floor(Date.now() / 1000) + 3600,
    }),
  ).toString("base64url");
  const sig = crypto.createHmac("sha256", TEST_SECRET).update(`${header}.${payload}`).digest("base64url");
  return `${header}.${payload}.${sig}`;
}

function authReq(url: string, actorId: string, init: RequestInit = {}): NextRequest {
  const merged = new Headers(init.headers);
  merged.set("Authorization", `Bearer ${makeBearerJwt(actorId)}`);
  return new NextRequest(url, { ...init, headers: merged });
}

describe("memory & context APIs thorough branch & hydration coverage", () => {
  const tempDirs: string[] = [];

  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("STAR_SESSION_SECRET", TEST_SECRET);
    _resetMemoryStoreForTests();
  });

  afterEach(() => {
    _resetMemoryStoreForTests();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("validates GET scope, POST body/scope/taskCard/sourceOrigin/content/size, tag caps, and DELETE JSON body", async () => {
    const badGetScope = await memoryGet(authReq("http://localhost:3000/api/memory?scope=team", "m1"));
    expect(badGetScope.status).toBe(400);
    expect((await badGetScope.json()).error).toBe("INVALID_SCOPE");

    for (const [body, expectedError, expectedStatus] of [
      ["{broken", "INVALID_JSON", 400],
      ["null", "INVALID_BODY", 400],
      [JSON.stringify({ scope: "workspace", sourceOrigin: "ui", content: "x" }), "INVALID_SCOPE", 400],
      [JSON.stringify({ scope: "task_card", sourceOrigin: "ui", content: "x" }), "MISSING_TASK_CARD_ID", 400],
      [JSON.stringify({ scope: "user_global", sourceOrigin: "   ", content: "x" }), "MISSING_SOURCE_ORIGIN", 400],
      [JSON.stringify({ scope: "user_global", sourceOrigin: 123, content: "x" }), "MISSING_SOURCE_ORIGIN", 400],
      [JSON.stringify({ scope: "user_global", sourceOrigin: "ui", content: "   " }), "MISSING_CONTENT", 400],
      [JSON.stringify({ scope: "user_global", sourceOrigin: "ui", content: 123 }), "MISSING_CONTENT", 400],
      [
        JSON.stringify({ scope: "user_global", sourceOrigin: "ui", content: "a".repeat(20_000) }),
        "PAYLOAD_TOO_LARGE",
        413,
      ],
    ] as const) {
      const res = await memoryPost(
        authReq("http://localhost:3000/api/memory", "m1", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body,
        }),
      );
      expect(res.status).toBe(expectedStatus);
      expect((await res.json()).error).toBe(expectedError);
    }

    const noisyTags = ["alpha", 123, "alpha", "  ", ...Array.from({ length: 40 }, (_, i) => `tag-${i}`)];
    const createRes = await memoryPost(
      authReq("http://localhost:3000/api/memory", "m1", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: "rec-1",
          scope: "task_card",
          taskCardId: "card-77",
          sourceOrigin: "canvas",
          content: "Pinned decision",
          tags: noisyTags,
        }),
      }),
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()).memory;
    expect(created.tags.length).toBe(32);
    expect(created.taskCardId).toBe("card-77");

    expect(normalizeMemoryTags("not-an-array")).toEqual([]);

    const promoteRes = await memoryPost(
      authReq("http://localhost:3000/api/memory", "m1", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: "rec-1",
          scope: "user_global",
          sourceOrigin: "canvas",
          content: "Promoted global rule",
        }),
      }),
    );
    expect(promoteRes.status).toBe(200);
    expect((await promoteRes.json()).memory.taskCardId).toBeUndefined();

    // Omitted scope defaults to user_global + DELETE via query param + explicit non-existent id update creates
    const omittedScopeRes = await memoryPost(
      authReq("http://localhost:3000/api/memory", "m1", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: "explicit-new-id", sourceOrigin: "chat", content: "Default scope" }),
      }),
    );
    expect(omittedScopeRes.status).toBe(201);
    const delQuery = await memoryDelete(
      authReq("http://localhost:3000/api/memory?id=explicit-new-id", "m1", { method: "DELETE" }),
    );
    expect(delQuery.status).toBe(200);

    const missingIdDel = await memoryDelete(
      authReq("http://localhost:3000/api/memory", "m1", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: "{bad",
      }),
    );
    expect(missingIdDel.status).toBe(400);
    expect((await missingIdDel.json()).error).toBe("MISSING_ID");

    const delJson = await memoryDelete(
      authReq("http://localhost:3000/api/memory", "m1", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: "rec-1" }),
      }),
    );
    expect(delJson.status).toBe(200);
    expect((await delJson.json()).deleted).toBe(true);
  });

  it("prunes actor records above MAX_MEMORY_PER_ACTOR and global records above MAX_MEMORY_STORE_ENTRIES", () => {
    for (let i = 0; i < MAX_MEMORY_PER_ACTOR + 10; i += 1) {
      const ts = new Date(1_700_000_000_000 + i).toISOString();
      memoriesById.set(`a1-${i}`, {
        id: `a1-${i}`,
        ownerActorId: "actor-heavy",
        scope: "user_global",
        sourceOrigin: "test",
        content: `entry ${i}`,
        tags: [],
        createdAt: ts,
        updatedAt: ts,
      });
    }
    pruneMemoriesIfNeeded("actor-heavy");
    const actorCount = [...memoriesById.values()].filter((r) => r.ownerActorId === "actor-heavy").length;
    expect(actorCount).toBe(MAX_MEMORY_PER_ACTOR - 1);

    for (let i = 0; i < MAX_MEMORY_STORE_ENTRIES + 20; i += 1) {
      const ts = new Date(1_700_000_100_000 + i).toISOString();
      memoriesById.set(`g-${i}`, {
        id: `g-${i}`,
        ownerActorId: `actor-${i}`,
        scope: "user_global",
        sourceOrigin: "test",
        content: `global ${i}`,
        tags: [],
        createdAt: ts,
        updatedAt: ts,
      });
    }
    pruneMemoriesIfNeeded("actor-new");
    pruneMemoriesIfNeeded();
    expect(memoriesById.size).toBe(MAX_MEMORY_STORE_ENTRIES - 1);
  });

  it("hydrates persisted memory_records from local_file store and handles context validation/filtering", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "star-mem-hyd-"));
    tempDirs.push(tmpDir);
    vi.stubEnv("STAR_EDGE_STATE_DIR", tmpDir);

    await saveCollection("memory_records", [
      {
        id: "persisted-global",
        ownerActorId: "m-hyd",
        scope: "user_global",
        sourceOrigin: "seed",
        content: "Remember TypeScript strict mode",
        tags: ["ts", "architecture"],
        createdAt: new Date(1000).toISOString(),
        updatedAt: new Date(1000).toISOString(),
      },
      {
        id: "persisted-global-2",
        ownerActorId: "m-hyd",
        scope: "user_global",
        sourceOrigin: "design-doc",
        content: "Prefer deterministic tests",
        tags: ["qa"],
        createdAt: new Date(1500).toISOString(),
        updatedAt: new Date(1500).toISOString(),
      },
      {
        id: "persisted-card",
        ownerActorId: "m-hyd",
        scope: "task_card",
        taskCardId: "card-A",
        sourceOrigin: "seed",
        content: "Card A only constraint",
        tags: [],
        createdAt: new Date(2000).toISOString(),
        updatedAt: new Date(2000).toISOString(),
      },
    ]);

    vi.resetModules();
    const freshStore = await import("@/lib/server/edgeStateStore");
    const freshMemoryRoute = await import("../route");
    const freshContextRoute = await import("../../context/route");

    const [r1, r2, rQueryOrigin, rQueryTag, rQueryMiss] = await Promise.all([
      freshMemoryRoute.GET(authReq("http://localhost:3000/api/memory?scope=user_global", "m-hyd")),
      freshMemoryRoute.GET(authReq("http://localhost:3000/api/memory?scope=task_card&taskCardId=card-A", "m-hyd")),
      freshMemoryRoute.GET(authReq("http://localhost:3000/api/memory?q=design-doc", "m-hyd")),
      freshMemoryRoute.GET(authReq("http://localhost:3000/api/memory?q=architecture", "m-hyd")),
      freshMemoryRoute.GET(authReq("http://localhost:3000/api/memory?q=nonexistent-term", "m-hyd")),
    ]);
    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect((await r1.json()).memories.length).toBe(2);
    expect((await r2.json()).memories.length).toBe(1);
    expect((await rQueryOrigin.json()).memories.length).toBe(1);
    expect((await rQueryTag.json()).memories.length).toBe(1);
    expect((await rQueryMiss.json()).memories.length).toBe(0);

    // Cover non-blocking persist .catch(() => {}) in memory/route.ts
    vi.spyOn(freshStore, "saveCollection").mockRejectedValueOnce(new Error("io"));
    const persistErr = await freshMemoryRoute.POST(
      authReq("http://localhost:3000/api/memory", "m-hyd", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sourceOrigin: "ui", content: "persist catch" }),
      }),
    );
    expect(persistErr.status).toBe(201);

    for (const [body, expectedError] of [
      ["{bad", "INVALID_JSON"],
      ["null", "INVALID_BODY"],
      [JSON.stringify({ sources: "not-array" }), "INVALID_SOURCES"],
      [JSON.stringify({ sources: [123] }), "INVALID_SOURCE_ITEM"],
      [JSON.stringify({ sources: [{ content: 123 }] }), "INVALID_SOURCE_ITEM"],
    ] as const) {
      const res = await freshContextRoute.POST(
        authReq("http://localhost:3000/api/context", "m-hyd", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body,
        }),
      );
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe(expectedError);
    }

    const filtered = await freshContextRoute.POST(
      authReq("http://localhost:3000/api/context", "m-hyd", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          includeUserGlobal: true,
          taskCardId: "card-B",
          sources: [{ id: "u1", label: "Spec", kind: "doc", content: "Extra spec" }],
        }),
      }),
    );
    expect(filtered.status).toBe(200);
    const ctx = await filtered.json();
    expect(ctx.stats.sourceCount).toBe(4);
    expect(JSON.stringify(ctx)).not.toContain("Card A only constraint");
  });

  it("enforces ContextBoundsV1 source count and input bytes limits with 413 PAYLOAD_TOO_LARGE", async () => {
    const tooManySources = Array.from({ length: 17 }, (_, i) => ({
      sourceOrigin: `src-${i}`,
      content: "item",
    }));
    const countRes = await contextPost(
      authReq("http://localhost:3000/api/context", "m1", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sources: tooManySources }),
      }),
    );
    expect(countRes.status).toBe(413);
    expect((await countRes.json()).error).toBe("PAYLOAD_TOO_LARGE");

    const bytesRes = await contextPost(
      authReq("http://localhost:3000/api/context", "m1", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sources: [{ label: "Spec", content: "p".repeat(70_000) }],
        }),
      }),
    );
    expect(bytesRes.status).toBe(413);
    expect((await bytesRes.json()).error).toBe("PAYLOAD_TOO_LARGE");
  });
});
