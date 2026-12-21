"use client";

// 记忆专用模块 (FR-MU-001): 全局导航入口 /memory。
// 四个页签: 策略 / 手账 / 备忘 / 项目记忆 (复用既有"总记忆"面板)。
// 本地草稿, 未接入记忆所有者, 不参与任何 Run 注入。

import { useEffect, useState } from "react";
import { useStore } from "@/lib/store";
import { getSession, subscribeToAuthSessionChanges } from "@/lib/auth";
import {
  CoreEdgeClientError,
  fetchMemoryEntries,
} from "@/lib/agent/coreEdgeClients";
import { useMemoryStore, useMemoryStoreHydrated } from "@/lib/memory/store";
import { MEMORY_TABS, type MemoryTabId } from "@/lib/memory/tabs";
import { MemorySettingsPanel } from "@/components/settings/MemorySettingsPanel";
import { MemoryPolicyPanel } from "@/components/memory/MemoryPolicyPanel";
import { MemoryJournalPanel } from "@/components/memory/MemoryJournalPanel";
import { MemoryNotebookPanel } from "@/components/memory/MemoryNotebookPanel";

export default function MemoryModulePage() {
  const hydrated = useMemoryStoreHydrated();
  const persistenceError = useMemoryStore((s) => s.persistenceError);
  const projects = useStore((s) => s.projects);
  const [tab, setTab] = useState<MemoryTabId>("policy");
  const [edgeSync, setEdgeSync] = useState<{
    status: "unauthenticated" | "loading" | "ready" | "error";
    total?: number;
    errorText?: string;
  }>({ status: "unauthenticated" });

  useEffect(() => {
    let cancelled = false;
    let controller: AbortController | null = null;

    const syncMemoryEdge = () => {
      controller?.abort();
      const session = getSession();
      if (!session?.token) {
        setEdgeSync({ status: "unauthenticated" });
        return;
      }

      setEdgeSync({ status: "loading" });
      controller = new AbortController();
      void fetchMemoryEntries({ scope: "user_global" }, { signal: controller.signal })
        .then((res) => {
          if (cancelled) return;
          setEdgeSync({ status: "ready", total: res.total });
        })
        .catch((err: unknown) => {
          if (cancelled || (err instanceof DOMException && err.name === "AbortError")) {
            return;
          }
          const detail =
            err instanceof CoreEdgeClientError
              ? `${err.code} (${err.status})`
              : "连接失败";
          setEdgeSync({ status: "error", errorText: detail });
        });
    };

    syncMemoryEdge();
    const unsubscribe = subscribeToAuthSessionChanges(syncMemoryEdge);

    return () => {
      cancelled = true;
      controller?.abort();
      unsubscribe();
    };
  }, []);

  return (
    <section data-testid="memory-module" className="mx-auto w-full max-w-[1440px] space-y-4 p-4 md:p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-mono uppercase tracking-[0.22em] text-accent">Agent</p>
          <h1 className="mt-1 text-2xl font-semibold text-ink">记忆</h1>
          <p className="mt-1 max-w-3xl text-sm text-ink-dim">
            压缩上限、备忘日历与 IPA 流程手账。当前为本浏览器内的草稿，尚未接入记忆所有者，也不会注入任何 Agent 或 Run。
          </p>
        </div>
        <div
          data-testid="memory-edge-status"
          className={`shrink-0 rounded-lg border px-3 py-1.5 text-xs ${
            edgeSync.status === "ready"
              ? "border-ok/30 bg-ok/10 text-ok"
              : edgeSync.status === "error"
                ? "border-warn/30 bg-warn/10 text-warn"
                : "border-line bg-bg-soft text-ink-dim"
          }`}
        >
          {edgeSync.status === "unauthenticated"
            ? "记忆条数同步: 未登录（仅本地草稿）"
            : edgeSync.status === "loading"
              ? "记忆条数同步: 同步中…"
              : edgeSync.status === "error"
                ? `记忆条数同步: 暂不可用 (${edgeSync.errorText ?? "错误"})`
                : `记忆条数同步: 已连接 · ${edgeSync.total ?? 0} 条云端记忆`}
        </div>
      </header>

      <div role="tablist" aria-label="记忆模块页签" data-testid="memory-tabs" className="flex gap-1 overflow-x-auto border-b border-line">
        {MEMORY_TABS.map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              data-testid={`memory-tab-${item.id}`}
              onClick={() => setTab(item.id)}
              className={`shrink-0 border-b-2 px-4 py-2.5 text-sm transition-colors ${
                active ? "border-accent text-accent" : "border-transparent text-ink-dim hover:border-line hover:text-ink"
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {persistenceError !== null && (
        <p data-testid="memory-persistence-error" className="rounded-lg border border-err/40 bg-err/10 px-3 py-2 text-[11px] text-err">
          {persistenceError}
        </p>
      )}

      {tab === "project" ? (
        <MemorySettingsPanel projects={projects} />
      ) : !hydrated ? (
        <p data-testid="memory-loading" className="text-xs text-ink-mute">
          正在加载本地草稿…
        </p>
      ) : tab === "policy" ? (
        <MemoryPolicyPanel />
      ) : tab === "journal" ? (
        <MemoryJournalPanel />
      ) : (
        <MemoryNotebookPanel />
      )}
    </section>
  );
}
