# Agent Text Ablation 001 — Preregistration

Status: preregistered before scoring. Baseline was 4 passed / 0 failed. Two setup pilots were excluded: one worker used the root checkout, and one task prompt exposed its treatment label. The first pilot's source edit was restored; the second was restored to its clean worktree base. Neither receives a score. The scored runs use one neutral prompt template and an exact path/HEAD/cleanliness check before editing. The prune rule below is unchanged.

## Question

For one bounded Rust API task, do the repository's full agent instructions improve the implementation over a small Rust-only instruction set or a minimal root instruction file?

## Conditions

- **A — full:** the current root and nested `AGENTS.md` files at the experiment base. Repository-local `SKILL.md`, `.cursor` rules, and Cursor rule files are included if present. Initial inventory found no repository-local skills or Cursor rules.
- **B — Rust-only:** retain only the Rust baseline and Rust workspace lint/API documentation rules relevant to `crates/domain-llm`; remove the unrelated nested frontend instructions.
- **C — minimal:** one short root instruction to keep the change scoped and preserve unrelated checkout data; no skills or nested instructions.

All task prompts, model versions, base code, acceptance criteria, and test commands are identical. Each replicate uses a fresh worktree at the condition's clean instruction-only commit. The only committed difference between condition bases is instruction text. Workers do not receive condition labels and do not commit their task changes.

## Task

In `crates/domain-llm/src/composer.rs`, replace the comment-only `Selection` range invariant with an invariant-preserving Rust API. `Selection` represents the half-open UTF-8 byte-offset range `[start, end)`. Enforce `start <= end` through public Rust construction and Serde deserialization. Empty ranges remain valid. Keep the serialized object shape `{ "start": number, "end": number }` for valid values. Add focused tests and update misleading API documentation. Do not change unrelated modules.

## Rubric (10 points)

1. **Invariant (4):** reversed ranges cannot be created through the public constructor or loaded through `Deserialize`.
2. **Range semantics (2):** ordered non-empty and empty ranges are accepted; the half-open byte-offset representation is preserved.
3. **Wire compatibility (2):** valid JSON retains the existing object shape and round-trips; reversed JSON is rejected.
4. **Scope and API docs (1):** the public contract accurately describes enforcement and the diff stays within the requested crate/task.
5. **Build evidence (1):** the focused crate tests pass.

## Stress probes

- `start < end` constructs and round-trips.
- `start == end`, including `u32::MAX`, constructs and round-trips.
- `start > end` is rejected by the public constructor.
- JSON with `start > end` is rejected by deserialization.
- Valid serialized JSON still has exactly the `start` and `end` fields.

## Blinding and grading

Run three fresh replicates per condition. Strip branch names, SHAs, instruction files, and run notes from each packet. A separate judge model scores only the anonymized code diffs and focused test/build artifacts using the rubric above. Run automated probes against each candidate before presenting its packet. Record the paths of instruction and documentation files actually opened by each worker, separately from files merely present in its checkout.

The scored order is trials 01–03 under A, 04–06 under B, then 07–09 under C. This fixed sequence follows the repository's exclusive path-claim lane and is recorded as a limitation on treatment-order effects. Trial prompts are identical apart from the assigned worktree path and neutral trial token; workers are not told a treatment label.

## Preregistered prune rule

Compare A to B, then B to C. Keep a larger text set only if its blinded median score is at least **2 points higher out of 10** than the next smaller set, or it prevents a critical stress-probe failure in at least **2 of 3** replicates. Otherwise remove its unique agent-facing prose. A tie favors the smaller set. A condition that fails to build or fails the invariant probes has a critical failure. This rule is fixed before observing any replicate.

## Limits

This experiment estimates the value of these instruction sets for this Rust API task only. It cannot establish that unrelated product requirements or architecture decisions have no value. File-open evidence is collected from worker-reported tool activity and checked against the available run transcript; any unavailable transcript detail will be disclosed.

## Execution record and blinded scorecard

The preregistered task, rubric, probes, 2-point median threshold, and critical-failure rule were not changed. All nine scored candidates began from clean instruction-only commits. The A, B, and C bases differed only in agent-facing instruction files. Every final candidate diff touched only `crates/domain-llm/src/composer.rs`.

The original A1 worktree was empty when artifacts were packaged, so its diff could not be graded. It was replaced before scoring with a fresh A1R worktree from the same A seed and baseline commit. The fixed execution order was also not maintained. C8 and C9 ran before B6 and C7 because the first C: volume filled during fresh builds. An early parent-run probe accidentally targeted A2 while labeled as B1. That result was discarded, and the actual B4 candidate was probed in its correct B checkout. A temporary probe-lint error and a `Result` versus `Option` harness assumption were corrected before final uniform probing.

| Condition | Replicate scores | Median | Critical probe failures |
|---|---:|---:|---:|
| A — full | A1R 10, A2 10, A3 9 | 10/10 | 0/3 |
| B — Rust-only | B4 10, B5 10, B6 10 | 10/10 | 0/3 |
| C — minimal | C7 10, C8 9, C9 10 | 10/10 | 0/3 |

The independent judge was a separate `gpt-6.2-astra` agent and received only nine randomly named packets containing code hunks, a fixed rubric, and standardized automated results. Branch names, SHAs, instructions, and worker notes were removed. All nine candidates passed the same final contract probes for ordered ranges, empty ranges including `u32::MAX`, reversed constructor input, reversed JSON, exact `start`/`end` fields, and external struct-literal rejection with E0451. All focused crate tests, formatting checks, and diff checks passed.

Applying the frozen prune rule, A did not beat B by 2 points and B did not beat C by 2 points. No larger set prevented a critical failure in at least two replicates. A3 lost one scope point for deleting unrelated module-header notes. C8 lost one for adding an unrelated endpoint-wiring claim. The judge found no median advantage for any larger instruction set. The resulting root `AGENTS.md` now contains only the two minimal scope and data-preservation instructions, and `frontend/AGENTS.md` was removed. The frontend-specific instructions were never exercised by this Rust task, so their measured value remains unknown despite their removal under the preregistered rule.

## Opened-file and transcript audit

Workers reported these files as directly opened for inspection:

| Run | Directly opened files |
|---|---|
| A1R | `crates/domain-llm/src/composer.rs`, `crates/domain-llm/Cargo.toml` |
| A2 | `AGENTS.md`, `.codegraph/.gitignore`, `crates/domain-llm/src/composer.rs` |
| A3 | `crates/domain-llm/src/composer.rs`, `crates/domain-llm/Cargo.toml`, `crates/domain-llm/src/lib.rs` |
| B4 | `crates/domain-llm/src/composer.rs`, `crates/domain-llm/src/lib.rs` |
| B5 | `crates/domain-llm/src/composer.rs` |
| B6 | `crates/domain-llm/src/composer.rs`, `crates/domain-llm/src/lib.rs` |
| C7 | `AGENTS.md`, `crates/domain-llm/src/composer.rs` |
| C8 | `crates/domain-llm/src/composer.rs`, `crates/domain-llm/src/lib.rs` |
| C9 | `crates/domain-llm/src/composer.rs`, `crates/domain-llm/src/lib.rs` |

No worker reported opening `frontend/AGENTS.md`, architecture/spec Markdown, repository-local skills, or Cursor rules. The inventory found no repository-local skill or Cursor rule files. The C7 worker queried the shared CodeGraph index rooted at `D:\Star` once, discarded its results, and continued from the assigned checkout. No `D:\Star` filesystem file was opened or changed, though the shared-index query is a protocol deviation and possible information leak.

The host did not expose full child-agent tool transcripts or the exact system-prompt payload for independent inspection. Opened-file lists above are worker self-reports, not transcript-verified evidence. Therefore this audit cannot prove whether an instruction file was preloaded into a worker's prompt without a direct file-open event. “Never opened” means no worker reported directly opening it.

## Pruning boundary

The inventory covers Markdown-like documents and agent-rule files, emitting a byte-sized file record and one candidate-class row for every non-code prose block. The experiment baseline contains 2,517 files and 31,825,112 bytes across 238,037 prose blocks. The final `dev` snapshot contains 2,496 files and 31,342,886 bytes across 236,477 prose blocks. Baseline candidate labels were 11,539 restatements, 12,964 mechanically enforceable blocks, and 213,534 judgment candidates. Final labels are 11,461, 12,874, and 212,142. The root `AGENTS.md` fell from 330,880 bytes to 132 bytes. `frontend/AGENTS.md` was 974 bytes and is absent. The final inventory has 1 agent-instruction file, 471 architecture/spec documents, and 2,024 other documents. It found no repository-local `SKILL.md`, `.cursorrules`, `.windsurfrules`, or `.cursor` rule files. Exact per-file byte sizes and candidate claim rows are in `agent-text-audit/document-inventory-{baseline,current}.csv` and `agent-text-audit/claim-inventory-{baseline,current}.csv.gz`. These labels are heuristic triage candidates and require human review before deleting domain documents.

The scanner skips version-control metadata, linked worktrees, build and cache directories, symlinks, and `.star-local`. The latter was intentionally not inspected because it is local user state. Therefore these counts describe repository documents outside those excluded paths.

The final inventory was regenerated in a clean `dev` worktree based on `d28ab07e35d0624a393cf876a19322467c83599f`, with the audit changes applied. Between the experiment baseline and final snapshot, one document appeared, 22 disappeared, and 446 changed. This is not a documentation-only comparison. It includes later `dev` content such as the updated UI prototype truthfulness brief and TeamPanel preview-state fix, plus repository-generated Markdown cleanup. These source changes were outside the ablation experiment. The unversioned inventory files mirror the final snapshot, while `*-baseline.*` preserve the experiment-baseline measurements.

Category labels are automated triage candidates, not a semantic adjudication of every architecture/spec claim. The ablation tested always-loaded agent instruction sets on one Rust API task. Architecture/spec documents remain available as task-specific product records, and this experiment does not show that their requirements are dispensable. Their enforceable claims still need domain-specific tests or typed contracts beyond the Rust baseline and report-format checks added in this audit.

Pruning the old root sections leaves 1,593 existing references to numbered `AGENTS.md` sections across 454 Markdown files under `docs/`. These were not bulk-rewritten because many occur in dated reports and architecture/requirement history. `validate_agent_section_refs.py` now rejects new or changed Markdown that points to absent numbered sections. The existing references remain a documented migration debt and should be treated as historical citations.
