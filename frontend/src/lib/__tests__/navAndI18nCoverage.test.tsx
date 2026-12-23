import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { moduleHrefMatches } from "../nav/activeMatch";
import { useNavStore, type ShortcutButton } from "../nav/navStore";
import { findActiveSubNavItem, findSubNavGroup } from "../nav/subNavRegistry";
import * as i18nBarrel from "../i18n";
import {
  I18nProvider,
  interpolate,
  STORAGE_KEY,
  useI18n,
  useModuleTranslation,
  useStatusLabel,
  useStatusLabelMap,
  useTranslation,
} from "../i18n";

describe("nav activeMatch, subNavRegistry, and navStore full coverage", () => {
  beforeEach(() => {
    window.localStorage.clear();
    useNavStore.getState().resetToDefault();
    useNavStore.getState().closeMatrix();
  });

  it("matches module hrefs accurately across paths, queries, and tabs", () => {
    expect(moduleHrefMatches("/inbox", "/agents", null)).toBe(false);
    expect(moduleHrefMatches("/inbox", "/inbox", null)).toBe(true);
    expect(moduleHrefMatches("/settings?tab=providers", "/settings", new URLSearchParams("tab=providers"))).toBe(true);
    expect(moduleHrefMatches("/settings?tab=providers", "/settings", new URLSearchParams("tab=mcp"))).toBe(false);
    expect(moduleHrefMatches("/settings?tab=providers", "/settings", null)).toBe(false);
    expect(moduleHrefMatches("/sprint?view=list", "/sprint", new URLSearchParams("view=tree"))).toBe(true);
  });

  it("handles subNavRegistry empty '?' search string cleanly", () => {
    const group = findSubNavGroup("/projects");
    expect(group).not.toBeNull();
    expect(findActiveSubNavItem(group!, "?")).toBeNull();
  });

  it("manages matrix toggle, pinned views, lane context, shortcut buttons, and migration fallbacks", async () => {
    const s = useNavStore.getState();
    expect(s.isMatrixOpen).toBe(false);
    s.toggleMatrix();
    expect(useNavStore.getState().isMatrixOpen).toBe(true);
    s.toggleMatrix();
    expect(useNavStore.getState().isMatrixOpen).toBe(false);

    s.addPinnedView("kanban");
    s.addPinnedView("kanban"); // idempotent
    expect(useNavStore.getState().pinnedViewIds).toEqual(["kanban"]);
    s.removePinnedView("kanban");
    expect(useNavStore.getState().pinnedViewIds).toEqual([]);

    s.setSelectedProjectId("proj-1");
    s.setLaneContext("lane-1", "wt-1", "feat/x");
    // Same project preserves lane context
    s.setSelectedProjectId("proj-1");
    expect(useNavStore.getState().selectedLaneId).toBe("lane-1");
    expect(useNavStore.getState().selectedWorktreeId).toBe("wt-1");
    expect(useNavStore.getState().selectedBranch).toBe("feat/x");
    // Switching project clears lane context
    s.setSelectedProjectId("proj-2");
    expect(useNavStore.getState().selectedLaneId).toBe("");

    const sc1: ShortcutButton = {
      id: "sc-1",
      label: "First",
      icon: "Star",
      href: "/inbox",
      category: "custom",
      createdAt: "2026-12-23T00:00:00Z",
    };
    const sc2: ShortcutButton = {
      id: "sc-2",
      label: "Second",
      icon: "Bot",
      href: "/agents",
      category: "global",
      createdAt: "2026-12-23T00:00:00Z",
    };
    const sc3: ShortcutButton = {
      id: "sc-3",
      label: "Third",
      icon: "Settings",
      href: "/settings",
      category: "utility",
      createdAt: "2026-12-23T00:00:00Z",
    };
    useNavStore.getState().addShortcutButton(sc1);
    useNavStore.getState().addShortcutButton(sc2);
    useNavStore.getState().addShortcutButton(sc3);
    useNavStore.getState().updateShortcutButton("sc-2", { label: "Second Updated" });
    expect(useNavStore.getState().shortcutButtons.find((b) => b.id === "sc-2")?.label).toBe("Second Updated");

    // Reorder subset preserves remaining buttons at the tail
    useNavStore.getState().reorderShortcutButtons(["sc-3", "sc-1"]);
    expect(useNavStore.getState().shortcutButtons.map((b) => b.id)).toEqual(["sc-3", "sc-1", "sc-2"]);

    useNavStore.getState().removeShortcutButton("sc-1");
    expect(useNavStore.getState().shortcutButtons.map((b) => b.id)).toEqual(["sc-3", "sc-2"]);

    // Sidebar items & header tabs add/remove/toggle branches
    useNavStore.getState().addSidebarItem("inbox");
    useNavStore.getState().toggleSidebarItem("inbox");
    expect(useNavStore.getState().sidebarItemIds).not.toContain("inbox");
    useNavStore.getState().toggleSidebarItem("inbox");
    expect(useNavStore.getState().sidebarItemIds).toContain("inbox");
    useNavStore.getState().addHeaderTab("kanban");
    useNavStore.getState().addHeaderTab("kanban");
    useNavStore.getState().removeHeaderTab("kanban");
    expect(useNavStore.getState().headerTabIds).not.toContain("kanban");

    // Corrupted persisted state migration fallback paths
    window.localStorage.setItem(
      "star-nav-store:v2",
      JSON.stringify({
        version: 1,
        state: {
          sidebarItemIds: "not-an-array",
          pinnedViewIds: null,
          headerTabIds: 123,
          shortcutButtons: [
            null,
            { id: "", label: "bad" },
            { id: "ok-1", label: "Ok", icon: "Star", href: "/inbox", category: "custom", createdAt: "now" },
          ],
          sidebarTab: "bogus",
          taskStatusFilter: "bogus",
          selectedProjectId: 42,
          selectedLaneId: 42,
          selectedWorktreeId: 42,
          selectedBranch: 42,
        },
      }),
    );
    await useNavStore.persist.rehydrate();
    const migrated = useNavStore.getState();
    expect(migrated.sidebarTab).toBe("directory");
    expect(migrated.taskStatusFilter).toBe("all");
    expect(migrated.shortcutButtons).toHaveLength(1);
    expect(migrated.shortcutButtons[0].id).toBe("ok-1");

    // Valid persisted string fields in star-nav-store:v2 migration
    window.localStorage.setItem(
      "star-nav-store:v2",
      JSON.stringify({
        version: 1,
        state: {
          sidebarItemIds: ["inbox"],
          pinnedViewIds: ["kanban"],
          headerTabIds: ["kanban"],
          shortcutButtons: [],
          sidebarTab: "aiUpdates",
          taskStatusFilter: "active",
          selectedProjectId: "p-valid",
          selectedLaneId: "l-valid",
          selectedWorktreeId: "w-valid",
          selectedBranch: "main",
          isMatrixOpen: true,
        },
      }),
    );
    await useNavStore.persist.rehydrate();
    const validMig = useNavStore.getState();
    expect(validMig.sidebarTab).toBe("aiUpdates");
    expect(validMig.selectedProjectId).toBe("p-valid");
    expect(validMig.selectedLaneId).toBe("l-valid");
    expect(validMig.selectedWorktreeId).toBe("w-valid");
    expect(validMig.selectedBranch).toBe("main");
    expect(validMig.isMatrixOpen).toBe(false);

    // SSR fallback storage when window is undefined
    vi.resetModules();
    vi.stubGlobal("window", undefined);
    const ssrMod = await import("../nav/navStore");
    expect(ssrMod.useNavStore.getState().sidebarTab).toBe("directory");
    vi.unstubAllGlobals();
  });
});

describe("i18n hooks, provider error resilience, and status labels", () => {
  beforeEach(() => {
    cleanup();
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("exposes expected barrel exports and interpolates templates safely", () => {
    expect(i18nBarrel.DEFAULT_LANGUAGE).toBe("zh-CN");
    expect(i18nBarrel.SUPPORTED_LANGUAGES).toEqual(["zh-CN", "en", "ja"]);
    expect(interpolate("Hello {name}, {missing}!")).toBe("Hello {name}, {missing}!");
    expect(interpolate("Hello {name}, {missing}!", { name: "Star" })).toBe("Hello Star, {missing}!");
    expect(interpolate("Count={n}", { n: 42 })).toBe("Count=42");
  });

  it("throws when useI18n is called outside I18nProvider", () => {
    function BadConsumer() {
      useI18n();
      return null;
    }
    expect(() => render(<BadConsumer />)).toThrow("useI18n must be used inside <I18nProvider>");
  });

  it("survives localStorage errors in I18nProvider cleanly", () => {
    const getSpy = vi.spyOn(window.localStorage, "getItem").mockImplementation(() => {
      throw new Error("storage disabled");
    });
    const setSpy = vi.spyOn(window.localStorage, "setItem").mockImplementation(() => {
      throw new Error("storage disabled");
    });

    function Probe() {
      const { language, setLanguage, tx, t } = useTranslation();
      return (
        <div>
          <span data-testid="lang">{language}</span>
          <span data-testid="interp">{tx("Hi {who}", { who: t.userMenu.signOut })}</span>
          <button onClick={() => setLanguage("en")}>en</button>
        </div>
      );
    }

    render(
      <I18nProvider>
        <Probe />
      </I18nProvider>,
    );
    expect(screen.getByTestId("lang").textContent).toBe("zh-CN");
    expect(screen.getByTestId("interp").textContent).toBe("Hi 退出登录");
    screen.getByText("en").click();
    getSpy.mockRestore();
    setSpy.mockRestore();
  });

  it("translates status labels inside and outside I18nProvider with prettify fallback", () => {
    function StatusProbe() {
      const empty = useStatusLabel("workItem", "");
      const known = useStatusLabel("workItem", "in_progress");
      const unknown = useStatusLabel("workItem", "custom_wait_state");
      const map = useStatusLabelMap("workItem");
      return (
        <div>
          <span data-testid="empty">{empty || "<empty>"}</span>
          <span data-testid="known">{known}</span>
          <span data-testid="unknown">{unknown}</span>
          <span data-testid="map-known">{map.done}</span>
          <span data-testid="map-unknown">{map.custom_map_state}</span>
        </div>
      );
    }

    // Outside provider -> Proxy prettify fallback
    render(<StatusProbe />);
    expect(screen.getByTestId("empty").textContent).toBe("<empty>");
    expect(screen.getByTestId("known").textContent).toBe("in progress");
    expect(screen.getByTestId("unknown").textContent).toBe("custom wait state");
    expect(screen.getByTestId("map-known").textContent).toBe("done");
    expect(screen.getByTestId("map-unknown").textContent).toBe("custom map state");

    cleanup();
    // Inside provider -> localized dictionary + prettify fallback for unknown
    window.localStorage.setItem(STORAGE_KEY, "en");
    render(
      <I18nProvider initialLanguage="en">
        <StatusProbe />
      </I18nProvider>,
    );
    expect(screen.getByTestId("known").textContent).toBe("In Progress");
    expect(screen.getByTestId("unknown").textContent).toBe("custom wait state");
    expect(screen.getByTestId("map-known").textContent).toBe("Done");
    expect(screen.getByTestId("map-unknown").textContent).toBe("custom map state");
  });

  it("falls back through legacy v2 modules namespace and suppresses warn in production", () => {
    function LegacyModuleProbe() {
      const tr = useModuleTranslation({
        id: "agent-view",
        label: "Fallback Label",
        description: "Fallback Desc",
        categoryLabel: "Fallback Cat",
      });
      const trV2 = useModuleTranslation({
        id: "prototype",
        label: "Proto L",
        description: "Proto D",
        categoryLabel: "Proto C",
      });
      const trNema = useModuleTranslation({
        id: "nema",
        label: "Nema L",
        description: "Nema D",
        categoryLabel: "Nema C",
      });
      return (
        <div>
          <span data-testid="legacy-label">{tr.label}</span>
          <span data-testid="v2-label">{trV2.label}</span>
          <span data-testid="nema-label">{trNema.label}</span>
        </div>
      );
    }

    render(
      <I18nProvider initialLanguage="en">
        <LegacyModuleProbe />
      </I18nProvider>,
    );
    expect(screen.getByTestId("legacy-label").textContent).toBeTruthy();

    cleanup();
    // Stored preference wins over initialLanguage prop & logs dev warn for missing module
    window.localStorage.setItem(STORAGE_KEY, "ja");
    function LanguageSwitchProbe() {
      const { language, t } = useTranslation();
      const missingTr = useModuleTranslation({
        id: "unknown_cov_module",
        label: "Fallback L",
        description: "Fallback D",
        categoryLabel: "Fallback C",
      });
      const legacyTr = useModuleTranslation(undefined);
      return (
        <div>
          <span data-testid="stored-lang">{language}</span>
          <span data-testid="signout-ja">{t.userMenu.signOut}</span>
          <span data-testid="missing-tr">{missingTr.label}</span>
          <span data-testid="empty-tr">{legacyTr.label || "empty"}</span>
        </div>
      );
    }
    const devWarn = vi.spyOn(console, "warn").mockImplementation(() => {});
    render(
      <I18nProvider initialLanguage="zh-CN">
        <LanguageSwitchProbe />
      </I18nProvider>,
    );
    expect(screen.getByTestId("stored-lang").textContent).toBe("ja");
    expect(screen.getByTestId("missing-tr").textContent).toBe("Fallback L");
    expect(screen.getByTestId("empty-tr").textContent).toBe("empty");
    expect(devWarn).toHaveBeenCalled();

    cleanup();
    vi.stubEnv("NODE_ENV", "production");
    devWarn.mockClear();
    function MissingModuleProbe() {
      const tr = useModuleTranslation({
        id: "nonexistent-module-id",
        label: "Raw Label",
        description: "Raw Desc",
        categoryLabel: "Raw Cat",
      });
      return <span data-testid="prod-label">{tr.label}</span>;
    }
    render(
      <I18nProvider initialLanguage="en">
        <MissingModuleProbe />
      </I18nProvider>,
    );
    expect(screen.getByTestId("prod-label").textContent).toBe("Raw Label");
    expect(devWarn).not.toHaveBeenCalled();
  });
});
