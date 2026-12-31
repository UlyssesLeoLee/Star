// SPDX-License-Identifier: MIT OR Apache-2.0
"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  createTenantScopedStorage,
  registerTenantScopedStore,
} from "@/lib/security/tenantScopedStorage";
export {
  DEFAULT_HARNESS_BUDGET_POLICY,
  HarnessBudgetBreaker,
  type HarnessBreakerAction,
  type HarnessBudgetDecision,
  type HarnessBudgetPolicy,
} from "./budgetBreaker";

export type HarnessTelemetryEventKind =
  | "guarded_run"
  | "tool_blocked"
  | "lock_conflict"
  | "breaker_tripped"
  | "model_downgraded"
  | "hitl_escalated";

export interface HarnessTelemetryEvent {
  id: string;
  at: string;
  kind: HarnessTelemetryEventKind;
  source: string;
  detail: string;
  tokensSaved?: number;
}

export interface HarnessTelemetryState {
  guardedRuns: number;
  toolBlocks: number;
  lockConflicts: number;
  breakerTrips: number;
  modelDowngrades: number;
  hitlEscalations: number;
  cumulativeTokensSaved: number;
  recentEvents: HarnessTelemetryEvent[];
  recordEvent: (
    kind: HarnessTelemetryEventKind,
    source: string,
    detail: string,
    tokensSaved?: number,
  ) => void;
  resetTelemetry: () => void;
}

const INITIAL_TELEMETRY = {
  guardedRuns: 0,
  toolBlocks: 0,
  lockConflicts: 0,
  breakerTrips: 0,
  modelDowngrades: 0,
  hitlEscalations: 0,
  cumulativeTokensSaved: 0,
  recentEvents: [] as HarnessTelemetryEvent[],
};

export const useHarnessTelemetryStore = create<HarnessTelemetryState>()(
  persist(
    (set) => ({
      ...INITIAL_TELEMETRY,
      recordEvent: (kind, source, detail, tokensSaved = 0) => {
        const event: HarnessTelemetryEvent = {
          id: `ht-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          at: new Date().toISOString(),
          kind,
          source,
          detail,
          tokensSaved: tokensSaved > 0 ? tokensSaved : undefined,
        };
        set((s) => ({
          guardedRuns: s.guardedRuns + (kind === "guarded_run" ? 1 : 0),
          toolBlocks: s.toolBlocks + (kind === "tool_blocked" ? 1 : 0),
          lockConflicts: s.lockConflicts + (kind === "lock_conflict" ? 1 : 0),
          breakerTrips: s.breakerTrips + (kind === "breaker_tripped" ? 1 : 0),
          modelDowngrades: s.modelDowngrades + (kind === "model_downgraded" ? 1 : 0),
          hitlEscalations: s.hitlEscalations + (kind === "hitl_escalated" ? 1 : 0),
          cumulativeTokensSaved: s.cumulativeTokensSaved + Math.max(0, Math.round(tokensSaved)),
          recentEvents: [event, ...s.recentEvents].slice(0, 40),
        }));
      },
      resetTelemetry: () => set({ ...INITIAL_TELEMETRY }),
    }),
    {
      name: "star.harness.telemetry.v1",
      storage: createTenantScopedStorage(),
      partialize: (s) => ({
        guardedRuns: s.guardedRuns,
        toolBlocks: s.toolBlocks,
        lockConflicts: s.lockConflicts,
        breakerTrips: s.breakerTrips,
        modelDowngrades: s.modelDowngrades,
        hitlEscalations: s.hitlEscalations,
        cumulativeTokensSaved: s.cumulativeTokensSaved,
        recentEvents: s.recentEvents,
      }),
    },
  ),
);

registerTenantScopedStore({
  resetToInitial: () => {
    useHarnessTelemetryStore.setState({ ...INITIAL_TELEMETRY });
  },
  rehydrate: () => useHarnessTelemetryStore.persist.rehydrate(),
});

export function recordHarnessTelemetryEvent(
  kind: HarnessTelemetryEventKind,
  source: string,
  detail: string,
  tokensSaved = 0,
): void {
  useHarnessTelemetryStore.getState().recordEvent(kind, source, detail, tokensSaved);
}
