// SPDX-License-Identifier: MIT OR Apache-2.0
"use client";

import { starEventBus } from "./starEventBus";
import { syncProjectToCanvas } from "@/lib/canvas/syncProjectCanvas";
import { useDeliveryStore } from "@/lib/delivery/deliveryStore";

let defaultSubscribersInstalled = false;
let unsubscribers: Array<() => void> = [];

/**
 * Idempotently wires default cross-module domain event subscribers so that
 * Kanban, Office, Delivery, and Infinite Canvas stay synchronized via
 * decoupled Pub/Sub rather than imperative direct cross-calls.
 */
export function ensureStarDomainSubscribers(): void {
  if (defaultSubscribersInstalled) return;
  defaultSubscribersInstalled = true;

  unsubscribers = [
    starEventBus.on("workItem.moved", ({ workItem, toStatus, projectId, branchName }) => {
      if (projectId) {
        syncProjectToCanvas(projectId);
      }
      if (toStatus === "done" || toStatus === "review") {
        useDeliveryStore.getState().recordDeliveryFromWorkItem(
          { ...workItem, status: toStatus },
          { branch: branchName ?? undefined },
        );
      }
    }),

    starEventBus.on("workItem.created", ({ projectId }) => {
      if (projectId) {
        syncProjectToCanvas(projectId);
      }
    }),

    starEventBus.on("officeDoc.updated", ({ docId, title, projectId, version, swarmActors }) => {
      if (projectId) {
        syncProjectToCanvas(projectId);
      }
      // Keep Delivery records linked to the same project/doc summary fresh
      const deliveryState = useDeliveryStore.getState();
      const summary = `Office 文档「${title}」(v${version}${swarmActors?.length ? ` · 蜂群 ${swarmActors.length} 成员` : ""}) 已同步更新 [${docId}]`;
      const matched = deliveryState.records.filter(
        (r) => (projectId && r.projectId === projectId) || r.title === title,
      );
      if (matched.length > 0) {
        useDeliveryStore.setState((s) => ({
          records: s.records.map((r) =>
            matched.some((m) => m.id === r.id)
              ? { ...r, officeOutputSummary: summary, updatedAt: new Date().toISOString() }
              : r,
          ),
        }));
      }
    }),

    starEventBus.on("delivery.recorded", ({ projectId }) => {
      if (projectId) {
        syncProjectToCanvas(projectId);
      }
    }),
  ];
}

/** Test-only helper to cleanly detach and reset default domain subscribers. */
export function _resetDefaultSubscribersForTests(): void {
  for (const unsub of unsubscribers) {
    unsub();
  }
  unsubscribers = [];
  defaultSubscribersInstalled = false;
}
