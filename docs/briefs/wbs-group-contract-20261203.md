# Brief: wbs-group-contract-20261203

**Agent**: worker
**Phase**: WBS-REVIEW-REMEDIATION-20261203
**Created**: 2026-12-03 13:14:45

---

独占文件：
- docs/implementation-plans/WORKTREE-GROUP-NEXT-WBS-2026-10-18.md

任务：只修订该 WBS。对照 D:/Star/AGENTS.md、当前需求索引与代码证据，纠正活动/当前合同为 Project → Lane → Worktree → Branch，并确保任务卡是 Branch 子项、在 Backlog 中以可关闭子窗口打开，不作为 app tab。Lane Detail 的服务端编辑提示只说明用户可去 Lane 详情页面处理时，必须依代码确认实际行为；已核实行为是显示错误/操作提示并返回，不发生导航。过时的活动 W1 判据应更新到当前合同，明确哪些要求仍未实现，不把预览/seed 标作可用。保留明确标日期的历史内容。该文件 v0.87 标头与修订表之间存在版本记录缺口：先用 git log -p --follow 和当前表实证；只有证据支持时才补注，严禁补写虚构的 v0.86 历史。修订为新版本并记录可验证变更。

验证：只做内容核对和 git diff --check；不要运行测试。仅提交此归属文件，commit author 使用 Ulysses <ulysses@mavis.local>。commit message 必须引用 docs/briefs/wbs-group-contract-20261203.md 和 scripts/automation/dispatcher.py。你与其他 lane 共用仓库，别覆盖或撤销他人改动；只在分配给你的隔离 worktree 操作。

## 6. Read COMMENTS (任务卡留言, 必读, per 守门 v33)

(无任务卡留言)
