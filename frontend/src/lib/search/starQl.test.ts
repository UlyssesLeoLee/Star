// SPDX-License-Identifier: MIT OR Apache-2.0
import { describe, expect, it } from "vitest";
import { filterWorkItemsByStarQl, parseStarQl } from "./starQl";
import type { WorkItem } from "@/types/ids";

const ITEMS: WorkItem[] = [
  {
    id: "wi-1",
    tenant_id: "ten-1",
    project_id: "prj-a2a",
    key: "A2A-1",
    title: "OAuth Scope 要件定义书",
    kind: "task",
    status: "blocked",
    priority: "p0",
    assignee_id: "bot-claude",
    reporter_id: "usr-1",
    branch_name: "feat/a2a-docs",
    labels: ["ipa", "security"],
    created_at: "2026-12-26T00:00:00Z",
    updated_at: "2026-12-26T00:00:00Z",
  },
  {
    id: "wi-2",
    tenant_id: "ten-1",
    project_id: "prj-other",
    key: "OTH-2",
    title: "UI polish",
    kind: "bug",
    status: "done",
    priority: "p3",
    reporter_id: "usr-1",
    labels: ["ui"],
    created_at: "2026-12-26T00:00:00Z",
    updated_at: "2026-12-26T00:00:00Z",
  },
];

describe("STAR-QL structured filter", () => {
  it("parses multi-value tokens and free text", () => {
    const ast = parseStarQl("project:A2A status:blocked,review priority:p0 @claude oauth");
    expect(ast.project).toBe("a2a");
    expect(ast.status).toEqual(["blocked", "review"]);
    expect(ast.priority).toEqual(["p0"]);
    expect(ast.textTerms).toEqual(["@claude", "oauth"]);
  });

  it("filters work items across project, status, assignee, branch, label, and text", () => {
    const matched = filterWorkItemsByStarQl(
      ITEMS,
      "project:A2A status:blocked priority:p0 assignee:@bot-claude branch:feat/a2a label:security oauth",
      [{ id: "prj-a2a", key: "A2A", name: "A2A办公软件" }],
    );
    expect(matched.map((w) => w.id)).toEqual(["wi-1"]);

    const bugs = filterWorkItemsByStarQl(ITEMS, "kind:bug status:done");
    expect(bugs.map((w) => w.id)).toEqual(["wi-2"]);
  });
});
