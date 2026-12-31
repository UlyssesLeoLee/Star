// SPDX-License-Identifier: MIT OR Apache-2.0
"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  createTenantScopedStorage,
  registerTenantScopedStore,
} from "@/lib/security/tenantScopedStorage";

export type HarnessBreakerAction =
  | "continue"
  | "downgrade_model"
  | "escalate_hitl"
  | "halt";

export interface HarnessBudgetPolicy {
  maxSteps: number;
  maxTokens: number;
  maxConsecutiveErrors: number;
  /** Threshold fraction (0..1) of maxTokens at which to recommend model downgrade */
  downgradeAtRatio: number;
}

export const DEFAULT_HARNESS_BUDGET_POLICY: HarnessBudgetPolicy = {
  maxSteps: 24,
  maxTokens: 120_000,
  maxConsecutiveErrors: 3,
  downgradeAtRatio: 0.75,
};

export interface HarnessBudgetDecision {
  action: HarnessBreakerAction;
  reason: string;
  stepsUsed: number;
  tokensUsed: number;
  consecutiveErrors: number;
}

/**
 * Deterministic runtime budget & loop circuit breaker for Agent executions
 * (LangGraph, Stage Triggers, A2A, VMIO concurrent runners).
 */
export class HarnessBudgetBreaker {
  private readonly policy: HarnessBudgetPolicy;
  private stepsUsed = 0;
  private tokensUsed = 0;
  private consecutiveErrors = 0;
  private halted = false;
  private haltReason = "";

  constructor(policy?: Partial<HarnessBudgetPolicy>) {
    this.policy = {
      ...DEFAULT_HARNESS_BUDGET_POLICY,
      ...policy,
    };
  }

  recordStep(params: { tokens?: number; ok?: boolean; label?: string } = {}): HarnessBudgetDecision {
    if (this.halted) {
      return {
        action: "halt",
        reason: this.haltReason,
        stepsUsed: this.stepsUsed,
        tokensUsed: this.tokensUsed,
        consecutiveErrors: this.consecutiveErrors,
      };
    }

    this.stepsUsed += 1;
    const deltaTokens = Math.max(0, Math.round(params.tokens ?? 0));
    this.tokensUsed += deltaTokens;

    if (params.ok === false) {
      this.consecutiveErrors += 1;
    } else {
      this.consecutiveErrors = 0;
    }

    if (this.tokensUsed > this.policy.maxTokens) {
      this.halted = true;
      this.haltReason = `Token 预算超限 (${this.tokensUsed}/${this.policy.maxTokens})`;
      return this.snapshot("halt", this.haltReason);
    }

    if (this.stepsUsed > this.policy.maxSteps) {
      this.halted = true;
      this.haltReason = `执行步数超限 (${this.stepsUsed}/${this.policy.maxSteps})`;
      return this.snapshot("halt", this.haltReason);
    }

    if (this.consecutiveErrors >= this.policy.maxConsecutiveErrors) {
      return this.snapshot(
        "escalate_hitl",
        `连续工具/执行失败 ${this.consecutiveErrors} 次，触发人工接管 (HITL)`,
      );
    }

    if (this.tokensUsed >= Math.floor(this.policy.maxTokens * this.policy.downgradeAtRatio)) {
      return this.snapshot(
        "downgrade_model",
        `Token 消耗已达 ${Math.round((this.tokensUsed / this.policy.maxTokens) * 100)}%，建议降级至轻量模型`,
      );
    }

    return this.snapshot("continue", params.label ? `步骤 ${params.label} 正常` : "预算正常");
  }

  private snapshot(action: HarnessBreakerAction, reason: string): HarnessBudgetDecision {
    return {
      action,
      reason,
      stepsUsed: this.stepsUsed,
      tokensUsed: this.tokensUsed,
      consecutiveErrors: this.consecutiveErrors,
    };
  }
}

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
