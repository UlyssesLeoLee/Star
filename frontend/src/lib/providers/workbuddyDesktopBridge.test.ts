import { afterEach, describe, expect, it, vi } from "vitest";
import {
  probeWorkbuddyDesktop,
  WORKBUDDY_DESKTOP_STORAGE_KEY,
} from "./workbuddyDesktopBridge";

describe("workbuddyDesktopBridge", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(WORKBUDDY_DESKTOP_STORAGE_KEY);
    }
  });

  it("auto-detects running local WorkBuddy desktop HTTP endpoint and parses all models", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url === "http://127.0.0.1:18080/v1/models") {
        return new Response(
          JSON.stringify({
            data: [
              { id: "workbuddy-pro", name: "WorkBuddy Pro", context_window: 200000 },
              { id: "workbuddy-coder", name: "WorkBuddy Coder", context_window: 200000 },
              { id: "deepseek-r1-wb", name: "DeepSeek R1 (WorkBuddy)" },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      throw new Error("ECONNREFUSED");
    });

    const result = await probeWorkbuddyDesktop({ timeoutMs: 200 });
    expect(fetchMock).toHaveBeenCalled();
    expect(result.detected).toBe(true);
    expect(result.source).toBe("desktop_http");
    expect(result.endpoint).toBe("http://127.0.0.1:18080/v1");
    expect(result.models.map((m) => m.id)).toEqual([
      "workbuddy-pro",
      "workbuddy-coder",
      "deepseek-r1-wb",
    ]);
  });

  it("falls back to local runtime bridge when HTTP ports are closed", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url === "http://127.0.0.1:8081/api/v1/runtime/agents") {
        return new Response(
          JSON.stringify({
            agents: [{ id: "workbuddy", status: "detected", path: "C:\\WorkBuddy\\workbuddy.exe" }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      throw new Error("ECONNREFUSED");
    });

    const result = await probeWorkbuddyDesktop({ timeoutMs: 200 });
    expect(result.detected).toBe(true);
    expect(result.source).toBe("local_runtime");
    expect(result.models.length).toBeGreaterThanOrEqual(3);
  });

  it("marks running desktop endpoint returning 401 as detected + authRequired with hy-4.1-flash", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url === "http://127.0.0.1:39099/v1/models") {
        return new Response(JSON.stringify({ error: "unauthorized" }), { status: 401 });
      }
      throw new Error("ECONNREFUSED");
    });

    const result = await probeWorkbuddyDesktop({ timeoutMs: 200 });
    expect(result.detected).toBe(true);
    expect(result.authRequired).toBe(true);
    expect(result.endpoint).toBe("http://127.0.0.1:39099/v1");
    expect(result.models.some((m) => m.id === "hy-4.1-flash")).toBe(true);
  });
});
