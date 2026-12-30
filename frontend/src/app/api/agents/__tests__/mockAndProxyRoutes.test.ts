import crypto from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const TEST_SESSION_SECRET = "test-secret-mock-and-proxy-routes";

function mintTestJwt(role = "admin"): string {
  const now = Math.floor(Date.now() / 1000);
  const b64u = (obj: Record<string, unknown>) =>
    Buffer.from(JSON.stringify(obj)).toString("base64url");
  const header = b64u({ alg: "HS256", typ: "JWT" });
  const payload = b64u({
    sub: "usr-mock-test",
    user_id: "usr-mock-test",
    tenant_id: "ten-mock-test",
    email: role === "super_admin" ? "lidian727@gmail.com" : "mock@star.local",
    role,
    roles: role === "super_admin" ? ["super_admin", "platform_operator"] : ["user"],
    iat: now,
    exp: now + 3600,
  });
  const sig = crypto
    .createHmac("sha256", TEST_SESSION_SECRET)
    .update(`${header}.${payload}`)
    .digest("base64url");
  return `${header}.${payload}.${sig}`;
}

function authedReq(url: string, init?: RequestInit, role = "admin"): NextRequest {
  const token = mintTestJwt(role);
  const headers = new Headers(init?.headers);
  headers.set("cookie", `star_session=${token}`);
  headers.set("authorization", `Bearer ${token}`);
  return new NextRequest(url, { ...init, headers } as never);
}

import { GET as agentsGet } from "../../agents/route";
import { GET as annotationsGet, POST as annotationsPost } from "../../annotations/route";
import { GET as apiKeysGet, POST as apiKeysPost } from "../../api-keys/route";
import { DELETE as apiKeyDelete } from "../../api-keys/[id]/route";
import { GET as argEdgesGet, POST as argEdgesPost } from "../../arg/edges/route";
import {
  DELETE as argEdgeDelete,
  GET as argEdgeGet,
  PATCH as argEdgePatch,
} from "../../arg/edges/[id]/route";
import { GET as publicConfigGet } from "../../auth/public-config/route";
import { GET as cliProfilesGet, POST as cliProfilesPost } from "../../cli-profiles/route";
import { DELETE as cliProfileDelete, PATCH as cliProfilePatch } from "../../cli-profiles/[id]/route";
import { GET as commentsGet, POST as commentsPost } from "../../comments/route";
import { GET as designArtifactsGet, POST as designArtifactsPost } from "../../design-artifacts/route";
import { PATCH as designArtifactPatch } from "../../design-artifacts/[id]/route";
import { GET as notificationsGet } from "../../notifications/route";
import { GET as notificationIdGet, PATCH as notificationIdPatch } from "../../notifications/[id]/route";
import { GET as rbacRolesGet, POST as rbacRolesPost } from "../../rbac/roles/route";
import { GET as runDirectoryGet } from "../../run-directory/route";
import { GET as validationResultsGet, POST as validationResultsPost } from "../../validation/results/route";
import { GET as workspacesGet, POST as workspacesPost } from "../../workspaces/route";
import { GET as workspaceIdGet } from "../../workspaces/[id]/route";

describe("remaining API route handlers coverage", () => {
  beforeEach(() => {
    vi.stubEnv("STAR_SESSION_SECRET", TEST_SESSION_SECRET);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("covers /api/agents fail-closed 401, proxy success, and 502 unreachable", async () => {
    expect((await agentsGet()).status).toBe(401);

    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetchMock);

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify([{ id: "ag-1" }]), { status: 200 }));
    const ok = await agentsGet(authedReq("http://localhost:3000/api/agents"));
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual([{ id: "ag-1" }]);

    // Upstream response without content-type falls back to application/json
    fetchMock.mockResolvedValueOnce({
      status: 200,
      text: async () => "[]",
      headers: { get: () => null },
    } as unknown as Response);
    const noCt = await agentsGet(authedReq("http://localhost:3000/api/agents"));
    expect(noCt.headers.get("content-type")).toBe("application/json");

    fetchMock.mockRejectedValueOnce(new Error("ECONNREFUSED"));
    const fail = await agentsGet(authedReq("http://localhost:3000/api/agents"));
    expect(fail.status).toBe(502);
    expect(await fail.json()).toMatchObject({ error: "agent_runtime_unreachable" });
  });

  it("covers annotations, api-keys, arg/edges, auth/public-config, and cli-profiles", async () => {
    expect((await annotationsGet()).status).toBe(401);
    expect((await annotationsGet(authedReq("http://localhost:3000/api/annotations"))).status).toBe(200);
    const annPost = await annotationsPost(
      authedReq("http://localhost:3000/api/annotations", {
        method: "POST",
        body: JSON.stringify({ note: "hi" }),
      }),
    );
    expect(annPost.status).toBe(201);

    const keysList = await apiKeysGet(authedReq("http://localhost:3000/api/api-keys"));
    expect(keysList.status).toBe(200);
    const existingKeys = (await keysList.json()) as unknown[];
    expect(
      (
        await apiKeysPost(
          authedReq("http://localhost:3000/api/api-keys", {
            method: "POST",
            body: JSON.stringify({ invalid: true }),
          }),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await apiKeysPost(
          authedReq("http://localhost:3000/api/api-keys", {
            method: "POST",
            body: JSON.stringify(
              existingKeys[0] ?? {
                id: "k-test",
                provider: "openai",
                label: "Test Key",
                mode: "encrypted_rust",
                preview: "sk-...test",
                createdAt: "2026-12-27T00:00:00Z",
              },
            ),
          }),
        )
      ).status,
    ).toBe(201);
    expect(
      await (
        await apiKeyDelete(authedReq("http://localhost:3000/api/api-keys/k1"), {
          params: Promise.resolve({ id: "k1" }),
        })
      ).json(),
    ).toEqual({ id: "k1", deleted: true });

    expect(await (await argEdgesGet(authedReq("http://localhost:3000/api/arg/edges"))).json()).toEqual([]);
    expect(
      (
        await argEdgesPost(
          authedReq("http://localhost:3000/api/arg/edges", {
            method: "POST",
            body: JSON.stringify({ id: "e1" }),
          }),
        )
      ).status,
    ).toBe(201);
    expect(
      (
        await argEdgeGet(authedReq("http://localhost:3000/api/arg/edges/e1"), {
          params: Promise.resolve({ id: "e1" }),
        })
      ).status,
    ).toBe(404);
    expect(
      await (
        await argEdgePatch(
          authedReq("http://localhost:3000/api/arg/edges/e1", {
            method: "PATCH",
            body: JSON.stringify({ weight: 2 }),
          }),
          { params: Promise.resolve({ id: "e1" }) },
        )
      ).json(),
    ).toEqual({ id: "e1", weight: 2 });
    expect(
      await (
        await argEdgeDelete(authedReq("http://localhost:3000/api/arg/edges/e1"), {
          params: Promise.resolve({ id: "e1" }),
        })
      ).json(),
    ).toEqual({ id: "e1", archived: true });

    vi.stubEnv("NEXT_PUBLIC_GOOGLE_CLIENT_ID", "google-client-123");
    const cfgRes = await publicConfigGet();
    expect(await cfgRes.json()).toEqual({ google_client_id: "google-client-123" });
    vi.stubEnv("NEXT_PUBLIC_GOOGLE_CLIENT_ID", "");
    expect(await (await publicConfigGet()).json()).toEqual({ google_client_id: null });

    const profilesRes = await cliProfilesGet(authedReq("http://localhost:3000/api/cli-profiles"));
    expect(profilesRes.status).toBe(200);
    const profiles = (await profilesRes.json()) as unknown[];
    expect(
      (
        await cliProfilesPost(
          authedReq("http://localhost:3000/api/cli-profiles", {
            method: "POST",
            body: JSON.stringify({ bad: true }),
          }),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await cliProfilesPost(
          authedReq("http://localhost:3000/api/cli-profiles", {
            method: "POST",
            body: JSON.stringify(
              profiles[0] ?? {
                id: "cp-test",
                name: "Codex",
                kind: "codex",
                command: "codex",
                args: "",
                env: "",
                worktreeBinding: "auto",
                enabled: true,
                hasApiKey: false,
              },
            ),
          }),
        )
      ).status,
    ).toBe(201);
    expect(
      await (
        await cliProfilePatch(
          authedReq("http://localhost:3000/api/cli-profiles/cp1", {
            method: "PATCH",
            body: JSON.stringify({ name: "updated" }),
          }),
          { params: Promise.resolve({ id: "cp1" }) },
        )
      ).json(),
    ).toEqual({ id: "cp1", name: "updated" });
    expect(
      await (
        await cliProfileDelete(authedReq("http://localhost:3000/api/cli-profiles/cp1"), {
          params: Promise.resolve({ id: "cp1" }),
        })
      ).json(),
    ).toEqual({ id: "cp1", deleted: true });
  });

  it("covers comments, design-artifacts, notifications (410), rbac, validation, workspaces, and run-directory prod", async () => {
    expect((await commentsGet()).status).toBe(401);
    expect((await commentsGet(authedReq("http://localhost:3000/api/comments"))).status).toBe(200);
    expect(
      (
        await commentsPost(
          authedReq("http://localhost:3000/api/comments", {
            method: "POST",
            body: JSON.stringify({ text: "lgtm" }),
          }),
        )
      ).status,
    ).toBe(201);

    expect((await designArtifactsGet(authedReq("http://localhost:3000/api/design-artifacts"))).status).toBe(200);
    expect(
      (
        await designArtifactsPost(
          authedReq("http://localhost:3000/api/design-artifacts", {
            method: "POST",
            body: JSON.stringify({ title: "doc" }),
          }),
        )
      ).status,
    ).toBe(201);
    expect(
      await (
        await designArtifactPatch(
          authedReq("http://localhost:3000/api/design-artifacts/da1", {
            method: "PATCH",
            body: JSON.stringify({ status: "approved" }),
          }),
          { params: Promise.resolve({ id: "da1" }) },
        )
      ).json(),
    ).toEqual({ id: "da1", status: "approved" });

    expect(notificationsGet().status).toBe(410);
    expect((await notificationIdGet()).status).toBe(410);
    expect(
      (await notificationIdPatch(authedReq("http://localhost:3000/api/notifications/n1"))).status,
    ).toBe(410);

    expect((await rbacRolesGet(authedReq("http://localhost:3000/api/rbac/roles"))).status).toBe(200);
    expect(
      (
        await rbacRolesGet(
          authedReq("http://localhost:3000/api/rbac/roles?tenant_id=ten-acme"),
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await rbacRolesPost(
          authedReq("http://localhost:3000/api/rbac/roles", {
            method: "POST",
            body: JSON.stringify({ role: "reviewer" }),
          }),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await rbacRolesPost(
          authedReq(
            "http://localhost:3000/api/rbac/roles",
            {
              method: "POST",
              body: JSON.stringify({ role: "reviewer" }),
            },
            "super_admin",
          ),
        )
      ).status,
    ).toBe(201);

    expect((await validationResultsGet(authedReq("http://localhost:3000/api/validation/results"))).status).toBe(200);
    expect(
      (
        await validationResultsPost(
          authedReq("http://localhost:3000/api/validation/results", {
            method: "POST",
            body: JSON.stringify({ passed: true }),
          }),
        )
      ).status,
    ).toBe(201);

    const wsList = await workspacesGet(authedReq("http://localhost:3000/api/workspaces"));
    expect(wsList.status).toBe(200);
    const firstWs = ((await wsList.json()) as Array<{ id: string }>)[0];
    expect(
      (
        await workspacesPost(
          authedReq("http://localhost:3000/api/workspaces", {
            method: "POST",
            body: JSON.stringify({ name: "ws-new" }),
          }),
        )
      ).status,
    ).toBe(201);
    if (firstWs) {
      expect(
        (
          await workspaceIdGet(authedReq(`http://localhost:3000/api/workspaces/${firstWs.id}`), {
            params: Promise.resolve({ id: firstWs.id }),
          })
        ).status,
      ).toBe(200);
    }
    expect(
      (
        await workspaceIdGet(authedReq("http://localhost:3000/api/workspaces/missing"), {
          params: Promise.resolve({ id: "missing" }),
        })
      ).status,
    ).toBe(404);

    vi.stubEnv("NODE_ENV", "production");
    expect((await runDirectoryGet()).status).toBe(401);
  });
});
