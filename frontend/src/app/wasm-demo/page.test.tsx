import { describe, it, expect, vi, beforeEach } from "vitest";
import WasmDemoRedirect from "./page";

const mockRedirect = vi.fn();
vi.mock("next/navigation", () => ({
  redirect: (url: string) => mockRedirect(url),
}));

describe("WasmDemoPage", () => {
  beforeEach(() => {
    mockRedirect.mockClear();
  });

  it("redirects consolidated /wasm-demo route to /ops", () => {
    WasmDemoRedirect();
    expect(mockRedirect).toHaveBeenCalledTimes(1);
    expect(mockRedirect).toHaveBeenCalledWith("/ops");
  });
});
