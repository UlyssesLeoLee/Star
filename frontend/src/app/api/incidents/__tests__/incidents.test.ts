import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { GET as listIncidents, POST as createIncident } from "../route";
import {
  GET as getIncident,
  PATCH as patchIncident,
  POST as postIncident,
} from "../[id]/route";
import { POST as autoRollbackPost } from "../[id]/auto-rollback/route";
import { appendSimulatedIncident, listSimulatedIncidents } from "../_shared";

describe("/api/incidents & _shared simulated capabilities", () => {
  it("lists incidents, rejects invalid source, creates and overwrites simulated records", async () => {
    const listRes = await listIncidents();
    expect(listRes.status).toBe(200);
    expect(listRes.headers.get("X-Star-Data-Source")).toBe("simulated");

    const badSource = await createIncident(
      new NextRequest("http://localhost:3000/api/incidents", {
        method: "POST",
        body: JSON.stringify({ source: "bogus" }),
      }),
    );
    expect(badSource.status).toBe(400);

    const created = await createIncident(
      new NextRequest("http://localhost:3000/api/incidents", {
        method: "POST",
        body: JSON.stringify({
          id: "inc-custom-1",
          source: "human_entry",
          title: "DB latency spike",
          description: "P99 > 2s",
          severity: "high",
        }),
      }),
    );
    expect(created.status).toBe(201);
    const createdJson = await created.json();
    expect(createdJson.id).toBe("inc-custom-1");
    expect(createdJson.simulated).toBe(true);

    // Default fields + duplicate ID overwrite + capacity cap (200)
    const webhookRes = await createIncident(
      new NextRequest("http://localhost:3000/api/incidents", {
        method: "POST",
        body: JSON.stringify({ source: "integration_webhook" }),
      }),
    );
    expect(webhookRes.status).toBe(201);

    appendSimulatedIncident({ id: "inc-custom-1", title: "Updated", simulated: true });
    for (let i = 0; i < 205; i += 1) {
      appendSimulatedIncident({ id: `inc-bulk-${i}`, simulated: true });
    }
    expect(listSimulatedIncidents().length).toBeLessThanOrEqual(200);
  });

  it("handles /api/incidents/[id] and auto-rollback unimplemented capability endpoints", async () => {
    // Re-seed one record so GET found path works even after bulk append
    appendSimulatedIncident({ id: "inc-lookup-1", simulated: true });

    const foundRes = await getIncident(
      new NextRequest("http://localhost:3000/api/incidents/inc-lookup-1"),
      { params: Promise.resolve({ id: "inc-lookup-1" }) },
    );
    expect(foundRes.status).toBe(200);

    const notFoundRes = await getIncident(
      new NextRequest("http://localhost:3000/api/incidents/missing-id"),
      { params: Promise.resolve({ id: "missing-id" }) },
    );
    expect(notFoundRes.status).toBe(404);

    const unimplGet = await getIncident(
      new NextRequest("http://localhost:3000/api/incidents/probe-production"),
      { params: Promise.resolve({ id: "probe-production" }) },
    );
    expect(unimplGet.status).toBe(404);

    const unimplPost = await postIncident(
      new NextRequest("http://localhost:3000/api/incidents/process-alert", { method: "POST" }),
      { params: Promise.resolve({ id: "process-alert" }) },
    );
    expect(unimplPost.status).toBe(404);

    const disallowedPost = await postIncident(
      new NextRequest("http://localhost:3000/api/incidents/inc-lookup-1", { method: "POST" }),
      { params: Promise.resolve({ id: "inc-lookup-1" }) },
    );
    expect(disallowedPost.status).toBe(405);

    const patched = await patchIncident(
      new NextRequest("http://localhost:3000/api/incidents/inc-lookup-1", {
        method: "PATCH",
        body: JSON.stringify({ status: "resolved" }),
      }),
      { params: Promise.resolve({ id: "inc-lookup-1" }) },
    );
    expect(patched.status).toBe(200);
    expect(await patched.json()).toEqual({ status: "resolved", id: "inc-lookup-1", simulated: true });

    const rollbackRes = await autoRollbackPost();
    expect(rollbackRes.status).toBe(404);
    expect(await rollbackRes.json()).toMatchObject({ capability: "auto-rollback" });

    // Malformed JSON fallback on POST and PATCH
    const badPostJson = await createIncident(
      new NextRequest("http://localhost:3000/api/incidents", {
        method: "POST",
        body: "{bad",
      }),
    );
    expect(badPostJson.status).toBe(400);

    const badPatchJson = await patchIncident(
      new NextRequest("http://localhost:3000/api/incidents/inc-lookup-1", {
        method: "PATCH",
        body: "{bad",
      }),
      { params: Promise.resolve({ id: "inc-lookup-1" }) },
    );
    expect(badPatchJson.status).toBe(200);
    expect(await badPatchJson.json()).toEqual({ id: "inc-lookup-1", simulated: true });
  });
});
