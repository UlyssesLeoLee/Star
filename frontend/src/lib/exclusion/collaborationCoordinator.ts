/*
@cypher schema=1 source_sha256=pending
MERGE (self:File {path:"frontend/src/lib/exclusion/collaborationCoordinator.ts"})
MERGE (store:Symbol {id:"frontend/src/lib/exclusion/collaborationCoordinator.ts::useCollaborationCoordinator",kind:"hook"})
MERGE (self)-[:DEFINES]->(store)
@endcypher
*/
// =====================================================================
// 多人模式排他 + 多 Agent 模式排他并行协调器
//
// 设计约束 (per AGENTS.md):
//   1. 多人模式排他:
//      - 基于 resourceKey + range 的独占写租约 (不同成员对同一重叠范围不可同时持写锁);
//      - 不重叠范围 (如画布上不同元素 / 不同文件段落) 允许协同并行编辑;
//      - CAS 冲突检测: 拒绝静默 last-write-wins, 重叠并发提案立即封存双方修订生成同一
//        conflictId, 保留可读双方差异并要求显式裁决。
//   2. 多 Agent 模式排他并行:
//      - 同一 worktree + 重叠路径/任务写操作严格互斥 (后者入有界队列或 fail-closed);
//      - 不相交 worktree 或不相交路径 / 只读分析支持在并发预算内真并行调度;
//      - 有界队列 + 背压拒绝 + 完成/取消自动 drain 唤醒下一批无冲突 Agent。
// =====================================================================

import { create } from "zustand";
import { LockStatusTracker } from "./lock_status";

export interface EditRange {
  /** 可选子资源/段落标识 (如 elementId 或 section) */
  section?: string;
  startOffset?: number;
  endOffset?: number;
}

export interface HumanEditLease {
  leaseId: string;
  resourceKey: string;
  actorId: string;
  actorName: string;
  range: EditRange;
  baseRevision: number;
  acquiredAt: string;
  expiresAt: string;
}

export interface ConflictRevisionSnapshot {
  actorId: string;
  actorName: string;
  revision: number;
  summary: string;
  contentDigest: string;
  submittedAt: string;
}

export interface CollaborationConflict {
  conflictId: string;
  resourceKey: string;
  range: EditRange;
  status: "unread" | "resolved";
  resolution?: "keep_server" | "keep_incoming" | "merged";
  serverRevision: ConflictRevisionSnapshot;
  incomingProposal: ConflictRevisionSnapshot;
  createdAt: string;
  resolvedAt?: string;
}

export type AgentAccessMode = "read" | "write";

export type AgentBlockReason =
  | "EXCLUSIVE_WORKTREE_WRITE_CONFLICT"
  | "CONCURRENCY_BUDGET_FULL"
  | "QUEUE_FULL";

export interface AgentExecutionSlot {
  slotId: string;
  agentId: string;
  agentName: string;
  worktreeId: string;
  /** 为空表示整棵 worktree 范围写锁; 非空表示精确文件集合 */
  targetPaths: string[];
  workItemId?: string;
  mode: AgentAccessMode;
  status: "running" | "queued" | "completed" | "cancelled";
  blockReason?: AgentBlockReason;
  blockingSlotId?: string;
  startedAt?: string;
  enqueuedAt: string;
  completedAt?: string;
}

export interface ResourceRevisionState {
  revision: number;
  lastRange: EditRange;
  lastActorId: string;
  lastActorName: string;
  lastSummary: string;
  lastDigest: string;
  updatedAt: string;
}

export interface AcquireHumanLeaseInput {
  resourceKey: string;
  actorId: string;
  actorName: string;
  range?: EditRange;
  ttlMs?: number;
  nowMs?: number;
}

export type AcquireHumanLeaseResult =
  | { ok: true; lease: HumanEditLease }
  | { ok: false; reason: "RESOURCE_LOCKED"; holder: HumanEditLease };

export interface SubmitProposalInput {
  resourceKey: string;
  actorId: string;
  actorName: string;
  expectedRevision: number;
  range?: EditRange;
  summary: string;
  contentDigest: string;
  nowMs?: number;
}

export type SubmitProposalResult =
  | { ok: true; newRevision: number }
  | { ok: false; reason: "CONFLICT_SEALED"; conflict: CollaborationConflict };

export interface DispatchAgentInput {
  agentId: string;
  agentName: string;
  worktreeId: string;
  targetPaths?: string[];
  workItemId?: string;
  mode: AgentAccessMode;
  /** true = 冲突或预算满时入有界队列等待; false = 立即 fail-closed 拒绝 */
  queueIfBusy?: boolean;
  nowMs?: number;
}

export type DispatchAgentResult =
  | { decision: "running"; slot: AgentExecutionSlot }
  | { decision: "queued"; slot: AgentExecutionSlot; reason: AgentBlockReason }
  | { decision: "rejected"; reason: AgentBlockReason; blockingSlot?: AgentExecutionSlot };

/** 判断两个编辑范围是否语义重叠 */
export function rangesOverlap(a: EditRange, b: EditRange): boolean {
  // 若任一方未指定 section 且未指定 offset，视为整资源范围
  const aWhole =
    !a.section && a.startOffset === undefined && a.endOffset === undefined;
  const bWhole =
    !b.section && b.startOffset === undefined && b.endOffset === undefined;
  if (aWhole || bWhole) return true;

  if (a.section && b.section) {
    if (a.section !== b.section) return false;
    // 同 section 且都带 offset 时进一步判区间相交
    if (
      a.startOffset !== undefined &&
      a.endOffset !== undefined &&
      b.startOffset !== undefined &&
      b.endOffset !== undefined
    ) {
      return a.startOffset < b.endOffset && b.startOffset < a.endOffset;
    }
    return true;
  }

  if (
    a.startOffset !== undefined &&
    a.endOffset !== undefined &&
    b.startOffset !== undefined &&
    b.endOffset !== undefined
  ) {
    return a.startOffset < b.endOffset && b.startOffset < a.endOffset;
  }

  return true;
}

/** 判断两个 Agent 的资源访问是否互斥 (至少一方为 write 且工作区/路径或任务重叠) */
export function agentsConflict(
  running: Pick<AgentExecutionSlot, "worktreeId" | "targetPaths" | "workItemId" | "mode">,
  candidate: Pick<AgentExecutionSlot, "worktreeId" | "targetPaths" | "workItemId" | "mode">,
): boolean {
  if (running.mode === "read" && candidate.mode === "read") return false;
  if (running.worktreeId !== candidate.worktreeId) return false;

  // 同 worktree 内若关联同一 workItemId，严格互斥
  if (
    running.workItemId &&
    candidate.workItemId &&
    running.workItemId === candidate.workItemId
  ) {
    return true;
  }

  // 任一方 targetPaths 为空 => 整 worktree 写/读锁冲突
  if (running.targetPaths.length === 0 || candidate.targetPaths.length === 0) {
    return true;
  }

  // 两者都声明了精确文件路径: 仅当路径集合有交集时互斥, 不相交文件允许并行
  const runningSet = new Set(running.targetPaths);
  return candidate.targetPaths.some((p) => runningSet.has(p));
}

function makeUid(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

export const lockStatusTracker = new LockStatusTracker();

interface CollaborationCoordinatorState {
  humanLeases: HumanEditLease[];
  revisions: Record<string, ResourceRevisionState>;
  conflicts: CollaborationConflict[];
  agentSlots: AgentExecutionSlot[];
  maxConcurrentAgents: number;
  maxQueueSize: number;

  setMaxConcurrentAgents: (limit: number) => void;
  acquireHumanLease: (input: AcquireHumanLeaseInput) => AcquireHumanLeaseResult;
  releaseHumanLease: (leaseId: string, actorId?: string) => boolean;
  submitHumanDraftProposal: (input: SubmitProposalInput) => SubmitProposalResult;
  resolveConflict: (
    conflictId: string,
    resolution: "keep_server" | "keep_incoming" | "merged",
  ) => boolean;

  dispatchAgentExecution: (input: DispatchAgentInput) => DispatchAgentResult;
  completeAgentExecution: (slotId: string) => AgentExecutionSlot[];
  cancelAgentExecution: (slotId: string) => AgentExecutionSlot[];
  resetCoordinator: () => void;
}

export const useCollaborationCoordinator = create<CollaborationCoordinatorState>(
  (set, get) => ({
    humanLeases: [],
    revisions: {},
    conflicts: [],
    agentSlots: [],
    maxConcurrentAgents: 3,
    maxQueueSize: 16,

    setMaxConcurrentAgents: (limit) => {
      const clamped = Math.max(1, Math.min(8, Math.floor(limit)));
      set({ maxConcurrentAgents: clamped });
    },

    acquireHumanLease: (input) => {
      const nowMs = input.nowMs ?? Date.now();
      const ttlMs = input.ttlMs ?? 30_000;
      const range = input.range ?? {};

      // 清理过期租约
      const activeLeases = get().humanLeases.filter(
        (l) => Date.parse(l.expiresAt) > nowMs,
      );

      // 检查是否被他人持有重叠范围写锁
      const blocker = activeLeases.find(
        (l) =>
          l.resourceKey === input.resourceKey &&
          l.actorId !== input.actorId &&
          rangesOverlap(l.range, range),
      );
      if (blocker) {
        lockStatusTracker.incrementTimeout("L0_UI");
        set({ humanLeases: activeLeases });
        return { ok: false, reason: "RESOURCE_LOCKED", holder: blocker };
      }

      // 同一用户续租 (幂等)
      const existing = activeLeases.find(
        (l) =>
          l.resourceKey === input.resourceKey &&
          l.actorId === input.actorId &&
          rangesOverlap(l.range, range),
      );
      const currentRev = get().revisions[input.resourceKey]?.revision ?? 0;
      const lease: HumanEditLease = existing
        ? {
            ...existing,
            range,
            expiresAt: new Date(nowMs + ttlMs).toISOString(),
          }
        : {
            leaseId: makeUid("hlease"),
            resourceKey: input.resourceKey,
            actorId: input.actorId,
            actorName: input.actorName,
            range,
            baseRevision: currentRev,
            acquiredAt: new Date(nowMs).toISOString(),
            expiresAt: new Date(nowMs + ttlMs).toISOString(),
          };

      if (!existing) {
        lockStatusTracker.incrementHeld("L0_UI");
      }

      const nextLeases = existing
        ? activeLeases.map((l) => (l.leaseId === existing.leaseId ? lease : l))
        : [...activeLeases, lease];
      set({ humanLeases: nextLeases });
      return { ok: true, lease };
    },

    releaseHumanLease: (leaseId, actorId) => {
      const target = get().humanLeases.find((l) => l.leaseId === leaseId);
      if (!target) return false;
      if (actorId && target.actorId !== actorId) return false;
      lockStatusTracker.decrementHeld("L0_UI");
      set((s) => ({
        humanLeases: s.humanLeases.filter((l) => l.leaseId !== leaseId),
      }));
      return true;
    },

    submitHumanDraftProposal: (input) => {
      const nowMs = input.nowMs ?? Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const range = input.range ?? {};
      const current = get().revisions[input.resourceKey];
      const currentRev = current?.revision ?? 0;

      // CAS 过期且语义范围重叠 => 立即封存双方内容, 绝不静默覆盖
      if (
        input.expectedRevision < currentRev &&
        current &&
        rangesOverlap(current.lastRange, range)
      ) {
        const conflict: CollaborationConflict = {
          conflictId: makeUid("conflict"),
          resourceKey: input.resourceKey,
          range,
          status: "unread",
          serverRevision: {
            actorId: current.lastActorId,
            actorName: current.lastActorName,
            revision: current.revision,
            summary: current.lastSummary,
            contentDigest: current.lastDigest,
            submittedAt: current.updatedAt,
          },
          incomingProposal: {
            actorId: input.actorId,
            actorName: input.actorName,
            revision: input.expectedRevision,
            summary: input.summary,
            contentDigest: input.contentDigest,
            submittedAt: nowIso,
          },
          createdAt: nowIso,
        };
        set((s) => ({ conflicts: [conflict, ...s.conflicts] }));
        return { ok: false, reason: "CONFLICT_SEALED", conflict };
      }

      const newRevision = currentRev + 1;
      set((s) => ({
        revisions: {
          ...s.revisions,
          [input.resourceKey]: {
            revision: newRevision,
            lastRange: range,
            lastActorId: input.actorId,
            lastActorName: input.actorName,
            lastSummary: input.summary,
            lastDigest: input.contentDigest,
            updatedAt: nowIso,
          },
        },
      }));
      return { ok: true, newRevision };
    },

    resolveConflict: (conflictId, resolution) => {
      const target = get().conflicts.find((c) => c.conflictId === conflictId);
      if (!target || target.status === "resolved") return false;
      const nowIso = new Date().toISOString();
      const curRev = get().revisions[target.resourceKey]?.revision ?? target.serverRevision.revision;
      const nextRev = curRev + 1;
      const chosen =
        resolution === "keep_incoming"
          ? target.incomingProposal
          : target.serverRevision;

      set((s) => ({
        conflicts: s.conflicts.map((c) =>
          c.conflictId === conflictId
            ? { ...c, status: "resolved", resolution, resolvedAt: nowIso }
            : c,
        ),
        revisions: {
          ...s.revisions,
          [target.resourceKey]: {
            revision: nextRev,
            lastRange: target.range,
            lastActorId: chosen.actorId,
            lastActorName: chosen.actorName,
            lastSummary:
              resolution === "merged"
                ? `已合并 (${target.serverRevision.summary} + ${target.incomingProposal.summary})`
                : chosen.summary,
            lastDigest: chosen.contentDigest,
            updatedAt: nowIso,
          },
        },
      }));
      return true;
    },

    dispatchAgentExecution: (input) => {
      const nowIso = new Date(input.nowMs ?? Date.now()).toISOString();
      const targetPaths = input.targetPaths ?? [];
      const queueIfBusy = input.queueIfBusy ?? true;
      const { agentSlots, maxConcurrentAgents, maxQueueSize } = get();

      const running = agentSlots.filter((s) => s.status === "running");
      const queued = agentSlots.filter((s) => s.status === "queued");

      const candidateBase = {
        worktreeId: input.worktreeId,
        targetPaths,
        workItemId: input.workItemId,
        mode: input.mode,
      };

      const conflictSlot = running.find((r) => agentsConflict(r, candidateBase));
      if (conflictSlot) {
        if (!queueIfBusy) {
          return {
            decision: "rejected",
            reason: "EXCLUSIVE_WORKTREE_WRITE_CONFLICT",
            blockingSlot: conflictSlot,
          };
        }
        if (queued.length >= maxQueueSize) {
          return { decision: "rejected", reason: "QUEUE_FULL" };
        }
        lockStatusTracker.incrementWaiting("L2_SubAgent");
        const slot: AgentExecutionSlot = {
          slotId: makeUid("aslot"),
          agentId: input.agentId,
          agentName: input.agentName,
          worktreeId: input.worktreeId,
          targetPaths,
          workItemId: input.workItemId,
          mode: input.mode,
          status: "queued",
          blockReason: "EXCLUSIVE_WORKTREE_WRITE_CONFLICT",
          blockingSlotId: conflictSlot.slotId,
          enqueuedAt: nowIso,
        };
        set((s) => ({ agentSlots: [...s.agentSlots, slot] }));
        return {
          decision: "queued",
          slot,
          reason: "EXCLUSIVE_WORKTREE_WRITE_CONFLICT",
        };
      }

      if (running.length >= maxConcurrentAgents) {
        if (!queueIfBusy) {
          return { decision: "rejected", reason: "CONCURRENCY_BUDGET_FULL" };
        }
        if (queued.length >= maxQueueSize) {
          return { decision: "rejected", reason: "QUEUE_FULL" };
        }
        lockStatusTracker.incrementWaiting("L2_SubAgent");
        const slot: AgentExecutionSlot = {
          slotId: makeUid("aslot"),
          agentId: input.agentId,
          agentName: input.agentName,
          worktreeId: input.worktreeId,
          targetPaths,
          workItemId: input.workItemId,
          mode: input.mode,
          status: "queued",
          blockReason: "CONCURRENCY_BUDGET_FULL",
          enqueuedAt: nowIso,
        };
        set((s) => ({ agentSlots: [...s.agentSlots, slot] }));
        return { decision: "queued", slot, reason: "CONCURRENCY_BUDGET_FULL" };
      }

      lockStatusTracker.incrementHeld("L2_SubAgent");
      const slot: AgentExecutionSlot = {
        slotId: makeUid("aslot"),
        agentId: input.agentId,
        agentName: input.agentName,
        worktreeId: input.worktreeId,
        targetPaths,
        workItemId: input.workItemId,
        mode: input.mode,
        status: "running",
        startedAt: nowIso,
        enqueuedAt: nowIso,
      };
      set((s) => ({ agentSlots: [...s.agentSlots, slot] }));
      return { decision: "running", slot };
    },

    completeAgentExecution: (slotId) => {
      const nowIso = new Date().toISOString();
      const target = get().agentSlots.find((s) => s.slotId === slotId);
      if (!target || target.status !== "running") return [];
      lockStatusTracker.decrementHeld("L2_SubAgent");

      // 先标记完成, 再按 FIFO 唤醒所有不冲突且在预算内的排队 Agent
      const nextSlots = get().agentSlots.map((s) =>
        s.slotId === slotId
          ? { ...s, status: "completed" as const, completedAt: nowIso }
          : s,
      );

      const maxConcurrent = get().maxConcurrentAgents;
      const runningNow = nextSlots.filter((s) => s.status === "running");
      const promoted: AgentExecutionSlot[] = [];

      const drained = nextSlots.map((s) => {
        if (s.status !== "queued") return s;
        if (runningNow.length >= maxConcurrent) return s;
        const conflict = runningNow.find((r) => agentsConflict(r, s));
        if (conflict) {
          return { ...s, blockingSlotId: conflict.slotId };
        }
        lockStatusTracker.incrementHeld("L2_SubAgent");
        const activeSlot: AgentExecutionSlot = {
          ...s,
          status: "running",
          blockReason: undefined,
          blockingSlotId: undefined,
          startedAt: nowIso,
        };
        runningNow.push(activeSlot);
        promoted.push(activeSlot);
        return activeSlot;
      });

      set({ agentSlots: drained });
      return promoted;
    },

    cancelAgentExecution: (slotId) => {
      const nowIso = new Date().toISOString();
      const target = get().agentSlots.find((s) => s.slotId === slotId);
      if (!target || (target.status !== "running" && target.status !== "queued")) {
        return [];
      }
      if (target.status === "running") {
        lockStatusTracker.decrementHeld("L2_SubAgent");
      }

      const nextSlots = get().agentSlots.map((s) =>
        s.slotId === slotId
          ? { ...s, status: "cancelled" as const, completedAt: nowIso }
          : s,
      );
      const maxConcurrent = get().maxConcurrentAgents;
      const runningNow = nextSlots.filter((s) => s.status === "running");
      const promoted: AgentExecutionSlot[] = [];

      const drained = nextSlots.map((s) => {
        if (s.status !== "queued") return s;
        if (runningNow.length >= maxConcurrent) return s;
        const conflict = runningNow.find((r) => agentsConflict(r, s));
        if (conflict) return { ...s, blockingSlotId: conflict.slotId };
        lockStatusTracker.incrementHeld("L2_SubAgent");
        const activeSlot: AgentExecutionSlot = {
          ...s,
          status: "running",
          blockReason: undefined,
          blockingSlotId: undefined,
          startedAt: nowIso,
        };
        runningNow.push(activeSlot);
        promoted.push(activeSlot);
        return activeSlot;
      });

      set({ agentSlots: drained });
      return promoted;
    },

    resetCoordinator: () => {
      set({
        humanLeases: [],
        revisions: {},
        conflicts: [],
        agentSlots: [],
        maxConcurrentAgents: 3,
        maxQueueSize: 16,
      });
    },
  }),
);
