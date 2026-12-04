# Brief: MCP Prompts and Resources contract slice

**Task ID:** `mcp-prompts-resources-20261204`  
**WBS:** `docs/WBS.md` §5.2.4 (partial local slice only)  
**Created:** 2026-12-04

## Objective

Correct the Star MCP prompt and resource contracts against the current MCP protocol and current Star product boundaries. Remove mock resource contents from the advertised/readable surface while real owner-backed providers are absent. Keep full WBS 5.2.4 open for owner authorization, real data sources, and environment acceptance.

## Lane and owned paths

Implementation lane: branch `codex/mcp-prompts-resources-20261204`, worktree `D:\Star\.worktrees\mcp-prompts-resources-20261204`.

This task owns only:

- `crates/star-mcp/src/prompts.rs`
- `crates/star-mcp/src/resources.rs`
- `docs/architecture/2026-08-26-upgrade/spec/mcp/02-resources-prompts-spec.md`

The task brief and dispatcher artifacts live in a separate metadata-only lane. Do not modify paths outside this manifest. In particular, do not modify `docs/WBS.md` in this lane; return a suggested evidence/status update for the parent to integrate separately.

## Current evidence

- CodeGraph source from `crates/star-mcp/src/prompts.rs` shows five prompts. The current `workflow` prompt exposes the five RGS historical domains (`player/economy/match/social/admin`), while the repository MCP specification lists `current_level`, `capability_missing`, and `ide`. The repository `AGENTS.md` says the historical five-domain governance labels are not Star DDD bounded contexts and must not be mapped to them.
- The current prompt argument descriptors emit a `type` field. The official MCP 2026-07-28 PromptArgument descriptor uses `name`, `description`, and optional `required`; remove non-standard fields from protocol output while validating input locally.
- CodeGraph source from `crates/star-mcp/src/resources.rs` shows hard-coded concrete example URIs (`workspace://current`, `worktree://wt-STAR-1024`, `agent://agent-1/state`, `decision://dec-001`) and `resources/list`/`resources/read` routes constructed with 24 mock domain handlers. Existing tests assert `_mock` payloads and 28 concrete resources. These are not real owner-backed data sources.
- CodeGraph source comments in the MCP handlers state that domain resource handlers are mock and real provider injection is future work. No actual owner authorization/data contract is evidenced by this task's source findings.
- The repository MCP spec at `docs/architecture/2026-08-26-upgrade/spec/mcp/02-resources-prompts-spec.md` is v0.1 dated 2026-08-27 and marks prompts/resources as Phase 2+ design-only; it has drifted from the current Star WBS and current handler code.
- Context7 resolved the official protocol to `/websites/modelcontextprotocol_io_specification_2026-07-28`. That specification separates concrete resources (`resources/list`) from URI templates (`resources/templates/list`); PromptArgument descriptors do not define a `type` field. See the official schema at `https://modelcontextprotocol.io/specification/2026-07-28/schema`.
- Codebase Memory MCP `list_projects` and `check_index_coverage` returned `Transport closed`; its coverage status is unknown. CodeGraph provided current source excerpts for the owned Rust files. Do not claim exhaustive graph coverage.

## Required work

1. Align all five prompt descriptors and handlers with the repo specification's current argument contract:
   - `submit`: `worktree_id`, `force`, `include_validation`
   - `review`: `mr_id`, `reviewers`, `depth`
   - `context`: `root_node`, `depth`, `relations`
   - `workflow`: `current_level`, `capability_missing`, `ide`
   - `debug`: `error_code`, `retry_count`, `include_trace`
2. Remove RGS five-domain business wording. Keep `workflow` domain-neutral and do not infer or create any RGS-to-DDD mapping.
3. Make prompts truthful templates: a prompt response is guidance only; it must not claim that tools ran, owners were consulted, or submissions/reviews occurred. Validate required arguments and supported value shapes; keep protocol descriptor fields compatible with MCP 2026-07-28.
4. Do not advertise hard-coded example resources or mock domain handlers as available product resources. Until an authoritative, authorized provider exists, `resources/list` must return no concrete resource records for disconnected providers and `resources/read` must fail with a precise, non-retriable not-connected/not-found error rather than returning fixture data. Preserve safe extension points for future provider injection.
5. Do not add fake `available` fields to MCP objects. Concrete resources and URI templates are distinct protocol objects. If `resources/templates/list` is not already wired, document it as a remaining protocol/provider item; do not add RPC routing outside this lane's manifest.
6. Update the MCP resources/prompts specification with a current version/date and accurate implementation status. Preserve dated historical material and revision evidence; distinguish protocol contract, local prompt support, mock/provider removal, real owner integration, and external acceptance.
7. Add/update focused unit and JSON-RPC tests in the owned Rust files. Tests must assert prompt argument descriptors/validation and prove that no mock/example resources are advertised or returned. Do not call a test pass, owner integration, database, deployment, or production gate complete beyond what was executed locally.

## Validation and source-graph rules

- Use Rust toolchain 1.99.1 and `-j 4` for Cargo gates.
- Run `cargo test -p star-mcp --all-targets -j 4` and `cargo fmt -p star-mcp -- --check`.
- Run `git diff --check` and verify local Markdown links in the edited spec.
- Read the `CypherGraph-Guardian` skill before editing source; inspect current file headers, reconcile changed outgoing relationships, then run `.agents/skills/cypher-graph-guardian/scripts/cgg_guard.py --changed --stamp` from the repository root. Report graph coverage as unknown because Codebase Memory MCP is unavailable.
- Do not add tests for unavailable owner/production behaviors and do not use mocks to claim real resources are connected.

## Commit and handoff

- Commit author: `Ulysses <ulysses@mavis.local>`.
- Commit subject/body must name `docs/briefs/mcp-prompts-resources-20261204.md` and `scripts/automation/dispatcher.py`.
- Before commit, report changed files, validation commands/results, local-only status, unresolved provider/template acceptance, and the recommended `docs/WBS.md` §5.2.4 wording.
- Do not rebase, merge, push, release registrations, or clean worktrees. Parent will independently review and integrate accepted commits.
