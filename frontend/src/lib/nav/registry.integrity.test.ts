/*
@cypher schema=1 source_sha256=517c0d2093f5f9012e1f0b595086f4097c447f6d84b1278af3fd1da95438b024
MERGE (self:File {path:"frontend/src/lib/nav/registry.integrity.test.ts"})
MERGE (hrefs:Symbol {id:"frontend/src/lib/nav/registry.integrity.test.ts::every_registry_href_resolves_to_a_real_route",kind:"test"})
MERGE (dupes:Symbol {id:"frontend/src/lib/nav/registry.integrity.test.ts::registry_has_no_duplicate_ids_or_codes",kind:"test"})
MERGE (matrix:Symbol {id:"frontend/src/lib/nav/registry.integrity.test.ts::matrix_catalog_is_curated_and_preserves_legacy_entries",kind:"test"})
MERGE (prototypeNavigation:Symbol {id:"frontend/src/lib/nav/registry.integrity.test.ts::prototype_has_sidebar_and_localized_matrix_coverage",kind:"test"})
MERGE (registry:File {path:"frontend/src/lib/nav/registry.ts"})
MERGE (english:File {path:"frontend/src/lib/i18n/en.ts"})
MERGE (japanese:File {path:"frontend/src/lib/i18n/ja.ts"})
MERGE (chinese:File {path:"frontend/src/lib/i18n/zh-CN.ts"})
MERGE (navGroups:Symbol {id:"frontend/src/lib/nav/registry.ts::NAV_GROUPS",kind:"constant"})
MERGE (matrixGroups:Symbol {id:"frontend/src/lib/nav/registry.ts::MODULE_GROUPS",kind:"constant"})
MERGE (allModules:Symbol {id:"frontend/src/lib/nav/registry.ts::ALL_MODULES",kind:"constant"})
MERGE (collectRoutes:Symbol {id:"frontend/src/lib/nav/registry.integrity.test.ts::collectRoutes",kind:"function"})
MERGE (routeMatches:Symbol {id:"frontend/src/lib/nav/registry.integrity.test.ts::routeMatches",kind:"function"})
MERGE (self)-[:DEFINES]->(hrefs)
MERGE (hrefs)-[:CALLS]->(collectRoutes)
MERGE (hrefs)-[:CALLS]->(routeMatches)
MERGE (self)-[:DEFINES]->(dupes)
MERGE (self)-[:DEFINES]->(matrix)
MERGE (self)-[:DEFINES]->(prototypeNavigation)
MERGE (self)-[:DEFINES]->(collectRoutes)
MERGE (self)-[:DEFINES]->(routeMatches)
MERGE (self)-[:IMPORTS]->(registry)
MERGE (self)-[:IMPORTS]->(english)
MERGE (self)-[:IMPORTS]->(japanese)
MERGE (self)-[:IMPORTS]->(chinese)
MERGE (matrix)-[:TESTS]->(registry)
MERGE (prototypeNavigation)-[:TESTS]->(registry)
MERGE (prototypeNavigation)-[:TESTS]->(english)
MERGE (prototypeNavigation)-[:TESTS]->(japanese)
MERGE (prototypeNavigation)-[:TESTS]->(chinese)
MERGE (prototypeNavigation)-[:TESTS]->(navGroups)
MERGE (prototypeNavigation)-[:TESTS]->(matrixGroups)
MERGE (prototypeNavigation)-[:TESTS]->(allModules)
MERGE (prototypeNavigation)-[:CALLS]->(collectRoutes)
MERGE (prototypeNavigation)-[:CALLS]->(routeMatches)
@endcypher
*/
// per 2026-11-12 用户发令 (导航完善): 每个导航按钮必须指向真实存在的路由。
// 该测试 fs 扫描 src/app 下所有 page.tsx, 校验 ALL_MODULES 每个 href
// (剥离 query; 支持 [param] 动态段) 都能解析到真实路由 — 防止再出现
// /settings/developer 这类 404 死链。
import { en } from "../i18n/en";
import { ja } from "../i18n/ja";
import { zhCN } from "../i18n/zh-CN";
import { describe, it, expect } from "vitest";
import { readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { ALL_MODULES, MATRIX_MODULES, MATRIX_SEARCH_ALIASES, MATRIX_SEARCH_KEYWORDS, MODULE_GROUPS, MODULE_MAP, NAV_GROUPS } from "./registry";

function collectRoutes(dir: string, prefix = ""): string[] {
  const routes: string[] = [];
  if (!existsSync(dir)) return routes;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith("_") || entry.name.endsWith(".test.")) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      const segment = entry.name;
      const nextPrefix = segment.startsWith("(") ? prefix : `${prefix}/${segment}`;
      routes.push(...collectRoutes(full, nextPrefix));
    } else if (entry.name === "page.tsx" || entry.name === "page.ts") {
      routes.push(prefix || "/");
    }
  }
  return routes;
}

function routeMatches(route: string, pathname: string): boolean {
  const routeSegs = route.split("/").filter(Boolean);
  const targetSegs = pathname.split("/").filter(Boolean);
  if (routeSegs.length !== targetSegs.length) return false;
  return routeSegs.every((seg, i) => seg === targetSegs[i] || /^\[.+\]$/.test(seg));
}

describe("导航 registry 完整性 (per 2026-11-12 用户发令)", () => {
  it("prototype has sidebar, route, and localized matrix coverage", () => {
    const canvasGroup = MODULE_GROUPS.find((group) => group.id === "canvas");
    const prototype = ALL_MODULES.find((module) => module.id === "prototype");
    expect(canvasGroup?.tabs).toContain("prototype");
    expect(NAV_GROUPS["home-personal"]).toContain("prototype");
    expect(en.appMatrix.groups.canvas.description).toContain("Prototype");
    expect(ja.appMatrix.groups.canvas.description).toContain("プロトタイプ");
    expect(zhCN.appMatrix.groups.canvas.description).toContain("原型");
    expect(prototype).toBeDefined();
    if (!prototype) return;

    expect(prototype.href).toBe("/prototype");
    const routes = collectRoutes(join(process.cwd(), "src", "app"));
    expect(routes.some((route) => routeMatches(route, prototype.href.split("?")[0]))).toBe(true);
  });

  it("every registry href resolves to a real route", () => {
    const routes = collectRoutes(join(process.cwd(), "src", "app"));
    expect(routes.length).toBeGreaterThan(20); // sanity

    const missing = ALL_MODULES.filter((m) => {
      const pathname = m.href.split("?")[0];
      return !routes.some((r) => routeMatches(r, pathname));
    });
    expect(missing.map((m) => `${m.id} → ${m.href}`)).toEqual([]);
  });

  it("registry has no duplicate ids or codes", () => {
    const ids = ALL_MODULES.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    const codes = ALL_MODULES.map((m) => m.code);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it("sub-nav tabs of /projects match registry tactical entries (kanban moved to top-level tab)", () => {
    const tactical = ALL_MODULES.filter((m) => m.href.startsWith("/projects?tab="));
    // kanban 现在是顶栏 tab (href=/kanban), 只有 backlog + timeline 保留为 /projects 子 tab
    expect(tactical.map((m) => m.id).sort()).toEqual(["backlog", "timeline"]);
  });

  it("matrix catalog is curated and excludes retired shadowed/duplicate entries", () => {
    const ids = MATRIX_MODULES.map((module) => module.id);
    expect(ids.slice().sort()).toEqual([
      "agents", "analytics", "canvas", "inbox", "kanban", "nema", "projects", "prototype", "qa", "settings", "team", "workflow",
    ].sort());
    expect(new Set(MATRIX_MODULES.map((module) => module.href)).size).toBe(ids.length);

    const grouped = MODULE_GROUPS.flatMap((group) => group.tabs);
    expect(new Set(grouped).size).toBe(grouped.length);
    expect(grouped.slice().sort()).toEqual(ids.slice().sort());
    MODULE_GROUPS.forEach((group) => expect(group.tabs).toContain(group.defaultTab));

    ["timeline", "backlog", "issues"].forEach((id) => {
      expect(MODULE_MAP.has(id)).toBe(true);
      expect(ids).not.toContain(id);
    });
    [
      "scm", "notification", "feedback", "audit", "search", "context", "collaboration", "relation",
      "permission", "identity", "tenant", "integration", "validation", "development", "agent-relationships",
      "webhooks", "planning",
    ].forEach((retiredId) => {
      expect(MODULE_MAP.has(retiredId)).toBe(false);
    });
    for (const [id, aliases] of Object.entries(MATRIX_SEARCH_ALIASES)) {
      expect(ids).toContain(id);
      aliases.forEach((alias) => {
        expect(MODULE_MAP.has(alias)).toBe(true);
        expect(ids).not.toContain(alias);
      });
    }
    for (const [id, keywords] of Object.entries(MATRIX_SEARCH_KEYWORDS)) {
      expect(ids).toContain(id);
      expect(keywords.length).toBeGreaterThan(0);
    }
  });

  it("qa regression module is registered in admin-dev, execution group, and real /qa AppShell route", () => {
    const executionGroup = MODULE_GROUPS.find((group) => group.id === "execution");
    const qaModule = ALL_MODULES.find((module) => module.id === "qa");
    expect(executionGroup?.tabs).toContain("qa");
    expect(NAV_GROUPS["admin-dev"]).toContain("qa");
    expect(qaModule?.href).toBe("/qa");
    expect(qaModule?.code).toBe("QA");
    const routes = collectRoutes(join(process.cwd(), "src", "app"));
    expect(routes.some((route) => routeMatches(route, "/qa"))).toBe(true);
  });
});
