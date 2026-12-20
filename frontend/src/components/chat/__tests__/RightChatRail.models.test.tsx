import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { RightChatRail } from "../RightChatRail";
import { I18nProvider } from "@/lib/i18n";
import { BUILTIN_PROVIDERS, useProviderStore } from "@/lib/providers/providerStore";

describe("RightChatRail dynamic provider models", () => {
  beforeEach(() => {
    Element.prototype.scrollTo = vi.fn();
    localStorage.setItem("star-chat-rail-open", "1");
    useProviderStore.setState({
      doubaoSession: {
        connected: true,
        accountId: "dbw_1",
        accountName: "豆包测试",
        workspaceName: "默认",
        authMode: "token",
        baseUrl: "https://ark.cn-beijing.volces.com/api/v3",
        issuedAt: 1,
        expiresAt: Date.now() + 60_000,
        hasToken: true,
      },
      doubaoModels: [
        {
          id: "doubao-seed-1.6",
          name: "Doubao Seed 1.6",
          enabled: true,
          capabilities: ["chat", "tools"],
        },
      ],
      workbuddySession: {
        connected: true,
        accountId: "wb_1",
        accountName: "WorkBuddy测试",
        workspaceName: "默认",
        authMode: "token",
        baseUrl: "https://api.workbuddy.ai/v1",
        issuedAt: 1,
        expiresAt: Date.now() + 60_000,
        hasToken: true,
      },
      workbuddyModels: [
        {
          id: "workbuddy-pro",
          name: "WorkBuddy Pro",
          enabled: true,
          capabilities: ["chat", "thinking"],
        },
      ],
      providers: [
        ...BUILTIN_PROVIDERS,
        {
          id: "custom-qwen",
          name: "通义千问",
          protocol: "openai_compatible",
          baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
          authMode: "api_key",
          keyPreview: "sk-***123",
          enabled: true,
          builtin: false,
          createdAt: "2026-12-18",
          models: [{ id: "qwen-max", name: "qwen-max", enabled: true }],
        },
      ],
    });
  });

  it("includes logged-in Doubao Work, WorkBuddy, and custom provider models in model selector", () => {
    render(
      <I18nProvider>
        <RightChatRail />
      </I18nProvider>,
    );
    const select = screen.getByTestId("chat-rail-model") as HTMLSelectElement;
    const values = Array.from(select.options).map((o) => o.value);
    expect(values).toContain("doubao-seed-1.6");
    expect(values).toContain("workbuddy-pro");
    expect(values).toContain("qwen-max");
  });
});
