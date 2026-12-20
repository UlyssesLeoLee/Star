/*
@cypher schema=1 source_sha256=624d0f963796a3b54ae1546ae42e06398efb02243934aeadc8df6038eab9a58f
MERGE (self:File {path:"frontend/src/components/agent/AgentSettingsTab.tsx"})
MERGE (settings:File {path:"frontend/src/lib/agent/settings.ts"})
MERGE (store:File {path:"frontend/src/lib/store.ts"})
MERGE (statusPill:File {path:"frontend/src/components/StatusPill.tsx"})
MERGE (agentTypes:File {path:"frontend/src/lib/agent/types.ts"})
MERGE (agentKindDisplayLabel:Function {name:"agentKindDisplayLabel", language:"typescript", visibility:"public"})
MERGE (agentSettingsTab:Function {name:"AgentSettingsTab", language:"typescript", visibility:"public"})
MERGE (self)-[:IMPORTS]->(agentTypes)
MERGE (self)-[:IMPORTS]->(settings)
MERGE (self)-[:IMPORTS]->(store)
MERGE (self)-[:IMPORTS]->(statusPill)
MERGE (self)-[:DEFINES]->(agentSettingsTab)
MERGE (agentSettingsTab)-[:CALLS]->(agentKindDisplayLabel)
@endcypher
*/
"use client";

// =====================================================================
// AgentSettingsTab — local Agent configuration draft
// =====================================================================
// Part of the Agent workspace settings view:
//   - 左侧 12 agents 列表 (per store.agentSessions)
//   - 右侧 form (API key / model select / maxTokens / temperature /
//     systemPrompt / baseUrl / enabled toggle)
//   - 实时编辑 (updateAgentSetting) + 保存按钮 (validateSettings 校验)
//   - 默认值 per agent_kind (claude-sonnet / gpt-4o / codex / internal)
// =====================================================================

import { useState, useMemo, useEffect, useCallback } from "react";
import { useStore } from "@/lib/store";
import {
  validateSettings,
  modelOptionsFor,
  HARNESS_PRESETS,
  DEFAULT_EXCLUSIVE_PROMPT,
  DEFAULT_TOKEN_ECONOMY,
  compileExclusivePrompt,
  type AgentSettings,
  type AgentExclusivePrompt,
  type AgentTokenEconomy,
  type DeletePolicyMode,
  type HarnessRolePreset,
  type ModelTieringMode,
} from "@/lib/agent/settings";
import { StatusPill } from "@/components/StatusPill";
import { agentKindDisplayLabel } from "@/lib/agent/types";
import { Check, Key, Cpu, Zap, FileText, Globe, Power, Save, AlertCircle, Bot, ShieldAlert, Layers, Sparkles, Coins } from "lucide-react";

interface AgentSettingsTabProps {
  /** 初始选中 agent id (默认第一个) */
  initialAgentId?: string | null;
}

export function AgentSettingsTab({ initialAgentId = null }: AgentSettingsTabProps) {
  const agents = useStore((s) => s.agentSessions);
  const allSettings = useStore((s) => s.agentSettings);
  const initAgentSettings = useStore((s) => s.initAgentSettings);
  const updateAgentSetting = useStore((s) => s.updateAgentSetting);
  const replaceAgentSettings = useStore((s) => s.replaceAgentSettings);
  const toggleAgentEnabled = useStore((s) => s.toggleAgentEnabled);

  // 选中 agent (local state, 不进 store)
  const [selectedId, setSelectedId] = useState<string | null>(initialAgentId ?? agents[0]?.id ?? null);

  // 切换 agent 时, 确保 settings 已 init
  useEffect(() => {
    if (selectedId && !allSettings[selectedId]) {
      initAgentSettings(selectedId);
    }
  }, [selectedId, allSettings, initAgentSettings]);

  // 首次 mount: 给所有未 init 的 agent 批量 init
  useEffect(() => {
    for (const a of agents) {
      if (!allSettings[a.id]) {
        initAgentSettings(a.id);
      }
    }
  }, [agents, allSettings, initAgentSettings]);

  const selected = agents.find((a) => a.id === selectedId) ?? null;
  const settings = selectedId ? allSettings[selectedId] : null;

  // 校验结果 (实时)
  const validation = useMemo(() => {
    if (!settings) return { ok: true, errors: [] as string[] };
    return validateSettings(settings);
  }, [settings]);

  // 保存 (per 拍板, 必检)
  const [saved, setSaved] = useState(false);
  const handleSave = useCallback(() => {
    if (!settings || !validation.ok) return;
    replaceAgentSettings(settings.agentId, settings);
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
  }, [settings, validation, replaceAgentSettings]);

  return (
    <div data-testid="agent-settings-tab" className="flex h-full min-h-0">
      {/* 左侧 agent 列表 */}
      <div className="w-64 border-r border-line bg-bg-soft/40 overflow-y-auto">
        <div className="px-3 py-2 text-[10px] uppercase tracking-wider text-ink-mute font-mono border-b border-line">
          Agents ({agents.length})
        </div>
        {agents.map((a) => {
          const aSettings = allSettings[a.id];
          const isSelected = a.id === selectedId;
          return (
            <button
              key={a.id}
              data-testid={`agent-settings-option-${a.id}`}
              data-selected={isSelected}
              onClick={() => setSelectedId(a.id)}
              className={`w-full text-left px-3 py-2 border-b border-line/40 hover:bg-bg-soft transition-colors ${isSelected ? "bg-info/10 border-l-2 border-l-info" : ""}`}
            >
              <div className="flex items-center gap-1.5">
                <Bot size={11} className={aSettings?.enabled ? "text-info" : "text-ink-mute"} />
                <span className="font-mono text-xs text-info truncate flex-1">{a.id}</span>
                {aSettings && !aSettings.enabled && (
                  <span className="text-[9px] text-ink-mute">off</span>
                )}
              </div>
              <div className="text-[10px] text-ink-mute truncate">{agentKindDisplayLabel(a.agent_kind)} · {a.current_step}</div>
              <div className="mt-1">
                <StatusPill value={a.status} size="xs" />
              </div>
            </button>
          );
        })}
      </div>

      {/* 右侧 form */}
      <div className="flex-1 overflow-y-auto p-4">
        {!selected || !settings ? (
          <div className="text-center text-ink-mute text-xs py-12">选择左侧 agent 配置 API</div>
        ) : (
          <div className="max-w-2xl mx-auto" data-testid="agent-settings-form">
            <div id="agent-settings-notice" role="note" className="mb-4 rounded border border-warn/30 bg-warn/5 p-4 text-xs text-ink-dim leading-relaxed">
              这是本地配置草稿，不会启动 Agent 或调用模型。当前没有安全凭据存储；请勿输入真实 API 密钥。
            </div>
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-semibold flex items-center gap-2">
                  <Bot size={16} className="text-info" />
                  {selected.id}
                </h2>
                <div className="text-[10px] text-ink-mute font-mono mt-0.5">
                  {agentKindDisplayLabel(selected.agent_kind)} · worktree {selected.worktree_id} · started {new Date(selected.started_at).toLocaleString()}
                </div>
              </div>
              <button
                data-testid="agent-settings-toggle-enabled"
                onClick={() => toggleAgentEnabled(selected.id)}
                className={`btn text-xs py-1 px-2 ${settings.enabled ? "border-ok/50 text-ok" : "border-ink-mute/40 text-ink-mute"}`}
              >
                <Power size={11} /> {settings.enabled ? "Enabled" : "Disabled"}
              </button>
            </div>

            <div className="space-y-3">
              {/* API Key */}
              <FieldRow
                icon={<Key size={12} />}
                label="API Key"
                hint="安全凭据存储未接入"
                testId="agent-settings-field-apikey"
              >
                <input
                  data-testid="agent-settings-input-apikey"
                  type="password"
                  value={settings.apiKey}
                  disabled
                  aria-describedby="agent-settings-notice"
                  className="input text-xs font-mono w-full opacity-60"
                />
              </FieldRow>

              {/* Model + Base URL (2 列) */}
              <div className="grid grid-cols-2 gap-3">
                <FieldRow
                  icon={<Cpu size={12} />}
                  label="Model"
                  hint={`per ${agentKindDisplayLabel(selected.agent_kind)}`}
                  testId="agent-settings-field-model"
                >
                  <select
                    data-testid="agent-settings-input-model"
                    value={settings.model}
                    onChange={(e) => updateAgentSetting(selected.id, "model", e.target.value)}
                    className="input text-xs font-mono w-full"
                  >
                    {modelOptionsFor(selected.agent_kind).map((m) => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                </FieldRow>
                <FieldRow
                  icon={<Globe size={12} />}
                  label="Base URL"
                  hint="https://..."
                  testId="agent-settings-field-baseurl"
                >
                  <input
                    data-testid="agent-settings-input-baseurl"
                    type="url"
                    value={settings.baseUrl}
                    onChange={(e) => updateAgentSetting(selected.id, "baseUrl", e.target.value)}
                    className="input text-xs font-mono w-full"
                  />
                </FieldRow>
              </div>

              {/* Max Tokens + Temperature (2 列) */}
              <div className="grid grid-cols-2 gap-3">
                <FieldRow
                  icon={<Zap size={12} />}
                  label="Max Tokens"
                  hint="1..200000"
                  testId="agent-settings-field-maxtokens"
                >
                  <input
                    data-testid="agent-settings-input-maxtokens"
                    type="number"
                    min={1}
                    max={200000}
                    value={settings.maxTokens}
                    onChange={(e) => updateAgentSetting(selected.id, "maxTokens", Number(e.target.value))}
                    className="input text-xs font-mono w-full"
                  />
                </FieldRow>
                <FieldRow
                  icon={<Zap size={12} />}
                  label="Temperature"
                  hint="0..2 (推荐 0.7)"
                  testId="agent-settings-field-temperature"
                >
                  <input
                    data-testid="agent-settings-input-temperature"
                    type="number"
                    min={0}
                    max={2}
                    step={0.1}
                    value={settings.temperature}
                    onChange={(e) => updateAgentSetting(selected.id, "temperature", Number(e.target.value))}
                    className="input text-xs font-mono w-full"
                  />
                </FieldRow>
              </div>

              {/* System Prompt */}
              <FieldRow
                icon={<FileText size={12} />}
                label="System Prompt"
                hint="per agent 角色定义"
                testId="agent-settings-field-systemprompt"
              >
                <textarea
                  data-testid="agent-settings-input-systemprompt"
                  value={settings.systemPrompt}
                  onChange={(e) => updateAgentSetting(selected.id, "systemPrompt", e.target.value)}
                  rows={4}
                  className="input text-xs w-full resize-none"
                />
              </FieldRow>

              {/* PM / Swarm Harness 调优 + 上下文压缩 + 删除权限 */}
              <div
                data-testid="agent-settings-harness-section"
                className="rounded-lg border border-line bg-bg-soft/40 p-3 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-ink font-mono font-semibold">
                    <Layers size={12} className="text-accent" />
                    <span>PM Harness · Subagent / 蜂群 / 压缩 / 删除权限</span>
                  </div>
                  <div className="flex items-center gap-1">
                    {(Object.keys(HARNESS_PRESETS) as HarnessRolePreset[]).map((presetKey) => {
                      const preset = HARNESS_PRESETS[presetKey];
                      const active = (settings.harnessPreset ?? "pm_coordinator") === presetKey;
                      return (
                        <button
                          key={presetKey}
                          type="button"
                          data-testid={`agent-settings-preset-${presetKey}`}
                          onClick={() => {
                            replaceAgentSettings(selected.id, {
                              ...settings,
                              harnessPreset: presetKey,
                              maxTokens: preset.maxTokens,
                              maxSubagentDepth: preset.maxSubagentDepth,
                              maxSwarmFanout: preset.maxSwarmFanout,
                              autoCompactThresholdPct: preset.autoCompactThresholdPct,
                              keepRecentMessages: preset.keepRecentMessages,
                              deletePolicy: preset.deletePolicy,
                            });
                          }}
                          title={preset.description}
                          className={`rounded border px-1.5 py-0.5 text-[10px] transition-colors ${
                            active
                              ? "border-accent bg-accent/15 text-accent font-semibold"
                              : "border-line text-ink-mute hover:text-ink"
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <FieldRow
                    icon={<Layers size={11} />}
                    label="Subagent 深度"
                    hint="1..4"
                    testId="agent-settings-field-subagent-depth"
                  >
                    <input
                      data-testid="agent-settings-input-subagent-depth"
                      type="number"
                      min={1}
                      max={4}
                      value={settings.maxSubagentDepth ?? 2}
                      onChange={(e) =>
                        updateAgentSetting(selected.id, "maxSubagentDepth", Number(e.target.value))
                      }
                      className="input text-xs font-mono w-full"
                    />
                  </FieldRow>
                  <FieldRow
                    icon={<Layers size={11} />}
                    label="蜂群扇出上限"
                    hint="1..32"
                    testId="agent-settings-field-swarm-fanout"
                  >
                    <input
                      data-testid="agent-settings-input-swarm-fanout"
                      type="number"
                      min={1}
                      max={32}
                      value={settings.maxSwarmFanout ?? 8}
                      onChange={(e) =>
                        updateAgentSetting(selected.id, "maxSwarmFanout", Number(e.target.value))
                      }
                      className="input text-xs font-mono w-full"
                    />
                  </FieldRow>
                  <FieldRow
                    icon={<Zap size={11} />}
                    label="自动压缩水位 %"
                    hint="30..95"
                    testId="agent-settings-field-compact-threshold"
                  >
                    <input
                      data-testid="agent-settings-input-compact-threshold"
                      type="number"
                      min={30}
                      max={95}
                      value={settings.autoCompactThresholdPct ?? 75}
                      onChange={(e) =>
                        updateAgentSetting(
                          selected.id,
                          "autoCompactThresholdPct",
                          Number(e.target.value),
                        )
                      }
                      className="input text-xs font-mono w-full"
                    />
                  </FieldRow>
                </div>

                <FieldRow
                  icon={<ShieldAlert size={12} />}
                  label="删除权限策略 (Delete Guard)"
                  hint="拦截 delete_* 与 rm -rf / git reset --hard 等破坏性操作"
                  testId="agent-settings-field-delete-policy"
                >
                  <select
                    data-testid="agent-settings-input-delete-policy"
                    value={settings.deletePolicy ?? "require_approval"}
                    onChange={(e) =>
                      updateAgentSetting(
                        selected.id,
                        "deletePolicy",
                        e.target.value as DeletePolicyMode,
                      )
                    }
                    className="input text-xs font-mono w-full"
                  >
                    <option value="deny">Deny — 完全禁止删除（推荐蜂群子代理）</option>
                    <option value="require_approval">
                      RequireApproval — 需人工审批凭证 + WORM 审计（推荐 PM 总控）
                    </option>
                    <option value="scoped_allow">
                      ScopedAllow — 仅允许白名单路径内有限删除 + 审计
                    </option>
                  </select>
                </FieldRow>
              </div>

              {/* Multica 风格 Agent 专属提示词 */}
              {(() => {
                const ep: AgentExclusivePrompt = settings.exclusivePrompt ?? DEFAULT_EXCLUSIVE_PROMPT;
                const updateEp = (patch: Partial<AgentExclusivePrompt>) =>
                  updateAgentSetting(selected.id, "exclusivePrompt", { ...ep, ...patch });
                return (
                  <div
                    data-testid="agent-settings-exclusive-prompt"
                    className="rounded-lg border border-line bg-bg-soft/40 p-3 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-ink font-mono font-semibold">
                        <Sparkles size={12} className="text-accent" />
                        <span>Agent 专属提示词（Multica 风格 · 每 Agent 独立）</span>
                      </div>
                      <span className="text-[9px] text-ink-mute font-mono">
                        编译为 &lt;agent_persona&gt; 静态前缀
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <FieldRow
                        icon={<Bot size={11} />}
                        label="角色头衔 (Role Title)"
                        testId="agent-settings-field-roletitle"
                      >
                        <input
                          data-testid="agent-settings-input-roletitle"
                          type="text"
                          value={ep.roleTitle}
                          onChange={(e) => updateEp({ roleTitle: e.target.value })}
                          className="input text-xs w-full"
                        />
                      </FieldRow>
                      <FieldRow
                        icon={<FileText size={11} />}
                        label="回复与汇报风格"
                        testId="agent-settings-field-outputstyle"
                      >
                        <input
                          data-testid="agent-settings-input-outputstyle"
                          type="text"
                          value={ep.outputStyle}
                          onChange={(e) => updateEp({ outputStyle: e.target.value })}
                          className="input text-xs w-full"
                        />
                      </FieldRow>
                    </div>
                    <FieldRow
                      icon={<FileText size={11} />}
                      label="常驻指令 (Standing Instructions)"
                      testId="agent-settings-field-standing"
                    >
                      <textarea
                        data-testid="agent-settings-input-standing"
                        rows={2}
                        value={ep.standingInstructions}
                        onChange={(e) => updateEp({ standingInstructions: e.target.value })}
                        className="input text-xs w-full resize-none"
                      />
                    </FieldRow>
                    <div className="grid grid-cols-2 gap-2">
                      <FieldRow
                        icon={<Check size={11} />}
                        label="协作与工程守则 (每行一条)"
                        testId="agent-settings-field-rules"
                      >
                        <textarea
                          data-testid="agent-settings-input-rules"
                          rows={3}
                          value={ep.workingRules}
                          onChange={(e) => updateEp({ workingRules: e.target.value })}
                          className="input text-xs w-full resize-none"
                        />
                      </FieldRow>
                      <FieldRow
                        icon={<ShieldAlert size={11} />}
                        label="明确禁止项 (每行一条)"
                        testId="agent-settings-field-forbidden"
                      >
                        <textarea
                          data-testid="agent-settings-input-forbidden"
                          rows={3}
                          value={ep.forbiddenActions}
                          onChange={(e) => updateEp({ forbiddenActions: e.target.value })}
                          className="input text-xs w-full resize-none"
                        />
                      </FieldRow>
                    </div>
                    <details className="rounded border border-line/60 bg-bg-card px-2.5 py-1.5 text-[10px]">
                      <summary className="cursor-pointer font-mono text-ink-mute hover:text-ink">
                        预览编译后的 &lt;agent_persona&gt; 结构化上下文块
                      </summary>
                      <pre
                        data-testid="agent-settings-compiled-prompt"
                        className="mt-1.5 whitespace-pre-wrap break-words font-mono text-[10px] text-ink-dim"
                      >
                        {compileExclusivePrompt(ep)}
                      </pre>
                    </details>
                  </div>
                );
              })()}

              {/* Token 消耗合理设计与上下文识别优化 */}
              {(() => {
                const te: AgentTokenEconomy = settings.tokenEconomy ?? DEFAULT_TOKEN_ECONOMY;
                const updateTe = (patch: Partial<AgentTokenEconomy>) =>
                  updateAgentSetting(selected.id, "tokenEconomy", { ...te, ...patch });
                return (
                  <div
                    data-testid="agent-settings-token-economy"
                    className="rounded-lg border border-line bg-bg-soft/40 p-3 space-y-2.5"
                  >
                    <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-ink font-mono font-semibold">
                      <Coins size={12} className="text-accent" />
                      <span>Token 消耗预算与上下文识别优化</span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <FieldRow
                        icon={<Coins size={11} />}
                        label="单会话 Token 上限"
                        testId="agent-settings-field-session-tokens"
                      >
                        <input
                          data-testid="agent-settings-input-session-tokens"
                          type="number"
                          min={4000}
                          max={2000000}
                          step={4000}
                          value={te.maxSessionTokens}
                          onChange={(e) => updateTe({ maxSessionTokens: Number(e.target.value) })}
                          className="input text-xs font-mono w-full"
                        />
                      </FieldRow>
                      <FieldRow
                        icon={<Coins size={11} />}
                        label="单日费用上限 (USD)"
                        testId="agent-settings-field-daily-usd"
                      >
                        <input
                          data-testid="agent-settings-input-daily-usd"
                          type="number"
                          min={1}
                          max={1000}
                          step={1}
                          value={te.dailyUsdBudget}
                          onChange={(e) => updateTe({ dailyUsdBudget: Number(e.target.value) })}
                          className="input text-xs font-mono w-full"
                        />
                      </FieldRow>
                      <FieldRow
                        icon={<Cpu size={11} />}
                        label="模型分级路由"
                        testId="agent-settings-field-tiering"
                      >
                        <select
                          data-testid="agent-settings-input-tiering"
                          value={te.modelTiering}
                          onChange={(e) => updateTe({ modelTiering: e.target.value as ModelTieringMode })}
                          className="input text-xs font-mono w-full"
                        >
                          <option value="auto">Auto（按预算自动升降档）</option>
                          <option value="cost_saver">Cost Saver（优先省 Token）</option>
                          <option value="max_quality">Max Quality（优先强推理）</option>
                        </select>
                      </FieldRow>
                    </div>
                    <div className="flex flex-wrap gap-3 pt-0.5 text-[11px] text-ink-dim">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={te.enablePromptCachePrefix}
                          onChange={(e) => updateTe({ enablePromptCachePrefix: e.target.checked })}
                        />
                        <span>Prompt Cache 静态前缀排序</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={te.enableToolOutputDedup}
                          onChange={(e) => updateTe({ enableToolOutputDedup: e.target.checked })}
                        />
                        <span>工具输出去重与头尾蒸馏</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={te.enableCrossSessionRetrieval}
                          onChange={(e) => updateTe({ enableCrossSessionRetrieval: e.target.checked })}
                        />
                        <span>跨会话事实自动注入</span>
                      </label>
                    </div>
                  </div>
                );
              })()}

              {/* 校验提示 */}
              {!validation.ok && (
                <div data-testid="agent-settings-validation-errors" className="border border-err/40 bg-err/10 rounded p-3">
                  <div className="text-[10px] text-err font-semibold flex items-center gap-1 mb-1">
                    <AlertCircle size={11} /> Validation Errors
                  </div>
                  <ul className="text-[10px] text-err/80 list-disc list-inside space-y-0.5">
                    {validation.errors.map((err, i) => (
                      <li key={i}>{err}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Save Button */}
              <div className="flex items-center justify-between pt-2 border-t border-line">
                <div className="text-[10px] text-ink-mute font-mono">
                  last update: {new Date(settings.updatedAt).toLocaleTimeString()}
                </div>
                <button
                  data-testid="agent-settings-save-btn"
                  onClick={handleSave}
                  disabled={!validation.ok}
                  className={`btn text-xs py-1 px-3 ${validation.ok ? "border-accent text-accent hover:bg-accent/10" : "border-ink-mute/30 text-ink-mute opacity-50 cursor-not-allowed"}`}
                >
                  {saved ? (
                    <><Check size={11} /> 已保存</>
                  ) : (
                    <><Save size={11} /> 保存</>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function FieldRow({
  icon, label, hint, testId, children,
}: {
  icon: React.ReactNode;
  label: string;
  hint?: string;
  testId: string;
  children: React.ReactNode;
}) {
  return (
    <div data-testid={testId} className="space-y-1">
      <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-ink-mute font-mono">
        {icon}
        <span>{label}</span>
        {hint && <span className="text-ink-mute/60 normal-case tracking-normal">· {hint}</span>}
      </div>
      {children}
    </div>
  );
}
