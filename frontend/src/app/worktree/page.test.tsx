/*
@cypher schema=1 source_sha256=3545b844b12ea62f40ac84ac9bf1cf491bf10e68f7f954251fb2814ea8254081
MERGE (self:File {path:"frontend/src/app/worktree/page.test.tsx"})
MERGE (suite:Symbol {id:"frontend/src/app/worktree/page.test.tsx::WorktreePreviewPlacement",kind:"suite"})
MERGE (page:File {path:"frontend/src/app/worktree/page.tsx"})
MERGE (self)-[:DEFINES]->(suite)
MERGE (suite)-[:TESTS]->(page)
@endcypher
*/
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const pageSource = readFileSync(resolve(process.cwd(), "src/app/worktree/page.tsx"), "utf8");
const fallbackGuard = "{!worktreeGroupApi && wt && (";
const fallbackClose = "\n                        )}";
const previewComponent = "<WorktreePreviewUnavailable worktreeName={wt.name} branch={wt.branch} />";

describe("Worktree preview placement", () => {
  it("keeps the unavailable preview within the disconnected Worktree detail guard", () => {
    const guardStart = pageSource.indexOf(fallbackGuard);
    const guardEnd = pageSource.indexOf(fallbackClose, guardStart);
    expect(guardStart).toBeGreaterThanOrEqual(0);
    expect(pageSource.indexOf(fallbackGuard, guardStart + fallbackGuard.length)).toBe(-1);
    expect(guardEnd).toBeGreaterThan(guardStart);

    const guardedBlock = pageSource.slice(guardStart, guardEnd + fallbackClose.length);
    expect(guardedBlock.match(/<WorktreePreviewUnavailable\b/g)).toHaveLength(1);
    expect(guardedBlock).toContain(previewComponent);
    expect(guardedBlock).not.toContain("nemaTasks");
    expect(guardedBlock).not.toContain("IdeFileWorkspace");
    expect(pageSource).not.toContain("nemaTasks");
    expect(pageSource).not.toContain("IdeFileWorkspace");
  });
});
