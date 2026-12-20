import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  BUILTIN_PROVIDERS,
  selectAvailableModels,
  useProviderStore,
} from "../providerStore";

describe("useProviderStore", () => {
  beforeEach(() => {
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
      providers: BUILTIN_PROVIDERS,
    });
    vi.restoreAllMocks();
  });

  it("automatically exposes Doubao Work models after login and removes them on logout", async () => {
    const mockFetch = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/api/providers/doubao/login")) {
        return new Response(
          JSON.stringify({
            session: {
              connected: true,
              accountId: "dbw_1",
              accountName: "豆包测试",
              workspaceName: "研发空间",
              authMode: "token",
              baseUrl: "https://ark.cn-beijing.volces.com/api/v3",
              issuedAt: 1,
              expiresAt: Date.now() + 60_000,
              hasToken: true,
            },
            models: [
              {
                id: "doubao-seed-1.6",
                name: "Doubao Seed 1.6",
                provider: "doubao-work",
                contextWindow: 256000,
                capabilities: ["chat", "tools"],
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.includes("/api/providers/doubao/session")) {
        return new Response(
          JSON.stringify({ session: { connected: false } }),
          { status: 200 },
        );
      }
      return new Response("{}", { status: 404 });
    });

    expect(
      selectAvailableModels(useProviderStore.getState()).some(
        (m) => m.id === "doubao-seed-1.6",
      ),
    ).toBe(false);

    await useProviderStore.getState().loginDoubaoToken({
      accountName: "豆包测试",
      accessToken: "test-token-1234",
    });

    const afterLogin = selectAvailableModels(useProviderStore.getState());
    expect(afterLogin.some((m) => m.id === "doubao-seed-1.6" && m.source === "doubao_work")).toBe(true);

    await useProviderStore.getState().logoutDoubaoWork();
    const afterLogout = selectAvailableModels(useProviderStore.getState());
    expect(afterLogout.some((m) => m.id === "doubao-seed-1.6")).toBe(false);
    expect(mockFetch).toHaveBeenCalled();
  });

  it("supports adding custom LLM providers and extra models with masked key previews", () => {
    const added = useProviderStore.getState().addProvider({
      name: "通义千问",
      protocol: "openai_compatible",
      baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
      authMode: "api_key",
      apiKey: "sk-qwen-secret-9988",
      models: [{ id: "qwen-max" }],
    });

    expect(added.keyPreview).toBe("sk-***988");
    expect(added.keyPreview).not.toContain("secret");

    useProviderStore.getState().addModelToProvider(added.id, { id: "qwen-coder-plus" });

    const available = selectAvailableModels(useProviderStore.getState());
    expect(available.some((m) => m.id === "qwen-max" && m.providerName === "通义千问")).toBe(true);
    expect(available.some((m) => m.id === "qwen-coder-plus" && m.providerName === "通义千问")).toBe(true);

    useProviderStore.getState().removeProvider(added.id);
    const afterRemove = selectAvailableModels(useProviderStore.getState());
    expect(afterRemove.some((m) => m.id === "qwen-max")).toBe(false);
  });

  it("automatically exposes WorkBuddy models after login and removes them on logout", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/api/providers/workbuddy/login")) {
        return new Response(
          JSON.stringify({
            session: {
              connected: true,
              accountId: "wb_1",
              accountName: "WorkBuddy测试",
              workspaceName: "研发空间",
              authMode: "token",
              baseUrl: "https://api.workbuddy.ai/v1",
              issuedAt: 1,
              expiresAt: Date.now() + 60_000,
              hasToken: true,
            },
            models: [
              {
                id: "workbuddy-pro",
                name: "WorkBuddy Pro",
                provider: "workbuddy",
                contextWindow: 200000,
                capabilities: ["chat", "thinking", "tools"],
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.includes("/api/providers/workbuddy/session")) {
        return new Response(
          JSON.stringify({ session: { connected: false } }),
          { status: 200 },
        );
      }
      return new Response("{}", { status: 404 });
    });

    expect(
      selectAvailableModels(useProviderStore.getState()).some(
        (m) => m.id === "workbuddy-pro",
      ),
    ).toBe(false);

    await useProviderStore.getState().loginWorkbuddyToken({
      accountName: "WorkBuddy测试",
      accessToken: "wb-token-1234",
    });

    const afterLogin = selectAvailableModels(useProviderStore.getState());
    expect(afterLogin.some((m) => m.id === "workbuddy-pro" && m.source === "workbuddy")).toBe(true);

    await useProviderStore.getState().logoutWorkbuddy();
    const afterLogout = selectAvailableModels(useProviderStore.getState());
    expect(afterLogout.some((m) => m.id === "workbuddy-pro")).toBe(false);
  });

  it("retries account session hydration after a transient failure", async () => {
    useProviderStore.setState({ sessionsHydrated: false });
    let shouldFail = true;
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
      if (shouldFail) {
        return new Response("down", { status: 503 });
      }
      return new Response(JSON.stringify({ session: { connected: false } }), { status: 200 });
    });

    await useProviderStore.getState().ensureAccountSessionsHydrated();
    expect(useProviderStore.getState().sessionsHydrated).toBe(false);

    shouldFail = false;
    await useProviderStore.getState().ensureAccountSessionsHydrated();
    expect(useProviderStore.getState().sessionsHydrated).toBe(true);
  });
});
