# Agent Harness 组合要件定义

**编号：** SRS-AGENT-HARNESS-COMPOSITION-001<br>
**版本：** v0.4，2026-12-05<br>
**状态：** Draft / 候选设计基线；用户已授权功能需求范围，外部 Provider 接入及全部验收仍 OPEN / NOT_RUN<br>
**关联设计：** [基本设计](../basic-design/BD-AGENT-HARNESS-COMPOSITION-001.md)、[详细设计](../detailed-design/DD-AGENT-HARNESS-COMPOSITION-001.md)、[测试设计](../test-design/TD-AGENT-HARNESS-COMPOSITION-001.md)、[Task Card Harness 研究](../research/agent-harness-composition-20261204.md)

## §0 目的与边界

定义如何从 Star Task Card 启动、查看和协作使用外部 Agent harness。用户需要任务卡内分别进入 Agent CLI 与 Agent GUI，并由 Star 在明确授权下协调不同 Agent 的共享记忆和上下文。Star 负责 Task、Run、Worktree 身份映射、授权复验、策略、资源预算、证据和共享记忆边界；外部 Provider 继续拥有自己的 Agent harness、会话、原生 GUI 和私有记忆。Star 不实现第二套 Agent loop 来替换这些 harness。

Task Card 是 Branch 的子项，作为 Backlog 中可关闭的子窗口打开。产品管理顺序为 Project → Lane → Worktree → Branch。Lane 是 Star 的本地管理层；Worktree 是 Lane 管理的本地 checkout，Branch 是该 checkout 的本地 ref/state。远端宿主的 branch 身份不是 Lane 创建或授权前提。选择 Worktree 后，任务卡中的执行入口才可取得明确的 Worktree 上下文。

记忆 scope 与跨 scope allowlist 参考现有候选 [Memory SRS](SRS-MEMORY-MANAGEMENT-001.md) 和 [Memory DD](../detailed-design/DD-MEMORY-MANAGEMENT-001.md)：Task Card 与 Canvas 是兄弟资源，不隐式继承；父子关系只用于解析可能的目标，不代替各资源 owner 的当前授权。此引用是共享设计约束，不表示 Memory Owner 已实现。

本文件是候选产品要件，不证明任一外部 Provider、CLI、GUI、OAuth、数据库、Memory Owner、RLS、Runtime sandbox 或端到端执行已接通。T3 Code 和 Orca 只作为 CLI/GUI/记忆协作流程的研究参考，不复制其品牌、视觉或产品导航。用户指定的首批优先适配家族为 Google、OpenAI Codex、Anthropic Claude、Hermes 与 MiniMax；具体产品发行、命令/API 身份、版本及每种 GUI 能力必须在实施前按官方资料和目标平台逐项固定。Star 内建导航与能力名称保持中性，连接器/Provider 选择处可如实显示已配置的供应方名称。

Task Card 另有独立 Runtime 选项卡，用于查看、选择和受控连接本机 Hyper-V Windows Sandbox 或显式配对的远端 Runtime。Runtime 与 Agent CLI、Agent GUI、Shared Memory 是同一任务卡中的不同 surface；不替换 Provider 的 Agent loop。Sandtree 资源节点只帮助发现候选资源及其 provider 声明的 capabilities/观察状态，不构成 Host pairing、owner 授权、Runtime binding 或可执行 grant。该 UI/Runtime 闭环尚未实现。

## §1 术语与角色

| 术语 | 定义 |
|---|---|
| Provider | 外部 Agent harness、桌面开发环境或其受支持 API/协议的稳定身份。 |
| Provider adapter | Star 内由受信任 Runtime 调用的版本化连接层，声明 CLI、GUI、memory exchange、取消/恢复和资源能力。 |
| Runtime target | 被本地或已配对 Host 管理的隔离执行目标，具有独立 identity、generation、Runtime profile 和受限 operation capabilities；不等同于 Agent Provider、Host 或 InfrastructureOwner 的 K3s cluster。 |
| Sandtree resource | Sandtree topology 中带 `ResourceKind`、provider identity、provider-declared capability set、state 与 `last_seen` 的发现记录；它是候选 inventory，不是授权凭据或当前性证明。 |
| Harness profile | 固定 Provider 版本、adapter 实现摘要、配置摘要、授权方式、能力集合、scope、预算、网络与生命周期策略的不可变快照。 |
| Task binding | 当前 Task Card 与 tenant、Project、Lane、Branch、Worktree、Run、actor 之间的 owner 验证关系。不同资源 ID 不能仅靠客户端或 Provider session 推断。 |
| Context packet | 在一次授权和预算下，给定 Provider session 的最小、有限、带来源的任务与 Memory 内容快照。CLI 与 GUI 通过相同的 packet identity 和 digest 关联。 |
| Memory candidate | Agent 或 Provider 请求持久化的记忆建议。它必须经 Memory Owner 当前授权和规则校验，并由有权 actor 明确审批；candidate 不等于已保存记忆。 |
| Memory Management module | canonical Star Memory 的统一产品/API 与来源编排模块；Task Card Shared Memory tab 是其 consumer/entry point，完整模块规范和验收由独立 Memory workstream 交付。 |
| Memory source origin | 记忆内容的来源类别/身份，例如 Star、CLI、GUI、Runtime、外部 Provider 或具体 session；它描述 provenance，不等于 Memory scope、owner 或授权。来源与 scope/owner 是正交维度。 |

## §2 功能要件

| ID | 要件 | 优先级 |
|---|---|---|
| FR-AHC-001 | 系统必须只启用通过 Star 注册和当前策略验证的 Provider adapter。adapter/profile 必须固定 Provider 与 adapter 版本、实现和配置 digest、协议或可执行文件身份、auth mode、CLI/GUI/memory capabilities、Worktree 映射、网络与数据外发策略、输入输出限制、取消/恢复契约、审计字段和资源预算。未知、缺失、过期或摘要不匹配时 fail closed。 | P0 |
| FR-AHC-002 | 启动、附加、恢复、读取上下文、发送输入和写回结果前，系统必须验证 actor 当前身份，以及 Task、Run、Project、Lane 和可选 Worktree/Branch 的当前 owner 绑定。Task Card 不能因相同标题、路径、分支文本、旧 JWT claim 或 Provider thread ID 被推断到其他资源。 | P0 |
| FR-AHC-003 | Task Card 必须提供独立的 Agent CLI 选项卡，用获准的 Provider adapter 启动或附加真实 CLI/TUI session，并显示 session、profile、授权、绑定、连接、取消、未知结果和验证状态。CLI 内容须进入 Star 批准的 Runtime/执行链；任意 host shell、未绑定 terminal pane、terminal 文本写入或 preview 输出不得标记为 Agent execution。 | P0 |
| FR-AHC-004 | Task Card 必须提供独立的 Agent GUI 选项卡。Provider adapter 可按 capability 与平台声明受支持的 embedded view 或 companion-window/deep-link 模式；UI 必须展示其真实能力和状态。GUI 来源、scheme、origin、session 和 Task binding 必须由 adapter 解析并校验。任意 URL、任意 iframe、页面脚本注入、借用 Provider cookie/token、或仅凭页面加载成功不得授予操作权。 | P0 |
| FR-AHC-005 | CLI 和 GUI 必须使用同一当前 Task/Run/Worktree binding、授权上下文和只读 Context snapshot，但命令/GUI 操作 capability 与 provider credential 保持各自独立。每次给 Provider 提供任务数据前，系统必须构造有界 Context packet，列明 Task/Worktree 引用、选中 MemoryRef、来源 owner/revision/digest、profile digest、授权 receipt、生成时间、过期条件、目标 Provider 和数据外发范围；由用户确认本次将发送的内容。 | P0 |
| FR-AHC-006 | 跨 Agent 共享的持久记忆必须经 Star-owned canonical Memory fabric 与 Memory Owner；支持 task-card、canvas、worktree、lane、project、user-global 等独立 scope。Task Card memory 是默认最小共享 scope；Canvas 与 Task Card 为兄弟 scope，其他 scope 不自动继承。多 scope 组合必须由用户明确选择，并按每个 source/target owner 的当前 authorization/currentness 校验。Memory source origin（Star/CLI/GUI/Runtime/Provider/session）与 Memory scope/owner（task-card/canvas/Worktree/Lane/Project/actor-global）是正交维度：origin 仅记录 lineage，不决定 owner、访问权或持久化位置。每个有界、版本化且可撤销 MemoryRef 和 packet item 必须携带来源 owner/resource、source origin、scope、owner revision/content digest、freshness/expiration、visibility、sensitivity level 与 lineage metadata。Provider native memory 不是真值或 canonical source；隐藏推理/CoT 一律不得采集或发送；raw transcript、cookie、未经授权的宿主数据、附件或工具原始状态不得默认复制。 | P0 |
| FR-AHC-007 | Agent 或 Provider 生成的记忆必须先成为带 proposer/provider、源资源 identity、revision/generation、内容 digest、目标 scope、request identity 和策略版本的 candidate。Memory Owner 必须保留来源 lineage、freshness、visibility、写入/证据引用并复验目标 scope 授权。重叠或陈旧候选必须产生可审阅冲突并固定双方准确 revision，不能静默 last-write-wins。Agent 不能批准自己的 candidate；共享 scope 的 proposer 与 approver 必须是不同有权 actor。user-global 仅限该 actor 的通用偏好，必须由该 actor 显式确认，且不能默认进入 Task Card Context packet。 | P0 |
| FR-AHC-008 | user-global 记忆的逻辑 owner 必须是 actor；不可变 personal/home tenant 仅作物理 RLS 分区锚点，不是授权。团队 tenant、membership、当前工作区或 JWT tenant claim 不能改变此锚点或代替逐次 actor authorization/currentness。 | P0 |
| FR-AHC-009 | 发生撤权、Task/Run/Worktree/Host/Runtime 绑定变化、profile/策略失效、Memory source 失效或 session 过期时，系统必须阻止旧 Context packet 使用，终止后续读取/写入并请求 CLI、GUI、Runtime 与对应 Provider/Host adapter cancel/drain。恢复必须重新解析绑定、重验 actor 授权并生成新 generation。状态未知时不得自动重放不确定写操作。 | P0 |
| FR-AHC-010 | Provider/Runtime 输入输出、工具事件、GUI/Runtime bridge、session/实例数量、并行任务、队列、缓存和日志必须应用有界资源预算、背压与审计。并发可写的 CLI/GUI/Runtime session 必须通过当前 writer lease 或 owner revision/conflict strategy 串行化或显式处理冲突，不得静默覆盖。任务完成必须有独立 validator 的 criterion-linked evidence，并由资源 owner 保存结果/回执；只有 UI 显示、Provider/Runtime self-report、设计或 preview 不能表示任务已完成。外部模型 forget 结果只能按实际证据报告。 | P0 |
| FR-AHC-011 | Provider registry 必须可扩展并覆盖主流中美 Agent harness。第一优先适配家族为 Google、OpenAI Codex、Anthropic Claude、Hermes 与 MiniMax；每个家族按实际发布逐版登记 CLI、GUI embedded/companion、Context packet 输入、结构化记忆候选导出、取消/恢复等能力。未核实的产品发行、接口、GUI 形态或版本不得标记为支持；AC 必须逐 provider/version 验收，不能以一个 Provider 的结果代表其他 Provider。 | P0 |
| FR-AHC-012 | Task Card 必须提供独立 Runtime 选项卡，与 Agent CLI、Agent GUI、Shared Memory 分开。它可列出经 Sandtree/provider 发现的本机 Hyper-V Windows Sandbox 与已显式配对 Host 上的 Runtime 候选，并通过版本化 Runtime adapter/Host Broker 执行该候选明确声明的连接、打开、状态和生命周期操作。Host/Runtime/resource identity、profile digest、generation 与 capability 均需验证；`capabilities`、`last_seen`、在线状态或 UI seed 只作发现/展示信息，不授权、不建立 Runtime binding。不得将标签打开或远端在线当作运行授权，也不得自动回退到 CLI/GUI。 | P0 |
| FR-AHC-013 | 每次 Runtime 发现后的选择、连接/打开、状态变更、文件/Context/Memory 导入导出、取消/恢复及结果读取，必须重新验证 actor、tenant、Project、Lane、Task、Run、Worktree、Host、Runtime 的 owner binding 与 generation，并验证 operation capability grant、nonce、expiry、replay 与撤权状态。Runtime 只接收用户逐项授权的 scope/resource reference；输入输出须记录 source owner revision、digest、lineage、目标 Runtime generation 与预算。队列/事件/输出有界，必须支持 cancel/drain/unknown/recovery，且只有独立 validator 和目标 owner receipt 可完成任务。禁止任意宿主 shell、任意 command/path、跨 tenant/runtime 隐式共享或仅凭 Host/Runtime 在线放行。 | P0 |
| FR-AHC-014 | Runtime profile 必须固定具体 Runtime provider、平台/版本、能力、隔离和持久化语义。Windows Sandbox 需按实际 Windows/WSB 版本与经验证 capability 启用；网络、剪贴板与 host mapped folder 默认关闭或只读，并逐项显式授权。关闭 WSB 会丢弃其软件、文件与状态；不得假定可恢复持久状态或同时启动多个实例。其 Runtime identity/profile 不得与 Multipass guest、K3s cluster、HostEnvironment 或 InfrastructureOwner binding 混用；Linux Infrastructure placement、capacity reservation 与 namespace 不能作为本机/配对 Runtime 授权。 | P0 |
| FR-AHC-015 | Task Card 的 Shared Memory tab 必须作为 Star canonical Memory Management module/Memory Owner 的消费入口，不得在 Harness、CLI、GUI 或 Runtime adapter 内另建 Star 持久记忆库或按 source origin 建立隔离的 Star memory store。所有来源检索、候选导入、审批、冲突、forget 与写回均经该模块和对应 source/target owner 的当前授权；各 adapter 只能提交获准的有界 source reference/结构化 candidate，不得绕过模块直接读写记忆存储。source origin 与 scope/owner 是正交维度，CLI/GUI/Runtime/provider/session origin 可依 owner policy 提议进入不同显式 scope，但不能自行定义或拥有该 scope。Harness 与 Memory Management workstream 必须共享版本化 scope、MemoryRef、owner revision/lineage、receipt 与 currentness 契约；模块自身的完整 SRS/BD/DD/TD/WBS 由独立 workstream 定义，本 SRS 不替代 Phase 10 requirements。GBrain 仅作为能力/性能研究参考，不表示方案复用或产品集成。 | P0 |

### §2.1 首批 Provider 优先范围

| 优先家族 | 优先级 | 登记要求 | 当前状态 |
|---|---|---|---|
| Google | 首批优先 | 实施前核实所选 Google Agent harness 的官方 product/binary/API identity、发行版本、认证方式及 CLI/GUI capability。 | OPEN / NOT_RUN |
| OpenAI Codex | 首批优先 | 核实具体 Codex harness/发行与版本；CLI、GUI、记忆输入/导出分别声明，不相互推断。 | OPEN / NOT_RUN |
| Anthropic Claude | 首批优先 | 核实具体 Claude harness/发行与版本；CLI、GUI、记忆输入/导出分别声明，不相互推断。 | OPEN / NOT_RUN |
| Hermes | 首批优先 | 核实维护方、发行、版本、授权与实际 surface；不能将兼容协议视为官方支持。 | OPEN / NOT_RUN |
| MiniMax | 首批优先 | 核实具体 MiniMax Agent harness/发行与版本；按目标平台逐项声明 capability。 | OPEN / NOT_RUN |

上述清单是用户指定的第一优先 cohort，不代表适配已完成，也不是封闭白名单。后续主流 Provider 可按同一版本化 profile、权限、供应链和验收门加入。GUI 可以提供 embedded 与 companion window 两种能力；只有经该 Provider/version 和平台验收的形态才可启用，禁止从 GUI 静默降级为 CLI/TUI。Runtime 是与 GUI 分开的 Task Card surface；Runtime 连接或状态不能暗示 GUI 已连接，GUI 也不能授权 Runtime 操作。

## §3 UI 状态与错误

- Agent CLI、Agent GUI、Runtime 与 Shared Memory 是任务卡内不同且独立的选项卡，不新增 Lane 顶层 tab；Shared Memory 是 canonical Memory Management module/Memory Owner 的 consumer/entry point，不是独立记忆存储；任务卡仍在 Backlog 子窗口中。
- Provider 未配置、能力不匹配、授权未通过、Worktree 未选、绑定未知、Owner 不可用或 profile digest 不一致时，显示未接入/不可用及实际原因，不展示伪造 session 或 seed 内容。
- GUI 状态必须区分 embedded、companion-window、只读检查、未配置、未授权、已撤权、启动中、连接中断和结果未知。外开窗口可读取 provider/session reference，但不能绕过 Star 的写授权。
- Runtime 状态必须区分 discovered、paired、authorizing、connecting、active、stale、unavailable、ephemeral-disposed、canceling、unknown 与 revoked；Sandtree `last_seen` 或状态 `running` 不代表当前 Host pairing、owner authorization 或 capability grant。身份、generation、profile 或 version 未验证时，操作入口禁用并说明原因。
- Shared Memory 视图必须区分允许读取的 revision、候选、待审、已拒绝、过期、失效、冲突、未知和已忘记；显示 scope 与 lineage 摘要。未收到 Memory Owner receipt 时，不得显示为已保存或已同步。
- 若 Provider 未声明并实证 context packet input 或结构化 memory exchange capability，Shared Memory 仍可显示 Star Owner 的本地状态，但面向该 Provider 的跨 Agent 同步/导入必须标为未接入并禁用；不得模拟成功、复制 Provider 私有 memory 或显示伪同步。
- UI 可以提供对 Provider 本身的链接，但链接打开并不代表 Star 已为 Provider 授权、同步记忆或验证其中执行的操作。

## §4 验收标准

所有 AC 的设计映射见测试设计。当前全部状态为 NOT_RUN。

| ID | 验收条件 | 映射 | 状态 |
|---|---|---|---|
| AC-AHC-01 | adapter/profile 的完整身份、能力、scope、预算和 digest 被固定；未知/变更/不匹配的 Profile 拒绝启动。 | FR-001 | NOT_RUN |
| AC-AHC-02 | Task/Run/Project/Lane/Worktree/actor 任一绑定、currentness 或 capability 不匹配时，CLI、GUI 和 Memory 请求均无受保护数据输出或副作用。 | FR-002、FR-005、FR-006 | NOT_RUN |
| AC-AHC-03 | 实际 CLI session 绑定已授权 Task/Worktree，使用允许的 Runtime/sandbox、有限输出、取消/恢复和独立验证；preview 不构成成功。 | FR-003、FR-009、FR-010 | NOT_RUN |
| AC-AHC-04 | 每个平台声明支持的 GUI profile 仅能打开已验证的 embedded 或 companion 目标；任意 URL/origin、cookie/token 读取、未获批 GUI 操作和授权失败均被阻断并留证。 | FR-004 | NOT_RUN |
| AC-AHC-05 | CLI 与 GUI 使用同一有界、只读 Context packet identity/digest 与当前 Task/Run/Worktree binding；Task Card 默认只读当前卡。task-card、canvas、worktree、lane、project、user-global scope 只有在用户逐项选择且各 owner 当前授权时才可组合；未授权的内容均不得进入 packet，来源/revision/freshness/visibility/sensitivity/lineage 可核验。 | FR-005、FR-006、FR-008 | NOT_RUN |
| AC-AHC-06 | Provider 导入的记忆只能成为带来源 lineage 与 freshness 的候选；重叠/陈旧候选通过冲突流程固定准确 revision 并显式解决，不静默覆盖；Agent 自审或自批被拒绝，user-global 只能由本人对通用偏好显式确认；Memory Owner 未提交时 UI 不显示成功。 | FR-006、FR-007、FR-008 | NOT_RUN |
| AC-AHC-07 | 活跃 session 期间撤权、绑定变更、策略失效、超时、队列满和断线均触发隔离、取消/drain 和可验证恢复；并发可写 session 由 writer lease/revision conflict 阻止静默覆盖；未知写不重放。 | FR-009、FR-010 | NOT_RUN |
| AC-AHC-08 | 每个宣布支持的 Provider 版本在目标 PostgreSQL/RLS/grants、身份与授权、真实 CLI、真实 GUI、Runtime sandbox、资源预算、独立验证和结果回写矩阵中通过；不同 Provider failure 不被同一个 mock 替代。 | FR-001–011 | NOT_RUN |
| AC-AHC-09 | 每次本地 CLI/GUI 启动均经已配对且可信的 Star Host Broker；grant 绑定 actor、Task/Run、owner-resolved Worktree、Host identity、Provider profile digest、capability、nonce、generation 与 expiry。浏览器任意 command/path/URL、开放 localhost 调用、过期/重放/撤销/断连 grant，以及 GUI 静默回退到 CLI 均须在进程或窗口启动及数据外发前被拒绝并留证。 | FR-001、002、003、004、009、011 | NOT_RUN |
| AC-AHC-10 | Task Card Runtime tab 只能对可验证、已授权的本机 Windows Sandbox 或已配对远端 Runtime 建立 binding。每个操作前复验 actor、tenant、Project、Lane、Task、Run、Worktree、Host/Runtime identity 与 generation、profile digest、capability grant、nonce、expiry 和 replay；`last_seen`、GUI tab、在线状态、Sandtree discovery 或本地 mock 不得授权。任意 shell/command/path、未认证 localhost、跨 tenant/runtime 访问均在启动或 payload egress 前 fail closed。 | FR-001、002、009、012、013 | NOT_RUN |
| AC-AHC-11 | Context、Worktree 文件与 MemoryRef 导入/导出须逐项显式选择并经每个 source/target owner 当前授权；receipt 固定 source revision/digest/lineage、target Runtime generation、egress 与预算。scope allowlist 外数据不出现在 Runtime packet；队列/输出有界，撤权立即停止新 I/O 并执行 cancel/drain；恢复必须新 grant、新 generation、新 packet consent；只有独立 validator + owner receipt 可完成。 | FR-005、006、007、009、010、013 | NOT_RUN |
| AC-AHC-12 | Windows Sandbox 仅在具体 OS/WSB 版本和已验证 capability 符合 profile 时启用。验收证明默认网络/剪贴板/host folder 不被静默开放，映射路径有限且默认只读，WSB 关闭后按 disposed 处理并以新 generation 重新授权；不假定持久状态、并发多实例或 `wsb exec` 是可任意执行/取回输出的接口。Runtime target 与 Multipass/K3s/InfrastructureOwner binding 的 identity、授权和容量预留必须隔离。 | FR-AHC-012、014 | NOT_RUN |
| AC-AHC-13 | Shared Memory tab 仅调用 canonical Memory Management module/Memory Owner；CLI/GUI/Runtime source adapter 不得另建 Star 持久记忆副本或绕过模块直接读写。source origin（Star/CLI/GUI/Runtime/Provider/session）与 owner scope（Task Card/Canvas/Worktree/Lane/Project/actor-global）正交，origin 不授权也不决定 Star 存储位置。检索、candidate、审批、forget、冲突和写回均有 source/target owner current authorization、revision/lineage 与持久 receipt；模块完整验收遵循独立 Memory Management workstream，而非本 SRS 替代 Phase 10 requirements。 | FR-AHC-006、007、015 | NOT_RUN |

## §5 安全与隐私约束

1. Star 是 Task/Run/Worktree 授权与策略的控制面。Provider 登录或 native permission mode 不等于 Star grant。
2. Provider credential 必须留在其 owner 的 credential store；Star 只保存最小 opaque reference。Google 登录 token、数据库 credential 和 Provider secret 不能混用或转交给 GUI。
3. Context packet 仅发送 Task 用户逐项选择且 Star owner 当前允许的内容，并按固定 byte/token/source 数量预算截断。截断和省略必须可见，不能静默改变 scope。
4. 隐藏推理/CoT 一律不得采集或发送；raw provider transcript、工具原始状态、截图、附件和 Provider private memory 默认不复制或跨 provider 转发。结构化导入仍需显示来源、目标 scope 和审阅状态。
5. Task Card 与 Canvas 是 Lane 内兄弟资源。user-global 与 GLOBAL chat 是不同概念；Task Card 不自动读取 user-global。actor home-tenant anchor 不授予团队成员、Provider 或其他 actor 访问权。
6. GUI 的浏览器显示与 GUI 产生的有副作用命令分别授权。GUI adapter 无法把副作用绑定到当前 Task/actor capability 时，仅可开放经验证的 read-only view，或保持禁用。
7. Memory forget 和撤权只报告 Star 及已收到 owner receipt 的 Provider 操作。没有 Provider/API evidence 时，不声称外部模型已遗忘。
8. Runtime 与 Agent Provider/Host/Infrastructure 是不同 identity。Sandtree resource discovery 是观察面；pairing、owner receipt、短期 operation grant 和每次 currentness 才是操作门。Runtime 不继承 GUI/CLI grant、tenant membership 或其他 Runtime 的 memory/file scope。
9. Windows Sandbox 的网络、剪贴板、mapped folder、logon command 与 memory 等配置均作为版本化能力/策略边界；没有明确且当前的 capability grant 时关闭或不可用。不得将 sandbox 内状态当作 Star canonical memory 或可恢复持久工作区。

## §6 需求追溯

| FR | 基本设计 | 详细设计 | 验收 |
|---|---|---|---|
| FR-AHC-001 | BD §2、§3 | DD §2.1、§3.1 | AC-AHC-01、08、09、10 |
| FR-AHC-002 | BD §2、§4 | DD §2.2、§2.2.1、§3.1、§3.6、§4 | AC-AHC-02、08、09、10 |
| FR-AHC-003 | BD §3、§5 | DD §2.1、§2.2.1、§2.3、§3.1、§3.2、§3.5、§4 | AC-AHC-02、03、07、08、09 |
| FR-AHC-004 | BD §3、§5 | DD §2.1、§2.2.1、§3.3、§4、§5 | AC-AHC-02、04、07、08、09 |
| FR-AHC-005 | BD §4、§6 | DD §2.2、§2.4、§3.1 | AC-AHC-02、05 |
| FR-AHC-006 | BD §3、§4、§6 | DD §2.4、§2.5、§3.4 | AC-AHC-02、05、06 |
| FR-AHC-007 | BD §4、§6 | DD §2.5、§3.4、§5 | AC-AHC-06 |
| FR-AHC-008 | BD §4、§6 | DD §2.2、§2.5、§3.4 | AC-AHC-05、06 |
| FR-AHC-009 | BD §7、§8 | DD §2.2.1、§2.3、§3.4、§3.6、§4、§5 | AC-AHC-07、09、10、11 |
| FR-AHC-010 | BD §3、§8 | DD §2.1、§2.6、§3.2、§3.3、§3.5、§3.6、§5 | AC-AHC-03、04、07、08、11 |
| FR-AHC-011 | BD §2、§5 | DD §1、§2.1、§3.1、§5 | AC-AHC-01、08、09 |
| FR-AHC-012 | BD §2、§3、§4、§7 | DD §1、§2.1.1、§2.2.2、§3.1、§3.6、§4、§5 | AC-AHC-10、12 |
| FR-AHC-013 | BD §4、§6、§7、§8 | DD §2.2.2、§2.4、§2.5、§3.6、§4、§5 | AC-AHC-10、11 |
| FR-AHC-014 | BD §1、§5、§8 | DD §1、§2.1.1、§3.6、§4、§5 | AC-AHC-12 |
| FR-AHC-015 | BD §2、§3、§6、§9 | DD §2.5、§3.4、§3.6、§5、§6 | AC-AHC-06、13 |

## §7 状态与修订记录

研究依据：[Task Card 外部 Agent Harness 组合研究](../research/agent-harness-composition-20261204.md)；Windows Sandbox 的官方版本/生命周期资料见 DD §2.1.1。研究是设计输入，不是 Provider/Runtime integration proof。用户已授权 CLI/GUI/Runtime 组合与共享 Memory module consumer 的功能范围；本 v0.4 SRS/BD/DD/TD 是 2026-12-05 候选设计基线，仍待文档评审。所有 FR/AC 执行、Provider/Runtime/Memory module 实施与目标环境证据仍 OPEN / NOT_RUN。

| 版本 | 日期 | 修订内容 | 审核状态 |
|---|---|---|---|
| v0.1 | 2026-12-04 | 按已授权的 Task Card CLI/GUI 选项卡、跨 Agent canonical Memory scope 与安全需求定义十项 FR、八项 AC 和 owner/Provider 边界；关联候选 BD/DD/TD 与 WBS。 | Draft；文档评审待完成，AC 未运行 |
| v0.2 | 2026-12-04 | 按用户指定中美首批 Provider 优先家族，加入版本化 Provider 覆盖矩阵与可信 Host Broker/paired Host 启动门；新增 FR-AHC-011、AC-AHC-09，明确 GUI capability 不得静默回退为 CLI。 | Draft；文档评审待完成，所有 AC 未运行 |
| v0.3 | 2026-12-05 | 新增 Task Card 独立 Runtime surface、Sandtree 发现与 Host/Runtime operation grant、显式 scope/lineage 与 Windows Sandbox 版本/临时状态门；新增 FR-AHC-012..014、AC-AHC-10..12。 | Draft；文档评审待完成，所有 AC 未运行 |
| v0.4 | 2026-12-05 | 明确 Shared Memory tab 是 canonical Memory Management module/Memory Owner consumer，Runtime/CLI/GUI source adapter 不可维护旁路 Star memory；新增 FR-AHC-015/AC-AHC-13 并依赖独立 Memory Management workstream。 | Draft；模块自身设计/实现和所有 AC 未运行 |
