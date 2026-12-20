import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import LoginPage from "../page";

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
});
