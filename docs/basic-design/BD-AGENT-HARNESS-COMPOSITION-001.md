# Agent Harness 组合基本设计

**编号：** BD-AGENT-HARNESS-COMPOSITION-001<br>
**版本：** v0.5，2026-12-06<br>
**状态：** Draft / 候选设计；外部 Provider、Runtime、Memory Owner 和目标环境未验收<br>
**要件：** [SRS-AGENT-HARNESS-COMPOSITION-001](../requirements/SRS-AGENT-HARNESS-COMPOSITION-001.md)<br>
**详细设计：** [DD-AGENT-HARNESS-COMPOSITION-001](../detailed-design/DD-AGENT-HARNESS-COMPOSITION-001.md)<br>
**测试设计：** [TD-AGENT-HARNESS-COMPOSITION-001](../test-design/TD-AGENT-HARNESS-COMPOSITION-001.md)<br>
**研究：** [Task Card 外部 Agent Harness 组合研究](../research/agent-harness-composition-20261204.md)

## §1 设计目标与现状

Star 以 Task Card 为交互焦点，调用已安装或已配置的外部 Provider harness。Star 提供授权、作用域、资源、安全策略、Context packet 与 Memory Owner 交换控制；Provider 继续拥有 native agent loop、会话与私有数据。Star 提供 UI surface 和适配器编排，不实现第二套 Agent loop 来替换这些 harness。

历史源码截面（`frontend/src/components/board/WorkItemDetailDrawer.tsx`，基线 `dev@0e74769c`）包含 details、CLI、Agent GUI、共享记忆、comments、history 六个 tab；当时尚无 Runtime tab。当前 WBS review baseline `dev@2bb32bce` 已包含 `0707c3f0` 集成的 Runtime tab shell；该 UI 在 Unknown/NotConnected 时禁用，不证明 Host pairing、Runtime provider 或执行已接通。CLI tab 构造到 Star Worktree Task CLI 的导航链接；抽屉文案要求服务端返回匹配 Task/Worktree 的授权 Session 和单次 ticket，但该页面本身不执行命令，也不证明已连接外部 Provider。Agent GUI 与共享记忆面板当前显示不可用并禁用操作；前者说明 Provider GUI capability 未接通，后者说明 Memory Owner 授权/receipt 未接通。`TaskCardCommand` 仅处理输入、草稿/历史与用户选择的聊天目标，不是 Agent harness。必须区分 Star UI tab、可信 Host Broker/provider adapter、实际 Runtime/provider session 三层；UI 文案、导航链接或终端控件都不证明后两层已连接。Sandbox 页面含静态 resource/worktree/operation seed 且 fetch 失败时保留 mock，不能证明 Sandtree Host pairing 或真实 Runtime provider 接通。本地 WSB feature probe 为 UNKNOWN（feature query 返回 COMException，`wsb.exe`/`vmms` 未检出）；不据此声称本机支持或不支持。CodeGraph MCP 本次不可用，以上是直接源码核对的局部事实，不代表目标 Runtime 或任一 Provider 已运行。

## §2 逻辑架构

一次交互从获授权的 Task Card actor 开始，由 Task/Project/Run/Worktree owners 提供当前 binding 与 authorization；Star Harness Coordinator 固定版本化 adapter/profile，向 Memory Owner 获取经过过滤的 MemoryRef，组成有界 Context packet，随后把批准的数据交给 Provider 的 CLI/TUI 或 GUI，或交给独立选择并验证的 Runtime target。Runtime 作为隔离执行目标，不承载或替代 Provider Agent loop。每次 Runtime 操作经 Host Broker 的版本化 operation grant，并从 Sandtree resource graph 读取候选 inventory；图节点的 capability/state/last_seen 只是观察信息。adapter/runtime 事件返回 Star Runtime 的有界接收与独立验证，再由 Task/Run 或其他目标 owner 提交结果。各 owner 保留权威事实和事务边界。

| 组件 | 主要责任 | 不负责 |
|---|---|---|
| Task Card UI | 选择 CLI/GUI/Runtime/Shared Memory surface、显示绑定和权限、逐项预览外发内容、显示真实状态与失败原因；Shared Memory tab 调用 canonical Memory Management module。 | 不存储授权快照、不执行任意 shell、不把 preview 标记为 session，也不形成独立 Memory 存储。 |
| Harness Coordinator | 解析版本化 profile、请求 owner currentness、生成有限 context packet、调用 adapter、接收有限事件并触发 cancel/drain。 | 不取代 Task/Project/Run/Worktree/Memory owner。 |
| Star Host Broker | 管理受信任的本地 Host identity/pairing，校验短期 HostOperationGrant，并只按签名 adapter/profile 解析可执行文件、参数、环境、cwd、Provider session 与 GUI 目标。 | 不接受浏览器提交的任意 command/path/URL，不暴露任意 localhost API、ambient cookie、provider credential 或宿主 shell。 |
| Sandtree Resource discovery | 从受信任 provider 报告 Host/Sandbox/Workspace 等 resource identity、provider id、capability set、state 与 last_seen，供 Runtime 候选发现。 | 不签发 pairing、owner authorization、Runtime binding 或 operation grant；online/last_seen 不证明当前性。 |
| Runtime Broker / adapter | 在 paired Host 上将显式 Runtime operation grant 映射到签名 Runtime profile 的 schema-limited operation；固定 Host/Runtime generation、target、scope 和预算，返回 operation receipt。 | 不暴露 raw shell、任意 `wsb exec` command、任意路径、Docker/K3s infrastructure API 或无限文件 bridge。 |
| Provider adapter | 将 Star 的 session 命令映射到明确版本的 Provider API/CLI/GUI 能力；提供身份、能力、GUI mode、生命周期及 evidence。 | 不决定 Star 授权、不扩大 profile grant、不导入私有 Memory。 |
| Star Runtime / native policy | 为 CLI、有副作用的 GUI bridge 与 Runtime operation 提供能力、sandbox、HookSet、取消、预算、审计及独立验证。 | 不把 UI、远端在线状态、Sandtree seed 或有 UI 的外部应用视为安全隔离。 |
| Memory Owner | 按当前 actor 与 resource scope 过滤记忆；生成 MemoryRef、Run snapshot 和 Memory candidate/receipt。 | 不把 Task Card、Provider transcript 或记忆摘要作为源资源授权事实。 |
| Memory Management module | 提供统一 Star Memory 的入口、scope 检索、候选/审阅、冲突、forget 与写回流程，并编排 Memory Owner 和 source owner。 | 不替代 Memory Owner 的授权/持久事实；Harness source adapter 不得旁路模块直连存储；模块自身设计由独立 Memory workstream 完成。 |

## §3 Task Card surfaces

以下四项是 Task Card 子窗口内独立的选项卡；它们共享 Task identity 与逐次授权检查，但各自显示真实 session、能力和数据状态。Runtime tab 不表示 GUI 已打开，GUI tab 不表示 Runtime 已选择或授权。GUI 选项卡按 adapter 与操作系统平台能力选择嵌入或 companion window，不保证任一 provider 具备两种模式。

| Surface | 功能 | 启用门 |
|---|---|---|
| Agent CLI | 启动/附加某个已注册 Provider 的 CLI/TUI session；显示当前 Task/Run/Worktree/Host binding、profile、实际会话、预算、输出和取消状态。 | actor、Task owner、Run/Worktree binding、已配对 Host、profile、能力、native HookSet、Runtime sandbox 与资源预算均可验证。 |
| Agent GUI | 对某个 Provider 打开受支持的 embedded view 或 companion window/deep-link；同 Task Card 显示 session reference 和授权状态。 | Provider adapter 明示并验证 GUI mode 与安全操作边界。embedded origin 固定 allowlist；不支持 GUI 或不能验证 GUI operation 的 Provider 保持禁用，不回退到 CLI/TUI。 |
| Runtime | 发现、选择、连接、打开或查看已授权的本机 Hyper-V Windows Sandbox / paired remote Runtime；显示 Host/Runtime/profile/generation、capability 和真实生命周期。只开放注册的结构化 Runtime operation。 | Sandtree discovery 仅提供候选；paired Host、Runtime owner、profile/version、binding generation 与本次 operation grant 均需重验。缺少或 Unknown 时禁用；不暴露任意 shell/path，不与 Multipass/K3s infra binding 混同。 |
| Shared Memory | 作为 canonical Memory Management module/Memory Owner 的 consumer 与 Task Card 内入口，预览可共享的 MemoryRef、scope、来源摘要、revision、digest、freshness、visibility 和审批/冲突状态；读取/提议/审批/forget 通过该模块及对应 owner。 | Memory module 和 Memory Owner 当前授权/currentness 可用。Provider 缺少 context packet input 或 memory exchange capability 时，仅显示 Star module 状态，provider sync/import 标为未接入并禁用；不模拟成功或建立 Harness 私有持久记忆。 |

四类 surface 在卡片内是同一 Task identity 的不同视图。CLI 与 GUI 是否连接同一个 Provider session，由 adapter 的真实能力决定；Runtime 是单独目标，不是 Provider session 的别名；Star 不把同一 Task ID 当作同一外部 session/runtime 的证明。

## §4 身份与 context

1. 用户从 Task Card 进入执行 surface 时，Coordinator 从 owner APIs 解析当前 tenant、actor、Project、Task、Branch、Lane、Worktree 和 Run identities。Task Card 位于 Branch 下；branch_name 字符串不能替代 owner resource ID。
2. Coordinator 固定 HarnessProfile、Star execution profile、HookSet、权限和预算的 version/digest。版本变更只对新 session 生效，已有 session 依其策略失效/重启规则处理。
3. Coordinator 用 Memory Owner 的当前事实构造 Context packet。最小 packet 包含 Task 的明示需求、用户选择的文件/引用、已授权 MemoryRef 与 source lineage。Memory scope 包括 task-card、canvas、worktree、lane、project 和 user-global；用户须逐项选择，且每个 scope 的 source/target owner 当前授权后才能组合。隐藏推理/CoT 一律不采集或发送；raw transcript、兄弟卡内容和 user-global 默认不进入 packet。
4. UI 在 Provider 接收数据前显示 packet 将包含的类型、来源、scope、revision、大小预算及 Provider egress。actor 确认后 packet 被固定为 session generation 并传给获批 CLI/GUI adapter。
5. CLI 与 GUI 读取的是同一个有界只读 packet generation/digest，并复用当前 Task/Run/Worktree binding；CLI command 与 GUI operation capability、Provider credential 分开授权。任何新增 scope、Memory revision、文件引用或授权变化都须重新构造并确认新的 packet。
6. Provider 输出若建议形成记忆，只能经过 Memory Owner proposal/import endpoint 形成带来源、版本、freshness、visibility、lineage 与 evidence references 的 candidate。重叠或陈旧候选进入 owner 冲突处理并固定双方准确 revision；审批由可识别且有权、不同于 proposer 的 actor 完成，Memory Owner 返回实际持久结果/冲突解决 receipt 后 UI 才显示保存成功。
7. Runtime binding 额外固定 `runtime_id/resource_id`、resource kind/provider id、Runtime profile/version/digest、Host identity/generation、运行时 generation、Sandtree observation revision 和本次 operation capability。observed state、`last_seen` 或 advertised capability 不足以授权；每次启动、打开、读写、导入导出、取消或恢复都向相应 owner 复验。

user-global 记忆默认不进入 Task Card。其逻辑 owner 是 actor，personal/home tenant 只作不可变物理 RLS 锚点；每次在任意 tenant/Team context 读取仍由 Memory Owner 验证当前 actor capability。此锚点不能授权 Provider 或 Team 成员。

## §5 Provider 适配与 GUI 模式

| 模式 | 要求 | 失败状态 |
|---|---|---|
| CLI/TUI | 只经版本化 adapter 在 Star Runtime 内调用明确的 Provider binary/API/protocol；命令、参数、环境、cwd、文件范围、网络、预算和 output 必须来自 profile/grant。 | 无 binary/API identity、scope mapping、sandbox、current authorization 或取消能力时保持禁用。 |
| Embedded GUI | 只接受 adapter 返回并绑定 profile digest、Provider session 和已批准 origin 的 view descriptor；遵守 CSP、最小 browser sandbox 和 UI 生命周期。副作用操作必须回到显式受权的 Star/Provider API。 | 不允许 arbitrary URL/iframe、脚本注入、借用 Cookie、透传 token 或页面加载推导授权。若无法证明可控写入，将 view 限制为只读或禁用。 |
| Companion window / deep link | 仅由 adapter 构造允许的 URI/scheme 和 session reference；Star 显示打开结果及 Provider session 映射。 | 未列入 profile allowlist 的 scheme/参数、无法映射到当前 Task 的窗口或未知打开结果均 fail closed/unknown。 |
| Runtime operation | Host Broker 使用一次性 RuntimeOperationGrant 与配对 channel，只执行 profile 中登记的 operation id 和有界 schema；文件和 MemoryRef 另按 scope/data bridge 授权。 | raw command、任意参数/工作目录、未配对/离线或 generation 变化、过期/重放 grant、scope 越界、预算未知均拒绝；不因 GUI tab active 而放行。 |

用户指定首批优先适配家族为 Google、OpenAI Codex、Anthropic Claude、Hermes 与 MiniMax；这些名称是适配排期，不代表产品/发行身份或 capability 已核实。实现时按 provider_id、release、adapter digest 和目标平台登记真实能力，未验证的产品版本保持 unavailable。T3/Orca 研究只提供 CLI、GUI 与协作流程参考，不复制品牌、视觉或导航。Star 内建界面使用 Agent CLI、Agent GUI、Shared Memory 等中性能力名；Provider 名称仅在适配器/连接器选择与状态中按实际配置显示。

| 首批优先适配家族 | 逐版本确认项 |
|---|---|
| Google、OpenAI Codex、Anthropic Claude、Hermes、MiniMax | 官方产品/发行身份、版本与 binary/API digest、认证方式、CLI、embedded GUI、companion GUI、Context packet input、结构化 memory export、取消/drain、平台支持、供应链/分发许可；任一未实测 capability 不得从其他版本或同类 Provider 推断。 |

本设计允许 Provider 在能力满足时同时提供 embedded 与 companion 两种 GUI 入口；界面按真实 capability 显示可用模式，不把打开外部窗口等同于 Star 可控执行。

Windows Sandbox 是一个版本化 Runtime profile，而不是任意 Hyper-V 操作接口。当前 Microsoft Learn 文档列明 Sandbox 为 hypervisor-isolated 且 disposable，关闭后删除软件、文件与状态；CLI 从 Windows 11 24H2 起提供 start/list/exec 等管理能力，CLI 目前没有读取其命令进程 I/O 的支持，FAQ 说明同一用户一次只允许一个实例。默认 network 与 clipboard redirection 开启，mapped folders 可扩大宿主风险；因此 profile 未实证/授权时禁用这些桥接。Windows Sandbox capability/version 及本机安装 probe 未知时保持 unavailable。来源：[Windows Sandbox overview](https://learn.microsoft.com/en-us/windows/security/application-security/application-isolation/windows-sandbox/)、[configuration](https://learn.microsoft.com/en-us/windows/security/application-security/application-isolation/windows-sandbox/windows-sandbox-configure-using-wsb-file)、[CLI](https://learn.microsoft.com/en-us/windows/security/application-security/application-isolation/windows-sandbox/windows-sandbox-cli)、[FAQ](https://learn.microsoft.com/en-us/windows/security/application-security/application-isolation/windows-sandbox/windows-sandbox-faq)。

## §6 Shared memory 与 source of truth

- Task Card Shared Memory tab 是 canonical Memory Management module/Memory Owner 的 consumer/entry point。CLI、GUI、Runtime source adapter 只能通过该模块提交经授权的 source reference 或结构化 candidate；禁止各自维护 Star 持久记忆副本或绕过模块直连存储。Memory module 经 Memory Owner 提供跨 Provider 的唯一共享记忆 exchange boundary，按 task-card、canvas、worktree、lane、project、user-global scope 组织引用与受控写回。scope 隔离和 allowlist 规则遵循候选 [Memory Management DD](../detailed-design/DD-MEMORY-MANAGEMENT-001.md) §5.1：Task Card 不隐式读取兄弟卡、Canvas 或 Branch-wide memory。
- Memory source origin 与 Memory scope/owner 是两个正交轴：origin 记录内容来自 Star/CLI/GUI/Runtime/Provider/session 的适配器或外部来源；scope/owner 决定 canonical 存储位置、授权边界与生命周期（Task Card、Canvas、Worktree、Lane、Project、actor-global）。origin 不能成为独立 scope、持久库或授权依据，source adapter 只向统一 module/Owner 请求允许的 source/ref/candidate。
- 默认检索为当前 Task Card scope。任何组合 scope 都须用户逐项加入 allowlist，并逐次由每个 source/target owner 授权。Canvas 与 Task Card 是兄弟资源，互不自动继承；worktree/lane/project 与 actor user-global 也不因层级较高自动可见。
- 每个 MemoryRef 固定 scope、owner revision、content digest、freshness/expiration、visibility、source lineage 与当前授权 receipt；run context 消费固定 Run snapshot。source owner 的当前事实、ACL、forget/tombstone 与 revision 优先于摘要。过期、陈旧或权限变化使引用失效并要求重建 packet。
- Provider export 要通过显式 capability 和用户选择转成 Memory candidate；保留 provider session、source identity/revision/generation/digest、target scope、actor、profile、policy、freshness 与 evidence/request receipt。候选不自动晋升。陈旧或重叠候选须记录冲突并固定双方 revision，禁止静默 last-write-wins。
- Provider native memory 可继续由 Provider 自己使用。没有其明确 export capability、数据外发许可和 Star candidate receipt 时，它不属于跨 Agent shared memory。
- 已审批的写回和冲突解决必须由 Memory Owner 产生带最终 revision/digest、actor、来源 lineage、evidence 与 request identity 的持久 receipt；客户端乐观状态或 Provider 成功响应不算完成。
- 用户 forget、撤权、session revoke 时，Star 停止其自有 retrieval/context packet 的后续使用并触发 owner events。不能证明 Provider 侧删除/遗忘时报告 unknown/partial。
- Runtime 可消费 Context packet/MemoryRef 或持久化候选，但均以 Runtime 为显式 target，并通过 Memory Owner、source owner 与 Runtime owner 的逐项 currentness。禁止将同一 Worktree/tenant/Runtime 在线性层级隐式扩展到其他 Runtime 或跨 tenant；provider-private memory、sandbox 快照和 Sandtree metadata 不是 canonical memory。

Harness 对 Memory module 的集成只约定 adapter boundary、scope/MemoryRef 版本、source lineage/revision、owner currentness 与 receipts；Memory module 自身的完整需求、数据模型、性能/能力目标与实施验收由独立 Memory Management SRS/BD/DD/TD/WBS workstream 定义。Phase 10 Memory Owner requirements 不由本 Harness 文档替代。GBrain 仅作为能力和性能研究参考，不能作为 Star 已采纳方案、现有实现或集成证据。

## §7 授权和生命周期

每次 list/start/attach/open GUI/select Runtime/Runtime operation/send/receive/import memory/approve/revoke/resume/result writeback 均重新验证当前 actor 和涉及资源 owner 的 currentness。Tenant membership、JWT snapshot、Task ID、Provider session ID、Runtime/Host ID、cached receipt、Sandtree `last_seen` 和 UI state 都不能授权。

| 状态 | 含义 |
|---|---|
| unavailable | profile、Provider、owner 或必要 capability 尚未接入。 |
| authorizing | 正在验证 actor 与 Task/Run/Worktree/Memory 授权。无敏感 payload 输出。 |
| runtime_discovered / runtime_pairing / runtime_connecting | 只表示资源发现、pairing 或连接过程；未收到当前 owner/Host/Runtime receipts 前没有受保护读写能力。 |
| context_review | 已准备有限 packet，等待 actor 选择或确认数据外发。 |
| starting / connecting | adapter 正在启动 Provider session；此时不表示 Agent 正在执行。 |
| active | Provider session 有新鲜 Star session receipt 和有效 binding。 |
| cancel_requested / draining | 拒绝新输入并等待 Runtime/adapter 确认结束进程树、GUI bridge 和队列。 |
| complete | 独立 validator 和目标 owner 均提交结果后才可进入。 |
| blocked / revoked / unknown | 授权或状态不可证明；清除/隔离 packet，按已知 evidence 说明原因。unknown 不自动重发可能已发生的写命令。 |

撤权或 binding/profile/Memory generation 失效时，Coordinator 先拒绝新数据，再请求 cancel/drain；未能确认 Provider 停止则显示 unknown，并保持相关 scope 禁止 resume。恢复必须重新授权和显式确认新的 Context packet generation。

## §8 资源、审计与验证

每个 Project/Task/Run/Provider/Runtime profile 有可审计的并发 session、CPU/RSS、运行时长、provider call、输入/输出 bytes、event buffer、GUI process、Runtime instance、mapped bytes、Memory source 与 cache 预算。CLI stdout/stderr、GUI bridge events、Runtime data bridge、Memory packet 和审计队列有限并有背压。资源耗尽不允许无限缓存或静默丢弃完成回执。

CLI 与 GUI 同时运行但需写入相同 Task/Worktree 时，使用 resource owner writer lease 或 owner revision/CAS conflict policy；命令权限与 GUI 操作权限不得因共享 Context packet 而合并。未能取得 lease、revision 冲突或写结果未知时阻止写回，并进入显式冲突/对账状态。

Windows Sandbox 当前官方语义为一次一个实例且 close 即销毁内容；当前 version-specific start/list/exec 能力必须通过本机 provider probe 固定，不能从 Windows edition、Sandtree `ResourceKind::Sandbox` 或标签推断可用。`wsb exec` 不是 Star arbitrary-command API，也不能以其 exit code 代替命令输出或独立验证。Local Windows Sandbox 临时状态重启后需新 Runtime generation、fresh authorization 与新 packet；Worktree/memory 状态仍由 Star owners 持久。Multipass、K3s 与 HostEnvironment 属于 InfrastructureOwner 管理的 Linux guest/cluster 资源及其 binding/reservations；不得由 Sandtree Runtime discover、online 状态或 Windows Sandbox grant 替代。

Star 记录 profile 与 capability digests、Task binding generation、owner authorization/currentness receipt refs、context packet digest/size、用户确认、adapter start/attach/cancel/drain receipt、有限输出 evidence、validator receipt 和 owner result revision。不得记录 Provider secret、Cookie 或不必要的 raw transcript。

任务成功需要独立 validator 根据 acceptance criteria 验证并由 Task/Run owner 持久化结果。Provider GUI 内显示成功、终端有文本、adapter 返回进程 exit code 或调用接口的 HTTP 2xx 都不是最终任务完成证明。

## §9 追溯与状态

FR-AHC-001–015 映射至详细设计 DD §2–§6、测试设计 TD §2–§5。AC-AHC-01–13 全部 NOT_RUN。Shared Memory module dependency 尚待独立 Memory Management workstream 定义和交付；Phase 10 Memory Owner authorization/currentness/storage gates 仍独立适用。有关真实 Provider、可信 Host Broker/Runtime Broker、配对 Host/Runtime、Windows Sandbox version probe、PostgreSQL/Neon、RLS/grants、Google OAuth、GUI、memory data bridge、生产 egress、性能预算、revoke recovery 与 memory forget 的验收保持 OPEN。GBrain 只是研究参考。

| 版本 | 日期 | 修订内容 | 状态 |
|---|---|---|---|
| v0.1 | 2026-12-04 | 建立与 SRS 对齐的组合架构、provider-neutral CLI/GUI surfaces、owner authorization、Context packet、Memory exchange 与生命周期设计。 | Draft；实现与 AC 未运行 |
| v0.2 | 2026-12-04 | 加入 Star Host Broker 与 Host pairing/operation grant 边界，明确 CLI 与 GUI 分离且不允许静默 surface fallback，并记录用户指定的中美首批 Provider 优先家族及逐版本核验要求。 | Draft；实现与 AC 未运行 |
| v0.3 | 2026-12-05 | 新增 Runtime tab、Sandtree candidate discovery、RuntimeOperationGrant、Runtime/Host/owner currentness、显式 scope data bridge 与 Windows Sandbox version/ephemeral gates；记录 Runtime 与 Multipass/K3s infrastructure 边界。 | Draft；实现与 AC 未运行 |
| v0.4 | 2026-12-05 | 明确 Shared Memory tab 调用 canonical Memory Management module/Memory Owner；CLI/GUI/Runtime source adapters 不可旁路存储；增加独立 Memory Management workstream 依赖，保留 Phase 10 requirements。 | Draft；独立模块设计、Harness 接通与 AC 未运行 |
| v0.5 | 2026-12-06 | 将 `dev@0e74769c` 的六-tab/no-Runtime 记录明确为历史快照，并同步 `dev@2bb32bce` 的 Runtime UI shell 状态；Provider、Host、Runtime 与 AC 仍 OPEN / NOT_RUN。 | Draft；目标验收未运行 |
