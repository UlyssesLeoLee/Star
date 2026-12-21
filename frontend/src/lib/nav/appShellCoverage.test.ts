import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { MODULE_MAP } from "./registry";

const APP_DIR = path.resolve(process.cwd(), "src", "app");

const STANDALONE_ROUTE_ALLOWLIST = new Set([
  "/",
  "/login",
  "/offline",
  "/invitations/accept",
  "/local-backend-admin",
  "/terminal-stack-demo",
  "/wasm-demo",
]);

const APPSHELL_RENDER_PATTERN =
  /<AppShell\b|<FullBleedAppShellLayout\b|export\s+\{\s*default\s*\}\s+from\s+["']@\/components\/FullBleedAppShellLayout["']/;

function fileMountsAppShell(filePath: string): boolean {
  if (!fs.existsSync(filePath)) return false;
  return APPSHELL_RENDER_PATTERN.test(fs.readFileSync(filePath, "utf-8"));
}

function hasAppShellMount(routePath: string): boolean {
  const clean = routePath.split("?")[0].replace(/^\/+/, "");
  if (!clean) return true;

  // 1. Inside (app) route group (inherits (app)/layout.tsx)
  const appGroupPage = path.join(APP_DIR, "(app)", clean, "page.tsx");
  if (fs.existsSync(appGroupPage)) return true;

  // 2. Direct page.tsx or any ancestor layout.tsx mounts AppShell
  const segments = clean.split("/");
  const directPage = path.join(APP_DIR, ...segments, "page.tsx");
  if (fileMountsAppShell(directPage)) return true;

  for (let i = segments.length; i >= 1; i -= 1) {
    const layoutPath = path.join(APP_DIR, ...segments.slice(0, i), "layout.tsx");
    if (fileMountsAppShell(layoutPath)) return true;
  }
  return false;
}

function collectAllAppRoutes(dir: string, segments: string[] = []): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (entry.name === "api") continue;
      const nextSegments = entry.name.startsWith("(") && entry.name.endsWith(")")
        ? segments
        : [...segments, entry.name];
      results.push(...collectAllAppRoutes(path.join(dir, entry.name), nextSegments));
    } else if (entry.isFile() && entry.name === "page.tsx") {
      results.push(`/${segments.join("/")}`);
    }
  }
  return results;
}

describe("Navigation module AppShell top-nav guard", () => {
  it("mounts AppShell on every registered MODULE_MAP route", () => {
    const uniqueRoutes = Array.from(
      new Set(Object.values(MODULE_MAP).map((m) => m.href.split("?")[0])),
    );
    const missing = uniqueRoutes.filter((route) => !hasAppShellMount(route));
    expect(missing).toEqual([]);
  });

  it("mounts AppShell on every non-allowlisted page.tsx under src/app", () => {
    const allRoutes = collectAllAppRoutes(APP_DIR);
    const missing = allRoutes.filter(
      (route) => !STANDALONE_ROUTE_ALLOWLIST.has(route) && !hasAppShellMount(route),
    );
    expect(missing).toEqual([]);
  });
});
