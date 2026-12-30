import { describe, it, expect, vi, beforeEach } from "vitest";
import AgentWindowsConsolidatedRedirect from "./page";

const mockRedirect = vi.fn();
vi.mock("next/navigation", () => ({
  redirect: (url: string) => mockRedirect(url),
}));

describe("AgentWindowsPage consolidated redirect", () => {
  beforeEach(() => {
    mockRedirect.mockClear();
  });

  it("redirects consolidated /agent-windows route to /agents", () => {
    AgentWindowsConsolidatedRedirect();
    expect(mockRedirect).toHaveBeenCalledTimes(1);
    expect(mockRedirect).toHaveBeenCalledWith("/agents");
  });
});
