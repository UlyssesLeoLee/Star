/*
@cypher schema=1 source_sha256=843629ca990cc829b2e4a8bb0fc00e72aa4c3ff90f4ee2702451c0b54df128bd
MERGE (self:File {path:"frontend/src/lib/i18n/dictionaryConsistency.test.ts"})
MERGE (suite:Symbol {id:"frontend/src/lib/i18n/dictionaryConsistency.test.ts::dictionary consistency",kind:"suite"})
MERGE (en:File {path:"frontend/src/lib/i18n/en.ts"})
MERGE (zh:File {path:"frontend/src/lib/i18n/zh-CN.ts"})
MERGE (ja:File {path:"frontend/src/lib/i18n/ja.ts"})
MERGE (registry:File {path:"frontend/src/lib/nav/registry.ts"})
MERGE (self)-[:IMPORTS]->(en)
MERGE (self)-[:IMPORTS]->(zh)
MERGE (self)-[:IMPORTS]->(ja)
MERGE (self)-[:IMPORTS]->(registry)
MERGE (self)-[:DEFINES]->(suite)
MERGE (suite)-[:TESTS]->(registry)
@endcypher
*/
// per WBS §23.32-D: 三语字典 key 集合一致性测试 — en / zh-CN / ja 必须同构。
// 任何语言缺 key 或多了 key 都直接失败, 防止后续 i18n 追加漏同步。
import { describe, it, expect } from "vitest";
import { en } from "./en";
import { zhCN } from "./zh-CN";
import { ja } from "./ja";
import { MATRIX_MODULES } from "../nav/registry";

function flattenKeys(obj: Record<string, unknown>, prefix = ""): string[] {
  const keys: string[] = [];
  for (const [key, value] of Object.entries(obj)) {
    const full = prefix ? `${prefix}.${key}` : key;
    if (value !== null && typeof value === "object" && !Array.isArray(value)) {
      keys.push(...flattenKeys(value as Record<string, unknown>, full));
    } else {
      keys.push(full);
    }
  }
  return keys.sort();
}

describe("dictionary consistency (en / zh-CN / ja)", () => {
  it("all three dictionaries expose the same flattened key set", () => {
    const enKeys = flattenKeys(en as unknown as Record<string, unknown>);
    const zhKeys = flattenKeys(zhCN as unknown as Record<string, unknown>);
    const jaKeys = flattenKeys(ja as unknown as Record<string, unknown>);

    const missingInZh = enKeys.filter((k) => !zhKeys.includes(k));
    const missingInJa = enKeys.filter((k) => !jaKeys.includes(k));
    const extraInZh = zhKeys.filter((k) => !enKeys.includes(k));
    const extraInJa = jaKeys.filter((k) => !enKeys.includes(k));

    expect(missingInZh).toEqual([]);
    expect(missingInJa).toEqual([]);
    expect(extraInZh).toEqual([]);
    expect(extraInJa).toEqual([]);
  });

  it("covers the WBS §23.32-D ipaSkills / nema sections in all languages", () => {
    expect(en.ipaSkills.everySkillIsTaskCard.length).toBeGreaterThan(0);
    expect(zhCN.ipaSkills.useAsTaskCard).toContain("任务卡");
    expect(ja.ipaSkills.humanGate.length).toBeGreaterThan(0);
    expect(en.nema.pageTitle.length).toBeGreaterThan(0);
    expect(zhCN.nema.registerSharedFile).toContain(".nema");
    expect(ja.nema.registerSharedFile).toContain(".nema");
  });

  it("describes each curated matrix module in every language", () => {
    const expectedIds = MATRIX_MODULES.map((module) => module.id).sort();
    for (const dictionary of [en, zhCN, ja]) {
      const copies = dictionary.appMatrix.modules;
      expect(Object.keys(copies).sort()).toEqual(expectedIds);
      const descriptions = expectedIds.map((id) => copies[id].description);
      expect(descriptions.every((description) => description.length > 0)).toBe(true);
      expect(new Set(descriptions).size).toBe(expectedIds.length);
    }
  });
});
