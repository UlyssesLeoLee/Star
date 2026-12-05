# Brief: memory-adapter-contract-dependency-20261204

**Agent**: worker
**Phase**: P10.7.2
**Created**: 2026-12-04 15:36:19

---

# Brief: memory-adapter-contract-dependency-20261204

**Phase:** P10.7.2
**Role:** worker
**Lane:** codex/memory-adapter-contract-dependency-20261204
**Worktree:** D:\Star\.worktrees\memory-adapter-contract-dependency-20261204

Add the explicit workspace dependency required for star-pg-adapter to consume the versioned Memory contracts from star-memory. Current Cargo inspection shows star-pg-adapter depends on domain-scm, domain-automation and platform-messaging-runtime, while star-memory has no adapter dependency; the direction star-pg-adapter -> star-memory is acyclic and consistent with adapter-to-contract usage.

Owned file:
- crates/star-pg-adapter/Cargo.toml only

Constraints:
- Do not edit source, docs, lockfiles by hand, or other paths.
- Add only the path dependency star-memory = { path = "../star-memory" }.
- Do not implement a repository, authorization, migration, endpoint, or RLS policy in this lane.
- This dependency alone does not enable Memory operations and is not an acceptance result.
- You are not alone in the repo: preserve all other lanes and never revert or clean their work.
- Parent attempted codebase-memory graph and coverage calls; MCP returned Transport closed. CodeGraph results for nearby symbols were broad/unrelated. Parent verified direct Cargo.toml contents and cargo tree output: star-memory has no reverse dependency on star-pg-adapter.
- Run cargo tree -p star-pg-adapter --depth 1, cargo tree -p star-pg-adapter -i star-memory, cargo check -p star-pg-adapter --lib -j 4 on Rust 1.99.1, and git diff --check.
- Do not push. Commit only if the dependency graph remains acyclic and focused check passes; author Ulysses <ulysses@mavis.local>. Subject must reference scripts/automation/dispatcher.py and docs/briefs/memory-adapter-contract-dependency-20261204.md. No unsupported historical claims.

## 6. Read COMMENTS (task-card messages, required by guard v33)

(None)


## 6. Read COMMENTS (任务卡留言, 必读, per 守门 v33)

(无任务卡留言)
