# Agent 核心：设计角色 → 现有 crate / owner 映射

- 日期：2026-11-27
- 上游：`docs/basic-design/BD-AGENT-CORE-001.md` v0.1（Draft）、`docs/requirements/SRS-STAR-AGENT-RUNTIME-001.md`
- 目的：把 BD 中**设计角色**（BD §1 明示"不是已确定的 crate 清单"）映射到仓内实际模块，
  标出"存在 / 已接线 / 缺什么 / 谁 owner"，作为端到端纵向切片的施工图。
- 口径：本文件只做**代码核查**，不产生生产可用证明；"存在"≠"已接线"≠"验收通过"。
- 基线：`dev@8745c12e`（含本轮 2026-11-27 修复）。

## 1. 总览（结论先行）

Agent 核心的分层已经出现，但**没有一条链把它们串起来**：

```
run-owner-runtime (admission, 非执行)
      ┊ 断
domain-agent::loop_boundary (provider 流 + 步骤边界)
      ┊ 断（无 Hook、无 sandboxd、无 Tool 执行）
domain-tool (trait/契约)   domain-hook (规则模型)   sandboxd (隔离执行，已独立 fail-closed)
      ┊ 断
star-dispatcher (PoC 队列/检查点，进程内)   star-agent-runtime (std-only 骨架)
```

因此 BD §11 的 AC-ARC-01～08 **全部保持 NOT_RUN**；
本轮不把任何一层升级为"生产可用"。

## 2. 角色映射表

| BD 设计角色 | 现有实现（crate / 路径） | 代码证据 | 当前能力 | 关键缺口 | owner |
|---|---|---|---|---|---|
| Session / Run 入口 | `run-owner-runtime`（`schedule_admission.rs`）、`star-api-rest` 路由 | `ScheduleAdmissionTransaction::{prepare_and_commit, begin, commit_result}`；`schedule_admission_pg.rs` | admission 为**非执行态**，有回执/重放/补偿边界 | 无统一 `start(scope, task_ref, profile_ref, request_id)`；admission 与执行未接线 | Run owner |
| Run 生命周期 / 状态 | `star-agent-runtime/src/lifecycle.rs`（`LifecycleManager`） | `persist()` 在 L219 仅 `states.get(...).ok_or(NotFound)` | 生命周期状态机可单测 | **零依赖骨架**（Cargo 注释自述 std-only）；无持久化、无 owner 事务、无 fence | Agent runtime owner（待指派） |
| 决策 / ReAct 循环 | `domain-agent::loop_boundary`、`engineering_loop` | `LoopBoundary { provider: Arc<dyn LlmProvider>, stream_fn }`；`default_stream_fn` | 能驱动 provider 流、切步骤边界、产出事件 | 循环内**不调用** `domain-hook` / `sandboxd` / `domain-tool`；无原生工具 gate；预算仅局部 | domain-agent owner |
| Model adapter / provider | `domain-llm`（`provider/{openai,anthropic,mock}.rs`、`registry.rs`、`metering.rs`） | 真实 `reqwest` client；API key 从 env 或注入 | 两个 provider adapter + registry + usage 计量 | 未在 Agent 运行时固定 profile/version/digest/endpoint；缺 provider 能力声明与目标环境实测 | domain-llm owner |
| Tool gateway | `domain-tool`（`traits.rs`） | Tool 执行契约 trait | 契约层 | 无"提案→schema→授权→fence→执行→回执"网关实现；无 sandbox 调用；无幂等回执存储 | domain-tool owner |
| Hook / policy | `domain-hook`（`HookPhase`/`HookRule`/`HookPolicyDocument`/`HookDecision`） | 10 个 HookPhase、决策枚举、保留锁 | 版本化规则模型与判定类型 | 无 Rust evaluator 被 agent loop 调用；无 effective HookSet 快照；Python guardian 是另一条链 | domain-hook owner |
| Sandbox | `sandboxd`（`orchestrator.rs`、`audit.rs`、`backend/`） | `create_session` / `run_command`；本轮审计失败改 `await?` 阻断 | 4 维隔离、容量拒绝、超时回收、审计 fail-closed | Agent 侧**没有调用方**；无 "task/worktree → session" 绑定；无 readiness 门 | sandboxd owner |
| Context assembler | `star-context`（ActorContext）、`star-context-tiering`、`domain-context` | `ActorContext::can_access_project`；tiering crate | 身份与分层上下文基础 | 无 `assemble(run_snapshot, authorized_refs, token_budget)` 的授权清单/裁剪/来源回执 | context owner |
| Skill / MCP / Plugin | `domain-mcp`、`star-mcp`（server）、`domain-agent::{capability_profile,plugin_lifecycle}` | MCP tools/resources/prompts/transport | MCP 服务端与能力模型 | 无固定版本/digest 的"可用能力目录"供 Run 冻结；无插件隔离运行时；provider 变更重固定未实现 | MCP / plugin owner |
| Orchestrator / 多 Agent | `star-dispatcher`（`Dispatcher`/`SubAgentPool`）、`agent-domain::{parent_child,topology,handoff}` | `InMemoryTaskQueue`、`CheckpointStore`（进程内）、`SubAgentPool` 限额 | PoC 级派发、父子契约、并行限额 | 队列/检查点进程内；无持久 lease、无跨实例恢复、无 child 预算交集强制 | dispatcher / agent-domain owner |
| Interaction / stream | `star-api-rest`（chat/IM/notifications 路由）、`domain-collaboration`、`ide-collab-core` | 通知/评论已有 JWT+租户隔离（本轮加固） | 部分 REST 通道可用 | 统一 run 事件流（`tool_started`…`completed`）未定义；无持久 cursor/gap 补齐；协作 p99 未测 | star-api-rest / collaboration owner |
| Usage / 统计 | `domain-llm::metering`、`bi-owner-runtime` | usage 事件结构；BI inbox/projection | 计量原语存在 | 未按 `run/step/attempt/provider_request_id` 归属；无父子去重、无"预估 vs 实报"对账 | domain-llm / BI owner |

## 3. 纵向切片（vertical slice）规格 — 未实现，状态 NOT_RUN

目标：只打通**一条**最小链路，证明"授权任务 → 受控执行 → 独立验证 → owner 回写"
可以带**回执和失败状态**闭环跑完；不铺多 provider、不做多 Agent、不做聊天。

| # | 步骤 | 必须产出 | 失败时必须 |
|---|---|---|---|
| 1 | 授权任务与 Worktree 绑定 | `run_id`、`task_id`、`work_item_revision`、`worktree_id`、`actor_id` 的非执行态 Run 回执 | 拒绝创建；无 Run 行 |
| 2 | 固定 profile / 预算 | `agent_profile_id`+version+digest、model/provider+version、token/时长/并发上限快照 | profile 缺失/被撤销 → fail closed |
| 3 | 原生 Hook + sandbox readiness | Rust evaluator 的 allow/deny 记录；sandbox `healthz` + 4 维策略 apply 回执 | 任一不可用 → 不进入 running |
| 4 | 执行一次模型步骤 + 一次工具调用 | 有序事件（`run_started`/`tool_proposed`/`tool_started`/`tool_finished`/`completed`），每事件 `event_id`+`schema_version`+序列 | 工具未授权 → `denied`；传输失败 → `timeout_unknown`，不自动重放 |
| 5 | 取消 / 恢复 | `cancelling`→`cancelled` 回执；已提交副作用对账清单；恢复用同一逻辑幂等身份 | 无可靠回执 → 停 `incomplete`，不假装成功 |
| 6 | 独立验证 | 验证人 ≠ `fixer_id`；验证记录含 fix_version/方法/结果/证据 | 身份未知 → 拒绝（见 ADR/FR-DI-018） |
| 7 | owner 回写 | Task/WorkItem owner 受权命令回执 + revision；Defect owner 验证记录 | 任一 owner 失败 → 逐 owner 回执，不显示整体成功 |

纵向切片验收（缺一不可）：

1. 重启进程后，步骤 1/4/6/7 的事实仍可从持久化回执复现；
2. 注入 sandbox 不可达、Hook evaluator 异常、审计 sink 失败，均在**执行前**阻断；
3. 撤权后读取与重试均返回 401/403，不读旧缓存；
4. 同一 `request_id` 重放不产生第二个 Run / 第二条验证；
5. 失败状态对用户可见，且不被 UI 折叠成"完成"。

## 4. 本轮已具备的基础（可复用，不等于纵向切片完成）

- sandboxd：审计失败 → 阻断 `ProcessStart`/`ProcessExit`（本轮 `3c710a4b`）；session 池 / 超时回收 / 优雅停机。
- domain-defect：独立验证以 `fixer_id` 为基准，未知即拒绝，管理员豁免留理由并审计（本轮 `e7157a84`）；
  真实 PostgreSQL 并发验收（`a245725e`）。
- 通知/评论：生产持久化缺失时 503，不再内存冒充回执（本轮 `b368614b`）。
- API 组装：`build_production_app()` 单一入口，兼容 SCM 路由关闭（`5144f84c`）。

这些是**依赖就绪**，不是 Agent 核心闭环；在 §3 全部通过前，
`docs/implementation-plans/WBS-STAR-STABLE-RELEASE-20261031.md` 的 NO-GO 不变。
