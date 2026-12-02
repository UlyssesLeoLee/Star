# Star 稳定性审计 — 关闭矩阵 (2026-11-27)

本文件把 2026-11-27 重点链路审计（P0/P1 八项）逐项落到
`需求 → 设计 → 代码入口/owner → 测试 → 环境与结果 → 状态`，
作为可复现的当前基线。历史 feature 快照（F04/F15 等）保留其基线日期，
**不作为现状总览**。

- 基线提交：`dev@c8d1fb6d`（审计起点）；本文件记录其后的修复提交。
- 分支：`dev`；工作区另有前端未提交 WIP（`ProjectsClient`/`globals.css`/导航组件），
  不属于本轮后端修复，未纳入结论。
- 平台：Windows 11，Rust `1.99.1`，Cargo `1.99.1`，workspace 120 个 package（离线 `cargo metadata`）。
- 数据库：PostgreSQL `18.6`，`127.0.0.1:5555`（非默认端口，一次性库）。
- 本轮**未**运行：全 workspace `cargo test`、部署、mTLS、K3s、性能/p99 验收。

| 里程碑 | 审计结论 | 代码入口 / owner | 测试与证据 | 环境 | 结果 | 状态 |
|---|---|---|---|---|---|---|
| M1 路由单一组装 | `main.rs` 合并 supplemental + SCM，`lib.rs` 兼容路由注册同 path/method，预计 Axum 0.8.9 重叠 panic | `crates/star-api-rest/src/lib.rs::build_production_app` / SCM 路由 owner | `cargo test -p star-api-rest --lib --test production_router` | 本机，offline | lib 213 passed / 3 ignored；production_router 8 passed / 0 ignored（含 `supplemental_modules_mounted_in_production_router`、`legacy_scm_compat_paths_are_not_served`） | ✅ CLOSED（单一组装入口；完整路由组合已启动验证） |
| M1b 兼容接口身份边界 | `work_items.rs` 兼容读默认 actor，绕过会话 | `crates/star-api-rest/src/routes/work_items.rs` | `production_router::work_item_compat_reads_reject_even_a_valid_session` | 同上 | 兼容读返回 401 `UNAUTHENTICATED` | ✅ CLOSED |
| M1c 跨 Project 写授权 | `create_mr` 缺 project 成员资格校验（owner 裁决） | `crates/domain-scm/src/lib.rs::InMemoryScmService::create_mr` | `production_router::cross_project_create_is_forbidden_in_production_app`；`cargo test -p domain-scm`；`scm_endpoints` | 同上 | 同租户跨 Project 创建 MR → 403 `POLICY_DENIED`；insider 正常 200；domain-scm 19 passed；scm_endpoints 8 passed | ✅ CLOSED（INV-SCM-04 写路径补 `can_access_project`；ignore 移除） |
| M2 规则库故障关闭 | 单条正则编译失败被跳过，`healthy=True`、`PASS` | `scripts/automation/guardian/rule_database.py::RuleDatabase` | 规则编译失败 → `RuleLoadError`；minimal repro 由审计提供 | Python 3.14（本机） | 任一规则无效 → 整库不可用，`healthy=False` | ✅ CLOSED |
| M2b Python 调度守卫 | env 关闭开关；异常 fail-open；`ASK` 仅记日志 | `scripts/automation/dispatcher.py` | `python -m py_compile`；代码路径复核 | 本机 | 开关移除；异常 `DispatchBlockedError`；无 `ask_user` 时 ASK 视为 BLOCK | ✅ CLOSED |
| M2c Sandbox 审计 | `ProcessStart`/`ProcessExit` 审计失败被忽略 | `crates/sandboxd/src/orchestrator.rs::run_command` | `cargo test -p sandboxd --lib --test test_backend_smoke` | 本机，offline | lib 7 passed；backend smoke 7 passed（`destroy_cascade_kills_inflight` 等） | ✅ CLOSED（代码路径；未做 sink 故障注入） |
| M3 缺陷独立验证 | 优先 `fixer_id`，但缺失回退报告人；管理员豁免无理由字段；修复者=经办人 | `crates/domain-defect/src/lib.rs::{check_defect_verify_capability,resolve_fixer_identity}`；`pg_service.rs::submit_verification` | `defect_lifecycle_test` 18 passed；`defect_independence_pg` 4 passed（真实 PG） | PG 18.6，一次性库 `star_defect_indep_131149` | 本人验证拒绝；`fixer_id=NULL` 非管理员拒绝；管理员豁免须非空理由并落 `defect.audit_events.payload.exemption_reason`；并发关闭仅一方成功、`lifecycle_version` +1、verification 1 条 | ✅ CLOSED（语义 + 真实 PG）<br>⬜ OPEN：修复者来自“修复任务/执行 owner”（当前为流转会话显式声明，管理员代记；FR-DI-017 未接线） |
| M4 任务/看板/缺陷单一权威 | `serverMode` 需选中 Worktree 而 `createDisabled` 不要求，可能落入本地创建；缺陷与 WorkItem owner 归属未裁决 | `docs/adr/0029-defect-workitem-owner-boundary.md`；`frontend/src/app/(app)/kanban/page.tsx` | 本文件 + ADR-0029 验收 1–5 | — | 归属已裁决：WorkItem=任务/看板权威；Defect=缺陷生命周期独立 owner，1:1 `work_item_id`+`work_item_revision`；禁止双写/隐式跨域事务 | 🟡 PARTIAL：裁决 CLOSED；<br>`work_item_id`/`work_item_revision` 链接列、四入口一致性、本地 store 下线 = ⬜ OPEN / NOT_RUN |
| M5 导航与通知失权收缩 | `ProjectRunTree` fallback 读本地 store 旧 Project/Lane/Worktree；评论读 handler 仅租户过滤；通知存储缺省回退进程内存 | `frontend/src/components/run/ProjectRunTree.tsx`；`frontend/src/app/providers.tsx`；`frontend/src/lib/run/runDirectorySession.tsx`；`crates/star-api-rest/src/routes/notifications.rs` | `comment_endpoints` 8 passed / 1 ignored；`notify_im_endpoints` 13 passed / 1 ignored（含广播每用户独立已读 `broadcast_read_state_is_isolated_per_recipient` 与存储层有界分页 `verified_list_notifications_uses_bounded_storage_pagination`）；`production_router` 8 passed；`providers.test.tsx` 5 passed；`runDirectorySession.test.tsx` 10 passed | 本机，offline（无 live PG） | 通知/评论生产存储缺失 → 503 `STORAGE_UNAVAILABLE`；401/代际切换清理 `useStore` 授权目录、跨客户端阻断并防止退役代际误清；广播通知已读按 `(notification_id, user_id)` 隔离；列表分页收敛至存储层 `LIMIT/OFFSET` | 🟡 PARTIAL：存储 fail-closed CLOSED；<br>前端 401/代际失权与缓存收缩 CLOSED（组件/Hook 回归，真实宿主注入待验）；<br>广播已读与存储分页 CLOSED（内存+SQL 已实现，live PG `#[ignore]` 未实跑）；<br>评论按目标 owner 复验 = ⬜ OPEN（`p0_comments` 无 project_id，需 owner 端口契约） |
| M6 Agent 核心可执行性 | BD-AGENT-CORE-001 Draft；LifecycleManager `persist` 仅检查对象存在；CheckpointStore 进程内 | `docs/basic-design/BD-AGENT-CORE-001.md`；`crates/star-agent-runtime/src/lifecycle.rs:219`；`crates/star-dispatcher/src/lib.rs:900` | 新增 `docs/architecture/2026-11-27-agent-core-crate-owner-map.md`（12 角色 → crate/证据/缺口/owner + 7 步纵向切片规格） | 代码核查（未执行纵向切片） | 映射完成；纵向切片 1–7 全部 NOT_RUN。关键事实：`star-agent-runtime 是 0 依赖 std-only 骨架`；`domain-agent::loop_boundary` 不调用 hook/sandbox；`sandboxd` 无 Agent 调用方 | 🟡 PARTIAL：映射 CLOSED；<br>纵向切片 ⬜ NOT_RUN |
| M7 调度与基础设施 | Schedule admission 已是非执行态+重放边界；Infrastructure Inbox 只持久化需求、不预留容量、不启动任务；W8 仅一次临时 PG 验证 | `crates/infrastructure/src/infrastructure_owner_inbox.rs:51`；`docs/implementation-plans/WORKTREE-GROUP-NEXT-WBS-2026-10-18.md:849` | 未运行 mTLS / K3s / 独立 sandbox readiness / 恢复 / 性能 | — | 本轮未刷新远端发行与 CI；“已接收”≠“可执行”成立 | ⬜ OPEN / NOT_RUN |
| M7b 协作性能 | 双方草稿、撤权、断线补缺、冲突提交后 p99 ≤ 1s | 协作模块 owner 待指派 | 未运行负载/延迟验收 | — | — | ⬜ OPEN / NOT_RUN（无 owner，先裁决） |
| M8 文档入口基线 | `docs/INDEX.md` 指向的 README/Draft 未跟踪；F04/F15 为旧提交快照且表述已过期；缺陷 DD 状态自相矛盾 | `docs/INDEX.md`；`docs/features/MERGE-MAP.md`（F04→G02，F15→G05）；`docs/detailed-design/DD-DEFECT-INTELLIGENCE-001.md` | 本轮提交：入口与 Draft 跟踪（`10387024`）；DD 状态同步（`a245725e`）；F04/F15 快照横幅；本矩阵 | git | 入口可由提交复现（INDEX.md 48 链接 / 0 缺失）；快照保留基线日期并显式标注“非现状”；DD 的“按报告人比较/G-20 闭合”矛盾已消解 | 🟡 PARTIAL：入口、DD CLOSED；<br>逐需求 `BD → DD → owner → 环境结果` 全量矩阵仍 ⬜ OPEN（本文件先覆盖审计八项） |

## 遗留测试债务（2026-12-02 已闭合）

`sandboxd` 的两个 integration 测试目标已从已废弃的 fail-open 字段（`run.result.stdout` / `run.result.returncode` / `run.detail`）更新为现行 fail-closed `FailoverRun` 契约（`!run.degraded && run.result.is_none() && !run.reason.is_empty()`）：

```bash
cargo test -p sandboxd --all-targets --offline
```

实测结果（2026-12-02，Rust 1.99.1，本机 offline）：`sandboxd` 全 15 个测试二进制目标均编译通过，执行测试合计 **96 passed, 0 failed**（`lib` 7 passed、`test_backend_smoke` 7 passed、`test_dispatcher_integration` 4 passed、`test_failover_v02_subprocess` 4 passed、`test_grpc_create_run_destroy` 8 passed、`test_pg_audit_persistence` 4 passed、`unit/*` 62 passed；另 2 个跨平台 OS 空测试集 0 tests）。

## 复现命令

```bash
# M1 / M5（API 组装与通知/评论）
cargo test -p star-api-rest --lib --offline
cargo test -p star-api-rest --test production_router --offline
cargo test -p star-api-rest --test comment_endpoints --offline

# M2b（Python）
python -m py_compile scripts/automation/dispatcher.py

# M3（内存 + 真实 PG）
cargo test -p domain-defect --offline
STAR_DEFECT_TEST_DATABASE_URL="postgres://postgres@127.0.0.1:5555/star_defect_indep_131149" \
  cargo test -p domain-defect --test defect_independence_pg --offline -- --ignored --test-threads=1

# M2c（sandboxd）
cargo test -p sandboxd --lib --offline
cargo test -p sandboxd --test test_backend_smoke --offline

# 图头守卫（仅本轮改动文件）
python .agents/skills/cypher-graph-guardian/scripts/cgg_guard.py --stamp \
  crates/domain-defect/src/lib.rs crates/domain-defect/src/pg_service.rs \
  crates/domain-defect/tests/defect_lifecycle_test.rs crates/domain-defect/tests/defect_independence_pg.rs \
  crates/star-api-rest/src/routes/notifications.rs crates/star-api-rest/src/error.rs \
  crates/star-api-rest/tests/comment_endpoints.rs scripts/automation/dispatcher.py
```

## 结论边界

- “已接收 / 已有表 / 已有 handler / 已有测试文件”不等于“具备执行条件”；
  本矩阵只把**本地已实跑通过**的项标为 CLOSED。
- M4 的 owner 裁决与 M5 的存储 fail-closed 是本轮新增的可证明闭环；
  它们**不放行**统一任务管理、Agent 执行或实时协作的生产可用声明。
- 发行状态仍以 `docs/implementation-plans/WBS-STAR-STABLE-RELEASE-20261031.md` 的
  **NO-GO** 为准；本轮未刷新远端发行与 CI。
