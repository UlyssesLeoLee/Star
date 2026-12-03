# Brief: wbs-ui-contract-20261203

**Agent**: worker
**Phase**: WBS-MEMORY-SCOPE-20261203
**Created**: 2026-12-03 13:54:13

---

独占文件：
- docs/implementation-plans/WBS-UI-PLAN-NEXT-20261022.md
- docs/implementation-plans/UI-PLAN-RUN-WORKTREE-NEXT-20261021.md

基础修订：按 AGENTS.md、需求索引和当前源码修正产品合同为 Project → Lane → Worktree → Branch；Canvas 是 Lane app，任务卡是 Branch 子项并在 Backlog 以可关闭子窗口打开；内部 Run 仅在兼容契约处保留。UI-8/IDE 文件桥如缺少批准 FR/AC 和设计/测试追踪则保持提案/阻塞，不虚构 ID。WBS 的版本和日期头部一致。只改当前有效设计条款，保留明确历史。

新增用户范围：增加“分级记忆”的 UI WBS 任务（可新增 UI-9），引用独立并行 lane 将定义的 SRS-MEMORY-MANAGEMENT-001（FR-MM-001～010、AC-MM-01～08）与 BD-MEMORY-MANAGEMENT-001。覆盖 Task Card memory、Canvas memory，以及适当的 Worktree/Lane/Project scope 和 user-global memory 的上下文入口/查看/筛选/显式保存或晋升/撤回；不同 scope 不得默认串读，跨 scope 晋升需要显式授权，memory 不是权限来源。只规定 UI/交互与验收门，不写成现有能力或新增 app tab，不抢 memory lane 的规范/设计文件。必要时在关联 UI 设计增加同一职责边界的当前条款。

核对历史用 git log -p --follow，不编造历史；如需求文件尚未在分支视野中，按 brief 中约定 ID 和本范围定义引用，标记依赖和未验收。
验证仅做内容/链接/ID核对与 git diff --check，不运行测试。只提交归属文件，author Ulysses <ulysses@mavis.local>；commit message 必须引用 docs/briefs/wbs-ui-contract-20261203.md 和 scripts/automation/dispatcher.py。仅在分配 worktree 操作，不撤销他人改动。

## 6. Read COMMENTS (任务卡留言, 必读, per 守门 v33)

(无任务卡留言)
