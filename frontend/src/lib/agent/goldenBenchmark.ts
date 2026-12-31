// SPDX-License-Identifier: MIT OR Apache-2.0
"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  createTenantScopedStorage,
  registerTenantScopedStore,
} from "@/lib/security/tenantScopedStorage";
import { executeLocalA2aOfficeSkill } from "@/lib/a2a/a2aProtocol";
import { selectToolsForStage, type WorkflowStage } from "./toolGating";
import { recordHarnessTelemetryEvent } from "./harnessRuntimeGuard";

export interface GoldenBenchmarkCase {
  id: string;
  name: string;
  stage: WorkflowStage;
  skillId: "office_writer" | "office_calc" | "office_deck" | "a2a_handoff_to_pm";
  prompt: string;
  expectedKeywords: string[];
  baselineTokens: number;
  createdAt: string;
}

export interface GoldenReplayRunResult {
  caseId: string;
  name: string;
  passed: boolean;
  durationMs: number;
  estimatedTokens: number;
  tokenDelta: number;
  matchedKeywords: number;
  totalKeywords: number;
  detail: string;
}

export interface GoldenReplaySummary {
  runAt: string;
  total: number;
  passed: number;
  passRatePct: number;
  avgDurationMs: number;
  results: GoldenReplayRunResult[];
}

const DEFAULT_GOLDEN_CASES: GoldenBenchmarkCase[] = [
  {
    id: "golden-a2a-writer",
    name: "A2A 办公软件架构文档起草",
    stage: "planning",
    skillId: "office_writer",
    prompt: "起草 A2A 办公软件架构规格与验收清单",
    expectedKeywords: ["A2A", "架构"],
    baselineTokens: 850,
    createdAt: "2026-12-30T00:00:00.000Z",
  },
  {
    id: "golden-a2a-calc",
    name: "A2A 模块工期与预算表建模",
    stage: "implementation",
    skillId: "office_calc",
    prompt: "估算 Writer/Calc/Deck 与桌面打包人天",
    expectedKeywords: ["Writer", "Calc"],
    baselineTokens: 700,
    createdAt: "2026-12-30T00:00:00.000Z",
  },
  {
    id: "golden-a2a-deck",
    name: "版本发布里程碑汇报提炼",
    stage: "verification",
    skillId: "office_deck",
    prompt: "提炼 v1.0.0 MSI 交付与安全审计结论",
    expectedKeywords: ["v1.0.0", "交付"],
    baselineTokens: 680,
    createdAt: "2026-12-30T00:00:00.000Z",
  },
];

export function executeGoldenReplay(
  cases: readonly GoldenBenchmarkCase[],
): GoldenReplaySummary {
  const results: GoldenReplayRunResult[] = cases.map((c) => {
    const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
    const gating = selectToolsForStage(c.stage);
    const artifacts = executeLocalA2aOfficeSkill({
      fromAgentId: "golden-replay-harness",
      toAgentId: `replay-${c.skillId}`,
      skillId: c.skillId,
      prompt: c.prompt,
    });
    const serialized = JSON.stringify(artifacts);
    const matchedKeywords = c.expectedKeywords.filter((kw) =>
      serialized.toLowerCase().includes(kw.toLowerCase()),
    ).length;
    const durationMs = Math.max(
      1,
      Math.round((typeof performance !== "undefined" ? performance.now() : Date.now()) - t0),
    );
    const estimatedTokens = Math.max(
      120,
      Math.round(serialized.length / 4) - Math.round(gating.savedSchemaTokens * 0.25),
    );
    const passed = artifacts.length > 0 && matchedKeywords >= Math.min(1, c.expectedKeywords.length);
    return {
      caseId: c.id,
      name: c.name,
      passed,
      durationMs,
      estimatedTokens,
      tokenDelta: estimatedTokens - c.baselineTokens,
      matchedKeywords,
      totalKeywords: c.expectedKeywords.length,
      detail: passed
        ? `命中 ${matchedKeywords}/${c.expectedKeywords.length} 关键词 · ${durationMs}ms · 约 ${estimatedTokens} tokens`
        : `未命中预期关键词 (${matchedKeywords}/${c.expectedKeywords.length})`,
    };
  });

  const total = results.length;
  const passed = results.filter((r) => r.passed).length;
  const avgDurationMs =
    total === 0
      ? 0
      : Math.round(results.reduce((acc, r) => acc + r.durationMs, 0) / total);

  recordHarnessTelemetryEvent(
    "guarded_run",
    "golden-replay",
    `Golden 基准回放完成 (${passed}/${total} 通过，平均 ${avgDurationMs}ms)`,
  );

  return {
    runAt: new Date().toISOString(),
    total,
    passed,
    passRatePct: total === 0 ? 0 : Math.round((passed / total) * 100),
    avgDurationMs,
    results,
  };
}

interface GoldenBenchmarkStoreState {
  cases: GoldenBenchmarkCase[];
  lastSummary: GoldenReplaySummary | null;
  addCase: (input: Omit<GoldenBenchmarkCase, "id" | "createdAt">) => GoldenBenchmarkCase;
  removeCase: (id: string) => void;
  runAll: () => GoldenReplaySummary;
}

export const useGoldenBenchmarkStore = create<GoldenBenchmarkStoreState>()(
  persist(
    (set, get) => ({
      cases: DEFAULT_GOLDEN_CASES,
      lastSummary: null,
      addCase: (input) => {
        const next: GoldenBenchmarkCase = {
          ...input,
          id: `golden-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
          createdAt: new Date().toISOString(),
        };
        set((s) => ({ cases: [next, ...s.cases].slice(0, 30) }));
        return next;
      },
      removeCase: (id) =>
        set((s) => ({ cases: s.cases.filter((c) => c.id !== id) })),
      runAll: () => {
        const summary = executeGoldenReplay(get().cases);
        set({ lastSummary: summary });
        return summary;
      },
    }),
    {
      name: "star.harness.golden.v1",
      storage: createTenantScopedStorage(),
      partialize: (s) => ({ cases: s.cases, lastSummary: s.lastSummary }),
    },
  ),
);

registerTenantScopedStore({
  resetToInitial: () => {
    useGoldenBenchmarkStore.setState({
      cases: DEFAULT_GOLDEN_CASES,
      lastSummary: null,
    });
  },
  rehydrate: () => useGoldenBenchmarkStore.persist.rehydrate(),
});
