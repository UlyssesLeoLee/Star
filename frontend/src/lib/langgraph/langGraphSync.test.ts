/*
@cypher schema=1 source_sha256=47aa7f55eca64ec6ace9dbd08b33e714843322a851b1dc7f9184bc5dfb9a9668
MERGE (self:File {path:"frontend/src/lib/langgraph/langGraphSync.test.ts"})
MERGE (suite:Symbol {id:"frontend/src/lib/langgraph/langGraphSync.test.ts::langGraphSync",kind:"suite"})
MERGE (sync:File {path:"frontend/src/lib/langgraph/langGraphSync.ts"})
MERGE (self)-[:DEFINES]->(suite)
MERGE (self)-[:IMPORTS]->(sync)
MERGE (suite)-[:TESTS]->(sync)
@endcypher
*/

import { beforeEach, describe, expect, it } from "vitest";
import { buildStarBranchLangGraph } from "./langGraphModel";
import {
  acquireLangGraphLease,
  commitLangGraphRevision,
  langGraphLeaseKey,
  langGraphStorageKey,
  releaseLangGraphLease,
} from "./langGraphSync";

describe("langGraphSync", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("detects concurrent revision conflicts instead of silent last-write-wins", () => {
    const key = langGraphStorageKey("wt-sync");
    const graphA = buildStarBranchLangGraph({ worktreeId: "wt-sync" });
    const first = commitLangGraphRevision(key, 0, "tab-A", graphA, {
      test_passed: false,
    });
    expect(first.ok).toBe(true);

    // tab-B tries to commit from stale baseVersion=0
    const graphB = { ...graphA, name: "tab-B edit" };
    const conflict = commitLangGraphRevision(key, 0, "tab-B", graphB, {
      test_passed: true,
    });
    expect(conflict.ok).toBe(false);
    if (!conflict.ok) {
      expect(conflict.conflict.actorId).toBe("tab-A");
      expect(conflict.conflict.version).toBe(1);
    }

    // Explicit resolution with forceOverwrite=true succeeds and advances version
    const resolved = commitLangGraphRevision(
      key,
      0,
      "tab-B",
      graphB,
      { test_passed: true },
      true,
    );
    expect(resolved.ok).toBe(true);
    if (resolved.ok) {
      expect(resolved.record.version).toBe(2);
    }
  });

  it("enforces mutual-exclusion lease with TTL and holder-checked release", () => {
    const key = langGraphLeaseKey("wt-lease");
    const t0 = 1_000_000;
    const acqA = acquireLangGraphLease(key, "tab-A", 10_000, t0);
    expect(acqA.acquired).toBe(true);

    // tab-B blocked before expiry
    const acqB = acquireLangGraphLease(key, "tab-B", 10_000, t0 + 5_000);
    expect(acqB.acquired).toBe(false);

    // non-holder cannot release tab-A's lease
    releaseLangGraphLease(key, "tab-B");
    const stillHeld = acquireLangGraphLease(key, "tab-B", 10_000, t0 + 6_000);
    expect(stillHeld.acquired).toBe(false);

    // tab-A releases or TTL expires -> tab-B acquires
    releaseLangGraphLease(key, "tab-A");
    const acqB2 = acquireLangGraphLease(key, "tab-B", 10_000, t0 + 6_001);
    expect(acqB2.acquired).toBe(true);
  });
});
