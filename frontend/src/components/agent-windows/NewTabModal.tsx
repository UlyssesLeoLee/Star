/*
@cypher schema=1 source_sha256=c47e2f2401549186b8250cb659212ec71c532514b5a72c20866f4c7b1823975b
MERGE (self:File {path:"frontend/src/components/agent-windows/NewTabModal.tsx"})
MERGE (component:Symbol {id:"frontend/src/components/agent-windows/NewTabModal.tsx::NewTabModal",kind:"component"})
MERGE (portalRoot:Variable {id:"frontend/src/components/agent-windows/NewTabModal.tsx::portalRoot",kind:"state"})
MERGE (appMain:DomBoundary {id:"data-testid=app-main",kind:"portal-host"})
MERGE (createPortal:ExternalService {name:"react-dom/createPortal"})
MERGE (useEffect:ExternalService {name:"react/useEffect"})
MERGE (self)-[:DEFINES]->(component)
MERGE (self)-[:DEFINES]->(portalRoot)
MERGE (component)-[:CALLS]->(createPortal)
MERGE (component)-[:CALLS]->(useEffect)
MERGE (component)-[:READS]->(appMain)
MERGE (component)-[:USES]->(portalRoot)
@endcypher
*/
"use client";

// Star Frontend — 新 Tab Modal (选 CLI profile + 命名)
// Per 2026-08-29 04:09 JST 上轮拍板: 新建 CLI session tab

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X, Terminal, Globe, Cpu, Sparkles, ChevronRight } from "lucide-react";

interface NewTabModalProps {
  onClose: () => void;
  onCreate: (data: { profileId: string; profileName: string; kind: "cli" | "api"; label: string }) => void;
}

const PROFILES: Array<{ id: string; name: string; kind: "cli" | "api"; desc: string; tag: string }> = [
  { id: "claude", name: "Claude Code", kind: "cli", desc: "Anthropic Claude 3.5 Sonnet", tag: "CLI" },
  { id: "codex", name: "OpenAI Codex", kind: "cli", desc: "GPT-4 / GPT-4 Turbo", tag: "CLI" },
  { id: "openclaw", name: "OpenClaw", kind: "api", desc: "OpenClaw API (gpt-4/o1)", tag: "API" },
  { id: "hermes", name: "Hermes", kind: "api", desc: "Hermes AI Agent API", tag: "API" },
  { id: "gemini", name: "Google Gemini", kind: "cli", desc: "Gemini Pro / Ultra", tag: "CLI" },
  { id: "aider", name: "Aider", kind: "cli", desc: "AI pair programming (GPT-4)", tag: "CLI" },
];

const KIND_ICON = {
  cli: Terminal,
  api: Globe,
} as const;

const KIND_COLOR = {
  cli: "text-[color:var(--color-primary)]",
  api: "text-[color:var(--color-warning)]",
} as const;

export function NewTabModal({ onClose, onCreate }: NewTabModalProps) {
  const [step, setStep] = useState<"select" | "name">("select");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [label, setLabel] = useState("");
  const [portalRoot, setPortalRoot] = useState<{ target: HTMLElement; inAppMain: boolean } | null>(null);
  useEffect(() => {
    const appMain = document.querySelector<HTMLElement>('[data-testid="app-main"]');
    setPortalRoot({ target: appMain ?? document.body, inAppMain: appMain !== null });
  }, []);


  const selected = PROFILES.find((p) => p.id === selectedId);

  if (!portalRoot) return null;

  return createPortal(
    <div
      data-testid="new-tab-modal-backdrop"
      className={portalRoot.inAppMain ? "absolute inset-0 z-50 flex items-center justify-center bg-black/40 p-3 sm:p-6" : "fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-3 sm:p-6"}
      onClick={onClose}
    >
      <div
        data-testid="new-tab-modal-dialog"
        className="flex max-h-full w-full max-w-2xl flex-col overflow-hidden border-2 border-[var(--cel-ink)] bg-[color:var(--color-surface)] shadow-[8px_8px_0px_0px_var(--cel-ink),0_25px_50px_-12px_rgba(0,0,0,0.4)]"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-tab-modal-title"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-[color:var(--color-border)]">
          <div className="flex items-center gap-2">
            <Sparkles size={14} className="text-[color:var(--color-primary)]" />
            <h2 id="new-tab-modal-title" className="text-sm font-semibold">{step === "select" ? "选择 CLI Agent" : "命名 Tab"}</h2>
          </div>
          <button onClick={onClose} className="opacity-60 hover:opacity-100" aria-label="close">
            <X size={14} />
          </button>
        </div>

        {/* Body */}
        {step === "select" && (
          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            {PROFILES.map((p) => {
              const Icon = KIND_ICON[p.kind];
              return (
                <button
                  key={p.id}
                  onClick={() => { setSelectedId(p.id); setLabel(`${p.name} @ ${new Date().toLocaleTimeString()}`); setStep("name"); }}
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded border border-[color:var(--color-border)] hover:border-[color:var(--color-primary)] hover:bg-[color:var(--color-surface-2)] text-left mb-2"
                >
                  <Icon size={16} className={KIND_COLOR[p.kind]} />
                  <div className="flex-1">
                    <div className="text-sm font-medium">{p.name}</div>
                    <div className="text-[10px] text-[color:var(--color-text-dim)]">{p.desc}</div>
                  </div>
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-[color:var(--color-surface-2)] text-[color:var(--color-text-dim)]">
                    {p.tag}
                  </span>
                  <ChevronRight size={12} className="opacity-40" />
                </button>
              );
            })}
          </div>
        )}

        {step === "name" && selected && (
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            <div className="flex items-center gap-2 mb-3 px-3 py-2 rounded bg-[color:var(--color-surface-2)]">
              {(() => { const I = KIND_ICON[selected.kind]; return <I size={14} className={KIND_COLOR[selected.kind]} />; })()}
              <div className="flex-1">
                <div className="text-sm font-medium">{selected.name}</div>
                <div className="text-[10px] text-[color:var(--color-text-dim)]">{selected.desc}</div>
              </div>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-[color:var(--color-surface)] text-[color:var(--color-text-dim)]">
                {selected.tag}
              </span>
            </div>
            <label className="block text-xs text-[color:var(--color-text-dim)] mb-1">Tab 名称</label>
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              autoFocus
              className="w-full text-sm border-2 border-[var(--cel-ink)] bg-[color:var(--color-surface)] cel-shadow px-3 py-2 focus:outline-none focus:border-[color:var(--color-primary)]"
            />
            <div className="flex items-center justify-between mt-4">
              <button
                onClick={() => setStep("select")}
                className="text-xs px-3 py-1.5 rounded border border-[color:var(--color-border)] hover:bg-[color:var(--color-surface-2)]"
              >
                返回
              </button>
              <button
                onClick={() => onCreate({ profileId: selected.id, profileName: selected.name, kind: selected.kind, label: label.trim() || selected.name })}
                disabled={!label.trim()}
                className="btn-primary"
              >
                创建 Tab
              </button>
            </div>
          </div>
        )}
      </div>
    </div>,
    portalRoot.target,
  );
}
