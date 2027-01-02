// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Field-Level 3-Way Merge Engine for Multi-User / Multi-Agent Collaboration.
 *
 * Given a common ancestor `base`, a `local` edit, and a concurrent `remote` edit:
 *  - Disjoint field edits merge automatically with zero conflict!
 *  - Identical edits by both sides converge cleanly!
 *  - Only true same-field divergent edits produce explicit `MergeFieldConflict` records.
 */

export interface MergeFieldConflict {
  field: string;
  baseValue: unknown;
  localValue: unknown;
  remoteValue: unknown;
}

export interface ThreeWayMergeResult<T extends Record<string, unknown>> {
  ok: boolean;
  merged: T;
  autoMergedFields: string[];
  conflicts: MergeFieldConflict[];
}

function canonicalSerialize(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalSerialize(item)).join(",")}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys
    .filter((k) => obj[k] !== undefined)
    .map((k) => `${JSON.stringify(k)}:${canonicalSerialize(obj[k])}`)
    .join(",")}}`;
}

function deepEqualJson(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (typeof a !== "object") return false;
  try {
    return canonicalSerialize(a) === canonicalSerialize(b);
  } catch {
    return false;
  }
}

export function mergeRecordThreeWay<T extends Record<string, unknown>>(
  base: T,
  local: T,
  remote: T,
): ThreeWayMergeResult<T> {
  const keys = new Set<string>([
    ...Object.keys(base),
    ...Object.keys(local),
    ...Object.keys(remote),
  ]);

  const merged: Record<string, unknown> = {};
  const autoMergedFields: string[] = [];
  const conflicts: MergeFieldConflict[] = [];

  for (const key of keys) {
    const bVal = base[key];
    const lVal = local[key];
    const rVal = remote[key];

    const localChanged = !deepEqualJson(bVal, lVal);
    const remoteChanged = !deepEqualJson(bVal, rVal);

    if (!localChanged && !remoteChanged) {
      merged[key] = bVal;
    } else if (localChanged && !remoteChanged) {
      merged[key] = lVal;
      autoMergedFields.push(key);
    } else if (!localChanged && remoteChanged) {
      merged[key] = rVal;
      autoMergedFields.push(key);
    } else if (deepEqualJson(lVal, rVal)) {
      merged[key] = lVal;
      autoMergedFields.push(key);
    } else {
      // True same-field conflict: keep remote baseline in merged preview and report conflict
      merged[key] = rVal;
      conflicts.push({
        field: key,
        baseValue: bVal,
        localValue: lVal,
        remoteValue: rVal,
      });
    }
  }

  return {
    ok: conflicts.length === 0,
    merged: merged as T,
    autoMergedFields,
    conflicts,
  };
}
