/*
@cypher schema=1 source_sha256=f8b546ff1880e79c18bc14e11409692a01dd034c64a42b29ebe9d9b43dc2af41
MERGE (self:File {path:"frontend/src/components/nav/__tests__/SidebarShortcuts.test.tsx"})
MERGE (suite:Symbol {id:"frontend/src/components/nav/__tests__/SidebarShortcuts.test.tsx::SidebarShortcuts behavior and localization",kind:"suite"})
MERGE (comp:Symbol {id:"frontend/src/components/nav/SidebarShortcuts.tsx::SidebarShortcuts",kind:"component"})
MERGE (self)-[:DEFINES]->(suite)
MERGE (self)-[:IMPORTS]->(comp)
MERGE (suite)-[:TESTS]->(comp)
@endcypher
*/

import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { SidebarShortcuts } from "../SidebarShortcuts";
import { useNavStore } from "@/lib/nav/navStore";
import { I18nProvider } from "@/lib/i18n";

describe("SidebarShortcuts behavior and localization", () => {
  beforeEach(() => {
    window.localStorage.clear();
    useNavStore.getState().resetToDefault();
    useNavStore.setState({
      sidebarItemIds: ["team", "nema", "canvas", "review", "notification", "collaboration"],
      shortcutButtons: [],
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("toggles open/close across click, hover, and Escape without React Hook errors", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    render(
      <I18nProvider initialLanguage="zh-CN">
        <SidebarShortcuts />
      </I18nProvider>,
    );

    const trigger = screen.getByTestId("sidebar-shortcuts-trigger");
    const panel = screen.getByTestId("sidebar-shortcuts-panel");
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(panel).toHaveAttribute("hidden");

    // Repeated click open/close cycles must toggle visibility without React Hook errors
    for (let i = 0; i < 3; i += 1) {
      fireEvent.click(trigger);
      expect(trigger).toHaveAttribute("aria-expanded", "true");
      expect(panel).not.toHaveAttribute("hidden");
      expect(screen.getByTestId("sidebar-pinned-modules")).toBeInTheDocument();

      fireEvent.click(trigger);
      expect(trigger).toHaveAttribute("aria-expanded", "false");
      expect(panel).toHaveAttribute("hidden");
    }

    // Hover + Escape keyboard dismissal
    const root = screen.getByTestId("sidebar-shortcuts");
    fireEvent.pointerEnter(root, { pointerType: "mouse" });
    expect(panel).not.toHaveAttribute("hidden");

    fireEvent.keyDown(root, { key: "Escape" });
    expect(panel).toHaveAttribute("hidden");

    const hookErrors = errorSpy.mock.calls.filter((args) =>
      args.some((arg) => String(arg).includes("Hook") || String(arg).includes("Rendered more hooks")),
    );
    expect(hookErrors).toEqual([]);
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it("renders localized labels for all pinned navModules without missing i18n warnings", () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    render(
      <I18nProvider initialLanguage="zh-CN">
        <SidebarShortcuts />
      </I18nProvider>,
    );
    fireEvent.click(screen.getByTestId("sidebar-shortcuts-trigger"));

    expect(screen.getByTestId("sidebar-item-team")).toHaveTextContent("团队");
    expect(screen.getByTestId("sidebar-item-nema")).toHaveTextContent("NEMA 任务");
    expect(screen.getByTestId("sidebar-item-canvas")).toHaveTextContent("无限画布");
    expect(screen.getByTestId("sidebar-item-review")).toHaveTextContent("审核中心");
    expect(screen.getByTestId("sidebar-item-notification")).toHaveTextContent("站内通知");
    expect(screen.getByTestId("sidebar-item-collaboration")).toHaveTextContent("协同工作区");

    expect(warnSpy).not.toHaveBeenCalled();
  });
});
