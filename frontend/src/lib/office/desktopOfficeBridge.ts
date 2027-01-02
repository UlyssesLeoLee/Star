// SPDX-License-Identifier: MIT OR Apache-2.0
"use client";

/**
 * Bidirectional Data Interoperability Bridge between STAR Web `/office`
 * and the installed A2A Office Desktop App (`http://127.0.0.1:19420`).
 */

import { useOfficeStore, type OfficeDocument, type OfficeDocKind } from "./officeEngine";
import { starEventBus } from "@/lib/events/starEventBus";
import { ensureStarDomainSubscribers } from "@/lib/events/registerDefaultSubscribers";

export const DESKTOP_OFFICE_DEFAULT_URL = "http://127.0.0.1:19420";

export interface DesktopOfficeHealth {
  online: boolean;
  endpoint: string;
  version?: string;
  docCount?: number;
  taskCount?: number;
  workspaceFile?: string;
  agentCardName?: string;
}

export type OfficeThemeId = "cyber" | "light" | "paper" | "contrast";
export type DeckTemplateStyle = "midnight" | "business" | "warm";

export async function syncThemeToDesktop(
  prefs: { theme: OfficeThemeId; deckStyle?: DeckTemplateStyle },
  baseUrl = DESKTOP_OFFICE_DEFAULT_URL,
): Promise<{ ok: boolean; error?: string }> {
  const endpoint = baseUrl.trim().replace(/\/+$/, "");
  try {
    const res = await fetch(`${endpoint}/api/workspace/prefs`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(prefs),
      signal: AbortSignal.timeout(2500),
    });
    return { ok: res.ok };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "offline" };
  }
}

export async function probeDesktopOffice(
  baseUrl = DESKTOP_OFFICE_DEFAULT_URL,
): Promise<DesktopOfficeHealth> {
  const endpoint = baseUrl.trim().replace(/\/+$/, "");
  try {
    const res = await fetch(`${endpoint}/health`, {
      method: "GET",
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) return { online: false, endpoint };
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      version?: string;
      docCount?: number;
      taskCount?: number;
      workspaceFile?: string;
    } | null;
    if (!data?.ok) return { online: false, endpoint };
    return {
      online: true,
      endpoint,
      version: data.version,
      docCount: data.docCount,
      taskCount: data.taskCount,
      workspaceFile: data.workspaceFile,
    };
  } catch {
    return { online: false, endpoint };
  }
}

export async function pushDocumentToDesktop(
  doc: OfficeDocument,
  baseUrl = DESKTOP_OFFICE_DEFAULT_URL,
): Promise<{ ok: boolean; version?: number; error?: string }> {
  const endpoint = baseUrl.trim().replace(/\/+$/, "");
  try {
    const res = await fetch(`${endpoint}/api/workspace/docs`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ doc }),
      signal: AbortSignal.timeout(5000),
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      upserted?: Array<{ id: string; version?: number }>;
      error?: string;
    } | null;
    if (!res.ok || !data?.ok) {
      return { ok: false, error: data?.error ?? `HTTP ${res.status}` };
    }
    const syncedVer = data.upserted?.[0]?.version ?? doc.version ?? 1;
    ensureStarDomainSubscribers();
    starEventBus.emit("officeDoc.updated", {
      docId: doc.id,
      title: doc.title,
      projectId: doc.projectId,
      version: syncedVer,
    });
    return { ok: true, version: syncedVer };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "连接桌面端失败" };
  }
}

export async function pullDocumentsFromDesktop(params?: {
  baseUrl?: string;
  projectId?: string;
}): Promise<{ ok: boolean; importedCount: number; updatedCount: number; error?: string }> {
  const endpoint = (params?.baseUrl ?? DESKTOP_OFFICE_DEFAULT_URL).trim().replace(/\/+$/, "");
  try {
    const res = await fetch(`${endpoint}/api/workspace/docs`, {
      method: "GET",
      signal: AbortSignal.timeout(5000),
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      docs?: OfficeDocument[];
      error?: string;
    } | null;
    if (!res.ok || !data?.ok || !Array.isArray(data.docs)) {
      return {
        ok: false,
        importedCount: 0,
        updatedCount: 0,
        error: data?.error ?? `HTTP ${res.status}`,
      };
    }

    const current = useOfficeStore.getState().documents;
    const byId = new Map(current.map((d) => [d.id, d]));
    let importedCount = 0;
    let updatedCount = 0;
    const nextDocs = [...current];

    for (const remote of data.docs) {
      const existing = byId.get(remote.id);
      if (!existing) {
        nextDocs.unshift({
          ...remote,
          projectId: remote.projectId ?? params?.projectId,
        });
        importedCount += 1;
      } else if ((remote.version ?? 1) >= (existing.version ?? 1)) {
        const idx = nextDocs.findIndex((d) => d.id === remote.id);
        if (idx >= 0) {
          nextDocs[idx] = {
            ...existing,
            ...remote,
            projectId: existing.projectId ?? remote.projectId ?? params?.projectId,
            linkedWorkItemId: existing.linkedWorkItemId ?? remote.linkedWorkItemId,
          };
          updatedCount += 1;
        }
      }
    }

    useOfficeStore.setState((s) => ({
      documents: nextDocs,
      activeDocId: s.activeDocId ?? nextDocs[0]?.id ?? null,
    }));

    if (params?.projectId && (importedCount > 0 || updatedCount > 0)) {
      ensureStarDomainSubscribers();
      const head = nextDocs[0];
      if (head) {
        starEventBus.emit("officeDoc.updated", {
          docId: head.id,
          title: head.title,
          projectId: params.projectId,
          version: head.version ?? 1,
        });
      }
    }
    return { ok: true, importedCount, updatedCount };
  } catch (err) {
    return {
      ok: false,
      importedCount: 0,
      updatedCount: 0,
      error: err instanceof Error ? err.message : "拉取桌面端文档失败",
    };
  }
}

export async function dispatchDesktopA2aTask(params: {
  skillId: "office_writer" | "office_calc" | "office_deck" | "a2a_handoff_to_star";
  prompt: string;
  fromAgentId?: string;
  toAgentId?: string;
  projectId?: string;
  baseUrl?: string;
}): Promise<{ ok: boolean; doc?: OfficeDocument; taskId?: string; error?: string }> {
  const endpoint = (params.baseUrl ?? DESKTOP_OFFICE_DEFAULT_URL).trim().replace(/\/+$/, "");
  try {
    const res = await fetch(`${endpoint}/api/a2a/tasks`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        method: "tasks/send",
        params: {
          fromAgentId: params.fromAgentId ?? "star-web-office",
          toAgentId: params.toAgentId ?? "a2a-office-desktop",
          skillId: params.skillId,
          prompt: params.prompt,
          autoImport: true,
        },
      }),
      signal: AbortSignal.timeout(8000),
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      task?: { id: string };
      doc?: OfficeDocument | null;
      error?: string;
    } | null;
    if (!res.ok || !data?.ok) {
      return { ok: false, error: data?.error ?? `HTTP ${res.status}` };
    }
    if (data.doc) {
      const normalized: OfficeDocument = {
        ...data.doc,
        kind: (data.doc.kind as OfficeDocKind) || "writer",
        projectId: params.projectId ?? data.doc.projectId,
      };
      useOfficeStore.setState((s) => ({
        documents: [normalized, ...s.documents.filter((d) => d.id !== normalized.id)],
        activeDocId: normalized.id,
      }));
      ensureStarDomainSubscribers();
      starEventBus.emit("officeDoc.updated", {
        docId: normalized.id,
        title: normalized.title,
        projectId: normalized.projectId,
        version: normalized.version ?? 1,
      });
      return { ok: true, doc: normalized, taskId: data.task?.id };
    }
    return { ok: true, taskId: data.task?.id };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "派发桌面 A2A 任务失败" };
  }
}
