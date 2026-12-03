# Brief: memory-scope-20261203

**Agent**: worker
**Phase**: WBS-MEMORY-SCOPE-20261203
**Created**: 2026-12-03 13:54:13

---

独占文件：
- 新建 docs/requirements/SRS-MEMORY-MANAGEMENT-001.md
- 更新 docs/requirements/README.md
- 新建 docs/basic-design/BD-MEMORY-MANAGEMENT-001.md
- 更新 docs/basic-design/README.md
- 更新 docs/architecture/2026-11-15-lane-workspace/WBS-LANE-WORKSPACE-001.md

用户要求定义 Task Card memory、Canvas memory、global memory，并补充合理中间层，纳入 WBS。请定义并区分两个轴：scope（Task Card、Canvas、必要的 Worktree/Lane/Project、user-global；Run/Agent 为一次执行的固定上下文快照，不是共享持久 scope）与 kind（兼容现有 SRS-STAR-AGENT-RUNTIME-001 §41 的 Semantic/Episodic/User/Workflow/Knowledge Reference）。Task Card 是 Branch 子项；Canvas 是 Lane app，可有明确 Worktree binding。规则必须明确：任务卡与 Canvas 是兄弟 scope，互不默认读取；Task Card 不自动读取兄弟任务；继承上层 Worktree/Lane/Project 事实须逐次按对应 owner 当前授权过滤；user-global 只属于该 actor，默认只放经用户确认的通用偏好，不自动接收项目/客户/源消息内容。跨 scope 晋升需显式操作、来源血缘、敏感信息检查和目标 owner 授权，绝不静默自动提升。

定义记忆为非权威派生数据：不能替代任务/Canvas/Project 的当前源事实或作为授权依据。设计 Memory Owner 对记忆版本/索引/失效事实的责任边界，同时保留源资源 owner 的身份与 ACL 权威；禁止跨 owner 直写。每项持久记忆记录 scope/resource identity、kind、来源 identity/revision/digest、授权范围、创建/审核者、状态/有效期、版本与删除/失效 lineage；读取前先过滤授权范围再检索。当前源事实和策略优先于记忆，冲突/过期时标 stale/conflict 并提示核对，不按最近写入覆盖。Agent 可提出候选，需用户或目标 owner 显式确认后才成为 durable memory；支持查看、修订、禁止使用/forget 和影响追踪。来源撤回/修改/撤权/资源归档时，依赖记忆与派生检索索引需失效/重建；血缘或 owner receipt 不完整则标 partial/unknown 并禁止不安全继续，不能承诺第三方模型已遗忘。

为 Run/Agent 定义显式 scope allowlist、授权过滤、profile/version/digest 固定快照、context budget 和 bounded retrieval；运行中撤权/失效要 cancel/drain，工具调用仍实时复验权限/策略/预算。UI 入口与 Lane/TaskCard/Canvas 的定位遵守 AGENTS.md；GLOBAL memory 不等同于 GLOBAL chat 的 Worktree 权限。写出 FR-MM-001～010，AC-MM-01～08（全部 Draft/NOT_RUN），并为每个 FR 给出 AC、基本设计章节及验收证据映射。新 SRS 与 BD 均为目标设计，不能宣称已实现/验收。基本设计列出完整逻辑 W/T/M 分类：短 TTL 候选/检索暂存=Work，已采纳记忆版本/来源血缘/审批/失效审计/Run 消费快照=Transaction，版本化记忆策略/Scope policy=Master；物理 schema 未定不阻止逻辑分类，具体表/RLS/retention 后续逐表落实并维持 100% W/T/M 覆盖。链接并复用现有 Chat Context Control 的来源血缘/撤回失效、Agent Runtime MemoryRef 约束，不改写其历史。

WBS-LANE-WORKSPACE 新增 Phase 10，逐项拆分规范/owner&scope/授权过滤与继承/采集晋升/lifecycle&invalidation/Run snapshot&budget/UI接入/验收工作；链接 FR-MM 和 AC-MM；全部 OPEN/NOT_RUN，先决条件是设计审查/各源 owner 契约。更新版本与修订历史，不虚构历史。验证仅内容/链接/ID核对与 git diff --check，不运行测试。只提交上述归属路径，author Ulysses <ulysses@mavis.local>，commit message 必须引用 docs/briefs/memory-scope-20261203.md 和 scripts/automation/dispatcher.py。只在分配 worktree 工作。

## 6. Read COMMENTS (任务卡留言, 必读, per 守门 v33)

(无任务卡留言)
