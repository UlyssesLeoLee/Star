import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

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
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("covers /api/agents proxy success and 502 unreachable", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetchMock);

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify([{ id: "ag-1" }]), { status: 200 }));
    const ok = await agentsGet();
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual([{ id: "ag-1" }]);

    // Upstream response without content-type falls back to application/json
    fetchMock.mockResolvedValueOnce({
      status: 200,
      text: async () => "[]",
      headers: { get: () => null },
    } as unknown as Response);
    const noCt = await agentsGet();
    expect(noCt.headers.get("content-type")).toBe("application/json");

    fetchMock.mockRejectedValueOnce(new Error("ECONNREFUSED"));
    const fail = await agentsGet();
    expect(fail.status).toBe(502);
    expect(await fail.json()).toMatchObject({ error: "agent_runtime_unreachable" });
  });

  it("covers annotations, api-keys, arg/edges, auth/public-config, and cli-profiles", async () => {
    expect((await annotationsGet()).status).toBe(200);
    const annPost = await annotationsPost(
      new NextRequest("http://localhost:3000/api/annotations", {
        method: "POST",
        body: JSON.stringify({ note: "hi" }),
      }),
    );
    expect(annPost.status).toBe(201);

    const keysList = await apiKeysGet();
    expect(keysList.status).toBe(200);
    const existingKeys = (await keysList.json()) as unknown[];
    expect(
      (
        await apiKeysPost(
          new NextRequest("http://localhost:3000/api/api-keys", {
            method: "POST",
            body: JSON.stringify({ invalid: true }),
          }),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await apiKeysPost(
          new NextRequest("http://localhost:3000/api/api-keys", {
            method: "POST",
            body: JSON.stringify(existingKeys[0]),
          }),
        )
      ).status,
    ).toBe(201);
    expect(
      await (
        await apiKeyDelete(new NextRequest("http://localhost:3000/api/api-keys/k1"), {
          params: Promise.resolve({ id: "k1" }),
        })
      ).json(),
    ).toEqual({ id: "k1", deleted: true });

    expect(await (await argEdgesGet()).json()).toEqual([]);
    expect(
      (
        await argEdgesPost(
          new NextRequest("http://localhost:3000/api/arg/edges", {
            method: "POST",
            body: JSON.stringify({ id: "e1" }),
          }),
        )
      ).status,
    ).toBe(201);
    expect(
      (
        await argEdgeGet(new NextRequest("http://localhost:3000/api/arg/edges/e1"), {
          params: Promise.resolve({ id: "e1" }),
        })
      ).status,
    ).toBe(404);
    expect(
      await (
        await argEdgePatch(
          new NextRequest("http://localhost:3000/api/arg/edges/e1", {
            method: "PATCH",
            body: JSON.stringify({ weight: 2 }),
          }),
          { params: Promise.resolve({ id: "e1" }) },
        )
      ).json(),
    ).toEqual({ id: "e1", weight: 2 });
    expect(
      await (
        await argEdgeDelete(new NextRequest("http://localhost:3000/api/arg/edges/e1"), {
          params: Promise.resolve({ id: "e1" }),
        })
      ).json(),
    ).toEqual({ id: "e1", archived: true });

    vi.stubEnv("NEXT_PUBLIC_GOOGLE_CLIENT_ID", "google-client-123");
    const cfgRes = await publicConfigGet();
    expect(await cfgRes.json()).toEqual({ google_client_id: "google-client-123" });
    vi.stubEnv("NEXT_PUBLIC_GOOGLE_CLIENT_ID", "");
    expect(await (await publicConfigGet()).json()).toEqual({ google_client_id: null });

    const profilesRes = await cliProfilesGet();
    expect(profilesRes.status).toBe(200);
    const profiles = (await profilesRes.json()) as unknown[];
    expect(
      (
        await cliProfilesPost(
          new NextRequest("http://localhost:3000/api/cli-profiles", {
            method: "POST",
            body: JSON.stringify({ bad: true }),
          }),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await cliProfilesPost(
          new NextRequest("http://localhost:3000/api/cli-profiles", {
            method: "POST",
            body: JSON.stringify(profiles[0]),
          }),
        )
      ).status,
    ).toBe(201);
    expect(
      await (
        await cliProfilePatch(
          new NextRequest("http://localhost:3000/api/cli-profiles/cp1", {
            method: "PATCH",
            body: JSON.stringify({ name: "updated" }),
          }),
          { params: Promise.resolve({ id: "cp1" }) },
        )
      ).json(),
    ).toEqual({ id: "cp1", name: "updated" });
    expect(
      await (
        await cliProfileDelete(new NextRequest("http://localhost:3000/api/cli-profiles/cp1"), {
          params: Promise.resolve({ id: "cp1" }),
        })
      ).json(),
    ).toEqual({ id: "cp1", deleted: true });
  });

  it("covers comments, design-artifacts, notifications (410), rbac, validation, workspaces, and run-directory prod", async () => {
    expect((await commentsGet()).status).toBe(200);
    expect(
      (
        await commentsPost(
          new NextRequest("http://localhost:3000/api/comments", {
            method: "POST",
            body: JSON.stringify({ text: "lgtm" }),
          }),
        )
      ).status,
    ).toBe(201);

    expect((await designArtifactsGet()).status).toBe(200);
    expect(
      (
        await designArtifactsPost(
          new NextRequest("http://localhost:3000/api/design-artifacts", {
            method: "POST",
            body: JSON.stringify({ title: "doc" }),
          }),
        )
      ).status,
    ).toBe(201);
    expect(
      await (
        await designArtifactPatch(
          new NextRequest("http://localhost:3000/api/design-artifacts/da1", {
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
      (await notificationIdPatch(new NextRequest("http://localhost:3000/api/notifications/n1"))).status,
    ).toBe(410);

    expect((await rbacRolesGet(new NextRequest("http://localhost:3000/api/rbac/roles"))).status).toBe(200);
    expect(
      (
        await rbacRolesGet(
          new NextRequest("http://localhost:3000/api/rbac/roles?tenant_id=ten-acme"),
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await rbacRolesPost(
          new NextRequest("http://localhost:3000/api/rbac/roles", {
            method: "POST",
            body: JSON.stringify({ role: "reviewer" }),
          }),
        )
      ).status,
    ).toBe(201);

    expect((await validationResultsGet()).status).toBe(200);
    expect(
      (
        await validationResultsPost(
          new NextRequest("http://localhost:3000/api/validation/results", {
            method: "POST",
            body: JSON.stringify({ passed: true }),
          }),
        )
      ).status,
    ).toBe(201);

    const wsList = await workspacesGet();
    expect(wsList.status).toBe(200);
    const firstWs = ((await wsList.json()) as Array<{ id: string }>)[0];
    expect(
      (
        await workspacesPost(
          new NextRequest("http://localhost:3000/api/workspaces", {
            method: "POST",
            body: JSON.stringify({ name: "ws-new" }),
          }),
        )
      ).status,
    ).toBe(201);
    expect(
      (
        await workspaceIdGet(new NextRequest(`http://localhost:3000/api/workspaces/${firstWs.id}`), {
          params: Promise.resolve({ id: firstWs.id }),
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await workspaceIdGet(new NextRequest("http://localhost:3000/api/workspaces/missing"), {
          params: Promise.resolve({ id: "missing" }),
        })
      ).status,
    ).toBe(404);

    vi.stubEnv("NODE_ENV", "production");
    expect((await runDirectoryGet()).status).toBe(401);
  });
});
