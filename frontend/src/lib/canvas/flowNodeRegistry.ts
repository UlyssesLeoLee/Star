// SPDX-License-Identifier: MIT OR Apache-2.0

import type { CanvasElement } from "@/types/ids";

export type CanvasFlowKind = NonNullable<CanvasElement["content"]["flow_kind"]>;

export interface FlowPortSpec {
  id: string;
  label: string;
  dataType: "trigger" | "data" | "evidence" | "any";
  color: string;
}

export interface FlowNodeMeta {
  kind: CanvasFlowKind;
  label: string;
  badge: string;
  color: string;
  inputs: readonly FlowPortSpec[];
  outputs: readonly FlowPortSpec[];
  defaultConfig: Record<string, unknown>;
}

const PORT_COLOR: Record<FlowPortSpec["dataType"], string> = {
  trigger: "#84cc16",
  data: "#38bdf8",
  evidence: "#14b8a6",
  any: "#a855f7",
};

const p = (id: string, label: string, dataType: FlowPortSpec["dataType"] = "any"): FlowPortSpec => ({
  id,
  label,
  dataType,
  color: PORT_COLOR[dataType],
});

/** Single canonical registry for all ComfyUI / n8n low-code node kinds on the unified canvas. */
export const FLOW_NODE_REGISTRY: Record<CanvasFlowKind, FlowNodeMeta> = {
  trigger: {
    kind: "trigger",
    label: "触发器 (Trigger)",
    badge: "TRIGGER",
    color: "#84cc16",
    inputs: [],
    outputs: [p("output", "Start", "trigger")],
    defaultConfig: { event: "task.created", payload: "{\"status\":\"ok\"}" },
  },
  agent: {
    kind: "agent",
    label: "AI 执行节点",
    badge: "AGENT STEP",
    color: "#a855f7",
    inputs: [p("input", "Context", "data")],
    outputs: [p("output", "Result", "data")],
    defaultConfig: { prompt: "", botId: "", liveExecute: false },
  },
  "if-else": {
    kind: "if-else",
    label: "条件分支 (If-Else)",
    badge: "IF / ELSE",
    color: "#f59e0b",
    inputs: [p("input", "Input", "any")],
    outputs: [p("output", "True", "any"), p("false", "False", "any")],
    defaultConfig: { field: "status", operator: "equals", value: "ok" },
  },
  switch: {
    kind: "switch",
    label: "多路路由 (Switch)",
    badge: "SWITCH",
    color: "#ec4899",
    inputs: [p("input", "Input", "any")],
    outputs: [
      p("output", "Case 1", "any"),
      p("case-2", "Case 2", "any"),
      p("default", "Default", "any"),
    ],
    defaultConfig: { field: "kind", cases: "doc,code" },
  },
  "for-loop": {
    kind: "for-loop",
    label: "循环批处理 (For)",
    badge: "FOR LOOP",
    color: "#8b5cf6",
    inputs: [p("input", "Items", "data")],
    outputs: [p("output", "Loop", "data"), p("done", "Done", "trigger")],
    defaultConfig: { count: 3, expression: "$items" },
  },
  merge: {
    kind: "merge",
    label: "汇聚 (Merge)",
    badge: "MERGE",
    color: "#0ea5e9",
    inputs: [p("input", "In 1", "any"), p("in-2", "In 2", "any")],
    outputs: [p("output", "Merged", "any")],
    defaultConfig: { mode: "append" },
  },
  code: {
    kind: "code",
    label: "脚本节点 (Code)",
    badge: "CODE",
    color: "#10b981",
    inputs: [p("input", "Input", "data")],
    outputs: [p("output", "Output", "data")],
    defaultConfig: { language: "typescript", code: "return { ok: true };" },
  },
  http: {
    kind: "http",
    label: "HTTP / Webhook",
    badge: "HTTP",
    color: "#3b82f6",
    inputs: [p("input", "Trigger", "trigger")],
    outputs: [p("output", "Response", "data"), p("error", "Error", "data")],
    defaultConfig: { method: "GET", url: "" },
  },
  wait: {
    kind: "wait",
    label: "等待 / 延迟 (Wait)",
    badge: "WAIT",
    color: "#94a3b8",
    inputs: [p("input", "In", "trigger")],
    outputs: [p("output", "After Wait", "trigger")],
    defaultConfig: { seconds: 1 },
  },
  verify: {
    kind: "verify",
    label: "验证门禁 (Gate)",
    badge: "VERIFY GATE",
    color: "#06b6d4",
    inputs: [p("input", "Artifact", "evidence")],
    outputs: [p("output", "Pass", "evidence"), p("fail", "Block", "trigger")],
    defaultConfig: { command: "npm test", mandatory: true },
  },
  human_gate: {
    kind: "human_gate",
    label: "人工审批门 (Interrupt)",
    badge: "HUMAN GATE",
    color: "#f97316",
    inputs: [p("input", "Verified", "evidence")],
    outputs: [p("output", "Approved", "evidence"), p("reject", "Rejected", "trigger")],
    defaultConfig: { conditionKey: "human_approved", requireIndependentReviewer: true },
  },
  "ipa-skill": {
    kind: "ipa-skill",
    label: "IPA 交付物技能",
    badge: "IPA SKILL",
    color: "#14b8a6",
    inputs: [p("input", "Spec In", "evidence")],
    outputs: [p("output", "Deliverable", "evidence")],
    defaultConfig: { skillId: "ipa-s02-012", requireHumanGate: true },
  },
  ship: {
    kind: "ship",
    label: "GitHub 交付 (Ship)",
    badge: "SHIP · PR",
    color: "#22c55e",
    inputs: [p("input", "Verified", "evidence")],
    outputs: [p("output", "PR Link", "data")],
    defaultConfig: { targetBranch: "main", requireHumanApproval: true },
  },
};

export function getFlowNodeMeta(kind?: string): FlowNodeMeta {
  if (kind && kind in FLOW_NODE_REGISTRY) {
    return FLOW_NODE_REGISTRY[kind as CanvasFlowKind];
  }
  return FLOW_NODE_REGISTRY.agent;
}
