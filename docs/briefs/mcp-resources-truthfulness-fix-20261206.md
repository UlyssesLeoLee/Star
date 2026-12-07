# MCP resource truthfulness correction

## Objective

Fix the stale HTTP resource-list contract test and startup documentation after the MCP Resources handler was changed to advertise no resources when no authorized provider is connected.

## Scope

- Update `crates/star-mcp/src/transport_http.rs` so the HTTP `resources/list` test asserts an empty `resources` array for the current unconfigured provider state.
- Correct `crates/star-mcp/src/main.rs` documentation and startup messages that claim sample resource URIs or a fixed `4 core + 22 domain` resource count are exposed.
- Add `scripts/automation/mcp_resources_truthfulness_20261206.py` as the deterministic, repeatable change/verification entry point; include this path in the commit message.

## Boundaries

- Do not add mock/sample resources or imply that live owner-backed resource providers are connected.
- Do not change transport authorization or add a resource provider. A provider may list/read only concrete descriptors whose URI scheme matches its declared `uri_pattern` scheme.
- Prompt booleans must control their rendered guidance: `include_validation=false` omits validation checklist guidance and `include_trace=false` omits trace context.
- Preserve current prompt/resource implementation and its existing specification changes.

## Acceptance

- `cargo +1.99.1 test -p star-mcp --bin star-mcp --locked -j 4` passes, including regression coverage for the prompt boolean semantics and provider scheme binding.
- `cargo +1.99.1 fmt -p star-mcp -- --check` passes.
- `git diff --check` passes.
- Cypher Graph Guardian passes for changed Rust sources.
- Full `cargo +1.99.1 test -p star-mcp --all-targets --locked -j 4` was attempted; three existing CLI integration tests fail or hang (`star_mcp_version_exits_zero`, `star_mcp_help_exits_zero`, `star_mcp_unknown_flag_exits_nonzero`). Their parser/version mismatch is unchanged by this lane, so the full all-targets gate remains OPEN.
- Review confirms only the registered MCP paths changed. Owner-backed resources, `resources/templates/list`, current protocol-version negotiation/result metadata, external acceptance, and runtime authorization remain open WBS items.

## Review context

CodeGraph reports results from the different main checkout, and Codebase Memory calls fail with `Transport closed`; its coverage result therefore could not be retrieved. Direct source and commit diffs were read in the registered MCP worktree. The earlier test asserted four sample URIs while the current contract returns an empty list without a provider; main.rs described those URIs and logged a fixed resource count. Independent review found and the lane corrected prompt boolean semantics plus provider-to-URI-scheme binding. Full MCP 2026-07-28 conformance remains unverified and is explicitly open.
