// SPDX-License-Identifier: MIT OR Apache-2.0
"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  createTenantScopedStorage,
  registerTenantScopedStore,
} from "@/lib/security/tenantScopedStorage";

export type LocalAgentProtocol = "stdio" | "http_openai" | "websocket" | "mcp";
export type LocalAgentStatus = "unknown" | "detected" | "connected" | "not_found" | "error";

export interface BuiltinLocalAgentSpec {
  id: string;
  name: string;
  vendor: string;
  command: string;
  protocol: LocalAgentProtocol;
  defaultEndpoint?: string;
  description: string;
}

export interface DiscoveredAgentState {
  status: LocalAgentStatus;
  version?: string;
  path?: string;
  latencyMs?: number;
  bridged: boolean;
  lastCheckedAt?: string;
  error?: string;
}

export interface CustomLocalAgent {
  id: string;
  name: string;
  protocol: LocalAgentProtocol;
  commandOrUrl: string;
  args: string;
  modelId: string;
  bridged: boolean;
  status: LocalAgentStatus;
  lastCheckedAt?: string;
  lastError?: string;
  createdAt: string;
}

export interface RuntimeLogEntry {
  id: string;
  at: string;
  level: "info" | "warn" | "error";
  source: string;
  message: string;
}

export interface StarCustomBot {
  id: string;
  name: string;
  role: string;
  agentId: string;
  agentName: string;
  protocol: LocalAgentProtocol;
  commandOrUrl: string;
  status: "active" | "paused";
  createdAt: string;
}

export interface LocalRuntimeConfig {
  endpointUrl: string;
  installRoot: string;
  mountRoot: string;
  heartbeatIntervalSec: number;
  autoLaunchOnLogin: boolean;
  autoBridgeDetected: boolean;
}

/**
 * Canonical catalog of mainstream local AI coding agents (Orca & Multica style)
 * that can be auto-detected on the user's machine and bridged to STAR as AI workers.
 */
export const MAINSTREAM_LOCAL_AGENTS: readonly BuiltinLocalAgentSpec[] = [
  {
    id: "claude-code",
    name: "Claude Code",
    vendor: "Anthropic",
    command: "claude",
    protocol: "stdio",
    description: "Anthropic 官方终端编码 Agent，支持 MCP 与工作区工具调用",
  },
  {
    id: "codex-cli",
    name: "Codex CLI",
    vendor: "OpenAI",
    command: "codex",
    protocol: "stdio",
    description: "OpenAI 终端编码 Agent，支持沙箱命令执行与补丁审查",
  },
  {
    id: "gemini-cli",
    name: "Gemini CLI",
    vendor: "Google",
    command: "gemini",
    protocol: "stdio",
    description: "Google Gemini 命令行 Agent，支持超长上下文与工具调用",
  },
  {
    id: "qwen-code",
    name: "Qwen Code",
    vendor: "Alibaba",
    command: "qwen",
    protocol: "stdio",
    description: "通义千问代码 CLI，可联动阿里百炼 / Token Plan",
  },
  {
    id: "cursor-agent",
    name: "Cursor Agent",
    vendor: "Cursor",
    command: "cursor-agent",
    protocol: "stdio",
    description: "Cursor 后台/CLI Agent，桥接 IDE 会话至 STAR 任务卡",
  },
  {
    id: "windsurf",
    name: "Windsurf / Cascade",
    vendor: "Codeium",
    command: "windsurf",
    protocol: "mcp",
    description: "Windsurf MCP 桥接模式",
  },
  {
    id: "cline",
    name: "Cline / Roo Code",
    vendor: "Cline",
    command: "cline",
    protocol: "mcp",
    description: "VS Code 开源自主编码扩展，经 MCP 桥接任务上下文",
  },
  {
    id: "aider",
    name: "Aider",
    vendor: "Open Source",
    command: "aider",
    protocol: "stdio",
    description: "轻量 Git 原生结对编程 CLI",
  },
  {
    id: "opencode",
    name: "OpenCode",
    vendor: "SST",
    command: "opencode",
    protocol: "http_openai",
    defaultEndpoint: "http://127.0.0.1:4096",
    description: "开源终端 Agent，支持本地 HTTP Server 模式",
  },
  {
    id: "copilot-cli",
    name: "GitHub Copilot CLI",
    vendor: "GitHub",
    command: "gh copilot",
    protocol: "stdio",
    description: "GitHub Copilot 命令行助手",
  },
  {
    id: "workbuddy",
    name: "WorkBuddy Desktop",
    vendor: "WorkBuddy",
    command: "workbuddy",
    protocol: "http_openai",
    defaultEndpoint: "http://127.0.0.1:18080/v1",
    description: "WorkBuddy 桌面端本地服务，登录后自动探测并同步全部可用模型",
  },
] as const;

export const LOCAL_AGENT_PROTOCOL_LABELS: Record<LocalAgentProtocol, string> = {
  stdio: "stdio CLI",
  http_openai: "HTTP (OpenAI 兼容)",
  websocket: "WebSocket",
  mcp: "MCP Server",
};

interface LocalRuntimeAgentStoreState {
  config: LocalRuntimeConfig;
  defaultBridgedAgentId: string | null;
  discovered: Record<string, DiscoveredAgentState>;
  customAgents: CustomLocalAgent[];
  customBots: StarCustomBot[];
  logs: RuntimeLogEntry[];

  updateConfig: (patch: Partial<LocalRuntimeConfig>) => void;
  setDefaultBridgedAgent: (id: string | null) => void;
  setDiscoveredState: (id: string, patch: Partial<DiscoveredAgentState>) => void;
  toggleBuiltinBridge: (id: string) => void;
  addCustomAgent: (input: {
    name: string;
    protocol: LocalAgentProtocol;
    commandOrUrl: string;
    args?: string;
    modelId?: string;
    bridged?: boolean;
  }) => CustomLocalAgent;
  updateCustomAgent: (id: string, patch: Partial<CustomLocalAgent>) => void;
  removeCustomAgent: (id: string) => void;
  addCustomBot: (input: {
    name: string;
    role: string;
    agentId: string;
    agentName: string;
    protocol: LocalAgentProtocol;
    commandOrUrl: string;
  }) => StarCustomBot;
  toggleCustomBotStatus: (id: string) => void;
  removeCustomBot: (id: string) => void;
  appendLog: (level: RuntimeLogEntry["level"], source: string, message: string) => void;
  clearLogs: () => void;
}

const DEFAULT_CONFIG: LocalRuntimeConfig = {
  endpointUrl: "http://127.0.0.1:8081",
  installRoot: "F:\\StarBackend",
  mountRoot: "",
  heartbeatIntervalSec: 15,
  autoLaunchOnLogin: true,
  autoBridgeDetected: false,
};

export const useLocalRuntimeAgentStore = create<LocalRuntimeAgentStoreState>()(
  persist(
    (set, get) => ({
      config: DEFAULT_CONFIG,
      defaultBridgedAgentId: null,
      discovered: {},
      customAgents: [],
      customBots: [],
      logs: [],

      updateConfig: (patch) => {
        set((s) => ({ config: { ...s.config, ...patch } }));
        get().appendLog("info", "runtime", "已更新本地 Runtime 配置");
      },

      setDefaultBridgedAgent: (id) => {
        set({ defaultBridgedAgentId: id });
        if (id) {
          get().appendLog("info", "bridge", `已将默认桥接 Agent 设为 ${id}`);
        }
      },

      setDiscoveredState: (id, patch) => {
        set((s) => {
          const prev = s.discovered[id] ?? { status: "unknown" as const, bridged: false };
          return {
            discovered: {
              ...s.discovered,
              [id]: { ...prev, ...patch },
            },
          };
        });
      },

      toggleBuiltinBridge: (id) => {
        const prev = get().discovered[id] ?? { status: "unknown" as const, bridged: false };
        const nextBridged = !prev.bridged;
        set((s) => ({
          discovered: {
            ...s.discovered,
            [id]: { ...prev, bridged: nextBridged },
          },
          defaultBridgedAgentId:
            !nextBridged && s.defaultBridgedAgentId === id ? null : s.defaultBridgedAgentId,
        }));
        get().appendLog(
          "info",
          "bridge",
          `${nextBridged ? "已启用" : "已停用"} ${id} 桥接到 STAR`,
        );
      },

      addCustomAgent: (input) => {
        const created: CustomLocalAgent = {
          id: `local-agent-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          name: input.name.trim(),
          protocol: input.protocol,
          commandOrUrl: input.commandOrUrl.trim(),
          args: (input.args ?? "").trim(),
          modelId: (input.modelId ?? "").trim(),
          bridged: input.bridged ?? true,
          status: "unknown",
          createdAt: new Date().toISOString(),
        };
        set((s) => ({ customAgents: [...s.customAgents, created] }));
        get().appendLog("info", "custom-agent", `已添加自定义 Agent: ${created.name}`);
        return created;
      },

      updateCustomAgent: (id, patch) => {
        set((s) => ({
          customAgents: s.customAgents.map((a) => (a.id === id ? { ...a, ...patch } : a)),
          defaultBridgedAgentId:
            patch.bridged === false && s.defaultBridgedAgentId === id
              ? null
              : s.defaultBridgedAgentId,
        }));
      },

      removeCustomAgent: (id) => {
        const target = get().customAgents.find((a) => a.id === id);
        set((s) => ({
          customAgents: s.customAgents.filter((a) => a.id !== id),
          defaultBridgedAgentId: s.defaultBridgedAgentId === id ? null : s.defaultBridgedAgentId,
        }));
        if (target) {
          get().appendLog("info", "custom-agent", `已删除自定义 Agent: ${target.name}`);
        }
      },

      addCustomBot: (input) => {
        const created: StarCustomBot = {
          id: `bot-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          name: input.name.trim(),
          role: input.role.trim() || "通用开发 Bot",
          agentId: input.agentId,
          agentName: input.agentName,
          protocol: input.protocol,
          commandOrUrl: input.commandOrUrl,
          status: "active",
          createdAt: new Date().toISOString().slice(0, 10),
        };
        set((s) => ({ customBots: [...s.customBots, created] }));
        get().appendLog("info", "bot", `已创建自定义 Bot「${created.name}」← ${created.agentName}`);
        return created;
      },

      toggleCustomBotStatus: (id) => {
        set((s) => ({
          customBots: s.customBots.map((b) =>
            b.id === id ? { ...b, status: b.status === "active" ? "paused" : "active" } : b,
          ),
        }));
      },

      removeCustomBot: (id) => {
        const target = get().customBots.find((b) => b.id === id);
        set((s) => ({ customBots: s.customBots.filter((b) => b.id !== id) }));
        if (target) {
          get().appendLog("info", "bot", `已删除自定义 Bot「${target.name}」`);
        }
      },

      appendLog: (level, source, message) => {
        const entry: RuntimeLogEntry = {
          id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          at: new Date().toLocaleTimeString(),
          level,
          source,
          message,
        };
        set((s) => ({ logs: [entry, ...s.logs].slice(0, 100) }));
      },

      clearLogs: () => set({ logs: [] }),
    }),
    {
      name: "star-local-runtime-agents-v1",
      storage: createTenantScopedStorage(),
      partialize: (s) => ({
        config: s.config,
        defaultBridgedAgentId: s.defaultBridgedAgentId,
        discovered: s.discovered,
        customAgents: s.customAgents,
        customBots: s.customBots,
      }),
    },
  ),
);

registerTenantScopedStore({
  resetToInitial: () => {
    useLocalRuntimeAgentStore.setState({
      config: DEFAULT_CONFIG,
      defaultBridgedAgentId: null,
      discovered: {},
      customAgents: [],
      customBots: [],
      logs: [],
    });
  },
  rehydrate: () => useLocalRuntimeAgentStore.persist.rehydrate(),
});
