import { beforeEach, describe, expect, it } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ProvidersSettingsPanel } from "../ProvidersSettingsPanel";
import { __resetLlmMockState } from "@/mocks/handlers/providers-llm";
import {
  BUILTIN_PROVIDERS,
  selectAvailableModels,
  useProviderStore,
} from "@/lib/providers/providerStore";

describe("ProvidersSettingsPanel", () => {
  beforeEach(() => {
    __resetLlmMockState();
    useProviderStore.setState({
      doubaoSession: {
        connected: false,
        accountId: null,
        accountName: null,
        workspaceName: null,
        authMode: null,
        baseUrl: null,
        issuedAt: null,
        expiresAt: null,
        hasToken: false,
      },
      doubaoModels: [],
      doubaoLoading: false,
      doubaoError: null,
      workbuddySession: {
        connected: false,
        accountId: null,
        accountName: null,
        workspaceName: null,
        authMode: null,
        baseUrl: null,
        issuedAt: null,
        expiresAt: null,
        hasToken: false,
      },
      workbuddyModels: [],
      workbuddyLoading: false,
      workbuddyError: null,
      googleSession: {
        connected: false,
        accountId: null,
        accountName: null,
        workspaceName: null,
        authMode: null,
        baseUrl: null,
        issuedAt: null,
        expiresAt: null,
        hasToken: false,
      },
      googleModels: [],
      googleLoading: false,
      googleError: null,
      providers: BUILTIN_PROVIDERS,
    });
  });

  it("renders Doubao Work login card and allows adding a custom LLM provider and inline model", async () => {
    render(<ProvidersSettingsPanel />);

    expect(screen.getByTestId("doubao-login-card")).toBeInTheDocument();
    expect(screen.getByTestId("doubao-status-badge")).toHaveTextContent("未登录");

    // Token login flow
    fireEvent.click(screen.getByTestId("doubao-token-toggle-btn"));
    fireEvent.change(screen.getByTestId("doubao-token-input"), {
      target: { value: "ark-token-demo" },
    });
    fireEvent.submit(screen.getByTestId("doubao-token-login-form"));

    await waitFor(() => {
      expect(screen.getByTestId("doubao-models-list")).toBeInTheDocument();
      expect(screen.getByTestId("doubao-model-doubao-seed-1.6")).toBeInTheDocument();
    });

    // Add custom provider
    fireEvent.click(screen.getByTestId("add-provider-btn"));
    fireEvent.change(screen.getByTestId("new-provider-name"), {
      target: { value: "智谱 GLM" },
    });
    fireEvent.change(screen.getByTestId("new-provider-baseurl"), {
      target: { value: "https://open.bigmodel.cn/api/paas/v4" },
    });
    fireEvent.change(screen.getByTestId("new-provider-models"), {
      target: { value: "glm-4-plus, glm-z1-air" },
    });
    fireEvent.submit(screen.getByTestId("add-provider-form"));

    await waitFor(() => {
      const available = selectAvailableModels(useProviderStore.getState());
      expect(available.some((m) => m.id === "glm-4-plus")).toBe(true);
      expect(available.some((m) => m.id === "glm-z1-air")).toBe(true);
    });

    // Inline add model to built-in OpenAI
    fireEvent.change(screen.getByTestId("provider-add-model-input-openai"), {
      target: { value: "gpt-4.1" },
    });
    fireEvent.click(screen.getByTestId("provider-add-model-btn-openai"));

    expect(
      selectAvailableModels(useProviderStore.getState()).some((m) => m.id === "gpt-4.1"),
    ).toBe(true);

    // WorkBuddy token login flow
    expect(screen.getByTestId("workbuddy-login-card")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("workbuddy-token-toggle-btn"));
    fireEvent.change(screen.getByTestId("workbuddy-token-input"), {
      target: { value: "wb-token-demo" },
    });
    fireEvent.submit(screen.getByTestId("workbuddy-token-login-form"));

    await waitFor(() => {
      expect(screen.getByTestId("workbuddy-models-list")).toBeInTheDocument();
      expect(screen.getByTestId("workbuddy-model-workbuddy-pro")).toBeInTheDocument();
    });

    // Clicking Google Gemini primary button opens key configuration form directly
    fireEvent.click(screen.getByTestId("google-oauth-login-btn"));
    expect(screen.getByTestId("google-token-login-form")).toBeInTheDocument();
  });
});
