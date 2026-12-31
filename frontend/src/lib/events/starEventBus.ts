// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Type-safe, tenant-aware Domain Event Bus (`starEventBus`).
 *
 * Replaces imperative cross-module fan-out (e.g. Kanban directly importing
 * Canvas + Delivery + StageTrigger) with decoupled Pub/Sub subscriptions.
 * Each subscriber executes inside an error-isolated boundary so a failure in
 * one domain never breaks core mutations in another.
 */

import type { WorkItem, WorkItemStatus } from "@/types/ids";

export interface StarDomainEventMap {
  "workItem.moved": {
    workItem: WorkItem;
    fromStatus: WorkItemStatus;
    toStatus: WorkItemStatus;
    projectId: string;
    branchName?: string | null;
    worktreeId?: string | null;
  };
  "workItem.created": {
    workItem: WorkItem;
    projectId: string;
  };
  "officeDoc.updated": {
    docId: string;
    title: string;
    projectId?: string;
    version: number;
    swarmActors?: string[];
  };
  "delivery.recorded": {
    deliveryId: string;
    projectId: string;
    workItemKey?: string;
  };
}

export type StarDomainEventType = keyof StarDomainEventMap;

export interface StarEventEnvelope<K extends StarDomainEventType = StarDomainEventType> {
  id: string;
  type: K;
  at: string;
  payload: StarDomainEventMap[K];
}

type EventHandler<K extends StarDomainEventType> = (
  payload: StarDomainEventMap[K],
  envelope: StarEventEnvelope<K>,
) => void | Promise<void>;

const MAX_RECENT_EVENTS = 80;

class StarDomainEventBus {
  private readonly listeners = new Map<StarDomainEventType, Set<EventHandler<StarDomainEventType>>>();
  private readonly recentEvents: StarEventEnvelope[] = [];
  private seq = 0;

  on<K extends StarDomainEventType>(type: K, handler: EventHandler<K>): () => void {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    const wrapped = handler as EventHandler<StarDomainEventType>;
    set.add(wrapped);
    return () => {
      set?.delete(wrapped);
      if (set && set.size === 0) {
        this.listeners.delete(type);
      }
    };
  }

  emit<K extends StarDomainEventType>(
    type: K,
    payload: StarDomainEventMap[K],
  ): StarEventEnvelope<K> {
    const envelope: StarEventEnvelope<K> = {
      id: `evt-${(++this.seq).toString(36)}-${Date.now().toString(36)}`,
      type,
      at: new Date().toISOString(),
      payload,
    };
    this.recentEvents.unshift(envelope as StarEventEnvelope);
    if (this.recentEvents.length > MAX_RECENT_EVENTS) {
      this.recentEvents.length = MAX_RECENT_EVENTS;
    }

    const set = this.listeners.get(type);
    if (set) {
      for (const listener of Array.from(set)) {
        try {
          const maybePromise = listener(payload, envelope as StarEventEnvelope);
          if (maybePromise && typeof (maybePromise as Promise<void>).catch === "function") {
            void (maybePromise as Promise<void>).catch(() => {
              // Isolate async subscriber failures from emitter
            });
          }
        } catch {
          // Isolate sync subscriber failures from emitter
        }
      }
    }
    return envelope;
  }

  getRecentEvents(limit = 20): StarEventEnvelope[] {
    return this.recentEvents.slice(0, Math.max(1, limit));
  }

  subscriberCount(type?: StarDomainEventType): number {
    if (type) return this.listeners.get(type)?.size ?? 0;
    let total = 0;
    for (const set of this.listeners.values()) total += set.size;
    return total;
  }

  /** Test-only helper */
  _resetForTests(): void {
    this.listeners.clear();
    this.recentEvents.length = 0;
    this.seq = 0;
  }
}

export const starEventBus = new StarDomainEventBus();
