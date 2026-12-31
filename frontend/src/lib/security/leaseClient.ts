// SPDX-License-Identifier: MIT OR Apache-2.0
"use client";

import toast from "react-hot-toast";
import { getSession } from "@/lib/auth";
import { recordHarnessTelemetryEvent } from "@/lib/agent/harnessRuntimeGuard";

export type LeaseAcquireClientResult =
  | { ok: true; acquired: boolean; version?: number; fencingToken?: number }
  | { ok: false; holderActorId: string; message: string };

export type LeaseCommitClientResult =
  | { ok: true; nextVersion?: number }
  | { ok: false; holderActorId?: string; currentVersion?: number; message: string };

function buildAuthHeaders(): Record<string, string> | null {
  const token = getSession()?.token;
  if (!token) return null;
  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
  };
}

export async function acquireResourceLease(params: {
  resourceType: string;
  resourceId: string;
  ttlMs?: number;
  source: string;
  label: string;
  silentToast?: boolean;
}): Promise<LeaseAcquireClientResult> {
  const headers = buildAuthHeaders();
  if (!headers) return { ok: true, acquired: false };
  try {
    const res = await fetch("/api/concurrency/leases", {
      method: "POST",
      credentials: "include",
      headers,
      body: JSON.stringify({
        action: "acquire",
        resourceType: params.resourceType,
        resourceId: params.resourceId,
        ttlMs: params.ttlMs ?? 30_000,
      }),
    });
    if (res.status === 409) {
      const conflict = (await res.json().catch(() => null)) as {
        holderActorId?: string;
        message?: string;
      } | null;
      const holder = conflict?.holderActorId ?? "其他成员";
      const message =
        conflict?.message || `${params.label}正由 ${holder} 独占编辑，请稍后重试`;
      recordHarnessTelemetryEvent(
        "lock_conflict",
        params.source,
        `${params.label}申请独占锁被拒（持锁人：${holder}）`,
      );
      if (!params.silentToast) toast.error(message);
      return { ok: false, holderActorId: holder, message };
    }
    if (res.ok) {
      const data = (await res.json().catch(() => null)) as {
        lease?: { version?: number; fencingToken?: number };
      } | null;
      return {
        ok: true,
        acquired: true,
        version: data?.lease?.version,
        fencingToken: data?.lease?.fencingToken,
      };
    }
    return { ok: true, acquired: false };
  } catch {
    return { ok: true, acquired: false };
  }
}

export async function commitResourceVersion(params: {
  resourceType: string;
  resourceId: string;
  expectedVersion?: number;
  source: string;
  label: string;
}): Promise<LeaseCommitClientResult> {
  const headers = buildAuthHeaders();
  if (!headers) return { ok: true };
  try {
    const res = await fetch("/api/concurrency/leases", {
      method: "POST",
      credentials: "include",
      headers,
      body: JSON.stringify({
        action: "commit",
        resourceType: params.resourceType,
        resourceId: params.resourceId,
        ...(typeof params.expectedVersion === "number"
          ? { expectedVersion: params.expectedVersion }
          : {}),
      }),
    });
    if (res.status === 409) {
      const conflict = (await res.json().catch(() => null)) as {
        holderActorId?: string;
        currentVersion?: number;
        message?: string;
      } | null;
      const holder = conflict?.holderActorId;
      const message =
        conflict?.message ||
        (holder
          ? `${params.label}正由 ${holder} 独占编辑，已阻止并发覆盖`
          : `${params.label}存在并发版本冲突，请刷新后重试`);
      recordHarnessTelemetryEvent(
        "lock_conflict",
        params.source,
        `${params.label}写入冲突（${holder ? `持锁人：${holder}` : `最新版本 v${conflict?.currentVersion ?? "?"}`}）`,
      );
      toast.error(message);
      return {
        ok: false,
        holderActorId: holder,
        currentVersion: conflict?.currentVersion,
        message,
      };
    }
    if (res.ok) {
      const data = (await res.json().catch(() => null)) as { nextVersion?: number } | null;
      return { ok: true, nextVersion: data?.nextVersion };
    }
    return { ok: true };
  } catch {
    return { ok: true };
  }
}

export function releaseResourceLease(params: {
  resourceType: string;
  resourceId: string;
}): void {
  const headers = buildAuthHeaders();
  if (!headers) return;
  void fetch("/api/concurrency/leases", {
    method: "POST",
    credentials: "include",
    headers,
    body: JSON.stringify({
      action: "release",
      resourceType: params.resourceType,
      resourceId: params.resourceId,
    }),
  }).catch(() => {});
}
