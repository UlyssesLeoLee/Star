// SPDX-License-Identifier: MIT OR Apache-2.0
// frontend/src/lib/agent/coreEdgeClients.ts

import { getSession } from "@/lib/auth";
import type {
  InboxFilter,
  InboxItem,
  OpsAuditEvent,
  OpsHealthSummary,
  TelemetrySummary,
} from "@/app/api/inbox/_store";
import type {
  ContextBoundsV1,
  MemoryRecord,
  MemoryScope,
} from "@/app/api/memory/_store";

export type {
  ContextBoundsV1,
  InboxFilter,
  InboxItem,
  MemoryRecord,
  MemoryScope,
  OpsAuditEvent,
  OpsHealthSummary,
  TelemetrySummary,
};

export interface CoreEdgeRequestOptions {
  signal?: AbortSignal;
}

export interface FetchInboxSummaryParams {
  filter?: InboxFilter;
  limit?: number;
}

export interface InboxSummaryResponse {
  items: InboxItem[];
  total: number;
  unreadCount: number;
  filter: InboxFilter;
  limit: number;
}

export interface OpsOverviewResponse {
  health: OpsHealthSummary;
  auditEvents: OpsAuditEvent[];
}

export interface FetchMemoryEntriesParams {
  scope?: MemoryScope;
  taskCardId?: string;
  q?: string;
}

export interface MemoryListResponse {
  memories: MemoryRecord[];
  total: number;
}

export interface CreateMemoryEntryInput {
  id?: string;
  scope?: MemoryScope;
  taskCardId?: string;
  sourceOrigin: string;
  content: string;
  tags?: string[];
}

export interface CreateMemoryEntryResponse {
  memory: MemoryRecord;
}

export interface ContextSourceInput {
  id?: string;
  label?: string;
  kind?: string;
  content: string;
}

export interface AssembleBoundedContextInput {
  memoryIds?: string[];
  includeUserGlobal?: boolean;
  taskCardId?: string;
  sources?: ContextSourceInput[];
  bounds?: Partial<ContextBoundsV1>;
}

export interface ContextAssemblyStats {
  bytes: number;
  estimatedTokens: number;
  sourceCount: number;
  boundsEnforced: true;
}

export interface AssembleBoundedContextResponse {
  packet: string;
  stats: ContextAssemblyStats;
}

export class CoreEdgeClientError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "CoreEdgeClientError";
    this.status = status;
    this.code = code;
  }
}

function buildAuthHeaders(hasJsonBody: boolean): Record<string, string> {
  const headers: Record<string, string> = {};
  if (hasJsonBody) {
    headers["Content-Type"] = "application/json";
  }
  const token = getSession()?.token;
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function coreEdgeFetch<T>(url: string, init: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    credentials: "include",
  });

  const data = (await res.json().catch(() => null)) as
    | T
    | { error?: string; message?: string }
    | null;

  if (!res.ok) {
    const errCode =
      data && typeof data === "object" && "error" in data && typeof data.error === "string"
        ? data.error
        : "CORE_EDGE_ERROR";
    const errMsg =
      data && typeof data === "object" && "message" in data && typeof data.message === "string"
        ? data.message
        : `Core edge request failed (${res.status})`;
    throw new CoreEdgeClientError(res.status, errCode, errMsg);
  }

  return data as T;
}

/** Fetches the authenticated actor's inbox summary from `/api/inbox`. */
export async function fetchInboxSummary(
  params?: FetchInboxSummaryParams,
  options?: CoreEdgeRequestOptions,
): Promise<InboxSummaryResponse> {
  const search = new URLSearchParams();
  if (params?.filter) {
    search.set("filter", params.filter);
  }
  if (params?.limit !== undefined) {
    search.set("limit", String(params.limit));
  }
  const qs = search.toString();
  const url = qs ? `/api/inbox?${qs}` : "/api/inbox";
  return coreEdgeFetch<InboxSummaryResponse>(url, {
    method: "GET",
    headers: buildAuthHeaders(false),
    signal: options?.signal,
  });
}

/** Fetches the authenticated actor's telemetry summary from `/api/analytics`. */
export async function fetchAnalyticsSummary(
  options?: CoreEdgeRequestOptions,
): Promise<TelemetrySummary> {
  return coreEdgeFetch<TelemetrySummary>("/api/analytics", {
    method: "GET",
    headers: buildAuthHeaders(false),
    signal: options?.signal,
  });
}

/** Fetches the authenticated ops health summary and audit events from `/api/ops`. */
export async function fetchOpsOverview(
  options?: CoreEdgeRequestOptions,
): Promise<OpsOverviewResponse> {
  return coreEdgeFetch<OpsOverviewResponse>("/api/ops", {
    method: "GET",
    headers: buildAuthHeaders(false),
    signal: options?.signal,
  });
}

/** Fetches the authenticated actor's memory entries from `/api/memory`. */
export async function fetchMemoryEntries(
  params?: FetchMemoryEntriesParams,
  options?: CoreEdgeRequestOptions,
): Promise<MemoryListResponse> {
  const search = new URLSearchParams();
  if (params?.scope) {
    search.set("scope", params.scope);
  }
  if (params?.taskCardId) {
    search.set("taskCardId", params.taskCardId);
  }
  if (params?.q) {
    search.set("q", params.q);
  }
  const qs = search.toString();
  const url = qs ? `/api/memory?${qs}` : "/api/memory";
  return coreEdgeFetch<MemoryListResponse>(url, {
    method: "GET",
    headers: buildAuthHeaders(false),
    signal: options?.signal,
  });
}

/** Creates or updates a memory entry via `/api/memory`. */
export async function createMemoryEntry(
  input: CreateMemoryEntryInput,
  options?: CoreEdgeRequestOptions,
): Promise<CreateMemoryEntryResponse> {
  return coreEdgeFetch<CreateMemoryEntryResponse>("/api/memory", {
    method: "POST",
    headers: buildAuthHeaders(true),
    body: JSON.stringify(input),
    signal: options?.signal,
  });
}

/** Assembles a bounded `<context_packet>` via `/api/context`. */
export async function assembleBoundedContext(
  input: AssembleBoundedContextInput,
  options?: CoreEdgeRequestOptions,
): Promise<AssembleBoundedContextResponse> {
  return coreEdgeFetch<AssembleBoundedContextResponse>("/api/context", {
    method: "POST",
    headers: buildAuthHeaders(true),
    body: JSON.stringify(input),
    signal: options?.signal,
  });
}
