/*
@cypher schema=1 source_sha256=3330be574671ab20f90e68e6b60f6dc6cc51f28ce1a6a48cd7a77c9ad87580b5
MERGE (self:File {path:"frontend/src/lib/chat/chatStore.ts"})
MERGE (store:Symbol {id:"frontend/src/lib/chat/chatStore.ts::useChatStore",kind:"hook"})
MERGE (self)-[:DEFINES]->(store)
@endcypher
*/
"use client";

// =====================================================================
// chatStore — 聊天模型 (per 2026-11-14 用户发令: 参考 Multica 做法)
//   1. 任务卡聊天: 点击任务卡打开与该任务卡相关的聊天页
//      - 每个话题可单独回复; 底部聊天栏输入可回复当前话题或开新话题
//   2. 全局聊天: Agent 常见会话管理 — 会话/子会话两级结构
//      - session (顶层会话) → sub-session (子会话, parentId 指向)
// =====================================================================

import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  createTenantScopedStorage,
  registerTenantScopedStore,
} from "@/lib/security/tenantScopedStorage";

/** IM1.0 对齐 (per 2026-11-15 用户发令: chat 组件用 IM1.0 改造)
 *  MessageState: sent/delivered/read (IM1.0 im-core message::MessageState 子集)
 */
export type ChatMessageState = "sent" | "delivered" | "read";

export interface ChatMessage {
  id: string;
  author: string;        // "Ulysses" | "Agent A1" | ...
  authorKind: "human" | "agent" | "system";
  text: string;
  at: string;            // ISO time
  /** IM1.0 对齐: 会话内序号 (sequence, 单调递增, 稳定排序) */
  sequence: number;
  /** IM1.0 对齐: 引用回复 (reply_to → 被引用消息 id) */
  replyTo?: string;
  /** IM1.0 对齐: 消息状态 (sent→delivered→read) */
  state: ChatMessageState;
  editedAt?: string;     // IM1.0 edited_at
}

/** IM1.0 对齐: ConversationKind 子集 — task=Channel, global=Group, 系统=System */
export type ChatTopicKind = "channel" | "group" | "system";

export interface ChatTopicMember {
  userId: string;
  role: "owner" | "admin" | "member";  // IM1.0 MemberRole
  joinedAt: string;
}

export interface ChatTopic {
  id: string;
  scope: "task" | "global";
  /** task scope: workItemId (e.g. T-142); global scope: sessionId */
  refId: string;
  title: string;
  /** IM1.0 对齐: 会话类型 (task=channel, global=group) */
  kind: ChatTopicKind;
  /** IM1.0 对齐: 会话成员与角色 */
  members: ChatTopicMember[];
  messages: ChatMessage[];
  /** 会话重连/重开累计次数 */
  reconnectCount?: number;
  /** 最近一次断点恢复时间戳 */
  lastReconnectedAt?: string;
  createdAt: string;
}

/** 任务 Todo 条目（断线重连 / 任务重开时自动保留并回灌 LLM 上下文） */
export interface TaskTodoItem {
  id: string;
  topicId: string;
  title: string;
  status: "pending" | "in_progress" | "blocked" | "done";
  owner?: string;
  checkpointNote?: string;
  updatedAt: string;
}

/** 跨会话共享事实（供其他会话 Agent 检索与拉取） */
export interface SharedSessionFact {
  id: string;
  fromTopicId: string;
  fromTopicTitle: string;
  author: string;
  summary: string;
  tags: string[];
  createdAt: string;
}

/** 跨会话 Agent 交流消息 */
export interface CrossSessionExchangeMessage {
  id: string;
  fromTopicId: string;
  toTopicId: string;
  fromAgent: string;
  kind: "query" | "handoff" | "fact_reply";
  text: string;
  createdAt: string;
}

export interface GlobalSession {
  id: string;
  title: string;
  parentId: string | null;   // null = 顶层会话; 非 null = 子会话
  createdAt: string;
}

/**
 * 底栏聊天范围 (per 2026-11-15 任务: 底栏聊天保留范围选择)
 *   - WORKTREE: 当前 Worktree 对话
 *   - GLOBAL:   全局范围 — 必须先选择授权目标, 提交时重新校验权限
 */
export type ChatScope = "WORKTREE" | "GLOBAL";

/** 聊天 agent 设置 (per 2026-11-15 + PM Harness 调优 — 模型/effort/思考模式/自动模式/上下文压缩/删除权限/蜂群上限) */
export type ChatEffort = "low" | "medium" | "high";
export type DeletePermissionMode = "deny" | "require_approval" | "scoped_allow";
export interface ChatAgentSettings {
  model: string;
  effort: ChatEffort;
  thinkingMode: boolean;
  autoMode: boolean;
  /** 上下文最大 token 预算 (默认 160000，适配项目管理总控) */
  maxContextTokens?: number;
  /** 自动触发压缩的水位线百分比 (30..95，默认 75) */
  autoCompactThresholdPct?: number;
  /** 删除权限策略 (默认 require_approval) */
  deletePolicy?: DeletePermissionMode;
  /** Subagent 最大嵌套深度 (1..4，默认 2) */
  maxSubagentDepth?: number;
  /** 蜂群最大并行扇出 (1..32，默认 8) */
  maxSwarmFanout?: number;
}
export const DEFAULT_AGENT_SETTINGS: ChatAgentSettings = {
  model: "deepseek-v4-pro",
  effort: "medium",
  thinkingMode: false,
  autoMode: true,
  maxContextTokens: 160_000,
  autoCompactThresholdPct: 75,
  deletePolicy: "require_approval",
  maxSubagentDepth: 2,
  maxSwarmFanout: 8,
};
export const CHAT_MODELS = ["deepseek-v4-pro", "MiniMax-M3", "gpt-4o", "claude-sonnet-4"] as const;

interface ChatState {
  topics: ChatTopic[];
  globalSessions: GlobalSession[];
  activeTopicId: string | null;
  /** 底栏聊天当前范围 (persist) */
  chatScope: ChatScope;
  /** GLOBAL 范围的授权目标 worktree id; 未选 = null (persist, 提交时重新校验) */
  globalAuthTargetId: string | null;
  /** 聊天 agent 设置 (persist) */
  agentSettings: ChatAgentSettings;
  /** 按 topicId 维护的 Todo 列表（随任务重连/重开自动恢复） */
  todosByTopic: Record<string, TaskTodoItem[]>;
  /** 跨会话共享事实库 */
  sharedFacts: SharedSessionFact[];
  /** 跨会话 Agent 交流记录 */
  crossSessionMessages: CrossSessionExchangeMessage[];

  /** 点击任务卡 → 打开/创建该任务卡的聊天话题 (幂等) */
  openTopicForTask: (workItemId: string, taskTitle: string) => string;
  /** 全局聊天: 打开/创建会话话题 */
  openTopicForSession: (sessionId: string) => string;
  /** 创建全局会话 (顶层或子会话) */
  createSession: (title: string, parentId?: string | null) => string;
  /** 回复当前话题; 或开新话题 */
  reply: (topicId: string, author: string, authorKind: ChatMessage["authorKind"], text: string, replyTo?: string) => void;
  /** IM1.0 对齐: 标记话题内消息已读 (delivered→read) */
  markTopicRead: (topicId: string) => void;
  /** 在同一个聊天页(同一 ref)开新话题 */
  createTopic: (scope: "task" | "global", refId: string, title: string) => string;
  setActiveTopic: (topicId: string | null) => void;
  /** 切换底栏聊天范围 (WORKTREE / GLOBAL) */
    setChatScope: (scope: ChatScope) => void;
    /** 设置 GLOBAL 范围授权目标 worktree (null = 清除) */
    setGlobalAuthTarget: (worktreeId: string | null) => void;
    setAgentSettings: (patch: Partial<ChatAgentSettings>) => void;
    /** 清除某话题的所有消息 (保留话题结构) */
    clearTopicMessages: (topicId: string) => void;
    /** 压缩上下文 — 保留系统消息、PM 锚点与最近 N 条原文，折叠历史为结构化摘要 */
    compressContext: (
      topicId: string,
      keepLast?: number,
    ) => { beforeCount: number; afterCount: number; foldedCount: number; savedTokens: number };
    /** Todo 管理：新增 / 切换状态 / 删除 */
    addTodo: (topicId: string, title: string, owner?: string, checkpointNote?: string) => string;
    toggleTodoStatus: (topicId: string, todoId: string) => void;
    removeTodo: (topicId: string, todoId: string) => void;
    /** 任务/会话重连或重开：保留所有未完成 Todo 并向话题注入结构化恢复检查点 */
    reopenOrReconnectTopic: (
      topicId: string,
      reason?: "user_reopen" | "network_reconnect" | "todo_resume",
    ) => { reconnectCount: number; pendingTodos: number };
    /** 跨会话发布共享事实 */
    publishSharedFact: (topicId: string, author: string, summary: string, tags?: string[]) => string;
    /** 跨会话关键词检索事实 */
    querySharedFacts: (keyword?: string, excludeTopicId?: string) => SharedSessionFact[];
    /** 跨会话发送 Agent 消息并可选择将目标事实拉入当前会话上下文 */
    sendCrossSessionMessage: (
      fromTopicId: string,
      toTopicId: string,
      fromAgent: string,
      kind: CrossSessionExchangeMessage["kind"],
      text: string,
    ) => string;
    pullSharedFactIntoTopic: (targetTopicId: string, factId: string) => boolean;
  }

const nowIso = () => new Date().toISOString();

let seq = 0;
const uid = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${(seq++).toString(36)}`;

function seedGlobalSessions(): GlobalSession[] {
  const t = nowIso();
  return [
    { id: "gs-001", title: "关系图环检测上线", parentId: null, createdAt: t },
    { id: "gs-002", title: "BFS 遍历优化讨论", parentId: "gs-001", createdAt: t },
    { id: "gs-003", title: "接口契约变更", parentId: "gs-001", createdAt: t },
    { id: "gs-004", title: "周会 · 团队同步", parentId: null, createdAt: t },
  ];
}

export const useChatStore = create<ChatState>()(
  persist(
    (set, get) => ({
      topics: [],
      globalSessions: seedGlobalSessions(),
      activeTopicId: null,
      chatScope: "WORKTREE",
      globalAuthTargetId: null,
      agentSettings: DEFAULT_AGENT_SETTINGS,
      todosByTopic: {},
      sharedFacts: [],
      crossSessionMessages: [],

      openTopicForTask: (workItemId, taskTitle) => {
        const existing = get().topics.find(
          (t) => t.scope === "task" && t.refId === workItemId && t.messages.length >= 0,
        );
        if (existing) {
          set({ activeTopicId: existing.id });
          return existing.id;
        }
        const id = uid("topic");
        const topic: ChatTopic = {
          id,
          scope: "task",
          refId: workItemId,
          title: taskTitle || workItemId,
          kind: "channel",
          members: [
            { userId: "usr-arch", role: "owner", joinedAt: nowIso() },
            { userId: "usr-002", role: "member", joinedAt: nowIso() },
          ],
          messages: [
            {
              id: uid("msg"),
              author: "system",
              authorKind: "system",
              text: `已打开任务卡 ${workItemId} 的聊天。话题按条回复，也可在底部开新话题。`,
              at: nowIso(),
              sequence: 1,
              state: "read",
            },
          ],
          createdAt: nowIso(),
        };
        set((s) => ({ topics: [...s.topics, topic], activeTopicId: id }));
        return id;
      },

      openTopicForSession: (sessionId) => {
        const session = get().globalSessions.find((g) => g.id === sessionId);
        const existing = get().topics.find((t) => t.scope === "global" && t.refId === sessionId);
        if (existing) {
          set({ activeTopicId: existing.id });
          return existing.id;
        }
        const id = uid("topic");
        const topic: ChatTopic = {
          id,
          scope: "global",
          refId: sessionId,
          title: session?.title ?? sessionId,
          kind: "group",
          members: [{ userId: "usr-arch", role: "owner", joinedAt: nowIso() }],
          messages: [],
          createdAt: nowIso(),
        };
        set((s) => ({ topics: [...s.topics, topic], activeTopicId: id }));
        return id;
      },

      createSession: (title, parentId = null) => {
        const id = uid("gs");
        const session: GlobalSession = { id, title, parentId, createdAt: nowIso() };
        set((s) => ({ globalSessions: [...s.globalSessions, session] }));
        return id;
      },

      reply: (topicId, author, authorKind, text, replyTo) => {
        set((s) => {
          const topic = s.topics.find((t) => t.id === topicId);
          if (!topic) return s;
          const seq = (topic.messages.reduce((m, x) => Math.max(m, x.sequence), 0) + 1) || 1;
          const msg: ChatMessage = {
            id: uid("msg"),
            author,
            authorKind,
            text,
            at: nowIso(),
            sequence: seq,
            replyTo,
            state: "sent",
          };
          return {
            topics: s.topics.map((t) =>
              t.id === topicId ? { ...t, messages: [...t.messages, msg] } : t,
            ),
          };
        });
      },

      createTopic: (scope, refId, title) => {
        const id = uid("topic");
        const topic: ChatTopic = {
          id,
          scope,
          refId,
          title: title || (scope === "task" ? refId : "新话题"),
          kind: scope === "task" ? "channel" : "group",
          members: [{ userId: "usr-arch", role: "owner", joinedAt: nowIso() }],
          messages: [],
          createdAt: nowIso(),
        };
        set((s) => ({ topics: [...s.topics, topic], activeTopicId: id }));
        return id;
      },

      setActiveTopic: (topicId) =>
        set((s) => ({
          activeTopicId: topicId,
          topics: s.topics.map((t) =>
            t.id === topicId
              ? {
                  ...t,
                  messages: t.messages.map((m) =>
                    m.authorKind !== "human" && m.state !== "read" ? { ...m, state: "read" as const } : m,
                  ),
                }
              : t,
          ),
        })),

      markTopicRead: (topicId) =>
        set((s) => ({
          topics: s.topics.map((t) =>
            t.id === topicId
              ? {
                  ...t,
                  messages: t.messages.map((m) =>
                    m.authorKind !== "human" && m.state !== "read" ? { ...m, state: "read" as const } : m,
                  ),
                }
              : t,
          ),
        })),

      setChatScope: (scope) => set({ chatScope: scope }),

      setGlobalAuthTarget: (worktreeId) => set({ globalAuthTargetId: worktreeId }),

      setAgentSettings: (patch) =>
        set((s) => ({ agentSettings: { ...s.agentSettings, ...patch } })),

      /** 清除某话题的所有消息 (保留话题结构) */
      clearTopicMessages: (topicId: string) =>
        set((s) => ({
          topics: s.topics.map((t) =>
            t.id === topicId ? { ...t, messages: [] } : t,
          ),
        })),

      /** 压缩上下文 — 保留系统消息、PM 锚点 (WBS/任务契约/验收标准/权限) 与最近 N 条原文，折叠其余历史为摘要 */
      compressContext: (topicId: string, keepLast: number = 10) => {
        const target = get().topics.find((t) => t.id === topicId);
        if (!target || target.messages.length <= keepLast) {
          return {
            beforeCount: target?.messages.length ?? 0,
            afterCount: target?.messages.length ?? 0,
            foldedCount: 0,
            savedTokens: 0,
          };
        }
        const est = (text: string) => Math.ceil(text.length / 4);
        const beforeTokens = target.messages.reduce((s, m) => s + est(m.text), 0);
        const isPmAnchor = (m: ChatMessage) => {
          if (m.authorKind === "system") return true;
          const lower = m.text.toLowerCase();
          return (
            lower.includes("wbs") ||
            lower.includes("task contract") ||
            lower.includes("acceptance criteria") ||
            lower.includes("milestone") ||
            m.text.includes("任务契约") ||
            m.text.includes("验收标准") ||
            m.text.includes("里程碑") ||
            m.text.includes("删除权限")
          );
        };
        const splitIdx = Math.max(0, target.messages.length - keepLast);
        const older = target.messages.slice(0, splitIdx);
        const recent = target.messages.slice(splitIdx);
        const anchors = older.filter(isPmAnchor);
        const folded = older.filter((m) => !isPmAnchor(m));

        const nextMessages: ChatMessage[] = [...anchors];
        if (folded.length > 0) {
          const highlights = folded
            .slice(-10)
            .map((m) => {
              const snippet = m.text.trim().slice(0, 72);
              return `- [${m.author}] ${snippet}${m.text.trim().length > 72 ? "…" : ""}`;
            })
            .join("\n");
          const maxSeq = older[older.length - 1]?.sequence ?? 0;
          nextMessages.push({
            id: uid("msg-compact"),
            author: "Context Compactor",
            authorKind: "system",
            text: `[Compacted PM Context Summary] 已折叠 ${folded.length} 条历史消息，保留 ${anchors.length} 条项目锚点与最近 ${recent.length} 条原文：\n${highlights}`,
            at: nowIso(),
            sequence: maxSeq,
            state: "read",
          });
        }
        nextMessages.push(...recent);

        const afterTokens = nextMessages.reduce((s, m) => s + est(m.text), 0);
        set((s) => ({
          topics: s.topics.map((t) => (t.id === topicId ? { ...t, messages: nextMessages } : t)),
        }));
        return {
          beforeCount: target.messages.length,
          afterCount: nextMessages.length,
          foldedCount: folded.length,
          savedTokens: Math.max(0, beforeTokens - afterTokens),
        };
      },

      addTodo: (topicId, title, owner, checkpointNote) => {
        const trimmed = title.trim();
        if (!trimmed) return "";
        const id = uid("todo");
        const item: TaskTodoItem = {
          id,
          topicId,
          title: trimmed,
          status: "pending",
          owner,
          checkpointNote,
          updatedAt: nowIso(),
        };
        set((s) => ({
          todosByTopic: {
            ...s.todosByTopic,
            [topicId]: [...(s.todosByTopic[topicId] ?? []), item],
          },
        }));
        return id;
      },

      toggleTodoStatus: (topicId, todoId) =>
        set((s) => ({
          todosByTopic: {
            ...s.todosByTopic,
            [topicId]: (s.todosByTopic[topicId] ?? []).map((item) => {
              if (item.id !== todoId) return item;
              const next: TaskTodoItem["status"] =
                item.status === "pending"
                  ? "in_progress"
                  : item.status === "in_progress"
                    ? "done"
                    : "pending";
              return { ...item, status: next, updatedAt: nowIso() };
            }),
          },
        })),

      removeTodo: (topicId, todoId) =>
        set((s) => ({
          todosByTopic: {
            ...s.todosByTopic,
            [topicId]: (s.todosByTopic[topicId] ?? []).filter((item) => item.id !== todoId),
          },
        })),

      reopenOrReconnectTopic: (topicId, reason = "network_reconnect") => {
        const state = get();
        const topic = state.topics.find((t) => t.id === topicId);
        if (!topic) return { reconnectCount: 0, pendingTodos: 0 };
        const pending = (state.todosByTopic[topicId] ?? []).filter((t) => t.status !== "done");
        const nextCount = (topic.reconnectCount ?? 0) + 1;
        const maxSeq = topic.messages.reduce((m, x) => Math.max(m, x.sequence), 0);
        const todoBlock =
          pending.length > 0
            ? pending.map((t) => `- [${t.status}] ${t.title}`).join("\n")
            : "- （暂无未完成 Todo，已恢复最近上下文）";
        const checkpointMsg: ChatMessage = {
          id: uid("msg-reconnect"),
          author: "Session Reconnect",
          authorKind: "system",
          text: `<active_todos>\n[Session Reconnected / Reopened #${nextCount} · reason=${reason}]\n未完成 Todo (${pending.length}):\n${todoBlock}\n</active_todos>`,
          at: nowIso(),
          sequence: maxSeq + 1,
          state: "read",
        };
        set((s) => ({
          activeTopicId: topicId,
          topics: s.topics.map((t) =>
            t.id === topicId
              ? {
                  ...t,
                  reconnectCount: nextCount,
                  lastReconnectedAt: nowIso(),
                  messages: [...t.messages, checkpointMsg],
                }
              : t,
          ),
        }));
        return { reconnectCount: nextCount, pendingTodos: pending.length };
      },

      publishSharedFact: (topicId, author, summary, tags = []) => {
        const trimmed = summary.trim();
        if (!trimmed) return "";
        const topic = get().topics.find((t) => t.id === topicId);
        const id = uid("fact");
        const fact: SharedSessionFact = {
          id,
          fromTopicId: topicId,
          fromTopicTitle: topic?.title ?? topicId,
          author,
          summary: trimmed,
          tags,
          createdAt: nowIso(),
        };
        set((s) => ({ sharedFacts: [fact, ...s.sharedFacts].slice(0, 100) }));
        return id;
      },

      querySharedFacts: (keyword = "", excludeTopicId) => {
        const q = keyword.trim().toLowerCase();
        return get().sharedFacts.filter((f) => {
          if (excludeTopicId && f.fromTopicId === excludeTopicId) return false;
          if (!q) return true;
          return (
            f.summary.toLowerCase().includes(q) ||
            f.fromTopicTitle.toLowerCase().includes(q) ||
            f.tags.some((tag) => tag.toLowerCase().includes(q))
          );
        });
      },

      sendCrossSessionMessage: (fromTopicId, toTopicId, fromAgent, kind, text) => {
        const trimmed = text.trim();
        if (!trimmed) return "";
        const id = uid("xmsg");
        const entry: CrossSessionExchangeMessage = {
          id,
          fromTopicId,
          toTopicId,
          fromAgent,
          kind,
          text: trimmed,
          createdAt: nowIso(),
        };
        set((s) => ({
          crossSessionMessages: [entry, ...s.crossSessionMessages].slice(0, 200),
          topics: s.topics.map((t) => {
            if (t.id !== toTopicId) return t;
            const maxSeq = t.messages.reduce((m, x) => Math.max(m, x.sequence), 0);
            return {
              ...t,
              messages: [
                ...t.messages,
                {
                  id: uid("msg-xrecv"),
                  author: `${fromAgent} (跨会话)`,
                  authorKind: "agent",
                  text: `<cross_session_facts>\n[${kind} from ${fromTopicId}] ${trimmed}\n</cross_session_facts>`,
                  at: nowIso(),
                  sequence: maxSeq + 1,
                  state: "delivered",
                },
              ],
            };
          }),
        }));
        return id;
      },

      pullSharedFactIntoTopic: (targetTopicId, factId) => {
        const fact = get().sharedFacts.find((f) => f.id === factId);
        if (!fact) return false;
        set((s) => ({
          topics: s.topics.map((t) => {
            if (t.id !== targetTopicId) return t;
            const maxSeq = t.messages.reduce((m, x) => Math.max(m, x.sequence), 0);
            return {
              ...t,
              messages: [
                ...t.messages,
                {
                  id: uid("msg-xfact"),
                  author: "Cross-Session Context",
                  authorKind: "system",
                  text: `<cross_session_facts>\n[来源: ${fact.fromTopicTitle} · ${fact.author}] ${fact.summary}\n</cross_session_facts>`,
                  at: nowIso(),
                  sequence: maxSeq + 1,
                  state: "read",
                },
              ],
            };
          }),
        }));
        return true;
      },

    }),
    {
      name: "star-chat-store:v1",
      version: 1,
      storage: createTenantScopedStorage(),
      partialize: (s) => ({
        topics: s.topics,
        globalSessions: s.globalSessions,
        activeTopicId: s.activeTopicId,
        chatScope: s.chatScope,
        globalAuthTargetId: s.globalAuthTargetId,
        agentSettings: s.agentSettings,
        todosByTopic: s.todosByTopic,
        sharedFacts: s.sharedFacts,
        crossSessionMessages: s.crossSessionMessages,
      }),
    },
  ),
);

registerTenantScopedStore({
  resetToInitial: () => {
    useChatStore.setState({
      topics: [],
      globalSessions: [],
      activeTopicId: null,
      todosByTopic: {},
      sharedFacts: [],
      crossSessionMessages: [],
    });
  },
  rehydrate: () => useChatStore.persist.rehydrate(),
});
