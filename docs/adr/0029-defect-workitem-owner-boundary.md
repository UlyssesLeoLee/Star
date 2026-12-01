# ADR-0029: 缺陷域 owner 边界 — defect.* 为独立 owner，WorkItem 为任务权威源

> **status**: ✅ Accepted (2026-11-27，按 owner 指令"继续推进到完成"执行；owner 可推翻，推翻前不得据此宣称生产可用)
> **date**: 2026-11-27
> **author**: Hermes (coding agent) — 代执
> **context**: `BD-DEFECT-INTELLIGENCE-001.md` §3.4 第 2 条遗留分叉；2026-11-27 重点链路审计 P1-4
> **supersedes**: none（闭合分叉，不推翻既有 FR/BR）
> **superseded by**: none

## Context

`BD-DEFECT-INTELLIGENCE-001.md` §3.4 第 2 条把缺陷的归属留成二选一：

1. `defect.*` 是 **WorkItem owner 的持久化适配器**（同一权威事实，两种读法）；
2. `defect.*` 是 **独立 owner**，经版本化协议与 WorkItem 关联。

原文同时规定：二者不得"复制并并行维护第二份权威状态"，且"该裁决不得依靠表名或代码存在推定"。

现状证据（2026-11-27 `dev@a245725e`）：

- `defect.work_items` 有自己的 `defect_id`、状态机（9 态，`DefectStatus::can_transition`）、
  `lifecycle_version` 乐观锁、`fixer_id` / `fix_version`（FR-DI-018 / G-20）。
- `defect.audit_events` / `defect.outbox` / `defect.command_idempotency` 为缺陷域自有表，
  写入与状态流转同事务（G-19 / G-11）。
- 缺陷不持有 WorkItem 的任务状态字段；只通过 `worktree_id: Option<WorkItemId>` 弱引用执行载体。
- 缺陷创建/读取/验证有独立 REST 路由（`/defects`），未经过 WorkItem owner 的命令端口。
- 前端看板与缺陷页各自有本地 store 写入路径（G-13），说明"入口"尚未收敛，但入口归属不等于
  事实归属。

## Decision

**裁决 1：任务/看板状态以 WorkItem owner 为唯一权威事实源。**
`title`、`kind`、任务 `status`、Lane、Sprint、Worktree 绑定、任务 `revision` 的权威值只存在于
WorkItem owner；任何看板列、Backlog 行、任务抽屉都是它的读模型。缺陷页不得为展示需要再维护
一份可写的任务状态。

**裁决 2：缺陷生命周期以 Defect owner 为唯一权威事实源。**
`defect_id`、`severity`、`priority`、复现/期望/实际、`fix_version`、`fixer_id`、验证记录、
缺陷审计与 Outbox 归 Defect owner。缺陷状态机不是任务状态机的别名，二者用显式映射表关联，
映射表属于投影层，不写回任一 owner。

**裁决 3：两者以 1:1 版本化链接关联，不复制权威字段。**
Defect owner 持有 `work_item_id: Option<WorkItemId>` 与 `work_item_revision: Option<u32>`
（链接创建时的 WorkItem revision）。跨域展示只允许：

- 引用 `work_item_id` + `work_item_revision`；
- 缓存带 revision 的只读快照，且快照必须标注来源 revision 与新鲜度；
- 快照 revision 落后时显示"未接入/可能过期"，不得静默当权威值。

`defect.work_items.title` / `phenomenon` 是缺陷自身描述，不是 WorkItem 标题的副本；如需统一
显示，由投影层按 `work_item_id` 读取并合并显示，禁止双写。

**裁决 4：写路径各自幂等，不提供"隐式跨域事务"。**
看板拖动若同时影响任务状态与缺陷状态，由一个命令编排器产生**两条独立命令**，各带自己的
`idempotency_key` 与 `expected_version`，各自返回回执；编排器负责编排与补偿，UI 必须展示逐
owner 结果（成功/冲突/失败范围），不得只显示一个统一"成功"。

**裁决 5：读路径按 owner 拆分，失权即收缩。**
缺陷页读 Defect owner；需要任务上下文时显式读 WorkItem 投影并校验 Project 授权。
WorkItem 投影不可用时显示"未接入"，不得回退本地缓存或 seed 充当当前状态。

**裁决 6：现有 `defect.*` 表保留。**
它们承载的是缺陷生命周期而非任务看板，符合"独立 owner"而非"第二份任务状态"。
若未来把缺陷纳入统一任务模型，迁移方向是让 Defect 成为 WorkItem 的**类型化扩展**
（extension），而不是把两套状态机合并成一张可双写的表。

## Consequences

正面：

- 消除了"缺陷表是不是任务表适配器"的反复争论；两侧 owner 的 revision / 审计 / Outbox /
  幂等语义可以对各自域独立验收。
- 明确禁止双写任务状态，给前端"本地 store 兜底"路径划了红线（G-13 的修法不再是二选一）。
- 缺陷独立验证（G-20）落在 Defect owner 内，不必依赖任务域的授权模型。

代价与未完成项：

- 需要新增 `work_item_id` / `work_item_revision` 链接列与投影契约（当前代码仅有 `worktree_id`）；
  在契约定稿前，缺陷行标记为 `unlinked`，**不得**进入统一看板/统计。
- 缺陷页与看板的本地 store 写入（G-13）必须逐步下线；先加"本地草稿 vs 正式任务"的显式标记，
  再切服务端回执。
- 跨域编排器与逐 owner 回执 UI 是新增工作量；在两 owner 各自幂等未验证前不得上线。
- 通知/评论按目标 owner 复验权限（G-23 相关）本次未完成，仍为 OPEN。

## Acceptance (未通过前不得声称"统一任务管理生产可用")

1. 从 Backlog、Sprint、看板、缺陷页四个入口创建同一任务，得到 **1 个 WorkItem + 1 个 Defect**，
   ID 与 revision 两侧一致（或明确的 `unlinked` 回执）。
2. 四个入口修改同一字段：冲突时返回 owner 级 revision 冲突，不出现"最后一次本地写入获胜"。
3. 部分失败：一个 owner 成功、另一个失败时，UI 显示逐 owner 回执与补偿入口，不显示整体成功。
4. 撤权：撤销 Project 访问后，四个入口在读、写、重试三条路径上均返回 403/401，且不读旧缓存。
5. 刷新与重启：上述结果在进程重启后可由持久化回执复现。

以上 1–5 当前状态：**NOT_RUN**（本 ADR 只裁决边界，不产生实现证据）。
