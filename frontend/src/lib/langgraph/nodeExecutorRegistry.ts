// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Dependency-Inverted Node Executor Plugin Registry for STAR LangGraph.
 *
 * Allows independent business domains (Git, RAG, Office, Delivery, ComputerUse,
 * External MCP tools) to register isolated node executors without coupling the
 * core graph scheduler to concrete domain stores.
 */

import type { LangGraphNode, LangGraphState } from "./langGraphModel";

export interface NodeExecutorContext {
  node: LangGraphNode;
  state: LangGraphState;
  tenantId: string;
  actorId: string;
  projectId?: string;
  worktreeId?: string;
  branchName?: string;
  workItemId?: string;
}

export interface NodeExecutorOutput {
  statePatch?: LangGraphState;
  status?: "completed" | "failed" | "interrupted";
  note?: string;
  routerMatched?: boolean;
}

export type LangGraphNodeExecutorFn = (
  ctx: NodeExecutorContext,
) => Promise<NodeExecutorOutput> | NodeExecutorOutput;

const executorRegistry = new Map<string, LangGraphNodeExecutorFn>();

export function registerLangGraphNodeExecutor(
  adapterKey: string,
  executor: LangGraphNodeExecutorFn,
): () => void {
  const key = adapterKey.trim();
  if (!key) throw new Error("EMPTY_ADAPTER_KEY");
  executorRegistry.set(key, executor);
  return () => {
    if (executorRegistry.get(key) === executor) {
      executorRegistry.delete(key);
    }
  };
}

export function getLangGraphNodeExecutor(
  adapterKey: string | undefined,
): LangGraphNodeExecutorFn | undefined {
  if (!adapterKey) return undefined;
  return executorRegistry.get(adapterKey.trim());
}

export function listRegisteredNodeExecutors(): string[] {
  return Array.from(executorRegistry.keys()).sort();
}

/** Test-only helper */
export function _clearNodeExecutorRegistryForTests(): void {
  executorRegistry.clear();
}
