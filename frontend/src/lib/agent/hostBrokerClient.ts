// SPDX-License-Identifier: MIT OR Apache-2.0
// frontend/src/lib/agent/hostBrokerClient.ts

import { getSession } from "@/lib/auth";
import { getBackendTarget } from "@/lib/backendTarget";
import type {
  AllowedHostOperation,
  HostRuntimeKind,
  PairedHostIdentity,
  RedactedRuntimeOperationGrantV1,
  RuntimeOperationGrantV1,
} from "@/app/api/host-broker/_store";

export const ALLOWED_CLI_BINARIES = [
  "git",
  "cargo",
  "codex",
  "claude",
  "gemini",
] as const;

export type AllowedCliBinary = (typeof ALLOWED_CLI_BINARIES)[number];

export function isAllowedCliBinary(value: string): value is AllowedCliBinary {
  return (ALLOWED_CLI_BINARIES as readonly string[]).includes(value);
}

export interface HostSandboxCapabilities {
  git_available: boolean;
  docker_available: boolean;
  multipass_available: boolean;
  wsl_available: boolean;
  windows_sandbox_available: boolean;
}

export interface LocalRuntimeRequestOptions extends HostBrokerRequestOptions {
  tenantId?: string;
  userId?: string;
}

export interface LocalRuntimeCliExecParams {
  binary: AllowedCliBinary;
  args: string[];
  worktreePath: string;
  tenantId?: string;
  userId?: string;
  timeoutMs?: number;
}

export interface LocalRuntimeCliExecResult {
  tenant_id?: string;
  binary: AllowedCliBinary | string;
  worktree_path?: string;
  exit_code: number;
  success: boolean;
  stdout: string;
  stderr: string;
  duration_ms: number;
}

export type {
  AllowedHostOperation,
  HostRuntimeKind,
  PairedHostIdentity,
  RedactedRuntimeOperationGrantV1,
  RuntimeOperationGrantV1,
};

export interface HostBrokerStateResponse {
  hosts: PairedHostIdentity[];
  grants: RedactedRuntimeOperationGrantV1[];
}

export interface HostBrokerPairResponse {
  host: PairedHostIdentity;
}

export interface HostBrokerRevokeResponse {
  host: PairedHostIdentity;
}

export interface HostBrokerIssueGrantResponse {
  grant: RuntimeOperationGrantV1;
}

export interface HostBrokerConsumeGrantResponse {
  consumed: boolean;
  grant: RedactedRuntimeOperationGrantV1;
}

export interface HostBrokerRequestOptions {
  signal?: AbortSignal;
}

export class HostBrokerClientError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "HostBrokerClientError";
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

async function hostBrokerFetch<T>(init: RequestInit): Promise<T> {
  const res = await fetch("/api/host-broker", {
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
        : "HOST_BROKER_ERROR";
    const errMsg =
      data && typeof data === "object" && "message" in data && typeof data.message === "string"
        ? data.message
        : `Host broker request failed (${res.status})`;
    throw new HostBrokerClientError(res.status, errCode, errMsg);
  }

  return data as T;
}

/** Fetches the current actor's paired hosts and redacted operation grants. */
export async function getHostBrokerState(
  options?: HostBrokerRequestOptions,
): Promise<HostBrokerStateResponse> {
  return hostBrokerFetch<HostBrokerStateResponse>({
    method: "GET",
    headers: buildAuthHeaders(false),
    signal: options?.signal,
  });
}

/** Pairs a host identity with the authenticated actor's Host Broker. */
export async function pairHostBroker(
  hostId: string,
  label: string,
  runtimeKind: HostRuntimeKind = "local_paired",
  options?: HostBrokerRequestOptions,
): Promise<HostBrokerPairResponse> {
  return hostBrokerFetch<HostBrokerPairResponse>({
    method: "POST",
    headers: buildAuthHeaders(true),
    body: JSON.stringify({
      action: "pair",
      hostId,
      label,
      runtimeKind,
    }),
    signal: options?.signal,
  });
}

/** Issues a single-use RuntimeOperationGrantV1 for a paired host. */
export async function issueHostGrant(
  hostId: string,
  operation: AllowedHostOperation | string,
  targetPath?: string,
  ttlMs?: number,
  options?: HostBrokerRequestOptions,
): Promise<HostBrokerIssueGrantResponse> {
  return hostBrokerFetch<HostBrokerIssueGrantResponse>({
    method: "POST",
    headers: buildAuthHeaders(true),
    body: JSON.stringify({
      action: "issue_grant",
      hostId,
      operation,
      ...(targetPath !== undefined ? { targetPath } : {}),
      ...(ttlMs !== undefined ? { ttlMs } : {}),
    }),
    signal: options?.signal,
  });
}

/** Consumes a single-use RuntimeOperationGrantV1 using its nonce. */
export async function consumeHostGrant(
  grantId: string,
  nonce: string,
  hostId?: string,
  options?: HostBrokerRequestOptions,
): Promise<HostBrokerConsumeGrantResponse> {
  return hostBrokerFetch<HostBrokerConsumeGrantResponse>({
    method: "POST",
    headers: buildAuthHeaders(true),
    body: JSON.stringify({
      action: "consume_grant",
      grantId,
      nonce,
      ...(hostId !== undefined ? { hostId } : {}),
    }),
    signal: options?.signal,
  });
}

/** Revokes a paired host and bumps its generation to invalidate outstanding grants. */
export async function revokeHostBroker(
  hostId: string,
  options?: HostBrokerRequestOptions,
): Promise<HostBrokerRevokeResponse> {
  return hostBrokerFetch<HostBrokerRevokeResponse>({
    method: "POST",
    headers: buildAuthHeaders(true),
    body: JSON.stringify({
      action: "revoke",
      hostId,
    }),
    signal: options?.signal,
  });
}

function hasPathTraversal(rawPath: string): boolean {
  if (rawPath.includes("\0")) return true;
  return rawPath.replace(/\\/g, "/").split("/").includes("..");
}

function resolveLocalRuntimeUrl(path: string): { url: string; isLocalOrigin: boolean } {
  const target = getBackendTarget();
  if (target.mode === "local") {
    return {
      url: `${target.localOrigin}${path}`,
      isLocalOrigin: true,
    };
  }
  return {
    url: path,
    isLocalOrigin: false,
  };
}

function buildLocalRuntimeHeaders(
  hasJsonBody: boolean,
  options?: LocalRuntimeRequestOptions,
): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/json",
  };
  if (hasJsonBody) {
    headers["Content-Type"] = "application/json";
  }
  const session = getSession();
  if (session?.token) {
    headers.Authorization = `Bearer ${session.token}`;
  }
  const tenantId = options?.tenantId?.trim() || session?.payload?.tenant_id?.trim();
  if (tenantId) {
    headers["x-star-tenant-id"] = tenantId;
  }
  const userId = options?.userId?.trim() || session?.payload?.user_id?.trim();
  if (userId) {
    headers["x-star-user-id"] = userId;
  }
  return headers;
}

function extractLocalRuntimeError(
  data: unknown,
  status: number,
  fallbackMessage: string,
): { code: string; message: string } {
  if (data && typeof data === "object") {
    const obj = data as Record<string, unknown>;
    if (obj.error && typeof obj.error === "object" && !Array.isArray(obj.error)) {
      const nested = obj.error as Record<string, unknown>;
      const code =
        typeof nested.code === "string" && nested.code.trim()
          ? nested.code
          : `HTTP_${status}`;
      const message =
        typeof nested.message === "string" && nested.message.trim()
          ? nested.message
          : fallbackMessage;
      return { code, message };
    }
    const code =
      typeof obj.error === "string" && obj.error.trim()
        ? obj.error
        : typeof obj.code === "string" && obj.code.trim()
          ? obj.code
          : `HTTP_${status}`;
    const message =
      typeof obj.message === "string" && obj.message.trim()
        ? obj.message
        : fallbackMessage;
    return { code, message };
  }
  return {
    code: status > 0 ? `HTTP_${status}` : "LOCAL_RUNTIME_ERROR",
    message: fallbackMessage,
  };
}

function unwrapRestData<T>(payload: unknown): T {
  if (payload && typeof payload === "object" && !Array.isArray(payload) && "data" in payload) {
    return (payload as { data: T }).data;
  }
  return payload as T;
}

async function localRuntimeFetch<T>(
  path: string,
  init: RequestInit,
  options?: LocalRuntimeRequestOptions,
): Promise<T> {
  const { url, isLocalOrigin } = resolveLocalRuntimeUrl(path);
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      credentials: isLocalOrigin ? "same-origin" : "include",
      signal: options?.signal,
    });
  } catch (err) {
    if (options?.signal?.aborted) {
      throw new HostBrokerClientError(0, "REQUEST_ABORTED", "Local runtime request was aborted.");
    }
    const detail = err instanceof Error && err.message ? err.message : "Network unreachable";
    throw new HostBrokerClientError(
      0,
      "LOCAL_RUNTIME_OFFLINE",
      `Local runtime is offline or unreachable (${detail}).`,
    );
  }

  const status = typeof res.status === "number" ? res.status : 0;
  const data = (await res.json().catch(() => null)) as unknown;

  if (!res.ok) {
    if (status === 404 && !data) {
      throw new HostBrokerClientError(
        404,
        "LOCAL_RUNTIME_UNAVAILABLE",
        "Local runtime endpoint is unavailable (cloud preview or backend offline).",
      );
    }
    const parsed = extractLocalRuntimeError(
      data,
      status,
      `Local runtime request failed (${status || "unknown"})`,
    );
    throw new HostBrokerClientError(status, parsed.code, parsed.message);
  }

  return unwrapRestData<T>(data);
}

/** Probes local host sandbox and CLI tool availability via `GET /api/v1/runtime/host/capabilities`. */
export async function probeLocalHostCapabilities(
  options?: LocalRuntimeRequestOptions,
): Promise<HostSandboxCapabilities> {
  return localRuntimeFetch<HostSandboxCapabilities>(
    "/api/v1/runtime/host/capabilities",
    {
      method: "GET",
      headers: buildLocalRuntimeHeaders(false, options),
    },
    options,
  );
}

/** Executes an allowlisted native CLI command via `POST /api/v1/runtime/cli/exec`. */
export async function execLocalRuntimeCli(
  params: LocalRuntimeCliExecParams,
  options?: LocalRuntimeRequestOptions,
): Promise<LocalRuntimeCliExecResult> {
  if (!isAllowedCliBinary(params.binary)) {
    throw new HostBrokerClientError(
      400,
      "DISALLOWED_BINARY",
      `CLI binary "${String(params.binary)}" is not on the local runtime allowlist (${ALLOWED_CLI_BINARIES.join(", ")}).`,
    );
  }

  const worktreePath = typeof params.worktreePath === "string" ? params.worktreePath.trim() : "";
  if (!worktreePath || hasPathTraversal(worktreePath)) {
    throw new HostBrokerClientError(
      400,
      "INVALID_WORKTREE_PATH",
      "worktreePath must be non-empty and must not contain '..' traversal or null bytes.",
    );
  }

  const session = getSession();
  const tenantId =
    params.tenantId?.trim() ||
    options?.tenantId?.trim() ||
    session?.payload?.tenant_id?.trim() ||
    undefined;
  const userId =
    params.userId?.trim() ||
    options?.userId?.trim() ||
    session?.payload?.user_id?.trim() ||
    undefined;

  const mergedOptions: LocalRuntimeRequestOptions = {
    ...options,
    ...(tenantId ? { tenantId } : {}),
    ...(userId ? { userId } : {}),
  };

  const bodyPayload: Record<string, unknown> = {
    binary: params.binary,
    args: Array.isArray(params.args) ? params.args : [],
    worktree_path: worktreePath,
    ...(tenantId ? { tenant_id: tenantId } : {}),
    ...(userId ? { user_id: userId } : {}),
    ...(params.timeoutMs !== undefined ? { timeout_ms: params.timeoutMs } : {}),
  };

  return localRuntimeFetch<LocalRuntimeCliExecResult>(
    "/api/v1/runtime/cli/exec",
    {
      method: "POST",
      headers: buildLocalRuntimeHeaders(true, mergedOptions),
      body: JSON.stringify(bodyPayload),
    },
    mergedOptions,
  );
}
