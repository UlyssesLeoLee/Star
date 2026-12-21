// SPDX-License-Identifier: MIT OR Apache-2.0
// frontend/src/lib/agent/hostBrokerClient.ts

import { getSession } from "@/lib/auth";
import type {
  AllowedHostOperation,
  HostRuntimeKind,
  PairedHostIdentity,
  RedactedRuntimeOperationGrantV1,
  RuntimeOperationGrantV1,
} from "@/app/api/host-broker/_store";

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
