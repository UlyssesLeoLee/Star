// SPDX-License-Identifier: MIT OR Apache-2.0
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import {
  GET as getLocalSystemOps,
  POST as postLocalSystemOps,
} from "@/app/api/runtime/computer-use/route";
import {
  dispatchDesktopA2aTask,
  pullDocumentsFromDesktop,
  pushDocumentToDesktop,
} from "@/lib/office/desktopOfficeBridge";
import { useOfficeStore } from "@/lib/office/officeEngine";
import { useDeliveryStore } from "@/lib/delivery/deliveryStore";
import { useStore } from "@/lib/store";
import { starEventBus } from "@/lib/events/starEventBus";
import {
  _resetDefaultSubscribersForTests,
  ensureStarDomainSubscribers,
} from "@/lib/events/registerDefaultSubscribers";

describe("Local Computer Use Bridge & Desktop A2A Office Bidirectional Interop", () => {
  beforeEach(() => {
    _resetDefaultSubscribersForTests();
    starEventBus._resetForTests();
    useOfficeStore.setState({ documents: [], activeDocId: null });
    useDeliveryStore.setState({ records: [], selectedDeliveryId: null });
    useStore.setState({
      projects: [],
      worktrees: [],
      workItems: [],
      canvases: [],
      canvasElements: [],
      canvasConnectors: [],
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("enforces fail-closed cloud guard, host check, tool allowlist, and human approval gate on /api/runtime/computer-use", async () => {
    // 1. Cloud Vercel fail-closed
    vi.stubEnv("VERCEL", "1");
    const cloudGet = await getLocalSystemOps(
      new NextRequest("http://localhost:3000/api/runtime/computer-use", {
        headers: { host: "localhost:3000" },
      }),
    );
    expect(cloudGet.status).toBe(403);
    vi.unstubAllEnvs();

    // 2. Non-loopback host rejected
    const remoteHost = await getLocalSystemOps(
      new NextRequest("https://star-ca.vercel.app/api/runtime/computer-use", {
        headers: { host: "star-ca.vercel.app" },
      }),
    );
    expect(remoteHost.status).toBe(403);

    // 3. Disallowed VMIO tool rejected
    const badTool = await postLocalSystemOps(
      new NextRequest("http://127.0.0.1:3000/api/runtime/computer-use", {
        method: "POST",
        headers: { host: "127.0.0.1:3000", "Content-Type": "application/json" },
        body: JSON.stringify({ action: "vmio_call", tool: "shell_exec", approvedByHuman: true }),
      }),
    );
    expect(badTool.status).toBe(403);

    // 4. Mutating VMIO tool without human approval rejected
    const unapprovedVmio = await postLocalSystemOps(
      new NextRequest("http://127.0.0.1:3000/api/runtime/computer-use", {
        method: "POST",
        headers: { host: "127.0.0.1:3000", "Content-Type": "application/json" },
        body: JSON.stringify({ action: "vmio_call", tool: "vmio_mouse_click", approvedByHuman: false }),
      }),
    );
    expect(unapprovedVmio.status).toBe(403);

    // 5. build_msi / install_msi / launch_app require approvedByHuman=true
    for (const action of ["build_msi", "install_msi", "launch_app"]) {
      const res = await postLocalSystemOps(
        new NextRequest("http://127.0.0.1:3000/api/runtime/computer-use", {
          method: "POST",
          headers: { host: "127.0.0.1:3000", "Content-Type": "application/json" },
          body: JSON.stringify({ action, approvedByHuman: false }),
        }),
      );
      expect(res.status).toBe(403);
    }
  });

  it("synchronizes documents bidirectionally with Desktop 19420 and propagates officeDoc.updated to Canvas & Delivery", async () => {
    ensureStarDomainSubscribers();
    const project = useStore.getState().addProject({
      name: "A2A Office Project",
      key: "A2AO",
      visibility: "private",
    });
    const doc = useOfficeStore.getState().createDocument("writer", "架构规格书", project.id);
    useDeliveryStore.getState().recordDelivery({
      projectId: project.id,
      workItemId: "wi-a2ao-1",
      workItemKey: "A2AO-1",
      title: "架构规格书",
    });

    const mockFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/api/workspace/docs") && init?.method === "POST") {
        return new Response(
          JSON.stringify({ ok: true, upserted: [{ id: doc.id, version: 3 }] }),
          { status: 200 },
        );
      }
      if (url.endsWith("/api/workspace/docs") && (!init?.method || init.method === "GET")) {
        return new Response(
          JSON.stringify({
            ok: true,
            docs: [
              {
                id: "desk-calc-1",
                kind: "calc",
                title: "桌面预算表",
                content: "",
                cells: { A1: "合计", B1: "4620" },
                slides: [],
                version: 2,
                updatedAt: "2027-01-02T00:00:00Z",
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.endsWith("/api/a2a/tasks") && init?.method === "POST") {
        return new Response(
          JSON.stringify({
            ok: true,
            task: { id: "a2a-desk-99" },
            doc: {
              id: "doc-a2a-desk-99",
              kind: "deck",
              title: "桌面生成演示",
              content: "",
              cells: {},
              slides: [{ id: "s1", title: "Demo", bullets: ["OK"] }],
              version: 1,
              updatedAt: "2027-01-02T00:00:00Z",
            },
          }),
          { status: 200 },
        );
      }
      return new Response("Not Found", { status: 404 });
    });
    vi.stubGlobal("fetch", mockFetch);

    // 1. Push Web doc -> Desktop 19420 -> emits officeDoc.updated -> updates Delivery summary & Canvas
    const pushRes = await pushDocumentToDesktop(doc);
    expect(pushRes.ok).toBe(true);
    expect(pushRes.version).toBe(3);
    expect(useDeliveryStore.getState().records[0]?.officeOutputSummary).toContain("v3");
    expect(useStore.getState().canvases.some((c) => c.ref_id === project.id)).toBe(true);

    // 2. Pull Desktop docs -> merges into STAR Office Store
    const pullRes = await pullDocumentsFromDesktop({ projectId: project.id });
    expect(pullRes.ok).toBe(true);
    expect(pullRes.importedCount).toBe(1);
    expect(useOfficeStore.getState().documents.some((d) => d.id === "desk-calc-1")).toBe(true);

    // 3. Dispatch Desktop A2A task -> imports resulting Deck into STAR Office Store
    const a2aRes = await dispatchDesktopA2aTask({
      skillId: "office_deck",
      prompt: "发布汇报",
      projectId: project.id,
    });
    expect(a2aRes.ok).toBe(true);
    expect(a2aRes.doc?.id).toBe("doc-a2a-desk-99");
    expect(useOfficeStore.getState().documents.some((d) => d.id === "doc-a2a-desk-99")).toBe(true);
  });
});
