// SPDX-License-Identifier: MIT OR Apache-2.0
"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  Bot,
  FileSpreadsheet,
  FileText,
  KanbanSquare,
  Presentation,
  Sparkles,
  Users,
} from "lucide-react";
import toast from "react-hot-toast";
import { useOfficeStore, type OfficeDocKind } from "@/lib/office/officeEngine";
import { useNemaStore } from "@/lib/nema/nemaStore";
import { useStore } from "@/lib/store";
import { useNavStore } from "@/lib/nav/navStore";
import { useLocalRuntimeAgentStore } from "@/lib/runtime/localRuntimeAgentStore";
import { executeLocalA2aOfficeSkill } from "@/lib/a2a/a2aProtocol";
import { syncProjectToCanvas } from "@/lib/canvas/syncProjectCanvas";
import { getSession } from "@/lib/auth";
import { recordHarnessTelemetryEvent } from "@/lib/agent/harnessRuntimeGuard";

interface SwarmMemberOption {
  id: string;
  label: string;
  role: string;
  skillId: "office_writer" | "office_calc" | "office_deck" | "a2a_handoff_to_pm";
}

const DEFAULT_SWARM_MEMBERS: readonly SwarmMemberOption[] = [
  { id: "writer-agent", label: "Writer Agent", role: "结构化起草", skillId: "office_writer" },
  { id: "calc-agent", label: "Calc Agent", role: "表格与公式建模", skillId: "office_calc" },
  { id: "deck-agent", label: "Deck Agent", role: "演示提炼", skillId: "office_deck" },
  { id: "reviewer-agent", label: "QA Reviewer", role: "审校与交付确认", skillId: "a2a_handoff_to_pm" },
];

function docKindIcon(kind: OfficeDocKind) {
  if (kind === "calc") return <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-400" />;
  if (kind === "deck") return <Presentation className="h-3.5 w-3.5 text-amber-400" />;
  return <FileText className="h-3.5 w-3.5 text-cyan-400" />;
}

function officeFilePathForDoc(kind: OfficeDocKind, id: string, title: string): string {
  const slug =
    title
      .toLowerCase()
      .replace(/[^a-z0-9\u4e00-\u9fa5_-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 32) || id;
  const ext = kind === "calc" ? "csv" : kind === "deck" ? "deck.json" : "md";
  return `office/${slug}.${ext}`;
}

export interface SwarmOfficeCoEditPanelProps {
  /** Compact layout for embedding inside /kanban 按文件开卡 tab */
  compact?: boolean;
}

export function SwarmOfficeCoEditPanel({ compact = false }: SwarmOfficeCoEditPanelProps) {
  const documents = useOfficeStore((s) => s.documents);
  const createDocument = useOfficeStore((s) => s.createDocument);
  const updateDocument = useOfficeStore((s) => s.updateDocument);
  const setActiveDocId = useOfficeStore((s) => s.setActiveDocId);

  const nemaTasks = useNemaStore((s) => s.nemaTasks);
  const registerSharedFile = useNemaStore((s) => s.registerSharedFile);
  const openNemaAsStarTask = useNemaStore((s) => s.openNemaAsStarTask);

  const projects = useStore((s) => s.projects);
  const selectedProjectId = useNavStore((s) => s.selectedProjectId);
  const customBots = useLocalRuntimeAgentStore((s) => s.customBots);

  const [selectedDocId, setSelectedDocId] = useState<string>(() => documents[0]?.id ?? "");
  const [selectedSwarmIds, setSelectedSwarmIds] = useState<string[]>([
    "writer-agent",
    "calc-agent",
    "reviewer-agent",
  ]);
  const [coEditPrompt, setCoEditPrompt] = useState("协作完善文档结构、指标与验收清单");
  const [running, setRunning] = useState(false);

  const swarmRoster = useMemo<SwarmMemberOption[]>(() => {
    const botItems: SwarmMemberOption[] = customBots
      .filter((b) => b.status === "active")
      .map((b) => ({
        id: b.id,
        label: b.name,
        role: b.role || "自定义蜂群 Bot",
        skillId: "office_writer",
      }));
    return [...DEFAULT_SWARM_MEMBERS, ...botItems];
  }, [customBots]);

  const activeDoc = useMemo(
    () => documents.find((d) => d.id === selectedDocId) ?? documents[0] ?? null,
    [documents, selectedDocId],
  );

  const activeFilePath = activeDoc
    ? officeFilePathForDoc(activeDoc.kind, activeDoc.id, activeDoc.title)
    : null;

  const matchedNemaEntry = useMemo(
    () =>
      activeFilePath ? nemaTasks.find((t) => t.filePath === activeFilePath) ?? null : null,
    [activeFilePath, nemaTasks],
  );

  const toggleSwarmMember = (id: string) => {
    setSelectedSwarmIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const ensureOfficeNemaSidecar = async (docId: string) => {
    const doc = useOfficeStore.getState().documents.find((d) => d.id === docId);
    if (!doc) return null;
    const editors =
      selectedSwarmIds.length >= 2
        ? selectedSwarmIds
        : ["writer-agent", "reviewer-agent"];
    const filePath = officeFilePathForDoc(doc.kind, doc.id, doc.title);
    let entry = null;
    try {
      entry = await registerSharedFile({
        filePath,
        title: `[Office · ${doc.kind.toUpperCase()}] ${doc.title}`,
        editors,
        purpose: "蜂群协同编辑 Office 文件并同步 STAR 任务",
        method: "Swarm Co-Edit + A2A Office",
      });
    } catch {
      // Rust NEMA WASM interpreter may be unavailable in pure web mode; fall back gracefully
      entry = null;
    }
    return { doc, entry, editors, filePath };
  };

  const handleSwarmCoEdit = async () => {
    if (!activeDoc || running) return;
    if (selectedSwarmIds.length < 2) {
      toast.error("蜂群协同编辑至少需要选择 2 个 Agent 成员");
      return;
    }
    setRunning(true);
    const sessionToken = getSession()?.token ?? null;
    let leaseAcquired = false;
    try {
      if (sessionToken) {
        try {
          const leaseRes = await fetch("/api/concurrency/leases", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${sessionToken}`,
            },
            body: JSON.stringify({
              action: "acquire",
              resourceType: "office_doc",
              resourceId: activeDoc.id,
              ttlMs: 30_000,
            }),
          });
          if (leaseRes.status === 409) {
            const conflict = (await leaseRes.json().catch(() => null)) as {
              message?: string;
              holderActorId?: string;
            } | null;
            recordHarnessTelemetryEvent(
              "lock_conflict",
              "office-swarm",
              `文档「${activeDoc.title}」协同被拒（持锁人：${conflict?.holderActorId ?? "其他成员"}）`,
            );
            toast.error(
              conflict?.message ||
                `文档正由 ${conflict?.holderActorId ?? "其他成员"} 独占编辑，请稍后重试`,
            );
            return;
          }
          if (leaseRes.ok) {
            leaseAcquired = true;
          }
        } catch {
          // Best-effort lease check when offline
        }
      }
      const reg = await ensureOfficeNemaSidecar(activeDoc.id);
      const freshDoc =
        useOfficeStore.getState().documents.find((d) => d.id === activeDoc.id) ?? activeDoc;
      const prompt = coEditPrompt.trim() || freshDoc.title;
      const contributions: string[] = [];
      let nextCells = { ...freshDoc.cells };
      let nextSlides = [...freshDoc.slides];
      const existingSlideTitles = new Set(nextSlides.map((s) => s.title));

      for (const memberId of selectedSwarmIds) {
        const member = swarmRoster.find((m) => m.id === memberId);
        // Match the document's kind so every selected swarm member contributes meaningfully
        const skillId =
          activeDoc.kind === "calc"
            ? "office_calc"
            : activeDoc.kind === "deck"
              ? "office_deck"
              : "office_writer";
        const artifacts = executeLocalA2aOfficeSkill({
          fromAgentId: "swarm-coordinator",
          toAgentId: member?.label ?? memberId,
          skillId,
          prompt,
        });
        const firstData = artifacts[0]?.parts[0]?.data as
          | { content?: string; cells?: Record<string, string>; slides?: Array<{ title: string; bullets: string[]; notes?: string }> }
          | undefined;

        if (activeDoc.kind === "writer" && firstData?.content) {
          contributions.push(
            `\n\n---\n### [Swarm · ${member?.label ?? memberId}] 协同补充\n${firstData.content}`,
          );
        } else if (activeDoc.kind === "calc" && firstData?.cells) {
          nextCells = { ...nextCells, ...firstData.cells };
        } else if (activeDoc.kind === "deck" && firstData?.slides) {
          const extraSlides = firstData.slides
            .filter((s) => !existingSlideTitles.has(s.title))
            .map((s, idx) => {
              existingSlideTitles.add(s.title);
              return {
                id: `swarm-${Date.now().toString(36)}-${memberId}-${idx}`,
                title: s.title,
                bullets: s.bullets,
                notes: s.notes ?? "",
              };
            });
          if (extraSlides.length > 0) {
            nextSlides = [...nextSlides, ...extraSlides];
          }
        }
      }

      if (freshDoc.kind === "writer" && contributions.length > 0) {
        updateDocument(freshDoc.id, {
          content: `${freshDoc.content}${contributions.join("")}`,
        });
      } else if (freshDoc.kind === "calc") {
        updateDocument(freshDoc.id, { cells: nextCells });
      } else if (freshDoc.kind === "deck") {
        updateDocument(freshDoc.id, { slides: nextSlides });
      }
      setActiveDocId(freshDoc.id);
      const targetProjectId = freshDoc.projectId || selectedProjectId || projects[0]?.id;
      if (targetProjectId) {
        syncProjectToCanvas(targetProjectId);
      }
      recordHarnessTelemetryEvent(
        "guarded_run",
        "office-swarm",
        `蜂群 (${selectedSwarmIds.length} 个 Agent) 完成「${activeDoc.title}」受锁协同编辑`,
      );
      toast.success(
        reg?.entry
          ? `蜂群 (${selectedSwarmIds.length} 个 Agent) 已共同编辑「${activeDoc.title}」并生成 .nema 侧车`
          : `蜂群 (${selectedSwarmIds.length} 个 Agent) 已共同编辑「${activeDoc.title}」`,
      );
    } finally {
      if (leaseAcquired && sessionToken) {
        void fetch("/api/concurrency/leases", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${sessionToken}`,
          },
          body: JSON.stringify({
            action: "release",
            resourceType: "office_doc",
            resourceId: activeDoc.id,
          }),
        }).catch(() => {});
      }
      setRunning(false);
    }
  };

  const handleOpenOfficeTaskCard = async () => {
    if (!activeDoc) return;
    const reg = await ensureOfficeNemaSidecar(activeDoc.id);
    if (!reg) return;
    const targetProject =
      projects.find((p) => p.id === (reg.doc.projectId ?? selectedProjectId)) ?? projects[0];
    const targetProjectId = targetProject?.id;
    let workItemId: string | null = null;
    if (reg.entry) {
      workItemId = await openNemaAsStarTask(reg.entry.id, {
        projectId: targetProjectId,
      });
    } else if (targetProject) {
      workItemId = useStore.getState().addWorkItem({
        tenant_id: targetProject.tenant_id,
        project_id: targetProject.id,
        title: `[Office · ${reg.doc.kind.toUpperCase()}] ${reg.doc.title}`,
        description: `共享文件路径：${reg.filePath}\n共同编辑蜂群：${reg.editors.join(", ")}`,
        kind: "task",
        status: "todo",
        priority: "p2",
        reporter_id:
          getSession()?.payload.user_id ??
          useStore.getState().identities[0]?.id ??
          "local-actor",
        labels: ["office", "swarm", reg.doc.kind],
        localOnly: true,
      });
    }
    if (workItemId) {
      updateDocument(reg.doc.id, {
        linkedWorkItemId: workItemId,
        projectId: targetProjectId,
      });
      if (targetProjectId) syncProjectToCanvas(targetProjectId);
      recordHarnessTelemetryEvent(
        "guarded_run",
        "office-swarm",
        `蜂群 (${selectedSwarmIds.length} 个 Agent) 完成「${activeDoc.title}」受锁协同编辑`,
      );
      toast.success(`已为 Office 共享文件「${reg.doc.title}」开设任务卡`);
    }
  };

  const handleCreateQuickOfficeDoc = (kind: OfficeDocKind) => {
    const label = kind === "calc" ? "蜂群协同表格" : kind === "deck" ? "蜂群协同演示" : "蜂群协同文档";
    const created = createDocument(
      kind,
      `${label} · ${new Date().toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })}`,
      selectedProjectId || projects[0]?.id,
    );
    setSelectedDocId(created.id);
  };

  return (
    <div
      data-testid="swarm-office-coedit-panel"
      className="rounded-xl border border-cyan-500/35 bg-bg-card p-4 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-cyan-400" />
          <h3 className="text-sm font-bold text-ink">
            蜂群共同编辑 Office 文件（Writer · Calc · Deck）
          </h3>
          {matchedNemaEntry && (
            <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
              .nema 已生成 · {matchedNemaEntry.editors.length} 位协同者
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => handleCreateQuickOfficeDoc("writer")}
            className="rounded border border-line bg-bg-soft px-2 py-1 text-[11px] text-ink hover:border-cyan-500/50"
          >
            + Writer
          </button>
          <button
            type="button"
            onClick={() => handleCreateQuickOfficeDoc("calc")}
            className="rounded border border-line bg-bg-soft px-2 py-1 text-[11px] text-ink hover:border-emerald-500/50"
          >
            + Calc
          </button>
          <button
            type="button"
            onClick={() => handleCreateQuickOfficeDoc("deck")}
            className="rounded border border-line bg-bg-soft px-2 py-1 text-[11px] text-ink hover:border-amber-500/50"
          >
            + Deck
          </button>
          <Link
            href="/office"
            className="rounded border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-1 text-[11px] font-medium text-cyan-200 hover:bg-cyan-500/25"
          >
            打开 A2A Office
          </Link>
        </div>
      </div>

      {/* Document selector + Swarm roster */}
      <div className={`grid gap-3 ${compact ? "grid-cols-1 md:grid-cols-2" : "grid-cols-1 lg:grid-cols-2"}`}>
        <div className="space-y-1.5">
          <label className="block text-[11px] font-medium text-ink-dim">
            选择共享 Office 文件（自动生成 .nema 侧车并支持按文件开卡）
          </label>
          <div className="max-h-36 overflow-y-auto space-y-1 rounded-lg border border-line bg-bg p-1.5">
            {documents.map((doc) => {
              const selected = activeDoc?.id === doc.id;
              return (
                <button
                  key={doc.id}
                  type="button"
                  data-testid={`swarm-office-doc-${doc.id}`}
                  onClick={() => setSelectedDocId(doc.id)}
                  className={`flex w-full items-center justify-between gap-2 rounded px-2 py-1.5 text-left text-xs transition ${
                    selected
                      ? "bg-cyan-500/20 text-cyan-100 border border-cyan-500/40"
                      : "text-ink-dim hover:bg-bg-soft"
                  }`}
                >
                  <span className="flex items-center gap-1.5 truncate">
                    {docKindIcon(doc.kind)}
                    <span className="truncate">{doc.title}</span>
                  </span>
                  <span className="shrink-0 font-mono text-[10px] text-ink-mute">
                    {doc.kind.toUpperCase()}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="block text-[11px] font-medium text-ink-dim">
            选择参与并行共编的蜂群成员（≥ 2 个 Agent）
          </label>
          <div className="flex flex-wrap gap-1.5">
            {swarmRoster.map((member) => {
              const checked = selectedSwarmIds.includes(member.id);
              return (
                <button
                  key={member.id}
                  type="button"
                  data-testid={`swarm-member-${member.id}`}
                  onClick={() => toggleSwarmMember(member.id)}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] transition ${
                    checked
                      ? "border-cyan-500/60 bg-cyan-500/20 text-cyan-100"
                      : "border-line bg-bg text-ink-dim hover:border-line"
                  }`}
                >
                  <Bot className="h-3 w-3" />
                  <span>{member.label}</span>
                  <span className="text-[10px] opacity-70">· {member.role}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <input
              type="text"
              value={coEditPrompt}
              onChange={(e) => setCoEditPrompt(e.target.value)}
              placeholder="输入蜂群并行共编目标…"
              className="min-w-0 flex-1 rounded-lg border border-line bg-bg px-2.5 py-1.5 text-xs text-ink focus:border-cyan-500 focus:outline-none"
            />
            <button
              type="button"
              disabled={!activeDoc || running}
              data-testid="swarm-office-coedit-btn"
              onClick={() => void handleSwarmCoEdit()}
              className="inline-flex items-center gap-1 rounded-lg bg-cyan-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-cyan-500 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {running ? "蜂群共编中…" : "蜂群协同编辑"}
            </button>
            <button
              type="button"
              disabled={!activeDoc}
              data-testid="swarm-office-create-task-btn"
              onClick={() => void handleOpenOfficeTaskCard()}
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50"
            >
              <KanbanSquare className="h-3.5 w-3.5" />
              按此 Office 文件开卡
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
