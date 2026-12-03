# Brief: wbs-ui-contract-20261203

**Agent**: worker
**Phase**: WBS-REVIEW-REMEDIATION-20261203
**Created**: 2026-12-03 13:14:45

---

独占文件：
- docs/implementation-plans/WBS-UI-PLAN-NEXT-20261022.md
- docs/implementation-plans/UI-PLAN-RUN-WORKTREE-NEXT-20261021.md

任务：只在本 lane 修订上述文件。对照 D:/Star/AGENTS.md、当前需求索引和当前代码证据，纠正活动 UI 计划中的产品层级与验收边界：Project → Lane → Worktree → Branch；Lane app 中有 Canvas；任务卡是 Branch 子项，在 Backlog 中以可关闭子窗口打开，不能作为 Lane app tab；仅在必要 adapter/存储兼容处保留内部 Run 术语。WBS 中 UI-8/IDE 文件桥接若尚无批准 FR/AC 与设计/测试追踪，明确标成提案/阻塞，不能创建虚构需求 ID 或写成可实施授权。修复 WBS 当前日期/修订版本标头一致性。关联 UI 设计仅纠正当前有效契约，保留并标清历史记录，勿批量重写历史叙述。核对相关历史时用 git log -p --follow，不可编造历史。

验证：只做内容核对和 git diff --check；不要运行测试。仅提交以上两个归属文件，commit author 使用 Ulysses <ulysses@mavis.local>。commit message 必须引用 docs/briefs/wbs-ui-contract-20261203.md 和 scripts/automation/dispatcher.py。你与其他 lane 共用仓库，别覆盖或撤销他人改动；只在分配给你的隔离 worktree 操作。

## 6. Read COMMENTS (任务卡留言, 必读, per 守门 v33)

(无任务卡留言)
