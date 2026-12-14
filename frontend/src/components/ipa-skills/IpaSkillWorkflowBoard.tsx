/*
@cypher schema=1 source_sha256=626a3e657e8108e5a1bc83ae414992c2e7d543ccad6a01decb8af1629f7a67e6
MERGE (self:File {path:"frontend/src/components/ipa-skills/IpaSkillWorkflowBoard.tsx"})
MERGE (board:Function {name:"IpaSkillWorkflowBoard", language:"typescript", visibility:"public"})
MERGE (slot:Function {name:"IpaSkillSlot", language:"typescript", visibility:"private"})
MERGE (column:Function {name:"IpaPhaseColumnView", language:"typescript", visibility:"private"})
MERGE (self)-[:DEFINES]->(board)
MERGE (self)-[:DEFINES]->(slot)
MERGE (self)-[:DEFINES]->(column)
@endcypher
*/
"use client";

// =====================================================================
// IpaSkillWorkflowBoard — IPA 技能工作流拆分视图 (per 2026-11-11 用户发令)
// 每个技能 = 一个可用任务卡: 专属栏位 → 可创建/打开任务卡, 关联该技能的
// 任务卡出现在技能的子任务列表 (与 kanban 共用同一套 WorkItem 内容模型)。
// =====================================================================

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  FileText,
  FolderGit2,
  FolderOpen,
  GitBranch,
  Play,
  Plus,
  ShieldAlert,
  Users,
} from "lucide-react";
import { useStore } from "@/lib/store";
import { useNavStore } from "@/lib/nav/navStore";
import { useGitBindings } from "@/lib/group/gitBindingStore";
import { useChatStore } from "@/lib/chat/chatStore";
import { useTranslation } from "@/lib/i18n";
import {
  IPA_SKILL_CATALOG,
  IPA_PHASE_COLUMNS,
  type IpaSkillEntry,
} from "@/lib/ipa-skills/catalog";
import {
  buildWaterfallWorkItemDescription,
  collectAvailableAiProfiles,
  getWaterfallModeLabel,
  getWaterfallPhaseLabel,
  loadSavedCustomAis,
  resolveWaterfallDirectoryStatus,
  type WaterfallAiProfile,
  type WaterfallDirectoryStatus,
} from "@/lib/ipa-skills/waterfallPrompts";
import {
  WaterfallTaskCreateModal,
  type WaterfallTaskCreateSubmitPayload,
} from "./WaterfallTaskCreateModal";
import type { ApiKey, CliProfile } from "@/mocks/schemas/cli";

export interface IpaSkillWorkflowBoardProps {
  projectId: string;
  tenantId: string;
  reporterId?: string;
  selectedWorktreeId?: string;
  selectedBranch?: string;
  selectedDirectoryPath?: string;
  projectName?: string;
  onCreateUnifiedTask?: (input: {
    title: string;
    description: string;
    skill: IpaSkillEntry;
    aiProfile: WaterfallAiProfile | null;
    processWithAi: boolean;
    directoryStatus: WaterfallDirectoryStatus;
  }) => Promise<string | null>;
  onOpenTaskCard: (workItemId: string) => void;
}

function PhaseColumn({
  phase,
  ja,
  zh,
  skills,
  selectedId,
  onSelect,
  onRequestCreateTask,
  onOpenTaskCard,
}: {
  phase: string;
  ja: string;
  zh: string;
  skills: IpaSkillEntry[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onRequestCreateTask: (skill: IpaSkillEntry) => void;
} & Pick<IpaSkillWorkflowBoardProps, "onOpenTaskCard">) {
  const { t, tx, language } = useTranslation();
  const phaseLabel = getWaterfallPhaseLabel(phase, language, { zh, ja });
  const secondaryPhaseLabel = language === "ja" ? phase : ja;

  return (
    <div
      data-testid={`ipa-phase-column-${phase}`}
      className="w-64 shrink-0 rounded-lg border border-line bg-[var(--cel-surface-card,var(--color-surface-2))] flex flex-col max-h-[64vh]"
    >
      <div className="px-3 py-2 border-b border-line shrink-0">
        <div className="flex items-center gap-1.5">
          <span className="font-mono text-xs font-bold text-accent">{phase}</span>
          <span className="text-[11px] text-ink font-semibold truncate">{phaseLabel}</span>
        </div>
        <div className="text-[9px] font-mono text-ink-mute truncate">
          {secondaryPhaseLabel} · {tx(t.ipaSkills.skillsCount, { count: skills.length })}
        </div>
      </div>
      <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
        {skills.map((skill) => (
          <IpaSkillSlot
            key={skill.id}
            skill={skill}
            selected={selectedId === skill.id}
            onSelect={onSelect}
            onRequestCreateTask={onRequestCreateTask}
            onOpenTaskCard={onOpenTaskCard}
          />
        ))}
      </div>
    </div>
  );
}

function IpaSkillSlot({
  skill,
  selected,
  onSelect,
  onRequestCreateTask,
  onOpenTaskCard,
}: {
  skill: IpaSkillEntry;
  selected: boolean;
  onSelect: (id: string | null) => void;
  onRequestCreateTask: (skill: IpaSkillEntry) => void;
} & Pick<IpaSkillWorkflowBoardProps, "onOpenTaskCard">) {
  const { t, tx, language } = useTranslation();
  const workItems = useStore((s) => s.workItems);
  // 该流程步骤的子任务 = 关联了此步骤的 WorkItem (与看板同一套内容模型)
  const linkedTasks = workItems.filter((w) => w.ipa_skill_ids?.includes(skill.id));

  return (
    <div
      data-testid={`ipa-skill-slot-${skill.id}`}
      className={`rounded border transition-colors ${
        selected ? "border-accent/80 bg-accent/10" : "border-line/60 bg-bg-soft/30"
      }`}
    >
      <button
        type="button"
        data-testid={`ipa-skill-slot-toggle-${skill.id}`}
        onClick={() => onSelect(selected ? null : skill.id)}
        title={skill.purpose}
        className="w-full text-left px-2 pt-1.5 pb-1"
      >
        <div className="flex items-center gap-1.5">
          <span className="font-mono text-[9px] text-accent shrink-0">{skill.id}</span>
          {skill.hasHumanGate && (
            <span title={t.ipaSkills.humanGate} className="text-[9px] text-warn shrink-0">
              <ShieldAlert size={10} className="inline" />
            </span>
          )}
          <span className="text-[10px] text-ink truncate flex-1">{skill.titleJa}</span>
          {linkedTasks.length > 0 && (
            <span
              data-testid={`ipa-skill-subtask-count-${skill.id}`}
              className="text-[9px] font-mono text-ok border border-ok/40 rounded px-1 shrink-0"
            >
              {tx(t.ipaSkills.subtaskCount, { count: linkedTasks.length })}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 mt-0.5 text-[8px] font-mono text-ink-mute">
          <span className="text-ok">{tx(t.ipaSkills.inputsCount, { count: skill.inputs.length })}</span>
          <span className="text-info">{tx(t.ipaSkills.outputsCount, { count: skill.outputs.length })}</span>
          <span className="truncate flex-1">{getWaterfallModeLabel(skill.mode, language)}</span>
        </div>
      </button>

      {selected && (
        <div className="px-2 pb-2 space-y-1.5">
          <div className="text-[9px] text-ink-dim leading-snug pt-1 border-t border-line/40">
            {skill.purpose || "—"}
          </div>
          <div className="text-[9px] font-mono text-ink-mute">
            {t.ipaSkills.inputs}: {skill.inputs.length > 0 ? skill.inputs.join(", ") : "—"}
          </div>
          <div className="text-[9px] font-mono text-ink-mute">
            {t.ipaSkills.outputs}: {skill.outputs.length > 0 ? skill.outputs.join(", ") : "—"}
          </div>
          <button
            type="button"
            data-testid={`ipa-skill-create-task-${skill.id}`}
            onClick={() => onRequestCreateTask(skill)}
            className="btn text-[10px] w-full py-1"
          >
            <Plus size={10} /> {t.ipaSkills.useAsTaskCard}
          </button>
          {linkedTasks.length > 0 && (
            <div className="space-y-1" data-testid={`ipa-skill-subtasks-${skill.id}`}>
              <div className="text-[9px] font-mono text-ink-mute">{t.ipaSkills.linkedSubtasks}:</div>
              {linkedTasks.map((w) => (
                <button
                  key={w.id}
                  data-testid={`ipa-skill-subtask-${skill.id}-${w.id}`}
                  onClick={() => onOpenTaskCard(w.id)}
                  className="w-full text-left text-[9px] font-mono px-2 py-1 rounded border border-line/50 bg-bg-soft/40 hover:border-accent/60 flex items-center gap-1.5"
                >
                  <Play size={8} className="text-accent shrink-0" />
                  <span className="text-ink truncate flex-1">{w.key}</span>
                  <span className="text-ink-dim truncate max-w-[55%]">{w.title}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function IpaSkillWorkflowBoard({
  projectId,
  tenantId,
  reporterId,
  selectedWorktreeId: selectedWorktreeIdProp,
  selectedBranch: selectedBranchProp,
  selectedDirectoryPath,
  projectName,
  onCreateUnifiedTask,
  onOpenTaskCard,
}: IpaSkillWorkflowBoardProps) {
  const { t, tx } = useTranslation();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creatingSkill, setCreatingSkill] = useState<IpaSkillEntry | null>(null);
  const [manualDirectoryPath, setManualDirectoryPath] = useState("");
  const [customAis, setCustomAis] = useState<WaterfallAiProfile[]>(() => loadSavedCustomAis());
  const [apiKeys, setApiKeys] = useState<ApiKey[]>([]);
  const [cliProfiles, setCliProfiles] = useState<CliProfile[]>([]);
  const [lastCreatedMessage, setLastCreatedMessage] = useState<string | null>(null);

  const workItems = useStore((s) => s.workItems);
  const worktrees = useStore((s) => s.worktrees);
  const agentSessions = useStore((s) => s.agentSessions);
  const agentSettings = useStore((s) => s.agentSettings);
  const addWorkItem = useStore((s) => s.addWorkItem);
  const createWorkItem = useStore((s) => s.createWorkItem);

  const navWorktreeId = useNavStore((s) => s.selectedWorktreeId);
  const navBranch = useNavStore((s) => s.selectedBranch);
  const gitBindings = useGitBindings();
  const [onlyCards, setOnlyCards] = useState(false);
  const [showCross, setShowCross] = useState(true);

  const effectiveWorktreeId = selectedWorktreeIdProp ?? navWorktreeId;
  const effectiveBranch = selectedBranchProp ?? navBranch;

  useEffect(() => {
    if (typeof fetch !== "function") return;
    const controller =
      typeof AbortController === "function" ? new AbortController() : null;
    async function loadUserAiCatalog() {
      try {
        const res = await fetch("/api/api-keys", {
          signal: controller?.signal,
        });
        if (res.ok) {
          const data = (await res.json()) as ApiKey[];
          if (Array.isArray(data)) setApiKeys(data);
        }
      } catch {
        // Ignore offline/unmocked fetch in isolated environments
      }
      try {
        const res = await fetch("/api/cli-profiles", {
          signal: controller?.signal,
        });
        if (res.ok) {
          const data = (await res.json()) as CliProfile[];
          if (Array.isArray(data)) setCliProfiles(data);
        }
      } catch {
        // Ignore offline/unmocked fetch in isolated environments
      }
    }
    void loadUserAiCatalog();
    return () => controller?.abort();
  }, []);

  const directoryStatus = useMemo(
    () =>
      resolveWaterfallDirectoryStatus({
        selectedWorktreeId: effectiveWorktreeId,
        selectedBranch: effectiveBranch,
        worktrees,
        gitBindings,
        selectedDirectoryPath,
        explicitDirectoryPath: manualDirectoryPath,
      }),
    [
      effectiveWorktreeId,
      effectiveBranch,
      worktrees,
      gitBindings,
      selectedDirectoryPath,
      manualDirectoryPath,
    ],
  );

  const availableAis = useMemo(
    () =>
      collectAvailableAiProfiles({
        agentSessions,
        agentSettings,
        apiKeys,
        cliProfiles,
        customAis,
      }),
    [agentSessions, agentSettings, apiKeys, cliProfiles, customAis],
  );

  const byPhase = useMemo(() => {
    const map = new Map<string, IpaSkillEntry[]>();
    for (const skill of IPA_SKILL_CATALOG) {
      const list = map.get(skill.phase) ?? [];
      list.push(skill);
      map.set(skill.phase, list);
    }
    return map;
  }, []);

  const humanGated = IPA_SKILL_CATALOG.filter((s) => s.hasHumanGate).length;
  const linkedWorkItems = workItems.filter((w) => (w.ipa_skill_ids?.length ?? 0) > 0);
  const linkedSkillIds = useMemo(() => {
    const ids = new Set<string>();
    for (const item of linkedWorkItems) {
      for (const id of item.ipa_skill_ids ?? []) ids.add(id);
    }
    return ids;
  }, [linkedWorkItems]);
  const visibleColumns = useMemo(
    () => (showCross ? IPA_PHASE_COLUMNS : IPA_PHASE_COLUMNS.filter((col) => !col.phase.startsWith("PX-"))),
    [showCross],
  );

  const handleModalSubmit = async (payload: WaterfallTaskCreateSubmitPayload) => {
    const executionModeLabel = payload.processWithAi
      ? t.kanban.waterfallAiPreparedStatus
      : t.kanban.waterfallAiSavedOnlyStatus;
    const description = buildWaterfallWorkItemDescription({
      prompt: payload.prompt,
      skill: payload.skill,
      aiProfile: payload.aiProfile,
      processWithAi: payload.processWithAi,
      directoryStatus: payload.directoryStatus,
      executionModeLabel,
    });

    let createdId: string | null = null;
    if (onCreateUnifiedTask) {
      createdId = await onCreateUnifiedTask({
        title: payload.title,
        description,
        skill: payload.skill,
        aiProfile: payload.aiProfile,
        processWithAi: payload.processWithAi,
        directoryStatus: payload.directoryStatus,
      });
    } else {
      const input = {
        tenant_id: tenantId,
        project_id: projectId,
        title: payload.title,
        description,
        kind: "task" as const,
        status: "todo" as const,
        priority: "p2" as const,
        reporter_id: reporterId ?? "usr-001",
        assignee_id: payload.aiProfile?.assigneeAgentId,
        worktree_id: payload.directoryStatus.worktreeId || undefined,
        branch_name: payload.directoryStatus.branchName || undefined,
        labels: [
          "ipa-skill",
          "waterfall",
          payload.skill.phase,
          ...(payload.aiProfile
            ? [`ai:${payload.aiProfile.provider}/${payload.aiProfile.model}`]
            : []),
        ],
        ipa_skill_ids: [payload.skill.id],
      };
      createdId =
        payload.processWithAi && payload.aiProfile?.assigneeAgentId
          ? await createWorkItem(input)
          : addWorkItem(input);
    }

    if (createdId && payload.processWithAi && payload.aiProfile) {
      const chatStore = useChatStore.getState();
      const topicId = chatStore.openTopicForTask(createdId, payload.title);
      chatStore.reply(topicId, "Ulysses", "human", payload.prompt);
      chatStore.reply(
        topicId,
        "system",
        "system",
        `${t.kanban.waterfallAiPreparedStatus} · AI: ${payload.aiProfile.label} (${payload.aiProfile.provider}/${payload.aiProfile.model}) · Dir: ${payload.directoryStatus.directoryPath}`,
      );
    }

    setCreatingSkill(null);
    setLastCreatedMessage(
      `${tx(t.ipaSkills.lastCreatedBanner, { title: payload.title })} (${executionModeLabel})`,
    );
    if (createdId) {
      onOpenTaskCard(createdId);
    }
  };

  return (
    <div data-testid="ipa-skill-workflow-board" className="space-y-3">
      {/* Header summary strip */}
      <div className="flex items-center gap-2 flex-wrap text-[10px] font-mono text-ink-mute">
        <span
          data-testid="waterfall-board-title"
          className="px-2.5 py-0.5 rounded border border-accent/40 bg-accent/15 text-accent font-semibold"
        >
          {t.ipaSkills.boardTitle}
        </span>
        <span className="px-2 py-0.5 rounded border border-line bg-bg-soft/40">
          {tx(t.ipaSkills.totalSkills, { count: IPA_SKILL_CATALOG.length })}
        </span>
        <span className="px-2 py-0.5 rounded border border-line bg-bg-soft/40">
          {tx(t.ipaSkills.phaseColumns, { count: IPA_PHASE_COLUMNS.length })}
        </span>
        <span className="px-2 py-0.5 rounded border border-warn/40 bg-warn/10 text-warn">
          {tx(t.ipaSkills.humanGated, { count: humanGated })}
        </span>
        <span className="px-2 py-0.5 rounded border border-accent/40 bg-accent/10 text-accent">
          {tx(t.ipaSkills.linkedTaskCards, { count: linkedWorkItems.length })}
        </span>
        <span className="flex items-center gap-1">
          <FileText size={10} /> {t.ipaSkills.everySkillIsTaskCard}
        </span>
        <div className="ml-auto flex items-center gap-1.5">
          <button
            type="button"
            data-testid="ipa-filter-only-cards"
            aria-pressed={onlyCards}
            onClick={() => setOnlyCards((v) => !v)}
            className={`px-2 py-0.5 rounded border transition-colors ${
              onlyCards
                ? "border-accent bg-accent/15 text-accent font-semibold"
                : "border-line bg-bg-soft/40 text-ink-dim hover:text-ink"
            }`}
          >
            只看已建卡
          </button>
          <button
            type="button"
            data-testid="ipa-filter-show-cross"
            aria-pressed={showCross}
            onClick={() => setShowCross((v) => !v)}
            className={`px-2 py-0.5 rounded border transition-colors ${
              showCross
                ? "border-accent bg-accent/15 text-accent font-semibold"
                : "border-line bg-bg-soft/40 text-ink-dim hover:text-ink"
            }`}
          >
            显示横断工程
          </button>
        </div>
      </div>

      {/* Directory warning or active indicator */}
      {directoryStatus.hasDirectory ? (
        <div
          data-testid="waterfall-directory-ready"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-ok/35 bg-ok/10 px-3 py-2 text-xs text-ink"
        >
          <div className="flex items-center gap-2 font-mono">
            <FolderGit2 size={14} className="text-ok shrink-0" />
            <span>
              {tx(t.ipaSkills.directoryActiveBadge, { path: directoryStatus.directoryPath })}
            </span>
            {directoryStatus.branchName && (
              <span className="rounded bg-bg-card px-1.5 py-0.5 text-[10px] text-ink-dim">
                {directoryStatus.branchName}
              </span>
            )}
          </div>
          <Link
            href="/worktree"
            className="text-[11px] font-medium text-accent hover:underline"
          >
            {t.ipaSkills.directorySetAction}
          </Link>
        </div>
      ) : (
        <div
          data-testid="waterfall-directory-warning"
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warn/45 bg-warn/10 px-3 py-2.5 text-xs"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle size={15} className="text-warn shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold text-warn">
                {t.ipaSkills.directoryMissingTitle}
              </div>
              <div className="text-[11px] text-ink-dim mt-0.5">
                {directoryStatus.kind === "worktree_without_path"
                  ? tx(t.ipaSkills.directoryWorktreeNoPathDesc, {
                      worktree: directoryStatus.worktreeName || directoryStatus.worktreeId,
                    })
                  : t.ipaSkills.directoryMissingDesc}
              </div>
            </div>
          </div>
          <Link
            href="/worktree"
            data-testid="waterfall-set-directory-link"
            className="inline-flex items-center gap-1.5 rounded-md border border-warn/50 bg-bg-card px-3 py-1.5 text-[11px] font-medium text-warn hover:bg-warn/15 shrink-0"
          >
            <FolderOpen size={13} />
            {t.ipaSkills.directorySetAction}
          </Link>
        </div>
      )}

      {lastCreatedMessage && (
        <div
          data-testid="waterfall-created-banner"
          className="rounded-lg border border-accent/40 bg-accent/10 px-3 py-2 text-xs text-ink"
        >
          {lastCreatedMessage}
        </div>
      )}

      <div className="flex gap-3 overflow-x-auto pb-3" data-testid="ipa-phase-board">
        {visibleColumns.map((col) => {
          const phaseSkills = byPhase.get(col.phase) ?? [];
          const filteredSkills = onlyCards
            ? phaseSkills.filter((skill) => linkedSkillIds.has(skill.id))
            : phaseSkills;
          return (
            <PhaseColumn
              key={col.phase}
              phase={col.phase}
              ja={col.ja}
              zh={col.zh}
              skills={filteredSkills}
              selectedId={selectedId}
              onSelect={setSelectedId}
              onRequestCreateTask={setCreatingSkill}
              onOpenTaskCard={onOpenTaskCard}
            />
          );
        })}
      </div>

      <div className="text-[10px] font-mono text-ink-mute flex items-center gap-2">
        <GitBranch size={10} />
        {t.ipaSkills.hierarchyNote}
        <Users size={10} className="ml-2" />
        {t.ipaSkills.contractSource}
      </div>

      {creatingSkill && (
        <WaterfallTaskCreateModal
          skill={creatingSkill}
          directoryStatus={directoryStatus}
          availableAis={availableAis}
          projectName={projectName}
          onDirectoryOverride={setManualDirectoryPath}
          onCustomAiAdded={(profile) =>
            setCustomAis((prev) => [profile, ...prev.filter((p) => p.id !== profile.id)])
          }
          onClose={() => setCreatingSkill(null)}
          onSubmit={handleModalSubmit}
        />
      )}
    </div>
  );
}