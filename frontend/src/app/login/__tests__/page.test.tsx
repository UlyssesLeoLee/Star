import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import LoginPage, { resolveSafeNextPath } from "../page";
import { useProviderStore } from "@/lib/providers/providerStore";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));

vi.mock("next/script", () => ({
  default: () => null,
}));

describe("LoginPage", () => {
  beforeEach(() => {
    window.history.replaceState({}, "", "/login");
  });

  it("renders functional login controls without unnecessary product/feature descriptions", () => {
    render(<LoginPage />);

    expect(screen.getByTestId("login-page")).toBeInTheDocument();
    expect(screen.getByTestId("login-auto-login-checkbox")).toBeInTheDocument();
    expect(screen.getByTestId("login-missing-client-id")).toBeInTheDocument();
    expect(screen.getByTestId("china-provider-login-section")).toBeInTheDocument();

    // Toggling auto-login reveals retention selector
    fireEvent.click(screen.getByTestId("login-auto-login-checkbox"));
    expect(screen.getByTestId("login-retention-select")).toBeInTheDocument();

    // Unnecessary marketing/feature descriptions must not appear
    const text = document.body.textContent ?? "";
    expect(text).not.toContain("Project → Lane → Worktree → Branch");
    expect(text).not.toContain("隔离工作区、IPA 工程流程与任务卡全链路追踪");
    expect(text).not.toContain("无限画布 & LangGraph 编排");
    expect(text).not.toContain("可视化 StateGraph 拓扑、检查点时间旅行与并发冲突保护");
    expect(text).not.toContain("严格会话边界与过期锁屏");
    expect(text).not.toContain("未登录禁止访问内部页面；自动登录到期后自动回退登录页");
  });

  it("provides Google-matched China-edition Doubao and WorkBuddy login buttons, model import, and auto-refresh", () => {
    render(<LoginPage />);

    expect(screen.getByTestId("login-doubao-oauth-btn")).toHaveTextContent(
      "使用 豆包（中国版）账号继续",
    );
    expect(screen.getByTestId("login-workbuddy-oauth-btn")).toHaveTextContent(
      "使用 WorkBuddy（中国版）账号继续",
    );

    // Open Doubao CN token form and verify China-edition default URL
    fireEvent.click(screen.getByTestId("login-doubao-token-toggle"));
    expect(screen.getByDisplayValue("https://ark.cn-beijing.volces.com/api/v3")).toBeInTheDocument();

    // Open WorkBuddy CN token form and verify China-edition default URL
    fireEvent.click(screen.getByTestId("login-workbuddy-token-toggle"));
    expect(screen.getByDisplayValue("https://api.workbuddy.cn/v1")).toBeInTheDocument();

    // Verify bulk model import & auto-refresh state in providerStore
    const imported = useProviderStore.getState().importDoubaoModels([
      { id: "ep-2026-doubao-cn-custom", name: "ep-2026-doubao-cn-custom" },
    ]);
    expect(imported).toBe(1);
    expect(
      useProviderStore.getState().doubaoModels.some((m) => m.id === "ep-2026-doubao-cn-custom"),
    ).toBe(true);
    expect(useProviderStore.getState().doubaoAutoRefresh).toBe(true);
  });

  it("blocks backslash and control-char open redirects in resolveSafeNextPath", () => {
    expect(resolveSafeNextPath("/inbox")).toBe("/inbox");
    expect(resolveSafeNextPath("/projects?tab=active")).toBe("/projects?tab=active");
    expect(resolveSafeNextPath("/\\evil.com")).toBe("/inbox");
    expect(resolveSafeNextPath("//evil.com")).toBe("/inbox");
    expect(resolveSafeNextPath("/login?next=/inbox")).toBe("/inbox");
    expect(resolveSafeNextPath("/inbox\r\nevil")).toBe("/inbox");
  });
});
