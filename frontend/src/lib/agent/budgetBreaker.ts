// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Isomorphic deterministic runtime budget & loop circuit breaker for Agent executions
 * (usable in both server-side API routes like `/api/agent/chat` and client orchestrators).
 */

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

  isHalted(): boolean {
    return this.halted;
  }

  getDecisionSnapshot(): HarnessBudgetDecision {
    if (this.halted) {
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
    return this.snapshot("continue", "预算正常");
  }

  recordStep(
    params: { tokens?: number; ok?: boolean; label?: string } = {},
  ): HarnessBudgetDecision {
    if (this.halted) {
      return this.snapshot("halt", this.haltReason);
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
