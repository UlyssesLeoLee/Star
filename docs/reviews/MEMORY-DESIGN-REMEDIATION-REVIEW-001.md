# MEMORY-DESIGN-REMEDIATION-REVIEW-001 — Phase 10 跨文档对齐复核

> 日期：2026-12-03
> 状态：Mavis 审核完成；仅接受文档追踪与安全边界修订，不构成产品要件批准、详细设计批准或实现验收。
> 基线：`dev@e18d913841824f9970e2d0a19d59e1a55ce33b8b`；复核对象为 memory-design-remediation lane 当前改动。

## §0 目的与范围

复核 Memory Management Phase 10 的需求、基本设计、Agent Runtime 引用和 WBS 是否对齐，并将设计审查与源码审计发现映射到可验证状态。本复核只覆盖文档合同；不把目标模型当作已实现源码事实。

## §1 发现闭合矩阵

| 审查发现 | 文档处理 | 仍未闭合的事实 | 状态 |
|---|---|---|---|
| Memory Owner 与上下文控制的派生数据 owner 边界不清 | SRS/BD 定义 Memory Owner 为记忆派生数据逻辑 owner；区分 source resource、Context、Run owners 及各自 receipts | API/service 部署拓扑、canonical owner API 与 receipt freshness 未证实 | 文档已对齐；实施 OPEN |
| Runtime `MemoryRef(memory_id)` 不足以固定内容/授权 | Runtime SRS/BD 改为 Run-owned immutable snapshot handle；每条 MemoryRef 固定 revision、digest、scope/resource identity、kind、lineage | Runtime 代码、Run owner snapshot、profile、预算和取消回执未实现 | 文档已对齐；AC NOT_RUN |
| WBS 漏 user-global 与 provenance UI | 10.6/AC-MM-05/06 纳入 actor-private user-global 入口、Worktree 晋升、授权可见 provenance | UI-9 owner-backed APIs 与端到端验收未完成 | 追踪已补；WBS OPEN |
| 审批 actor 与 owner commit 容易混淆 | 分离提议者、具名审批 actor、目标/source owner receipt 和 Memory Owner commit receipt | 审批角色与人类自批策略尚待产品决策 | 部分文档闭合；决策 OPEN |
| G04 legacy 记忆状态可能冒充目标能力 | WBS 明确 legacy in-process CRUD 不满足 scoped durable memory；由独立 feature lane 同步 G04 | 生产路由 fail-closed 改动尚未通过编译门；legacy store 仍非目标实现 | 部分缓解；验收 OPEN |
| Task Card/Canvas 现有 owner 与目标不一致 | WBS 10.1 明确目标约束，并链接源码审计；不把现有身份假设成已迁移 | Task Card 当前以 tenant+Project+Engineering Run 为 owner、Branch 可选；Group Canvas 以 tenant+Worktree 为 owner、缺 lane_id；Project owner API 未证实 | 实施阻断未关闭 |

## §2 变更与验证摘要

- 对齐 Memory SRS、Memory BD、Lane WBS、Agent Runtime SRS/BD 及两份专题 README；全部 Memory FR 保持 Draft，AC-MM-01～08 均为 NOT_RUN，Phase 10.1～10.7 均 OPEN/NOT_RUN。
- WBS 明确当前 owner mapping 与目标模型差异，引用 [Memory Source Audit](MEMORY-MANAGEMENT-SOURCE-AUDIT-001.md)；G04 legacy 状态由 [G04 Agent Runtime](../features/G04-agent-runtime.md) 单独追踪。
- 已使用 CodeGraph 查询 Memory API/Run Runtime 相关调用与源码；Codebase Memory MCP 在本轮 `list_projects`、`index_status`、`check_index_coverage` 均返回 `Transport closed`。文档链接和来源 owner 负面结论使用直接文件/SQL 文本核对，索引未知不作为完整性证明。
- 文档改动需通过 `git diff --check`、相对链接及 FR/AC/BD/WBS trace 检查；本复核不运行产品测试、迁移或部署。路由 lane 的 Rust 测试因基线 `group_api/worktrees.rs` 中 `StatusCode` 缺少导入而未执行，不能据此标记路由 AC 通过。

## §3 已知缺口

- Memory Owner、六类 scope 的 canonical identity/ACL/revision API、owner-local Outbox/Inbox、schema、W/T/M 分类、RLS、TTL、索引版本、profile 与量化预算仍未获目标环境证据。
- Task Card/Canvas 当前源码 owner 与目标产品模型不同，需 owner migration/compatibility 方案与独立 owner 事务回执；本 lane 未修改这些资源 owner。
- 具体审批角色与同一人提议/审批策略尚待裁决；未经批准不得以服务身份代替 actor 审批。
- Agent Runtime 的 snapshot/ref 模型目前是设计合同；不能标记 Runtime 能读取记忆或执行晋升/forget。
- Memory CRUD 生产路由关闭仅是 fail-closed 缓解，且其测试仍被上述未修改编译错误阻断；生产部署和外部流量未检查。

## §4 子代理交接与失败接手

设计复核、源码审计、G04 状态同步和 Memory 路由隔离分别由独立 lane 提供。设计修复代理两次遇到远端 stream/transport disconnect 后，本复核由 Mavis 在原登记且原 worktree 内接手，保留已有改动并限制在原 manifest 文件范围；未重写其他 lane 或释放任何冲突登记。

## §5 继续实施门

1. 核定 Task Card、Canvas、Project、Lane、Worktree 和 user-global canonical owner/API/身份迁移。
2. 批准 Memory/Context/Run owner contract、审批角色、自批策略、receipts、重放恢复和故障状态。
3. 完成详细设计：物理 schema、全表 W/T/M、RLS、retention/expiry、索引、profile/version/digest、预算与 API。
4. 对齐 UI-9 与 Runtime 实际合同，再制定 owner 事务、授权撤销、事件丢失/重放、Run cancel/drain 的测试设计。
5. 取得产品批准后实施；只有独立测试与目标数据库/运行环境证据通过后，才更新 WBS/AC 状态。

## §6 审核结论

本次文档修订被接受为 Draft 设计对齐和缺口记录。Phase 10.1～10.7、所有 FR/AC、UI-9、Runtime Memory Store 均不得标记完成或可用；在 §5 门禁关闭之前，memory retrieval 与写入保持未接入/关闭。

**审核者：架构师 (Mavis 接手 agent per DEC-008)**

## §7 修订历史

| 版本 | 日期 | 修订内容 | 触发 |
|---|---|---|---|
| v0.1 | 2026-12-03 | 记录 Phase 10 设计审查发现、跨文档对齐和剩余 owner/实现门禁。 | Memory Phase 10 继续执行。 |
