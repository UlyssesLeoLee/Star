# MCP resource truthfulness correction

## Objective

Fix the stale HTTP resource-list contract test and startup documentation after the MCP Resources handler was changed to advertise no resources when no authorized provider is connected.

## Scope

- Update `crates/star-mcp/src/transport_http.rs` so the HTTP `resources/list` test asserts an empty `resources` array for the current unconfigured provider state.
- Correct `crates/star-mcp/src/main.rs` documentation and startup messages that claim sample resource URIs or a fixed `4 core + 22 domain` resource count are exposed.
- Add `scripts/automation/mcp_resources_truthfulness_20261206.py` as the deterministic, repeatable change/verification entry point; include this path in the commit message.

## Boundaries

- Do not add mock/sample resources or imply that live owner-backed resource providers are connected.
- Do not change transport authorization, provider contracts, or unrelated MCP behavior.
- Preserve current prompt/resource implementation and its existing specification changes.

## Acceptance

- `cargo test -p star-mcp --all-targets -j 4` passes.
- `cargo fmt -p star-mcp -- --check` passes.
- `git diff --check` passes.
- Cypher Graph Guardian passes for changed Rust sources.
- Review confirms only the registered MCP paths changed. Owner-backed resources, templates, external acceptance, and runtime authorization remain open WBS items.

## Review context

Parent graph search found `test_http_post_resources_list` at `crates/star-mcp/src/transport_http.rs:426-445`, `ResourcesHandler` at `crates/star-mcp/src/resources.rs:45-52`, and `main` at `crates/star-mcp/src/main.rs:100-133`. Graph index generation is stale (`2026-11-15T15:38:24Z`); coverage marks all candidate Rust paths `metadata_changed` and the spec path excluded under `docs/`. Direct source was read in the registered MCP worktree. The test still asserted four sample URIs while the current contract returns an empty list without a provider; main.rs still described those URIs and logged a fixed resource count.
