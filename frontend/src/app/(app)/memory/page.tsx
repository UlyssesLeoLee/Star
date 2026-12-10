"use client";

// 记忆专用模块 (FR-MU-001): 全局导航入口 /memory。
// 四个页签: 策略 / 手账 / 备忘 / 项目记忆 (复用既有"总记忆"面板)。
// 本地草稿, 未接入记忆所有者, 不参与任何 Run 注入。

import { useState } from "react";
import { useStore } from "@/lib/store";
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

  return (
    <section data-testid="memory-module" className="mx-auto w-full max-w-[1440px] space-y-4 p-4 md:p-6">
      <header>
        <p className="text-[10px] font-mono uppercase tracking-[0.22em] text-accent">Agent</p>
        <h1 className="mt-1 text-2xl font-semibold text-ink">记忆</h1>
        <p className="mt-1 max-w-3xl text-sm text-ink-dim">
          压缩上限、备忘日历与 IPA 流程手账。当前为本浏览器内的草稿，尚未接入记忆所有者，也不会注入任何 Agent 或 Run。
        </p>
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
