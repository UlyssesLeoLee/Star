# Agent Memory Source Management and GBrain Research

> Research date: 2026-12-05. Status: design input only. This note does not authorize GBrain integration, code reuse, dependency adoption, or production claims.

## 1. Purpose and decision

Star needs one Memory Management module through which Task Card, CLI, GUI, Runtime, project documents, user input, and later connectors can register sources, capture approved facts, review conflicts, search, and inspect provenance. This research uses GBrain's public management and retrieval documentation as a source of patterns, not as a target architecture or implementation dependency.

Decision: adopt the general product problems to solve—source freshness, explicit writer/source provenance, reviewable history and conflicts, explainable citations, and workload-specific measurement. Star's Memory Owner remains canonical for consent/authorization receipts, durable content and revisions, RLS, commits, and forgetting. The separate Memory Manager owns adapter catalog/orchestration, bounded ingest/index projection, retrieval profiles, source-health/quality/performance operations, and UI. All mutations go through versioned owner APIs. No GBrain code, schema, runtime, scores, or provider is integrated.

## 2. Star source inventory and implementation boundary

The following source paths were read in the memory-source lane. This is a bounded path review, not a claim that all repository code or all routes were exhaustively audited. CodeGraph coverage was reported UNKNOWN; the source reads below were used as fallback for these specific claims.

| Source | Verified fact | Limit |
|---|---|---|
| `crates/star-memory/src/short_term.rs` and `long_term.rs` | G.6 `ShortTermMemory` is an in-process per-agent `HashMap<Uuid, VecDeque<MemoryRecord>>` with ring eviction; `LongTermMemory` uses in-process `HashMap` storage. | These types do not provide durable multi-source ingestion, authorization, or retrieval. |
| `crates/star-api-rest/src/routes/memory.rs` | The route module creates an in-memory `MemoryStore`; its comments say PostgreSQL will replace it. The request contains caller-supplied agent ID and arbitrary JSON, and the placeholder tenant is nil. | Production router tests assert `/api/v1/memory` returns 404. Do not mount or reuse this legacy in-memory route as the Memory Manager ingress or canonical Owner API. |
| `crates/star-memory/src/contracts.rs` | Reusable versioned contracts include `MemoryKind`, `MemorySourceRefV1` (owner/resource/revision/generation/digest/owner receipt), `MemoryRefV1` (memory ID/revision/digest/scope/kind/lineage digest), candidates, revisions, receipt types, retrieval bounds, and Run snapshot DTOs. | `MemorySourceRefV1` has no CLI/GUI/Runtime/provider/session origin identity. Add source-origin metadata orthogonally; do not duplicate owner lineage, scope/kind, or MemoryRef types. |
| `crates/star-pg-adapter/src/repository/memory_owner.rs` | The internal Postgres seam appends an actor-confirmed user-global preference revision through opaque authorization and human-confirmation proofs, home-tenant/generation fencing, an owner-local transaction, CAS, and replay receipt logic. | It is a narrow seam, not a general source registry, ingestion, index, retrieval, or live API. Its migration is unapplied and does not cover all scopes or multi-source indexes. |
| `crates/domain-search/src/lib.rs` | `InMemorySearchService` validates actor/tenant equality, query text and limit, then delegates to an in-memory repository. | It is not durable hybrid search or a general authorized Memory Manager. |
| `crates/domain-agent/src/execution_profile.rs` | A versioned execution profile can disable memory or bind a provider, scope, item/byte/token/source-age bounds, and required provenance. | This controls a consumer profile; it does not register sources or manage capture/index lifecycle. |
| `crates/star-api-rest/src/routes/integrations.rs` | The SandTree resources endpoint returns descriptive resource kinds/observation levels from an in-memory facade. | It is not a live Runtime source adapter or memory API. |

Actor-global memory keeps the user's selected model: logical scope is the actor, and Identity Owner's immutable personal/home tenant is only the RLS anchor. Team tenant context or membership does not authorize access; every operation rechecks the actor's current capability. Memory-source management must preserve this existing decision.

## 3. GBrain patterns that may inform Star requirements

The current GBrain workspace Memory documentation was updated on 2026-12-03. It describes user-readable notes, writer/date provenance, earlier versions, and restoring a selected version by saving it as a new current version; if the note changes while being reviewed, the attempted restore is rejected and must be selected again. It exposes a queue for contradictory facts and possibly duplicate pages, with explicit user choices and undo. It also surfaces connected writers and connector freshness/last-write status. These are useful management patterns because users can inspect, correct, and attribute memory changes rather than treating memory as a hidden index ([workspace Memory documentation](https://gbrain.io/docs/workspace/memory)).

The same documentation describes keyword plus vector search, refreshed indexing, citations to the originating note, source/writer/date search, and an explicit send action for notes in another team workspace. GBrain's current retrieval design document describes vector retrieval, BM25 lexical retrieval, reciprocal-rank fusion, and typed graph traversal as distinct candidate-finding paths; it also distinguishes retrieval-ranking metrics from behavior tests for context push, write-back fidelity, and cross-session continuity ([retrieval architecture](https://github.com/garrytan/gbrain/blob/master/docs/architecture/RETRIEVAL.md)). Star should test analogous capabilities as independent workloads instead of assuming a better ranking score proves a correct answer or write.

GBrain's workspace model is not a Star authorization model: the public Memory documentation says all members of a workspace see all workspace memory, with no per-person view inside that workspace. Star requires resource-owner ACLs, tenant/RLS fences, actor-global home-tenant anchoring, and scope isolation. Therefore Star must not copy GBrain's workspace-level sharing assumptions or let source trust labels/weights substitute for ACLs. Star cross-scope transfer requires a fresh target owner check and explicit approval even when the source-ingest consent exists.

## 4. Benchmark methodology for Star

Use a versioned, fixed, reviewable Star corpus and publish the fixture manifest, query/answerability labels, relevance judgements, source and scope bindings, data-generation recipe, adapter/index/profile/model versions, and hashes. Keep any sensitive production data out of benchmark fixtures unless separately approved and minimized. Cover these workloads separately:

1. **Retrieval ranking:** exact/keyword, paraphrase/semantic, multi-evidence and temporal updates, typed relationships, contradiction/duplicates, source-weight ordering, stale sources, and candidate limits. Report recall@k, precision@k, MRR/nDCG, paired per-query gains/losses, and duplicate-page behavior.
2. **Authorization and source isolation:** Task Card/Canvas sibling boundaries; Worktree/Lane/Project inheritance allowlists; actor-global home-tenant anchor under team context; revoked/missing/stale receipt; source-weight manipulation; partial/rebuilding index. Verify inaccessible partitions are never searched or exposed through results, counts, citations, caches, or telemetry.
3. **Answerability and citation:** Include answerable and unanswerable questions, conflicting revisions, missing evidence, and partial-cursor cases. Measure correct abstention, supported-answer rate, citation precision/completeness, source-revision correctness, and unsupported claims separately from retrieval ranking.
4. **Lifecycle and write-back:** Test capture consent, sync consent, normalization/minimization, idempotent cursor replay, outage/gap recovery, duplicate/entity review, explicit conflict resolution, revision history/restore as a new CAS revision, invalidation, forget, and cross-scope send authorization.
5. **Performance and operations:** Pin hardware, data size/distribution, adapters, concurrency, provider/model, embedding/reranker, retrieval profile, cache state, token/byte/cost budgets, and run duration. Record p50/p95/p99, ingest throughput, index lag, queue/backlog and cancellation/drain, CPU/RSS/disk/network bytes, model/provider calls and cost, plus quality and authorization failures. Exercise fairness, backpressure, restart, revoke, rebuild, and slow consumers.

Retrieval results, answerability/abstention, citation, write-back, multi-session continuity, isolation, and performance are separate test gates. A requested reranker/provider feature must be observed as actually used; missing receipts, skipped workloads, provider fallback, or incomplete cursor evidence cannot count as a pass. Keep the full matrix and per-case gains/losses. Fix the dataset, workload version, software commit, hardware, provider/model, settings, seed, budget, and concurrency for reproducibility.

Do not transfer public GBrain numbers into Star service targets. The dated GBrain retrieval refresh pins `gbrain v0.48.4.0` at commit `2efaaf8f8a817b5b82e023383618fdcdb1cc5f7d`, has separate workload families and fixed settings, notes synthetic/limited corpora and template-specific results, and says reported run times are not production latency. Its own report notes that reranking can yield both gains and losses, its source preference only changes ordering in a particular fixture, and some answer judgements required later re-run/caveat ([2026-09-09 retrieval refresh](https://github.com/garrytan/gbrain-evals/blob/main/docs/benchmarks/2026-09-09-retrieval-refresh.md)). This is a historical pinned experiment, not today's GBrain release score. The evaluation repository changelog was updated again on 2026-12-05 and refers to `v0.60.799.0`; its dynamic results change by release and workload ([evaluation repository](https://github.com/garrytan/gbrain-evals)). Star can borrow the reproducibility discipline—pin each tested commit/build, corpus, runner/readers, query/answer labels, settings, costs and misses—not a number. Star's numeric SLO and quality gates remain OPEN until it publishes and measures its own baseline.

## 5. License and reuse disposition

The official GBrain repository describes the project as MIT licensed ([repository](https://github.com/garrytan/gbrain)). No GBrain checkout, source file, engine, schema, binary, or dependency was imported into this lane. The project team found no local GBrain checkout in the searched expected roots. This note therefore records research-only use and makes no adoption or redistribution determination. A later reuse decision would still require pinning the exact source and build, checking all transitive runtime/build/image/installer dependencies and notices, reviewing community maintenance for the applicable window, and hashing/licensing the full artifact closure under Star's dependency rules; the root project license alone would not complete that review.

## 6. Requirements and WBS trace

The research feeds `FR-MM-011..015` / `AC-MM-09..12` in SRS/BD/DD/TD. WBS implementation is tracked under existing `6.7.1–6.7.8` and Phase 10 acceptance; consumer links use WBS `7.8` and `9.16`. The source-origin extension preserves `MemorySourceRefV1` v1 owner lineage and adds a versioned sidecar reference in compatible candidate/revision contracts. Source-ingest consent (Memory Owner + Source Owner checks) and target-scope promotion approval are independent operations. The global configurable Memory Manager app entry stays outside Lane tabs; Task Card/Canvas links provide only current-scope consumer views. This file does not change WBS status. All new acceptance remains `NOT_RUN`; numeric Star performance/quality targets are `OPEN` pending a measured Star workload baseline.

## Sources

- GBrain Workspace Memory documentation, updated 2026-12-03: https://gbrain.io/docs/workspace/memory
- GBrain retrieval architecture: https://github.com/garrytan/gbrain/blob/master/docs/architecture/RETRIEVAL.md
- GBrain repository and license declaration: https://github.com/garrytan/gbrain
- GBrain evaluation repository and pinned methodology: https://github.com/garrytan/gbrain-evals
- Dated, pinned retrieval experiment: https://github.com/garrytan/gbrain-evals/blob/main/docs/benchmarks/2026-09-09-retrieval-refresh.md
- Star source paths listed in §2 (reviewed in this lane, 2026-12-05).
