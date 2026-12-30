/*
@cypher schema=1 source_sha256=0000000000000000000000000000000000000000000000000000000000000000
MERGE (self:File {path:"frontend/src/lib/run/useFallbackRunDirectory.test.ts"})
MERGE (hook:Symbol {id:"frontend/src/lib/run/useFallbackRunDirectory.ts::useFallbackRunDirectory",kind:"function"})
MERGE (test:Symbol {id:"frontend/src/lib/run/useFallbackRunDirectory.test.ts::fallback-directory-bootstrap",kind:"test"})
MERGE (test)-[:TESTS]->(hook)
@endcypher
*/
// 降级目录引导回归 (per 2026-11-19: Project 导航应是树形结构, 不能只剩文字;
//  P0-lane 2026-11-20: 数据源改为独立演示模块 demoDirectory.ts, 不再走网络)
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { useFallbackRunDirectory } from "./useFallbackRunDirectory";
import { useStore } from "@/lib/store";
import { demoRunDirectoryPayload } from "./demoDirectory";

vi.mock("@/mocks/real-mode", () => ({
  isRealMode: vi.fn(() => false),
}));
import { isRealMode } from "@/mocks/real-mode";

const emptyDirectory = { projects: [], lanes: [], worktrees: [] };
const demoPayload = demoRunDirectoryPayload();

beforeEach(() => {
  useStore.setState(emptyDirectory);
  vi.mocked(isRealMode).mockReturnValue(false);
});

afterEach(() => {
  vi.restoreAllMocks();
  useStore.setState(emptyDirectory);
});

describe("useFallbackRunDirectory (Physis mock removed)", () => {
  it("store 为空时不注入 Physis 等演示数据，保持干净初始态", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    renderHook(() => useFallbackRunDirectory());
    await new Promise((r) => setTimeout(r, 30));
    expect(useStore.getState().projects.length).toBe(0);
    expect(useStore.getState().lanes.length).toBe(0);
    expect(useStore.getState().worktrees.length).toBe(0);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("real-mode 开启时绝不注入演示数据", async () => {
    vi.mocked(isRealMode).mockReturnValue(true);
    renderHook(() => useFallbackRunDirectory());
    await new Promise((r) => setTimeout(r, 30));
    expect(useStore.getState().projects.length).toBe(0);
    expect(useStore.getState().lanes.length).toBe(0);
    expect(useStore.getState().worktrees.length).toBe(0);
  });
});
