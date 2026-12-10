// =====================================================================
// 内容指纹 (变更检测用)
// =====================================================================
// 注意: 这是非密码学哈希 (两路 FNV-1a 32 位), 只用于判断"内容是否变化"。
// 它不是安全摘要。若 Rust 侧需要固定版本的 digest, 应改用 SHA-256
// (见 SRS-INSTRUCTION-PROFILE-001 G-IP-7)。
// =====================================================================

/** 规范化 JSON: 对象键按字典序排列, 忽略 undefined; 数组保持原顺序。 */
export function stableStringify(value: unknown): string {
  return JSON.stringify(sortKeysDeep(value));
}

function sortKeysDeep(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeysDeep);
  if (value !== null && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) {
      const item = record[key];
      if (item !== undefined) out[key] = sortKeysDeep(item);
    }
    return out;
  }
  return value;
}

function fnv1a32(input: string, offsetBasis: number): number {
  let hash = offsetBasis >>> 0;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/** 对规范化 JSON 计算指纹, 形如 `fp1-<16 位十六进制>`。键顺序不影响结果。 */
export function fingerprintOf(value: unknown): string {
  const text = stableStringify(value);
  const a = fnv1a32(text, 0x811c9dc5).toString(16).padStart(8, "0");
  const b = fnv1a32(text, 0x811c9dc5 ^ 0x5bd1e995).toString(16).padStart(8, "0");
  return `fp1-${a}${b}`;
}
