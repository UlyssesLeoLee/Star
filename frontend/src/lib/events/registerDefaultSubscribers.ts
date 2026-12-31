// SPDX-License-Identifier: MIT OR Apache-2.0
"use client";

import { starEventBus } from "./starEventBus";
import { syncProjectToCanvas } from "@/lib/canvas/syncProjectCanvas";
import { useDeliveryStore } from "@/lib/delivery/deliveryStore";

let defaultSubscribersInstalled = false;

/**
 * Idempotently wires default cross-module domain event subscribers so that
 * Kanban, Office, Delivery, and Infinite Canvas stay synchronized via
 * decoupled Pub/Sub rather than imperative direct cross-calls.
 */
export function ensureStarDomainSubscribers(): void {
  if (defaultSubscribersInstalled) return;
  defaultSubscribersInstalled = true;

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
  });

  starEventBus.on("workItem.created", ({ projectId }) => {
    if (projectId) {
      syncProjectToCanvas(projectId);
    }
  });

  starEventBus.on("officeDoc.updated", ({ projectId }) => {
    if (projectId) {
      syncProjectToCanvas(projectId);
    }
  });
}
