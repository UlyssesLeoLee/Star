// SPDX-License-Identifier: MIT OR Apache-2.0
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n";
import GitManagementPage from "../page";
import { useGitModuleStore } from "@/lib/runtime/gitModuleStore";

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: { children: React.ReactNode; href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

describe("GitManagementPage", () => {
  beforeEach(() => {
    useGitModuleStore.setState({ repos: [], logs: [] });
  });

  it("renders three dedicated Git tabs and switches cleanly", () => {
    render(
      <I18nProvider>
        <GitManagementPage />
      </I18nProvider>,
    );
    expect(screen.getByTestId("git-management-page")).toBeInTheDocument();
    expect(screen.getByTestId("git-panel-repos")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("git-tab-branches"));
    expect(screen.getByTestId("git-panel-branches")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("git-tab-bindings"));
    expect(screen.getByTestId("git-panel-bindings")).toBeInTheDocument();
  });

  it("displays managed repository records and allows removal", () => {
    useGitModuleStore.getState().upsertRepo({
      fullName: "UlyssesLeoLee/a2a-office",
      htmlUrl: "https://github.com/UlyssesLeoLee/a2a-office",
      visibility: "private",
      defaultBranch: "main",
      branches: ["feat/a2a-docs"],
      projectName: "A2A办公软件开发项目",
    });

    render(
      <I18nProvider>
        <GitManagementPage />
      </I18nProvider>,
    );
    expect(screen.getByText("UlyssesLeoLee/a2a-office")).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("移除 UlyssesLeoLee/a2a-office"));
    expect(screen.queryByText("UlyssesLeoLee/a2a-office")).not.toBeInTheDocument();
  });
});
