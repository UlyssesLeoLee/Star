import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { MODULE_MAP } from "./registry";

const APP_DIR = path.resolve(process.cwd(), "src", "app");

function hasAppShellMount(routePath: string): boolean {
  const clean = routePath.split("?")[0].replace(/^\/+/, "");
  if (!clean) return true;

  // 1. Inside (app) route group
  const appGroupPage = path.join(APP_DIR, "(app)", clean, "page.tsx");
  if (fs.existsSync(appGroupPage)) return true;

  // 2. Direct page.tsx or any ancestor layout.tsx mounts AppShell
  const segments = clean.split("/");
  const directPage = path.join(APP_DIR, ...segments, "page.tsx");
  if (fs.existsSync(directPage) && fs.readFileSync(directPage, "utf-8").includes("AppShell")) {
    return true;
  }

  for (let i = segments.length; i >= 1; i -= 1) {
    const layoutPath = path.join(APP_DIR, ...segments.slice(0, i), "layout.tsx");
    if (fs.existsSync(layoutPath) && fs.readFileSync(layoutPath, "utf-8").includes("AppShell")) {
      return true;
    }
  }
  return false;
}

describe("Navigation module AppShell top-nav guard", () => {
  it("mounts AppShell on every registered MODULE_MAP route so top navigation never disappears", () => {
    const uniqueRoutes = Array.from(
      new Set(Object.values(MODULE_MAP).map((m) => m.href.split("?")[0])),
    );
    const missing = uniqueRoutes.filter((route) => !hasAppShellMount(route));
    expect(missing).toEqual([]);
  });
});
