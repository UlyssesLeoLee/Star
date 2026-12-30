// SPDX-License-Identifier: MIT OR Apache-2.0
"use client";

import type { Project, WorkItem } from "@/types/ids";
import {
  MAINSTREAM_LOCAL_AGENTS,
  useLocalRuntimeAgentStore,
  type LocalAgentProtocol,
} from "./localRuntimeAgentStore";

export interface ResolvedRuntimeAgentTarget {
  /** Built-in agent id (e.g. "claude-code", "codex-cli", "gemini-cli") or custom agent id. */
  agentId: string;
  /** Display name shown in the chat header/pill. */
  displayName: string;
  /** Source kind inside STAR. */
  source: "bot" | "builtin" | "custom";
  /** Optional custom Bot id when routed via a user-created STAR Bot. */
  botId?: string;
  protocol: LocalAgentProtocol;
  commandOrUrl: string;
}

export interface LocalRuntimeChatResult {
  reply: string;
  agentId: string;
  binary: string;
  durationMs: number;
  exitCode: number;
  success: boolean;
}

export interface CreateProjectStarAction {
  type: "create_project";
  name: string;
  key?: string;
  visibility?: Project["visibility"];
}

export interface CreateTaskStarAction {
  type: "create_task";
  projectName?: string;
  projectKey?: string;
  title: string;
  description?: string;
  kind?: WorkItem["kind"];
  labels?: string[];
  ipaSkillIds?: string[];
}

export interface BindBranchStarAction {
  type: "bind_branch";
  taskKey?: string;
  taskTitle?: string;
  branchName?: string;
}

export interface MoveTaskStarAction {
  type: "move_task";
  taskKey?: string;
  taskTitle?: string;
  toStatus: WorkItem["status"];
}

export interface CreateOfficeDocStarAction {
  type: "create_office_doc";
  kind: "writer" | "calc" | "deck";
  title: string;
  content?: string;
}

export interface CreateGithubRepoStarAction {
  type: "create_github_repo";
  name: string;
  description?: string;
  visibility?: "private" | "public" | "internal";
  projectName?: string;
}

export type StarChatAction =
  | CreateProjectStarAction
  | CreateTaskStarAction
  | BindBranchStarAction
  | MoveTaskStarAction
  | CreateOfficeDocStarAction
  | CreateGithubRepoStarAction;

export const STAR_PROJECT_ACTION_SYSTEM_INSTRUCTION = [
  "你正在 STAR 项目管理操作系统中通过本地 Runtime 桥接与用户对话。",
  "当用户明确要求创建项目、IPA 文档类任务卡、绑定分支、流转任务状态、生成 Office 文档或创建 GitHub 仓库时，请在回复末尾附带严格 JSON 代码块：",
  "```star-action",
  '{"type":"create_project","name":"项目名称","key":"PRJ","visibility":"private"}',
  "```",
  "```star-action",
  '{"type":"create_task","projectKey":"PRJ","title":"要件定义书","description":"明确目标、范围与约束","kind":"task","labels":["ipa","doc"]}',
  "```",
  "```star-action",
  '{"type":"bind_branch","taskKey":"PRJ-1","branchName":"feat/prj-1"}',
  "```",
  "```star-action",
  '{"type":"move_task","taskKey":"PRJ-1","toStatus":"done"}',
  "```",
  "```star-action",
  '{"type":"create_office_doc","kind":"writer","title":"架构说明","content":"# 架构说明"}',
  "```",
  "```star-action",
  '{"type":"create_github_repo","name":"my-repo","description":"Repo description","visibility":"private","projectName":"项目名称"}',
  "```",
  "其中 visibility 仅允许 private / internal / public。不要重复创建已有项目或任务。",
].join("\n");

/**
 * Resolves the active local Runtime agent target using priority:
 * 1. First active customBot (user-created STAR Bot bound to a local CLI agent)
 * 2. defaultBridgedAgentId (if bridged)
 * 3. First bridged mainstream agent or custom agent
 */
export function resolveActiveLocalRuntimeAgent(): ResolvedRuntimeAgentTarget | null {
  const state = useLocalRuntimeAgentStore.getState();

  const activeBot = state.customBots.find((b) => b.status === "active");
  if (activeBot) {
    return {
      agentId: activeBot.agentId,
      displayName: activeBot.name,
      source: "bot",
      botId: activeBot.id,
      protocol: activeBot.protocol,
      commandOrUrl: activeBot.commandOrUrl,
    };
  }

  if (state.defaultBridgedAgentId) {
    const builtin = MAINSTREAM_LOCAL_AGENTS.find((a) => a.id === state.defaultBridgedAgentId);
    if (builtin && state.discovered[builtin.id]?.bridged) {
      return {
        agentId: builtin.id,
        displayName: builtin.name,
        source: "builtin",
        protocol: builtin.protocol,
        commandOrUrl: builtin.command,
      };
    }
    const custom = state.customAgents.find((a) => a.id === state.defaultBridgedAgentId && a.bridged);
    if (custom) {
      return {
        agentId: custom.id,
        displayName: custom.name,
        source: "custom",
        protocol: custom.protocol,
        commandOrUrl: custom.commandOrUrl,
      };
    }
  }

  const bridgedBuiltin = MAINSTREAM_LOCAL_AGENTS.find((a) => state.discovered[a.id]?.bridged);
  if (bridgedBuiltin) {
    return {
      agentId: bridgedBuiltin.id,
      displayName: bridgedBuiltin.name,
      source: "builtin",
      protocol: bridgedBuiltin.protocol,
      commandOrUrl: bridgedBuiltin.command,
    };
  }

  const bridgedCustom = state.customAgents.find((a) => a.bridged);
  if (bridgedCustom) {
    return {
      agentId: bridgedCustom.id,
      displayName: bridgedCustom.name,
      source: "custom",
      protocol: bridgedCustom.protocol,
      commandOrUrl: bridgedCustom.commandOrUrl,
    };
  }

  return null;
}

/**
 * Extracts validated `star-action` JSON blocks from an agent reply.
 */
export function parseStarActions(reply: string): StarChatAction[] {
  const actions: StarChatAction[] = [];
  const blockRegex = /```star-action\s*([\s\S]*?)```/gi;
  let match: RegExpExecArray | null;

  while ((match = blockRegex.exec(reply)) !== null) {
    const rawJson = match[1]?.trim();
    if (!rawJson) continue;
    try {
      const parsed = JSON.parse(rawJson) as Record<string, unknown>;
      if (parsed.type === "create_project" && typeof parsed.name === "string") {
        const name = parsed.name.trim().slice(0, 120);
        if (!name) continue;
        const rawKey = typeof parsed.key === "string" ? parsed.key.trim().toUpperCase() : undefined;
        const key = rawKey && /^[A-Z0-9_-]{2,12}$/.test(rawKey) ? rawKey : undefined;
        const vis = parsed.visibility;
        const visibility: Project["visibility"] | undefined =
          vis === "private" || vis === "internal" || vis === "public" ? vis : "private";
        actions.push({ type: "create_project", name, key, visibility });
      } else if (parsed.type === "create_task" && typeof parsed.title === "string") {
        const title = parsed.title.trim().slice(0, 160);
        if (!title) continue;
        const projectName =
          typeof parsed.projectName === "string" && parsed.projectName.trim()
            ? parsed.projectName.trim().slice(0, 120)
            : undefined;
        const rawProjectKey =
          typeof parsed.projectKey === "string" ? parsed.projectKey.trim().toUpperCase() : undefined;
        const projectKey =
          rawProjectKey && /^[A-Z0-9_-]{2,12}$/.test(rawProjectKey) ? rawProjectKey : undefined;
        const description =
          typeof parsed.description === "string" ? parsed.description.trim().slice(0, 1000) : undefined;
        const labels = Array.isArray(parsed.labels)
          ? parsed.labels
              .filter((l): l is string => typeof l === "string" && l.trim().length > 0)
              .map((l) => l.trim().slice(0, 32))
              .slice(0, 8)
          : undefined;
        const ipaSkillIds = Array.isArray(parsed.ipaSkillIds)
          ? parsed.ipaSkillIds
              .filter((id): id is string => typeof id === "string" && id.trim().length > 0)
              .map((id) => id.trim().slice(0, 64))
              .slice(0, 8)
          : undefined;
        const rawKind = parsed.kind;
        const kind: WorkItem["kind"] =
          rawKind === "epic" ||
          rawKind === "story" ||
          rawKind === "task" ||
          rawKind === "bug" ||
          rawKind === "spike"
            ? rawKind
            : "task";
        actions.push({
          type: "create_task",
          projectName,
          projectKey,
          title,
          description,
          kind,
          labels,
          ipaSkillIds,
        });
      } else if (parsed.type === "bind_branch") {
        const taskKey = typeof parsed.taskKey === "string" ? parsed.taskKey.trim() : undefined;
        const taskTitle = typeof parsed.taskTitle === "string" ? parsed.taskTitle.trim() : undefined;
        const branchName = typeof parsed.branchName === "string" ? parsed.branchName.trim().slice(0, 120) : undefined;
        if (taskKey || taskTitle) {
          actions.push({ type: "bind_branch", taskKey, taskTitle, branchName });
        }
      } else if (parsed.type === "move_task" && typeof parsed.toStatus === "string") {
        const st = parsed.toStatus.trim() as WorkItem["status"];
        if (["todo", "in_progress", "review", "blocked", "done", "wontfix"].includes(st)) {
          const taskKey = typeof parsed.taskKey === "string" ? parsed.taskKey.trim() : undefined;
          const taskTitle = typeof parsed.taskTitle === "string" ? parsed.taskTitle.trim() : undefined;
          if (taskKey || taskTitle) {
            actions.push({ type: "move_task", taskKey, taskTitle, toStatus: st });
          }
        }
      } else if (parsed.type === "create_office_doc" && typeof parsed.title === "string") {
        const kind =
          parsed.kind === "calc" || parsed.kind === "deck" ? parsed.kind : "writer";
        const title = parsed.title.trim().slice(0, 120);
        const content = typeof parsed.content === "string" ? parsed.content : undefined;
        if (title) {
          actions.push({ type: "create_office_doc", kind, title, content });
        }
      } else if (parsed.type === "create_github_repo" && typeof parsed.name === "string") {
        const name = parsed.name.trim().slice(0, 100);
        const description =
          typeof parsed.description === "string" ? parsed.description.trim().slice(0, 300) : undefined;
        const vis = parsed.visibility;
        const visibility = vis === "public" || vis === "internal" ? vis : "private";
        const projectName =
          typeof parsed.projectName === "string" ? parsed.projectName.trim().slice(0, 120) : undefined;
        if (name) {
          actions.push({ type: "create_github_repo", name, description, visibility, projectName });
        }
      }
    } catch {
      // Ignore malformed action blocks; never crash chat rendering.
    }
  }

  return actions;
}

/**
 * Builds the single prompt string sent to a headless local CLI agent,
 * keeping context bounded to the latest turns.
 */
export function buildRuntimeChatPrompt(
  messages: ReadonlyArray<{ role: "user" | "assistant" | "system"; content: string }>,
): string {
  const recent = messages.slice(-8).map((m) => {
    const label = m.role === "user" ? "User" : m.role === "assistant" ? "Assistant" : "System";
    return `[${label}]: ${m.content.trim()}`;
  });
  return `${STAR_PROJECT_ACTION_SYSTEM_INSTRUCTION}\n\n${recent.join("\n\n")}\n\n[Assistant]:`;
}

/**
 * Invokes the local STAR backend bridge `POST /api/v1/runtime/agents/chat`.
 */
export async function sendLocalRuntimeAgentChat(params: {
  agent: ResolvedRuntimeAgentTarget;
  messages: ReadonlyArray<{ role: "user" | "assistant" | "system"; content: string }>;
  endpointUrl?: string;
  cwd?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
}): Promise<LocalRuntimeChatResult> {
  const state = useLocalRuntimeAgentStore.getState();
  const baseUrl = (params.endpointUrl ?? state.config.endpointUrl ?? "http://127.0.0.1:8081")
    .trim()
    .replace(/\/+$/, "");

  const prompt = buildRuntimeChatPrompt(params.messages);
  const res = await fetch(`${baseUrl}/api/v1/runtime/agents/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      agent_id: params.agent.agentId,
      prompt,
      cwd: params.cwd || state.config.mountRoot || undefined,
      timeout_ms: params.timeoutMs ?? 90_000,
    }),
    signal: params.signal,
  });

  const payload = (await res.json().catch(() => null)) as
    | {
        reply?: string;
        agent_id?: string;
        binary?: string;
        duration_ms?: number;
        exit_code?: number;
        success?: boolean;
        error?: { message?: string; code?: string };
        message?: string;
      }
    | null;

  if (!res.ok) {
    const errMsg =
      payload?.error?.message ||
      payload?.message ||
      `本地 Runtime Agent 聊天失败 (HTTP ${res.status})`;
    throw new Error(errMsg);
  }

  return {
    reply: typeof payload?.reply === "string" ? payload.reply : "",
    agentId: payload?.agent_id ?? params.agent.agentId,
    binary: payload?.binary ?? params.agent.commandOrUrl,
    durationMs: typeof payload?.duration_ms === "number" ? payload.duration_ms : 0,
    exitCode: typeof payload?.exit_code === "number" ? payload.exit_code : 0,
    success: payload?.success !== false,
  };
}
