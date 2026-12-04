# MEMORY-MANAGEMENT-DESIGN-REVIEW-001 — 记忆管理设计一致性审查

> 日期：2026-12-03
> 审查状态：已完成文档审查；**非要件批准、非实现验收**。Memory SRS/BD 仍为 Draft，八项 AC 均 NOT_RUN，Lane WBS Phase 10.1–10.7 均保持 OPEN/NOT_RUN。
> 审查基线：本 lane 从 dev 文档快照建立；只审查要件、基本设计、WBS、Agent Runtime 记忆引用与索引链路，不改这些来源文件。

## 1. 目的与结论

检查分级记忆管理的 SRS、基本设计是否足以支撑 Lane WBS Phase 10.1–10.7，并与聊天上下文控制、Agent Runtime MemoryRef 及 UI-9 保持一致。

文档已建立明确的目标模型：六类持久 scope 与 Run/Agent 单次 snapshot 分开，scope 与 kind 分轴，检索先授权，候选须显式批准，记忆保存来源 lineage，并由 owner 回执驱动失效/forget。FR-MM-001～010 与 AC-MM-01～08 的基础追踪也已写入 SRS/BD。这些内容可作为 Draft 设计基线，但不能证明 owner/API/schema/profile 已确定或任何实现门已通过。

仍有三个阻止 Phase 10 闭合的跨文档缺口：

1. Memory Owner 与聊天上下文控制所称“派生数据 owner”之间没有明确映射，实际授权/失效回执 owner 未定。
2. 新设计所需的版本化 MemoryRef/snapshot 与 Agent Runtime 的 MemoryRef(memory_id) 尚未对齐。
3. Lane WBS 10.6 漏掉 actor-private user-global UI，且没有追踪 FR-MM-006/AC-MM-06 的 provenance 展示；UI WBS UI-9 已包含该 scope。

因此不建议把任何 10.1–10.7 标为完成。先关闭 §3 的决策与 WBS 追踪缺口，再进入详细设计和批准流程。

## 2. 审查范围与证据

| 来源 | 位置与现状 | 本审查用途 |
|---|---|---|
| docs/requirements/SRS-MEMORY-MANAGEMENT-001.md | §1–§6；v0.1 Draft；FR-MM-001～010 均 Draft，AC-MM-01～08 均 NOT_RUN | Scope/kind、授权、审批、lineage、失效、Run snapshot 与 FR/AC 追踪 |
| docs/basic-design/BD-MEMORY-MANAGEMENT-001.md | §0–§11；v0.1 Draft；明确不表示 Memory Owner、数据库、索引或 provider 已实现 | 身份矩阵、owner 分工、read/write path、W/T/M、UI/Run 合同及开放项 |
| docs/requirements/SRS-CHAT-CONTEXT-CONTROL-001.md、docs/basic-design/BD-CHAT-CONTEXT-CONTROL-001.md | v0.1 Draft；撤回、依赖失效、跨 owner receipts 与验收未完成 | 核对消息撤回/上下文派生数据与 Memory 失效接口边界 |
| docs/requirements/SRS-STAR-AGENT-RUNTIME-001.md | §13、§41；MemoryRef/Memory Store 映射 P3-D 待启 | 核对 memory 消费引用与单次执行快照合同 |
| docs/architecture/2026-11-15-lane-workspace/WBS-LANE-WORKSPACE-001.md | v1.10，Phase 10.1–10.7 全部 OPEN/NOT_RUN | 当前 memory 交付分解与门禁 |
| docs/implementation-plans/WBS-UI-PLAN-NEXT-20261022.md | UI-9 OPEN/NOT_RUN；SRS/BD Draft，AC NOT_RUN | UI scope、入口和验收约束 |
| docs/INDEX.md、docs/requirements/README.md、docs/basic-design/README.md | docs/INDEX 指向专题目录索引；两个专题 README 已链接 Memory SRS/BD | 核对规范入口与文档可发现性 |
| docs/features/G04-agent-runtime.md | FR-04-28 与 /api/v1/memory 标作部分/内存态 | 区分旧内存 CRUD 与 scope-aware 持久记忆设计 |

### 证据覆盖说明

Codebase Memory 项目 STAR-D-Star 状态为 ready/fast，generation 为 2026-11-15T15:38:24Z；docs/ 在索引中按设计排除。对本报告使用的 12 个文档路径逐项检查 coverage 后均为 excluded/not_tracked，docs scope 返回 known_gaps。因此本文基于本 lane 的直接文件读取与文本检索（PowerShell Get-Content/rg），不把图索引当作文档证据。未运行测试；本任务是文档审查。

## 3. 审查发现

### P1 — Memory Owner 尚未映射到派生数据 owner

BD-MEMORY-MANAGEMENT-001.md §0、§2 将 Memory Owner 定义为拟议的记忆目标 owner，并明示“待接口审查”（第 8、45 行）；§11 仍将“Memory Owner 是新 owner 还是适配既有 owner”列为实现前开放项（第 153–155 行）。与此同时，BD-CHAT-CONTEXT-CONTROL-001.md §1 把摘要、记忆、检索与缓存分别归入“派生数据 owner”（第 20 行），要求对应 owner 接收失效/重建命令并给 receipt（第 41–42、53–58 行）。两份设计可能兼容，但没有明确 Memory Owner 是否就是记忆这一类派生数据 owner、是否由 Context owner 委托，以及由谁维护依赖清单与聚合终态。

**影响：** 10.1 的 owner contract、10.4 的 source→memory invalidation/receipt、10.7 的跨 owner 验收均不能闭合。若两个文档按不同 owner 拆分实现，可能遗漏消息撤回后记忆索引的 fence 和恢复责任。

**关闭证据：** 确认 owner/RACI 与接口矩阵，标明消息/资源 source owner、Context owner、Memory Owner、Run owner 的 identity/revision/ACL 来源、事务边界、Outbox/Inbox、幂等键、receipt 及未知状态的权威查询方；两份 BD 使用同一术语或显式声明映射。

### P1 — Agent Runtime 的 MemoryRef 尚无版本化消费合同

SRS-STAR-AGENT-RUNTIME-001.md §13 将组件写作 MemoryRef(memory_id)，并把 Memory Store 映射为 P3-D 待启（第 389、445–453 行）；§41 只规定五类记忆外置、Agent 持有 MemoryRef，仍为 P3-D 待启（第 760–764 行）。Memory SRS/BD 则要求 Run 固定 scope allowlist、memory revision/digest、profile/version/digest、context budget、snapshot identity 和消费/取消回执（SRS FR-MM-010、AC-MM-08；BD §5、§7、§9）。目前仅在 Memory SRS §6 以“兼容”概述两者，没有版本化 MemoryRef 的字段/协议、snapshot 与 Run owner 的契约或迁移兼容规则。

**影响：** 10.5 的固定 snapshot/profile/digest 无法映射到 Runtime 组件，10.7 也缺 Runtime 消费者验收项。不能把 memory_id 引用当作 source revision、ACL 新鲜度或 snapshot fence 的证明。

**关闭证据：** 决定 MemoryRef 的 canonical 类型/API 及版本演进方式；最低限度明确 scope/resource identity、memory revision/digest、source lineage/fence、一次 Run snapshot identity、profile/version/digest、预算与 invalidation/cancel receipt 的 owner；同步 Agent Runtime SRS/相关设计和 Phase 10 trace。

### P1 — Lane WBS 10.6 未覆盖 user-global UI 与 provenance 验收

Memory SRS §1.1、FR-MM-001/002、AC-MM-01/05 将 user-global 定义为 actor-private scope；Memory BD §8 第 127 行要求在该 actor 的个人偏好管理上下文提供入口，且不得以 GLOBAL chat 授权。UI WBS UI-9 也明确要求 actor-private user-global memory management（第 38 行）。但 Lane WBS 10.6 只列 Backlog Task Card、Canvas、Project/Lane/Worktree 上下文（第 120 行），没有列 user-global 的入口位置/actor 身份提示。同时该项映射 FR-MM-001/002/004/005/009 与 AC-MM-01/02/04/05/07，未映射持久 provenance 与来源核对的 FR-MM-006/AC-MM-06；UI-9 只要求显示 scope/source/revision/kind/status/receipt，没有明确 creator/reviewer、expiry/retention、授权 provenance 如何展示或以受限详情提供。

**影响：** UI-9 与 Lane WBS 对个人记忆入口的验收范围不一致；10.6 的来源可视化无法证明 FR-MM-006 的 lineage 可被获授权用户检查。

**关闭证据：** 在 10.6 明确 actor-private user-global 入口/资源身份和 GLOBAL chat 分界；补齐 FR-MM-006/AC-MM-06 trace，定义 UI 必须显示的最小 provenance/expiry/reviewer 信息与权限隐藏规则，或以正式决定将部分细节留在“获授权查看来源/影响”详情页。

### P2 — FR-MM-004 的审批 actor 与 scope owner 权限仍有歧义

SRS FR-MM-004 允许“用户或目标 scope owner”显式确认（第 39 行），FR-MM-005 要求目标 owner 校验写入授权（第 40 行）。BD §3 第 55–56 行要求审批者同时具有 source read 与 target write，并由 Memory Owner 在自身事务校验审批者、提交新版本与 receipt。这里的“用户”“目标 scope owner”和“Memory Owner”是不同概念，但缺少组合规则：目标资源 owner 是否能代替当前 actor 审批，Memory Owner 只验证/写入还是具有产品审批权，user-global 的唯一批准身份如何确认。

**影响：** 10.3 的审批闭环与 AC-MM-04/05 的 actor/授权组合不够可执行；不能仅凭“用户确认”推断目标 owner 已授权写入。

**关闭证据：** 按 scope 列出可批准的 actor 角色、source read 与 target write 的判定 owner、审批 receipt 字段与 revoke 时的处理；明确 user-global 只能由该 actor 批准。

### P2 — AC-MM-05 未覆盖 Worktree 作为晋升目标

SRS FR-MM-005 描述通用跨 scope 晋升（第 40 行），且 Worktree 是 FR-MM-001 的六个持久 scope 之一（第 36 行）；但 AC-MM-05 测试目标枚举 user-global 与 Task Card/Canvas/Lane/Project，缺少 Worktree（第 68 行）。Lane WBS 10.3 映射 AC-MM-05，UI-9 也包含获授权 Worktree 上下文。因此 trace 表看似完整，却没有明确的 Worktree promotion 成功与失败用例。

**关闭证据：** 在 AC-MM-05 纳入获授权 Worktree 的目标晋升及 ACL/身份/来源 lineage 检查，或以获批的范围决策说明 Worktree 不支持晋升并同步 FR/BD/WBS/UI 追踪。

### P2 — Agent Runtime feature 状态须与新 scope 模型明确区分

docs/features/G04-agent-runtime.md 将 FR-04-28 和 Memory API 标为部分/内存态（第 83、218、494 行），并在第 538 行指出 star-memory 目前不能由 Runtime/REST 正常使用。该记录可与“基础 CRUD 存在、owner-backed durable scope 尚未实现”并存；但没有直接链接到新的 Memory SRS/BD，也未明确它不证明六类 scope、owner ACL、持久 provenance、Run snapshot 或 forget receipt。Agent Runtime SRS §41 仍显示 P3-D 待启。

**影响：** 维护者可能把旧 Agent 记忆 CRUD 的“部分实现”误读成 UI-9/Phase 10 目标能力。UI WBS 将 memory UI/retrieval 标为 unavailable 是正确边界，feature 审计应保持同一解释。

**关闭证据：** 在 G04 对应功能表或引用处注明它只覆盖进程内短/长期 memory API，不代表本 SRS 的 owner-backed scopes；链接本 SRS/BD，并继续以 source owner 及 AC 证据决定状态。

## 4. Phase 10.1–10.7 逐项验收与阻断矩阵

下表中的“完成证据”是把状态从 OPEN/NOT_RUN 推进前必须获得的证据，不代表当前已经具备。

| WBS | 文档覆盖 | 关闭所需的可核实证据 | 当前阻断 | 审查状态 |
|---|---|---|---|---|
| 10.1 Scope 与 owner contract | Memory SRS §1.1/FR-MM-001/006；BD §1.1/§2 列出六类 identity、source owner、Memory Owner 与 Run owner | 每类 scope 的 canonical identity/API、current ACL/revision owner、resource binding；Memory Owner 与 Context 派生数据 owner 映射 | 当前只有逻辑 identity；接口与新/既有 Memory Owner 决策未定 | OPEN / NOT_RUN |
| 10.2 授权过滤、继承与隔离 | FR-MM-002/007；BD §1/§2/§5 定义当前 scope 默认、allowlist、auth-first、siblings/actor-global 隔离与 side-channel 防护 | 每个资源 owner 的授权/current revision 接口和 freshness fence；未授权、失权、未知、切换与缓存场景的负向验收证据 | source owner API/receipt 未确认；设计原则尚无 owner-backed 证明 | OPEN / NOT_RUN |
| 10.3 Candidate、审批、晋升与 forget | FR-MM-004/005/009；BD §3/§8 定义短 TTL、source/target 授权、显式目标、敏感检查、lineage/receipt | actor × source scope × target scope 权限矩阵；candidate/durable 隔离；幂等审批、新 revision、拒绝及 forget receipt | approver 角色/决策边界待明确；AC-MM-05 缺 Worktree target | OPEN / NOT_RUN |
| 10.4 Lineage、保留与 invalidation | FR-MM-003/006/008/009；BD §4/§6/§7 定义 provenance 字段、W/T/M 和失效状态 | 每个物理表/索引的 W/T/M、RLS、retention 与 schema；source owner event/receipt、Memory Inbox/outbox/recovery；各 owner invalidation/rebuild proof | 表结构、RLS、保留策略及真实 owner 事件/回执尚未落实 | OPEN / NOT_RUN |
| 10.5 Run snapshot、预算与取消 | FR-MM-010/AC-MM-08；BD §5/§6/§9 定义 allowlist、固定 refs/profile/digest、budget、fence、cancel/drain 和提交点复验 | 版本化 MemoryRef/snapshot 契约；Run owner 固定与消费 receipt；profile owner/版本和明确预算配置；失效/撤权及取消未知结果验收 | Agent Runtime §13/§41 未表达新版本字段；profile 与量化阈值需结合目标拓扑核定 | OPEN / NOT_RUN |
| 10.6 UI 入口与范围提示 | FR-MM-001/002/004/005/009；BD §8；UI WBS UI-9 | Backlog/Canvas/Worktree/Lane/Project 与 actor-private user-global 各自入口/上下文；scope/source/provenance/status/receipt 和 ACL-aware hiding；不误用 GLOBAL chat | Lane WBS 漏 user-global；未纳 FR-MM-006/AC-MM-06 provenance UI trace；UI-9 仍依赖 Memory Owner APIs | OPEN / NOT_RUN |
| 10.7 验收和实施门 | SRS §5、AC-MM-01～08；BD §10/§11；Lane WBS 10.7 有总门 | 解决本报告 findings；FR→AC→schema/API→详细设计→owner-specific test 的完整 trace；目标环境、故障注入、双 owner/RLS 与消费快照证据后再决定可用状态 | 现只有文档映射；8 项 AC 均 NOT_RUN，owner/profile/storage contracts 未确认，缺详细设计及实现证据 | OPEN / NOT_RUN |

## 5. 建议的闭合顺序

1. 冻结 owner 拓扑与审批权：明确 Memory Owner、Context 的记忆派生数据 owner、每个 source owner、Run owner 的分工及 receipts 的权威来源。
2. 对齐 MemoryRef/snapshot/profile：为 Memory Owner 与 Agent Runtime 定义兼容的版本化引用、fence、消费 receipt 和预算接口；更新 Runtime 追踪。
3. 修正验收范围：在 AC-MM-05 覆盖 Worktree target；在 Lane WBS 10.6 纳入 user-global 入口与 FR-MM-006/AC-MM-06 provenance UI trace；核对 UI-9 的同一范围。
4. 冻结 storage/event contract：物理 schema、每表 W/T/M 与 RLS、retention/TTL、索引版本、source owner Outbox/Inbox、恢复/幂等/unknown receipt 及 profile owner/version/digest。
5. 补详细设计和可执行测试设计后，再批准 SRS/BD 与实施 scope。实现后以 owner 接口、真实授权目录/目标 DB、故障注入和运行中撤权证据更新 AC；未验收前 UI 与 retrieval 继续不可用或显示明确未接入。

## 6. 追踪矩阵与验证状态

SRS §5 已将 FR-MM-001～010 全部映射至 AC-MM-01～08 与 BD 章节（SRS-MEMORY-MANAGEMENT-001.md 第 73–86 行）；BD §10 复列该映射（第 138–151 行）。Lane WBS 10.1–10.7 也逐项引用主要 FR/AC 及 BD 章节（WBS-LANE-WORKSPACE-001.md 第 115–121 行）。这是文档追踪存在性，不是以下事实的证明：

- 任何 FR 已批准、AC 已执行或验收通过；
- 任一 scope owner/API、Memory Owner、profile、数据库、索引或 Runtime MemoryRef 已落地；
- UI、Agent 或 Run 可以启用记忆读写/晋升/forget；
- 消息撤回后所有第三方模型/provider 已遗忘输入。

文档入口链路可用：docs/INDEX.md 第 8–9 行指向 requirements/README.md 与 basic-design/README.md；requirements README 第 23 行列出 Memory SRS，basic-design README 第 26 行列出 Memory BD 并明确 Draft/NOT_RUN 及禁止实现授权。索引没有直接列单个专题册，但其既定导航方式是通过专题 README 进入，当前未构成断链。

## 7. 已知缺口

- 本报告只审查文档模型与追踪，不审计或变更源码；独立源码审计由另一 lane 执行。G04 的现有状态仅作为文档交叉引用，不据此宣称授权/持久化状态。
- SRS/BD 与聊天上下文文档都保持 Draft；本报告不代替 Ulysses 对产品范围的批准，也不替代 owner/API 确认。
- Codebase Memory 将 docs/ 整体排除，当前 generation 早于本批文档。报告已直接读取实际文档并记录此限制；图覆盖信号不是文档完整性证明。
- 没有运行测试、数据库迁移或部署验证，也没有目标环境的故障注入证据。
- Phase 10 定义的是记忆设计与后续实施准备；本审查完成的是一个设计一致性检查工件，未完成所有 WBS 项。

## 8. 审查决定

- Memory SRS/BD：保留 Draft；不批准实现。
- Phase 10.1–10.7：全部保留 OPEN/NOT_RUN。
- UI-9 与 Memory retrieval：保留 OPEN/NOT_RUN；owner/API 与验收门通过前不可声明可用。
- 后续更新须按 §3 findings 与 §4 关闭证据回写对应 SRS、BD、Agent Runtime、AC 和 WBS，并保留新的修订历史；本审查意见不代替需求批准。