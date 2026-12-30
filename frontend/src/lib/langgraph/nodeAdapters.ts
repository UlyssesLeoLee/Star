// SPDX-License-Identifier: MIT OR Apache-2.0
// Atomic, reusable LangGraph & Unified Canvas node adapters.
// Single source of truth for condition evaluation, bounded wait, and safe HTTP validation
// (eliminates duplicated rule evaluation between unifiedFlowRunner and starLangGraphOrchestrator).

export interface ConditionEvaluationResult {
  matched: boolean;
  expression: string;
}

/**
 * Deterministic condition evaluator shared by LangGraph `router` nodes and Canvas `if-else` nodes.
 */
export function evaluateConditionRule(
  config: Record<string, unknown> | undefined,
  state: Record<string, unknown>,
  fallbackField = "status",
): ConditionEvaluationResult {
  const field =
    typeof config?.field === "string" && config.field.trim()
      ? config.field.trim()
      : fallbackField;
  const operator =
    typeof config?.operator === "string" && config.operator.trim()
      ? config.operator.trim()
      : "equals";
  const expected = config?.value !== undefined ? String(config.value) : "ok";
  const rawActual = state[field];
  const actual =
    rawActual === undefined || rawActual === null ? "" : String(rawActual);

  let matched = false;
  if (operator === "equals") matched = actual === expected;
  else if (operator === "not_equals") matched = actual !== expected;
  else if (operator === "contains") matched = actual.includes(expected);
  else if (operator === "gt") matched = Number(actual) > Number(expected);
  else if (operator === "lt") matched = Number(actual) < Number(expected);
  else matched = Boolean(rawActual) && actual !== "false" && actual !== "0";

  return {
    matched,
    expression: `${field} (${actual || "unset"}) ${operator} ${expected}`,
  };
}

/**
 * Bounded wait helper shared across Canvas and LangGraph `wait` nodes (capped at 2000ms).
 */
export async function runBoundedWait(rawMs: unknown, defaultMs = 200): Promise<number> {
  const numeric = typeof rawMs === "number" ? rawMs : Number(rawMs);
  const boundedMs = Math.min(
    2000,
    Math.max(0, Number.isFinite(numeric) ? Math.round(numeric) : defaultMs),
  );
  if (boundedMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, boundedMs));
  }
  return boundedMs;
}

const PRIVATE_HOST_RE =
  /^(?:localhost|127\.|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|169\.254\.|0\.0\.0\.0|\[?::1\]?)/i;

/**
 * SSRF-safe outbound HTTPS URL validator for `http` workflow nodes.
 */
export function validateControlledHttpUrl(
  rawUrl: unknown,
): { ok: true; url: string } | { ok: false; error: string } {
  const trimmed = typeof rawUrl === "string" ? rawUrl.trim() : "";
  if (!trimmed) {
    return { ok: false, error: "缺少目标 URL（flow_config.url）" };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: "目标 URL 格式无效" };
  }
  if (parsed.protocol !== "https:") {
    return { ok: false, error: "受控 HTTP 节点仅允许 HTTPS 协议" };
  }
  if (PRIVATE_HOST_RE.test(parsed.hostname)) {
    return { ok: false, error: "SSRF 防护：禁止访问内网或回环地址" };
  }
  return { ok: true, url: parsed.toString() };
}
