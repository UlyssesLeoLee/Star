// SPDX-License-Identifier: MIT OR Apache-2.0
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getSession } from "@/lib/auth";
import {
  acquireResourceLease,
  commitResourceVersion,
  releaseResourceLease,
} from "@/lib/security/leaseClient";

export interface CanvasPresenceCollaborator {
  actorId: string;
  actorLabel: string;
  status: "viewing" | "editing" | "running_agent";
  updatedAtMs: number;
}

/**
 * Provides real-time multi-user / multi-agent Presence heartbeats (`/api/presence`)
 * and end-to-end exclusive node edit locking (`acquire` on select, `commit` with
 * `expectedVersion` on edit/delete, `release` on deselect/unmount).
 */
export function useCanvasCollaboration(
  canvasId: string | undefined,
  selectedNodeId?: string | null,
) {
  const [collaborators, setCollaborators] = useState<CanvasPresenceCollaborator[]>([]);
  const [lockedByOther, setLockedByOther] = useState<string | null>(null);
  const nodeVersionsRef = useRef<Map<string, number>>(new Map());
  const editSeqRef = useRef<Map<string, number>>(new Map());

  // 1. Presence heartbeat + active collaborators list
  useEffect(() => {
    if (!canvasId || typeof window === "undefined") return;
    const session = getSession();
    if (!session?.token) return;

    let cancelled = false;
    const token = session.token;
    const actorLabel =
      session.payload.email || session.payload.user_id || "member";

    const beat = async () => {
      try {
        await fetch("/api/presence", {
          method: "POST",
          credentials: "include",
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
            credentials: "include",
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

  // 2. Exclusive edit lease lifecycle on selected canvas node (acquire -> renew -> release)
  useEffect(() => {
    if (!canvasId || !selectedNodeId || typeof window === "undefined") {
      setLockedByOther(null);
      return;
    }
    const resourceId = `${canvasId}:${selectedNodeId}`;
    let active = true;
    let heldByMe = false;

    const claim = async () => {
      const res = await acquireResourceLease({
        resourceType: "canvas_node",
        resourceId,
        ttlMs: 35_000,
        source: "canvas",
        label: `画布节点 ${selectedNodeId}`,
        silentToast: true,
      });
      if (!active) return;
      if (!res.ok) {
        heldByMe = false;
        setLockedByOther(res.holderActorId);
      } else {
        heldByMe = res.acquired;
        setLockedByOther(null);
        if (typeof res.version === "number") {
          nodeVersionsRef.current.set(resourceId, res.version);
        }
      }
    };

    void claim();
    const renewTimer = window.setInterval(() => {
      void claim();
    }, 20_000);

    return () => {
      active = false;
      window.clearInterval(renewTimer);
      if (heldByMe) {
        releaseResourceLease({ resourceType: "canvas_node", resourceId });
      }
    };
  }, [canvasId, selectedNodeId]);

  // 3. Optimistic versioned commit guard with per-node sequence ordering
  const checkNodeWriteLock = useCallback(
    async (nodeId: string): Promise<boolean> => {
      if (!nodeId) return true;
      const resourceId = `${canvasId ?? "global"}:${nodeId}`;
      const nextSeq = (editSeqRef.current.get(resourceId) ?? 0) + 1;
      editSeqRef.current.set(resourceId, nextSeq);

      const expectedVersion = nodeVersionsRef.current.get(resourceId);
      const res = await commitResourceVersion({
        resourceType: "canvas_node",
        resourceId,
        expectedVersion,
        source: "canvas",
        label: `画布节点 ${nodeId}`,
      });

      // Discard stale out-of-order async completion
      if (editSeqRef.current.get(resourceId) !== nextSeq) {
        return false;
      }

      if (!res.ok) {
        if (res.holderActorId) setLockedByOther(res.holderActorId);
        if (typeof res.currentVersion === "number") {
          nodeVersionsRef.current.set(resourceId, res.currentVersion);
        }
        return false;
      }
      if (typeof res.nextVersion === "number") {
        nodeVersionsRef.current.set(resourceId, res.nextVersion);
      }
      setLockedByOther(null);
      return true;
    },
    [canvasId],
  );

  return {
    collaborators,
    lockedByOther,
    checkNodeWriteLock,
  };
}
