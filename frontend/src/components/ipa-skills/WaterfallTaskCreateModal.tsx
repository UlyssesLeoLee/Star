/*
@cypher schema=1 source_sha256=f487ade5fe8c9dfcd442121d9327a9ca10effdab9f4b4fea9527f2c067b5f0de
MERGE (self:File {path:"frontend/src/components/ipa-skills/WaterfallTaskCreateModal.tsx"})
MERGE (reactDom:ExternalService {name:"react-dom"})
MERGE (modal:Function {name:"WaterfallTaskCreateModal", language:"typescript", visibility:"public"})
MERGE (self)-[:IMPORTS]->(reactDom)
MERGE (self)-[:DEFINES]->(modal)
@endcypher
*/
"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import {
  AlertTriangle,
  Bot,
  FolderGit2,
  FolderOpen,
  Play,
  RotateCcw,
  Sparkles,
  X,
} from "lucide-react";
import { useTranslation } from "@/lib/i18n";
import type { IpaSkillEntry } from "@/lib/ipa-skills/catalog";
import {
  WATERFALL_AI_PROVIDER_MODELS,
  buildWaterfallTaskPrompt,
  getWaterfallPhaseLabel,
  persistCustomAi,
  type WaterfallAiProfile,
  type WaterfallCustomAiDraft,
  type WaterfallDirectoryStatus,
} from "@/lib/ipa-skills/waterfallPrompts";

export interface WaterfallTaskCreateSubmitPayload {
  skill: IpaSkillEntry;
  title: string;
  prompt: string;
  aiProfile: WaterfallAiProfile | null;
  processWithAi: boolean;
  directoryStatus: WaterfallDirectoryStatus;
}

export interface WaterfallTaskCreateModalProps {
  skill: IpaSkillEntry;
  directoryStatus: WaterfallDirectoryStatus;
  availableAis: WaterfallAiProfile[];
  projectName?: string;
  onDirectoryOverride: (dirPath: string) => void;
  onCustomAiAdded: (profile: WaterfallAiProfile) => void;
  onClose: () => void;
  onSubmit: (payload: WaterfallTaskCreateSubmitPayload) => Promise<void> | void;
}

type AiSelectionMode = "saved" | "custom" | "none";

export function WaterfallTaskCreateModal({
  skill,
  directoryStatus,
  availableAis,
  projectName,
  onDirectoryOverride,
  onCustomAiAdded,
  onClose,
  onSubmit,
}: WaterfallTaskCreateModalProps) {
  const { t, tx, language } = useTranslation();

  const [portalRoot, setPortalRoot] = useState<{
    target: HTMLElement;
    inAppMain: boolean;
  } | null>(null);
  useEffect(() => {
    const appMain = document.querySelector<HTMLElement>('[data-testid="app-main"]');
    setPortalRoot({ target: appMain ?? document.body, inAppMain: appMain !== null });
  }, []);

  const [title, setTitle] = useState(skill.titleJa);
  const [aiModeTouched, setAiModeTouched] = useState(false);
  const [aiMode, setAiMode] = useState<AiSelectionMode>(
    availableAis.length > 0 ? "saved" : "custom",
  );
  const [selectedAiId, setSelectedAiId] = useState<string>(
    availableAis[0]?.id ?? "",
  );
  useEffect(() => {
    if (availableAis.length > 0 && !selectedAiId) {
      setSelectedAiId(availableAis[0].id);
      if (!aiModeTouched) {
        setAiMode("saved");
      }
    }
  }, [availableAis, selectedAiId, aiModeTouched]);
  const [customAi, setCustomAi] = useState<WaterfallCustomAiDraft>({
    label: "",
    provider: "openai",
    model: WATERFALL_AI_PROVIDER_MODELS.openai[0],
    baseUrl: "",
    envVarName: "",
  });
  const [processWithAi, setProcessWithAi] = useState<boolean>(
    directoryStatus.hasDirectory,
  );
  const [manualDirInput, setManualDirInput] = useState<string>(
    directoryStatus.directoryPath,
  );
  const [promptDirty, setPromptDirty] = useState(false);

  const activeAiPreview = useMemo((): WaterfallAiProfile | null => {
    if (aiMode === "none") return null;
    if (aiMode === "saved") {
      return availableAis.find((a) => a.id === selectedAiId) ?? availableAis[0] ?? null;
    }
    const model = customAi.model.trim() || "default";
    const provider = customAi.provider.trim() || "custom";
    const label = customAi.label.trim() || `${provider}/${model}`;
    return {
      id: "custom-draft",
      label,
      source: "custom",
      provider,
      model,
      baseUrl: customAi.baseUrl.trim() || undefined,
      envVarName: customAi.envVarName.trim() || undefined,
      enabled: true,
    };
  }, [aiMode, availableAis, customAi, selectedAiId]);

  const generatedStandardPrompt = useMemo(
    () =>
      buildWaterfallTaskPrompt(skill, language, {
        directoryPath: directoryStatus.directoryPath,
        branchName: directoryStatus.branchName,
        projectName,
        aiSummary: activeAiPreview
          ? `${activeAiPreview.label} (${activeAiPreview.provider}/${activeAiPreview.model})`
          : undefined,
      }),
    [
      skill,
      language,
      directoryStatus.directoryPath,
      directoryStatus.branchName,
      projectName,
      activeAiPreview,
    ],
  );

  const [prompt, setPrompt] = useState(generatedStandardPrompt);

  useEffect(() => {
    if (!promptDirty) {
      setPrompt(generatedStandardPrompt);
    }
  }, [generatedStandardPrompt, promptDirty]);

  const phaseLabel = getWaterfallPhaseLabel(skill.phase, language, {
    zh: skill.phaseZh,
    ja: skill.phaseJa,
  });

  const aiDispatchBlocked =
    aiMode !== "none" && processWithAi && !directoryStatus.hasDirectory;
  const isCustomValid =
    aiMode !== "custom" ||
    (customAi.provider.trim().length > 0 && customAi.model.trim().length > 0);
  const canSubmit =
    title.trim().length > 0 &&
    prompt.trim().length > 0 &&
    !aiDispatchBlocked &&
    isCustomValid;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;

    let finalAiProfile: WaterfallAiProfile | null = activeAiPreview;
    if (aiMode === "custom") {
      const savedCustom = persistCustomAi(customAi);
      onCustomAiAdded(savedCustom);
      finalAiProfile = savedCustom;
    }

    await onSubmit({
      skill,
      title: title.trim(),
      prompt: prompt.trim(),
      aiProfile: finalAiProfile,
      processWithAi: aiMode !== "none" && processWithAi,
      directoryStatus,
    });
  };

  const providerModels =
    WATERFALL_AI_PROVIDER_MODELS[customAi.provider] ??
    WATERFALL_AI_PROVIDER_MODELS.custom;

  if (!portalRoot) return null;

  return createPortal(
    <div
      data-testid="waterfall-create-task-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="waterfall-create-modal-title"
      className={`${portalRoot.inAppMain ? "absolute" : "fixed"} inset-0 z-50 flex min-h-0 items-center justify-center overflow-hidden bg-black/60 p-1 backdrop-blur-xs sm:p-2`}
    >
      <div className="flex h-full min-h-0 w-full max-w-none flex-col overflow-hidden rounded-xl border border-line bg-bg-card shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-mono text-accent">
              <Sparkles size={13} />
              <span>{skill.id}</span>
              <span className="text-ink-mute">·</span>
              <span>
                {tx(t.ipaSkills.createDialogSubtitle, {
                  phase: `${skill.phase} ${phaseLabel}`,
                  title: skill.titleJa,
                })}
              </span>
            </div>
            <h2
              id="waterfall-create-modal-title"
              className="mt-1 text-base font-bold text-ink"
            >
              {t.ipaSkills.createDialogTitle}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.ipaSkills.closeBtn}
            className="rounded-lg border border-line p-1.5 text-ink-mute hover:bg-bg-soft hover:text-ink"
          >
            <X size={14} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col space-y-4 overflow-y-auto px-3 py-3 sm:px-5 sm:py-4">
          {/* Directory status & missing directory warning */}
          {directoryStatus.hasDirectory ? (
            <div
              data-testid="waterfall-modal-directory-ready"
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-ok/40 bg-ok/10 px-3 py-2 text-xs text-ink"
            >
              <div className="flex items-center gap-2 font-mono">
                <FolderGit2 size={14} className="text-ok shrink-0" />
                <span>
                  {tx(t.ipaSkills.directoryActiveBadge, {
                    path: directoryStatus.directoryPath,
                  })}
                </span>
                {directoryStatus.branchName && (
                  <span className="rounded bg-bg-elevated px-1.5 py-0.5 text-[10px] text-ink-dim">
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
              data-testid="waterfall-modal-directory-warning"
              role="alert"
              className="space-y-2.5 rounded-lg border border-warn/50 bg-warn/10 p-3 text-xs"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2">
                  <AlertTriangle size={15} className="text-warn shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold text-warn">
                      {t.ipaSkills.directoryMissingTitle}
                    </div>
                    <p className="mt-0.5 text-[11px] text-ink-dim leading-relaxed">
                      {directoryStatus.kind === "worktree_without_path"
                        ? tx(t.ipaSkills.directoryWorktreeNoPathDesc, {
                            worktree: directoryStatus.worktreeName || directoryStatus.worktreeId,
                          })
                        : t.ipaSkills.directoryMissingDesc}
                    </p>
                  </div>
                </div>
                <Link
                  href="/worktree"
                  data-testid="waterfall-modal-set-directory-link"
                  className="shrink-0 inline-flex items-center gap-1 rounded-md border border-warn/50 bg-bg-card px-2.5 py-1 text-[11px] font-medium text-warn hover:bg-warn/15"
                >
                  <FolderOpen size={12} />
                  {t.ipaSkills.directorySetAction}
                </Link>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-ink-dim mb-1">
                  {t.ipaSkills.directoryManualLabel}
                </label>
                <input
                  data-testid="waterfall-modal-directory-input"
                  type="text"
                  value={manualDirInput}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setManualDirInput(nextVal);
                    onDirectoryOverride(nextVal);
                    if (nextVal.trim() && aiMode !== "none") {
                      setProcessWithAi(true);
                    }
                  }}
                  placeholder={t.ipaSkills.directoryManualPlaceholder}
                  className="input w-full text-xs font-mono"
                />
              </div>
            </div>
          )}

          {/* Task title */}
          <div>
            <label
              htmlFor="waterfall-task-title"
              className="block text-xs font-medium text-ink mb-1"
            >
              {t.ipaSkills.taskTitleLabel}
            </label>
            <input
              id="waterfall-task-title"
              data-testid="waterfall-task-title-input"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="input w-full text-xs"
              required
            />
          </div>

          {/* Standard prompt */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label
                htmlFor="waterfall-standard-prompt"
                className="text-xs font-medium text-ink"
              >
                {t.ipaSkills.standardPromptLabel}
              </label>
              <button
                type="button"
                data-testid="waterfall-reset-prompt"
                onClick={() => {
                  setPromptDirty(false);
                  setPrompt(generatedStandardPrompt);
                }}
                className="inline-flex items-center gap-1 text-[11px] text-accent hover:underline"
              >
                <RotateCcw size={11} />
                {t.ipaSkills.regeneratePrompt}
              </button>
            </div>
            <textarea
              id="waterfall-standard-prompt"
              data-testid="waterfall-standard-prompt-input"
              rows={9}
              value={prompt}
              onChange={(e) => {
                setPromptDirty(true);
                setPrompt(e.target.value);
              }}
              className="input w-full font-mono text-[11px] leading-relaxed"
              required
            />
          </div>

          {/* User AI selector / custom AI config */}
          <div className="rounded-lg border border-line bg-bg-soft/40 p-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                <Bot size={14} className="text-accent" />
                <span>{t.ipaSkills.aiProcessorLabel}</span>
              </div>
              <div className="flex items-center gap-2 text-[11px]">
                <Link href="/team" className="text-accent hover:underline">
                  {t.ipaSkills.aiManageTeamLink}
                </Link>
                <span className="text-line">·</span>
                <Link href="/settings/api-keys" className="text-accent hover:underline">
                  {t.ipaSkills.aiManageKeysLink}
                </Link>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5" role="radiogroup">
              <button
                type="button"
                data-testid="waterfall-ai-mode-saved"
                onClick={() => {
                  setAiModeTouched(true);
                  setAiMode("saved");
                }}
                className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  aiMode === "saved"
                    ? "border-accent bg-accent/15 text-accent"
                    : "border-line bg-bg-card text-ink-dim hover:text-ink"
                }`}
              >
                {t.ipaSkills.aiModeSaved} ({availableAis.length})
              </button>
              <button
                type="button"
                data-testid="waterfall-ai-mode-custom"
                onClick={() => {
                  setAiModeTouched(true);
                  setAiMode("custom");
                }}
                className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  aiMode === "custom"
                    ? "border-accent bg-accent/15 text-accent"
                    : "border-line bg-bg-card text-ink-dim hover:text-ink"
                }`}
              >
                {t.ipaSkills.aiModeCustom}
              </button>
              <button
                type="button"
                data-testid="waterfall-ai-mode-none"
                onClick={() => {
                  setAiModeTouched(true);
                  setAiMode("none");
                  setProcessWithAi(false);
                }}
                className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  aiMode === "none"
                    ? "border-accent bg-accent/15 text-accent"
                    : "border-line bg-bg-card text-ink-dim hover:text-ink"
                }`}
              >
                {t.ipaSkills.aiModeNone}
              </button>
            </div>

            {aiMode === "saved" && (
              <div>
                {availableAis.length > 0 ? (
                  <select
                    data-testid="waterfall-ai-select"
                    aria-label={t.ipaSkills.aiProcessorLabel}
                    value={selectedAiId}
                    onChange={(e) => setSelectedAiId(e.target.value)}
                    className="input w-full text-xs"
                  >
                    {availableAis.map((ai) => (
                      <option key={ai.id} value={ai.id}>
                        {ai.label} — {ai.provider}/{ai.model}
                      </option>
                    ))}
                  </select>
                ) : (
                  <p className="text-[11px] text-ink-mute rounded border border-dashed border-line p-2">
                    {t.ipaSkills.aiEmptyConfigured}
                  </p>
                )}
              </div>
            )}

            {aiMode === "custom" && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10px] font-mono text-ink-mute mb-1">
                    {t.ipaSkills.customAiNameLabel}
                  </label>
                  <input
                    data-testid="waterfall-custom-ai-name"
                    type="text"
                    value={customAi.label}
                    onChange={(e) =>
                      setCustomAi((prev) => ({ ...prev, label: e.target.value }))
                    }
                    placeholder={t.ipaSkills.customAiNamePlaceholder}
                    className="input w-full text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-mono text-ink-mute mb-1">
                    {t.ipaSkills.customAiProviderLabel}
                  </label>
                  <select
                    data-testid="waterfall-custom-ai-provider"
                    value={customAi.provider}
                    onChange={(e) => {
                      const nextProvider = e.target.value;
                      const defaultModel =
                        WATERFALL_AI_PROVIDER_MODELS[nextProvider]?.[0] ??
                        customAi.model;
                      setCustomAi((prev) => ({
                        ...prev,
                        provider: nextProvider,
                        model: defaultModel,
                      }));
                    }}
                    className="input w-full text-xs"
                  >
                    {Object.keys(WATERFALL_AI_PROVIDER_MODELS).map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-mono text-ink-mute mb-1">
                    {t.ipaSkills.customAiModelLabel}
                  </label>
                  <input
                    data-testid="waterfall-custom-ai-model"
                    type="text"
                    list="waterfall-custom-model-options"
                    value={customAi.model}
                    onChange={(e) =>
                      setCustomAi((prev) => ({ ...prev, model: e.target.value }))
                    }
                    className="input w-full text-xs font-mono"
                    required
                  />
                  <datalist id="waterfall-custom-model-options">
                    {providerModels.map((m) => (
                      <option key={m} value={m} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="block text-[10px] font-mono text-ink-mute mb-1">
                    {t.ipaSkills.customAiBaseUrlLabel}
                  </label>
                  <input
                    data-testid="waterfall-custom-ai-baseurl"
                    type="url"
                    value={customAi.baseUrl}
                    onChange={(e) =>
                      setCustomAi((prev) => ({ ...prev, baseUrl: e.target.value }))
                    }
                    placeholder="https://api.openai.com/v1"
                    className="input w-full text-xs font-mono"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[10px] font-mono text-ink-mute mb-1">
                    {t.ipaSkills.customAiEnvVarLabel}
                  </label>
                  <input
                    data-testid="waterfall-custom-ai-envvar"
                    type="text"
                    value={customAi.envVarName}
                    onChange={(e) =>
                      setCustomAi((prev) => ({ ...prev, envVarName: e.target.value }))
                    }
                    placeholder="OPENAI_API_KEY / ANTHROPIC_API_KEY"
                    className="input w-full text-xs font-mono"
                  />
                </div>
              </div>
            )}

            {aiMode !== "none" && (
              <div className="space-y-1.5 pt-1 border-t border-line/60">
                <label className="flex items-center gap-2 text-xs text-ink cursor-pointer">
                  <input
                    data-testid="waterfall-process-with-ai-toggle"
                    type="checkbox"
                    checked={processWithAi}
                    onChange={(e) => setProcessWithAi(e.target.checked)}
                    className="rounded border-line"
                  />
                  <span>{t.ipaSkills.processWithAiToggle}</span>
                </label>
                {aiDispatchBlocked && (
                  <p
                    data-testid="waterfall-ai-blocked-notice"
                    className="text-[11px] text-warn leading-relaxed"
                  >
                    {t.ipaSkills.aiBlockedByDirectory}
                  </p>
                )}
                {processWithAi && directoryStatus.hasDirectory && (
                  <p className="text-[11px] text-ink-mute leading-relaxed">
                    {t.ipaSkills.aiLocalPreparedNotice}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-line">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-line bg-bg-card px-3 py-1.5 text-xs text-ink-dim hover:bg-bg-soft"
            >
              {t.ipaSkills.cancelBtn}
            </button>
            <button
              type="submit"
              data-testid="waterfall-create-task-submit"
              disabled={!canSubmit}
              className="btn-primary inline-flex items-center gap-1.5 text-xs disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <Play size={12} />
              <span>
                {aiMode !== "none" && processWithAi
                  ? t.ipaSkills.createAndAssignAiBtn
                  : t.ipaSkills.createSubmitBtn}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>,
    portalRoot.target,
  );
}
