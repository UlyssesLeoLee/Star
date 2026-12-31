// SPDX-License-Identifier: MIT OR Apache-2.0
"use client";

import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import { getSession } from "@/lib/auth";
import { recordHarnessTelemetryEvent } from "@/lib/agent/harnessRuntimeGuard";

export interface CanvasPresenceCollaborator {
  actorId: string;
  actorLabel: string;
  status: "viewing" | "editing" | "running_agent";
  updatedAtMs: number;
}

/**
 * Provides real-time multi-user / multi-agent Presence heartbeats (`/api/presence`)
 * and exclusive node edit locking (`/api/concurrency/leases`) for the Unified Infinite Canvas.
 */
export function useCanvasCollaboration(canvasId: string | undefined, selectedNodeId?: string | null) {
  const [collaborators, setCollaborators] = useState<CanvasPresenceCollaborator[]>([]);
  const [lockedByOther, setLockedByOther] = useState<string | null>(null);

  useEffect(() => {
    if (!canvasId || typeof window === "undefined") return;
    const session = getSession();
    if (!session?.token) return;

    let cancelled = false;
    const token = session.token;
    const actorLabel =
      session.payload.email ||
      session.payload.user_id ||
      "member";

    const beat = async () => {
      try {
        await fetch("/api/presence", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            surface: "canvas",
            resourceId: canvasId,
            status: selectedNodeId ? "editing" : "viewing",
            actorLabel,
          }),
        });
        const listRes = await fetch(
          `/api/presence?surface=canvas&resourceId=${encodeURIComponent(canvasId)}`,
          {
            headers: { Authorization: `Bearer ${token}` },
          },
        );
        if (!cancelled && listRes.ok) {
          const data = (await listRes.json().catch(() => null)) as {
            entries?: CanvasPresenceCollaborator[];
          } | null;
          if (Array.isArray(data?.entries)) {
            setCollaborators(data.entries);
          }
        }
      } catch {
        // Best-effort presence when offline
      }
    };

    void beat();
    const timer = window.setInterval(() => {
      void beat();
    }, 25_000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [canvasId, selectedNodeId]);

  const checkNodeWriteLock = useCallback(
    async (nodeId: string): Promise<boolean> => {
      const token = getSession()?.token;
      if (!token || !nodeId) return true;
      try {
        const res = await fetch("/api/concurrency/leases", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            action: "commit",
            resourceType: "canvas_node",
            resourceId: `${canvasId ?? "global"}:${nodeId}`,
          }),
        });
        if (res.status === 409) {
          const conflict = (await res.json().catch(() => null)) as {
            holderActorId?: string;
            message?: string;
          } | null;
          const holder = conflict?.holderActorId ?? "其他成员";
          setLockedByOther(holder);
          recordHarnessTelemetryEvent(
            "lock_conflict",
            "canvas",
            `画布节点 ${nodeId} 写入被拒（持锁人：${holder}）`,
          );
          toast.error(
            conflict?.message || `画布节点正由 ${holder} 独占编辑，已阻止并发覆盖`,
          );
          return false;
        }
        setLockedByOther(null);
        return true;
      } catch {
        return true;
      }
    },
    [canvasId],
  );

  return {
    collaborators,
    lockedByOther,
    checkNodeWriteLock,
  };
}
