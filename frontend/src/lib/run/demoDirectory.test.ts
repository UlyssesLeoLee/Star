/*
@cypher schema=1 source_sha256=0000000000000000000000000000000000000000000000000000000000000000
MERGE (self:File {path:"frontend/src/lib/run/demoDirectory.test.ts"})
MERGE (suite:Symbol {id:"frontend/src/lib/run/demoDirectory.test.ts::demo directory separation",kind:"test_suite"})
MERGE (self)-[:DEFINES]->(suite)
@endcypher
*/
// demoDirectory 演示目录独立模块回归 (P0-lane 2026-11-20)
import { describe, expect, it } from "vitest";
import {
  DEMO_RUN_DIRECTORY_SOURCE,
  demoRunDirectoryPayload,
  demoRunDirectoryPayloadIsValid,
} from "./demoDirectory";

describe("demoDirectory (Physis 测试 mock 已清空)", () => {
  it("默认返回空目录 payload 且结构合法", () => {
    const payload = demoRunDirectoryPayload();
    expect(demoRunDirectoryPayloadIsValid(payload)).toBe(true);
    expect(payload.projects).toEqual([]);
    expect(payload.lanes).toEqual([]);
    expect(payload.worktrees).toEqual([]);
  });

  it("每次返回新对象引用", () => {
    const first = demoRunDirectoryPayload();
    const second = demoRunDirectoryPayload();
    expect(first).not.toBe(second);
  });

  it("数据来源标记与真实 API 来源分离", () => {
    expect(DEMO_RUN_DIRECTORY_SOURCE).toBe("demo-directory");
  });

  it("非法 payload 被拒绝 (悬空引用)", () => {
    expect(demoRunDirectoryPayloadIsValid({ projects: [], lanes: [], worktrees: [] })).toBe(true);
    expect(
      demoRunDirectoryPayloadIsValid({
        projects: [],
        lanes: [],
        worktrees: [
          {
            id: "00000000-0000-4000-8000-0000000000f1",
            tenant_id: "00000000-0000-4000-8000-0000000000d0",
            project_id: "00000000-0000-4000-8000-00000000dead",
            name: "orphan",
            branch: "main",
            base_branch: "main",
            status: "active",
            lock_version: 1,
            last_event_at: "2026-12-26T00:00:00.000Z",
            created_at: "2026-12-26T00:00:00.000Z",
          },
        ],
      }),
    ).toBe(false);
  });
});
