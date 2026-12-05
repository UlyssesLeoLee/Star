# Agent Harness 组合详细设计

**编号：** DD-AGENT-HARNESS-COMPOSITION-001<br>
**版本：** v0.1，2026-12-04<br>
**状态：** Draft / 候选契约；实现、外部 Provider、数据库与运行环境证据 OPEN / NOT_RUN<br>
**要件：** [SRS-AGENT-HARNESS-COMPOSITION-001](../requirements/SRS-AGENT-HARNESS-COMPOSITION-001.md)<br>
**基本设计：** [BD-AGENT-HARNESS-COMPOSITION-001](../basic-design/BD-AGENT-HARNESS-COMPOSITION-001.md)<br>
**测试设计：** [TD-AGENT-HARNESS-COMPOSITION-001](../test-design/TD-AGENT-HARNESS-COMPOSITION-001.md)<br>
**研究：** [Task Card 外部 Agent Harness 组合研究](../research/agent-harness-composition-20261204.md)

## §1 范围与事实边界

本设计定义 Task Card 如何组合 Star 管理的授权、Task/Run/Worktree 上下文、有限数据交换、Memory Owner 与外部 Agent CLI/GUI provider adapter。Star 持有控制面和审计事实；外部 Provider 仍拥有其 harness loop、会话实现、GUI、私有 credential 与 native memory。本设计不规定默认 provider，不表示研究所提及的产品已选择、连接或验收。

现有代码与研究证据仅按 [SRS §0](../requirements/SRS-AGENT-HARNESS-COMPOSITION-001.md#0-目的与边界) 和研究报告 §4 引用。它们是被检查源码截面与官方资料摘要，不证明当前目标环境、真实 Provider session、OAuth、PostgreSQL/RLS、GUI sandbox、Memory Owner 或端到端结果。所有下述接口为候选契约，须实现后另行验收。

## §2 版本化数据契约

所有跨组件交换必须带 contract version；未知 major version、必需字段缺失、profile 摘要不匹配或不支持的能力均 fail closed。profile 和策略以不可变 digest 固定到 session generation；兼容性不意味着授权继承。

### §2.1 HarnessProfileV1

| 字段 | 约束 |
|---|---|
| contract_version | 固定为 HarnessProfileV1；未识别版本拒绝加载。 |
| provider_id、provider_release | 稳定、不含秘密的 Provider 身份与实际支持版本。 |
| adapter_id、adapter_version、adapter_digest | 指向受信任、已签名/校验的适配器实现；版本与内容摘要一起固定。 |
| transport_identity | 允许的 protocol/API 或 CLI binary identity、版本/摘要、调用端身份；不能仅以命令显示名确认。 |
| auth_mode、credential_ref | 记录授权类型和 owner credential store 的 opaque reference；禁止持久化 token、cookie、secret 或导出 credential value。 |
| capabilities | 显式枚举 cli_session、gui_embedded、gui_companion、context_packet_input、memory_candidate_export、cancel、drain、resume、event_stream、result_attachment 等能力。缺少能力代表该操作未接入，不推测或伪造 bridge。 |
| platform_support | 标明经验证的 OS/runtime、GUI host 与该版本真实提供的 embedded/companion 模式；平台未声明或未实测则该 GUI mode unavailable。 |
| workspace_binding | 支持的 Task、Branch、Worktree 映射方式及能证明的 provider-side reference 类型。 |
| data_policy | 允许输入类别、输出类别、network/egress allowlist、context 上限、保留期限和 provider disclosure。 |
| gui_policy | 可选模式、固定 origin/scheme、启动目标构造规则、read/write 能力、是否能关闭/撤销及是否支持可验证 receipt。 |
| lifecycle_policy | 启动、附加、取消、drain、恢复、超时、未知结果和不可重放写操作的行为契约。 |
| resource_budget | 并发、wall-time、CPU/RSS、输入/输出 bytes、事件队列、缓存、GUI process 与审计容量上限。 |
| policy_digest、created_at、expires_at | 固定 Star policy generation 和有效期；过期 profile 不能新建或恢复会话。 |

Coordinator 在创建 session 前验证整个 profile 的签名/来源、状态、当前策略和能力集合。display label 仅供 UI 展示；调用必须使用 provider_id、adapter identity 与 profile digest。

### §2.2 BindingAuthorizationV1

每个敏感操作都实时向其资源 owner 复验当前 actor 与 binding；响应只作为短期、限定 operation 的 evidence reference，不构成可复用 grant。

| 资源 | 固定身份或校验内容 |
|---|---|
| actor | 当前认证主体、凭据世代和 actor capability。缺少身份或认证撤销即拒绝。 |
| tenant / Project / Lane | canonical owner resource IDs 与当前成员/Project authorization receipt；tenant membership 本身不授权 Project。 |
| Task Card / Branch | Task owner identity、当前 revision、Task 与 Branch 的父子关系；名称、分支文本和 UI 路由不是事实。 |
| Worktree | 当前 Lane 管理的 checkout identity、generation、路径 grant 与 Worktree owner receipt。路径文本不能替代 owner binding。 |
| Run | 可选 Run identity、execution profile/generation、当前非终态与 Run owner receipt；Task Card 不自动创建 Run。 |
| Memory | source MemoryRef revision/digest、scope authorization/currentness receipt 与 retrieval purpose。 |

Coordinator 不跨 owner 直接写表。各 owner 在自己的事务中返回版本化、幂等、短期 receipt；超时、陈旧、矛盾或 owner 不可用统一视为 unknown 并拒绝受保护数据输出。对撤权事件可加速关闭现存 session，但不能替代每次操作的同步 currentness check。

### §2.3 SessionGenerationV1

| 字段 | 含义 |
|---|---|
| session_id、generation | Star 管理的会话关联身份与单调 generation；Provider 原生 thread/window ID 仅为加密存储的映射字段。 |
| task_id、binding_digest、profile_digest、policy_digest | 固定此次 session 的 Task 绑定、HarnessProfile 与 Star policy。 |
| context_packet_id、context_digest | 关联唯一授权 context packet；CLI/GUI 若共享 Provider session 必须由 adapter 返回可校验的同一 provider session mapping。 |
| operation_capabilities、write_mode、writer_lease_ref? | CLI command 与 GUI operation capability、credential ref 分别固定；两种 surface 共享同一当前 binding 和只读 Context packet，但不能共享 command grant。写能力须受资源 owner writer lease 或 revision/CAS 冲突保护。 |
| state、created_at、expires_at | 当前生命周期事实和有效期。 |
| adapter_receipt_ref | 启动、附加、cancel、drain 或 Provider 状态的受限 receipt 引用。 |

每次 binding、profile、policy 或 context 改变创建新 generation。旧 generation 进入 revoked/expired，不允许原地补写授权。若 Provider 不支持多 surface 对同一 session，UI 必须显示分别的 session identity，不可由相同 Task ID 推断会话相同。

### §2.6 WorkspaceWriteLeaseV1

若 CLI 与 GUI、或多个 Provider session 可写同一 Task/Worktree，canonical Resource Owner 必须为对应资源发放版本化 WorkspaceWriteLeaseV1，字段包括 resource identity/generation、holder actor/session generation、lease epoch、allowed operations/path set、expected owner revision、issued/expiry time 和 owner receipt。读-only Context packet 不包含此 lease，也不能由其获得写权限。command/GUI operation 还需满足独立 capability 与 credential profile；lease 不替代当前授权。

同一可冲突资源默认最多有一个有效 writer lease；无法实施排他 lease 的写请求必须用资源 owner revision/CAS，冲突时固定双方准确 revision、返回可恢复 conflict receipt，并阻止 last-write-wins。lease 失效、holder revoke 或 drain 时先拒绝新写，再由 owner 确认 lease epoch 失效。未解决的未知写入不得在重新取得 lease 后盲目重放。

## §3 处理流程与服务边界

### §2.4 ContextPacketV1

Context packet 是一个目标 Provider、session generation、用途和预算固定的不可变 bounded snapshot。构造前后都复验 actor 与 source owner。建议字段：

| 字段 | 约束 |
|---|---|
| packet_id、contract_version、digest | 唯一身份、版本与规范化内容摘要。摘要不包含 secret。 |
| actor_id、task_id、branch_id、worktree_id、run_id? | Star owner identities。只有明确授权的可选绑定可出现。 |
| profile_digest、binding_digest、policy_digest、authorization_receipt_refs | 将 packet 固定到此次 provider/profile、owner 授权与策略 generation。 |
| items[] | 每项有 kind、source_owner_id、source_resource_id、source_revision/owner_revision、content_digest、scope、freshness/expiration、visibility、sensitivity level、lineage、selected_by_actor、byte_count；内容只包含获批片段或签名授权后的 resource reference。 |
| created_at、expires_at、purpose、target_provider_id | 设置短期限与用途，不能跨 Provider 或重授权复用。 |
| limits | 最大项数、最大 bytes/token、每来源上限与截断说明。超过上限须拒绝或由用户重新选择，不能静默扩大/截断 scope。 |
| consent_receipt | 对 UI 中显示的数据类别、来源、目标 Provider、egress 和 packet digest 的 actor 明确确认。 |

packet 最小包含 Task 要件及用户明确选取的内容。Worktree 文件只能通过已授权、限路径的 resource reference 或可审计 bridge 获取；不得读取未经授权的宿主文件、其他 tenant 数据或任意 host path。隐藏推理/CoT 一律不得采集或发送；默认不含兄弟 Task、Canvas、其他 Worktree/Lane/Project、GLOBAL chat、user-global、raw transcript、cookie、凭据、附件或 Provider-private memory。resource reference 仍须在消费端重新向 source owner 授权，不能通过包内身份绕过 ACL。

UI 在外发前展示类别、来源 scope/revision、大小、Provider 身份与目标、egress 和省略项。用户确认绑定到 packet digest 与 session generation；任何内容/来源/目标变化都使确认失效。

### §2.5 MemoryRef 与 MemoryCandidateV1

读取只返回有界、版本化且可撤销的 MemoryRef，不复制数据库对象或 provider 私有状态。MemoryRef 至少包含 ref_id、scope_type、scope_id、source owner/resource identity、owner_revision、content_digest、freshness/expiration、visibility、sensitivity level、lineage_summary 与 Memory Owner authorization receipt。Memory Owner 对每次 retrieve 重新验证 actor 与目标 Task/Run capability，并检查 revision、forget/tombstone 与 retention state。Provider native memory 只属于 Provider 自己，不是 Star canonical Memory 的来源或真值。

写入经 MemoryCandidateV1：candidate_id、proposer_actor/provider、source_provider_id/session_generation、source resource identity/revision/digest、selected excerpt digest、target scope、request_id、policy/profile digest、freshness/expiration、visibility、evidence references 与 review state。候选只可来自用户明确选择或已声明 memory_candidate_export capability 的结构化 adapter output；禁止采集/导入隐藏推理/CoT，禁止自动导入完整 transcript、cookie、工具原始状态、截图或未审查附件。

Memory Owner 独立进行格式/隐私/目标 scope/来源授权校验，形成待审候选。普通 TaskCard scope 可以由与 proposer 不同且具当前授权的 actor 审批；跨用户或更宽 scope 按该 scope 的 owner policy 要求真实 owner 审批。候选创建 Agent/provider 与审批 actor 必须是不同身份；同一 actor 的另一个 session 仍算同一 proposer，不可自批。user-global candidate 仅保存该 actor 的通用偏好，须由该 actor 逐项显式确认，actor 是逻辑 owner；immutable personal/home tenant 只作 RLS 锚点。每次读写仍逐次验证 actor capability。Memory Owner 写入后返回持久化 receipt、最终 revision/digest、scope、actor 和 request identity；收到 receipt 前 UI 状态只能是 pending/unknown。

若 candidate 基于的 source/target revision 已变化、scope 内发生语义重叠或已有待审 candidate，Memory Owner 必须在 resource-fence 冲突事务中固定双方准确 revision 与 digest，并返回冲突身份及首个有界差异 evidence。冲突由获授权且非 proposer 的 actor 显式解决；解决事务需验证双方当前授权与 revision，写入新 revision 和完整来源/审批/解决 receipt。不得静默采用 last-write-wins；任一状态未知时保持冲突打开，不允许把新值显示为已保存。

## §3 处理流程与服务边界

### §3.1 打开 Agent CLI 或 GUI

1. Backlog 在当前 Worktree 上打开 Task Card 子窗口。Agent CLI、Agent GUI 与 Shared Memory 是此子窗口内独立选项卡。无选定且有效 Worktree 时，Agent CLI/GUI 仅显示说明，不允许启动。
2. UI 请求 Coordinator 创建会话。Coordinator 调 Task/Project/Lane/Worktree/Run owners，校验当前 actor、Task 父子关系、Worktree generation、可选 Run 和操作 capability。
3. Coordinator 解析并验证 HarnessProfileV1、Adapter profile、HookSet/runtime policy、目标模式和资源预算；任一 identity 未知、版本过期或未接入时返回 unavailable，不降级到宿主 shell。
4. Memory Owner 根据用户选择返回允许的 MemoryRef；Coordinator 组合 ContextPacketV1 并核对所有 receipt 的 generation/期限。
5. UI 呈现本次发送内容和权限影响；用户确认 packet digest。确认不替代 owner authorization。
6. Adapter 在 Star 控制的 Runtime/sandbox 中启动 CLI，或返回固定且受验证的 GUI descriptor。Coordinator 生成 SessionGenerationV1 并持久化授权和启动结果 receipt。
7. 若启动结果未知，不重放相同写型 start/open 命令；adapter 查询只读状态或要求人工重新授权并创建新 generation。

### §3.2 CLI adapter

CLI adapter 必须实现受限结构化命令接口，不接收 arbitrary shell 字符串。profile 固定 executable/API identity、argv/schema、cwd/worktree mapping、环境变量 allowlist、文件/网络能力、stdin 和输出限额。secret 由 provider credential owner 注入其私有通道，不回显到 Task packet、进程日志或审计事件。Rust Runtime 执行 Star 原生 HookSet、安全策略、隔离、限额与进程树管理；CLI stdout/stderr 只能作为有限 evidence，不能自行宣告任务完成。

在 `attach`、`send`、`resume`、结果导出与每个受保护文件/tool operation 前重复 currentness/capability 校验。CLI 不获得 task 外任意 host filesystem 或 shell 权限。输出队列有界；慢消费者触发背压、暂停或取消，不能无界写入日志。

### §3.3 GUI adapter

GUI adapter 只可返回三种受支持形态：

| 形态 | 输入契约 | 限制 |
|---|---|---|
| embedded | adapter 签发的 view descriptor：profile/session digest、规范 origin、resource identity、生命周期、read/write capability。 | origin 必须精确 allowlist；由 Star WebView policy 配 CSP、隔离与权限开关；禁 arbitrary URL/iframe、页面注入、任意文件 scheme 和共享浏览器 Cookie。只要无法将写操作绑回当前 actor/Task grant，视图只能只读或禁用。 |
| companion window | adapter 构造已 allowlist 的 deep link/scheme 和 opaque session reference，返回实际打开/映射 receipt。 | Star 不把 Provider token、cookie、Task 数据放入 URL/query。打开窗口不代表已连接或已授权；结果未知时不可自动重复副作用操作。 |
| unavailable | Provider 不支持、profile 未声明或安全映射不能验证。 | 明确禁用并说明阻断原因；不能用通用浏览器/任意 URL 兜底伪造 GUI tab。 |

GUI 发起的副作用必须经相同 Star policy、HookSet、sandbox、预算和 currentness verifier；浏览器页面加载或 Provider 自己显示权限提示不能替代 Star 授权。若 provider app 是独立 companion，Star 仅管理可验证的 session association 与 receipt，不宣称能隔离或审计其内部操作。

### §3.4 Shared memory exchange

1. 用户在 Shared Memory surface 选定允许 scope 与记忆 revision；TaskCard 当前卡为默认 scope。跨 scope 选择逐一请求相应 owner，不使用 UI 中的历史授权。
2. Memory Owner 逐次校验 actor、目的、source generation 和目标 session；返回 MemoryRef 与 receipt。
3. Coordinator 检查目标 Provider 是否支持 profile 中固定的 context_packet_input；若不支持，只保留 Star Memory view 并对该 Provider 禁用同步/导入，不伪造 bridge。支持时才将所选 MemoryRef 转成 ContextPacketV1 item，与明确选取的 Task/Worktree item 一起经用户确认后交给目标 Provider。
4. 导入时先复验 memory_candidate_export capability；adapter 仅提供结构化、限长、来源可证实的提案。缺少该能力时导入保持 unavailable，不得把 UI 文本或 Provider private memory 冒充跨 Provider transfer；Memory Owner 建候选并完成 lineage 和 review validation。
5. 有权且非 proposer 的 actor 审批。Memory Owner 在自身事务内保存 revision，提交 MemoryReceiptV1。Coordinator 只在 receipt 到达后更新成功状态。
6. forget、撤权、源 revision 失效或 target scope 改变时，Memory Owner 禁止后续 retrieval，发送 owner event 使相关 packet/session generation 失效。Provider 侧删除仅在 provider 返回可验证 receipt 时报告完成；否则为 partial/unknown。

TaskCard、Canvas 是兄弟 scope；Project/Lane/Worktree 候选不会继承 TaskCard 的较窄授权。actor user-global 值不自动加入任何 Task packet；使用时必须由 actor 明确确认并逐次 actor authorization。home tenant 仅为物理 RLS anchor，不作为 team/project membership 的替代。

该隔离与显式 allowlist 规则遵循候选 [Memory Management DD](DD-MEMORY-MANAGEMENT-001.md) §5.1：Task Card 不隐式读取兄弟卡、Canvas 或 Branch-wide memory；Canvas 的 Worktree binding 只提供可复验的上下文候选。这里沿用其设计约束，不表示 Memory Owner、scope storage 或 authorization API 已部署。

### §3.5 Result validation 与 writeback

Provider 事件只写入有界 session evidence staging，按 request/generation 幂等去重。结果要关联 acceptance criterion、源 evidence digest、validator version/digest、validation outcome 和 Task/Run owner target revision。独立 Rust validator 或获批验证器按权限和资源预算校验；Provider 的 self-report、exit code、GUI 成功 toast、HTTP 2xx 或 UI 内容均非充分条件。Task/Run owner 在自身事务中复验授权和当前 revision 后提交结果与 receipt。owner timeout/commit outcome 未知时保持 `result_unknown`；不重复可能已提交的变更，先对账 owner receipt。

## §4 生命周期与错误语义

| 状态 | 进入条件 | 允许行为/下一步 |
|---|---|---|
| unavailable | adapter/provider/owner/capability 不存在、profile 未验证或 Worktree 未选。 | 只显示真实阻断原因；无 packet、无启动调用。 |
| authorizing | 复验 actor 与 Task/Project/Lane/Worktree/Run 绑定。 | 仅读取必要 owner 事实；无受保护数据外发。 |
| context_review | packet 已构造、digest/receipt 有效。 | 可预览/缩减 scope/拒绝；未确认不得发送。 |
| starting / connecting | 用户确认后由 adapter 执行真实启动/附加。 | 只接受有界事件；尚非 active Agent execution。 |
| active | 收到 adapter 新鲜 session receipt，binding/profile/context generation 一致。 | 每次受保护 I/O 仍实时授权；事件限额与背压生效。 |
| cancel_requested / draining | 用户取消、撤权、owner generation 改变、预算耗尽或策略失效。 | 拒绝新输入；隔离 packet；取消 CLI/GUI bridge 与排队消息；等待 drain receipt。 |
| complete | 独立验证通过且目标 owner 返回写入 receipt。 | 显示通过范围、validator 与 owner revision。 |
| failed / blocked | 可确认失败、无权限或不支持。 | 记录有限原因、允许重新开始需新的 authorization/packet。 |
| revoked / expired | 授权、binding、profile、policy 或有效期失效。 | 禁止 resume/reuse，清除或隔离敏感上下文，要求新 generation。 |
| unknown | start/cancel/write/close/drain 的结果不能证明。 | 禁止盲目重放；执行只读对账或停留等待人工决策。 |

撤权处理顺序：同步拒绝新读取/发送/写入 → 标记 generation revoked → 使 ContextPacket 与其引用失效 → 请求 adapter cancel → 终止 Runtime 进程树/GUI bridge 与 pending queue → 等待每个支持的 provider/session drain receipt → 复核 owner 当前事实。未得到停止回执时保留 unknown 并阻止恢复。恢复必须重新验证当前 actor、bindings、profile 和 budgets，构造新 packet 并重新明确确认。

本节定义的 revocation 语义覆盖 GUI companion 与 Provider-native session；Star 无法取得停止回执时，撤权状态必须继续显示 unknown，不能宣称外部进程已停止。

不确定写入、candidate approval、Task/Run result commit 与 Provider start 不自动重试。每个操作使用 Star request identity 与 owner idempotency key；重试前需读 owner receipt/状态，区分已提交、未提交与无法判定。

## §5 安全、资源和审计

| 控制面 | 必须固定/记录 | fail-closed 条件 |
|---|---|---|
| 身份与授权 | actor/tenant/task/worktree/run identities、owner receipt refs 与 generation、操作 purpose。 | owner unavailable、receipt stale/incomplete、actor revoked 或 resource relation 不符。 |
| Provider 供应链 | provider/adapter/transport version、artifact digest、capabilities、credential_ref owner。 | identity/签名/摘要不匹配、未知 major version、credential reference 越权。 |
| 输入与外发 | packet digest、source revisions、用户确认、目标 Provider、egress、大小与截断结果。 | consent 不匹配或过期，source receipt 失效，预算超限。 |
| CLI/GUI 执行 | HookSet/policy/profile digest、sandbox identity、process/window/session mapping、event receipt。 | Star Runtime/HookSet/sandbox 未 ready，GUI origin/scheme 不匹配，副作用无法绑定 grant。 |
| Memory | MemoryRef/candidate/review/approval/receipt、source lineage、target scope。 | scope owner/currentness 未验证、proposer 自审/自批、无持久化 receipt。 |
| 资源预算 | 每 Task/Project/Run/provider 的并发、CPU/RSS、时长、bytes、队列和 cache limits。 | 无法预留预算、队列/日志容量未知、取消/drain 未确认。 |
| 结果验证 | criterion IDs、证据摘要、独立 validator 版本与 owner receipt。 | 无 criterion-linked evidence、validator 未通过或结果 owner 提交未知。 |

事件采用有界 append-only evidence 引用和必要 metadata。不得记录 Provider secret、Cookie、访问 token、隐藏推理/CoT 或完整 raw transcript。若产品选择保留特定输出摘录，须重新过 source/target scope、用途和 retention policy 的 owner authorization；默认留 digest 与最少必要片段。

预算由 Project/Task/Run/Provider profile 分层，并具明确 owner 与优先级。达到上限时暂停输入、停止输出接收或取消 session；不得内存无限堆积或丢掉 terminal receipt。恢复前先 drain/reconcile，再重新分配预算和 generation。

## §6 跨文档追溯与状态

| 要件 | 本 DD 契约 | 测试矩阵 |
|---|---|---|
| FR-AHC-001 | §2.1、§3.1、§5 | AC-AHC-01、08 |
| FR-AHC-002 | §2.2、§3.1、§4 | AC-AHC-02、07、08 |
| FR-AHC-003 | §2.3、§3.2、§3.5、§4 | AC-AHC-02、03、07、08 |
| FR-AHC-004 | §2.1、§3.3、§4、§5 | AC-AHC-02、04、07、08 |
| FR-AHC-005 | §2.3、§2.4、§3.1 | AC-AHC-02、05 |
| FR-AHC-006 | §2.4、§2.5、§3.4 | AC-AHC-02、05、06 |
| FR-AHC-007 | §2.5、§3.4、§5 | AC-AHC-06 |
| FR-AHC-008 | §2.2、§2.5、§3.4 | AC-AHC-05、06 |
| FR-AHC-009 | §2.3、§3.4、§4、§5 | AC-AHC-07 |
| FR-AHC-010 | §2.1、§3.2、§3.3、§3.5、§5 | AC-AHC-03、04、07、08 |

所有契约均为待实现设计。Provider adapters、DB schema/migrations、RLS/grants、Memory Owner endpoint、Google OAuth、GUI host embedding、Rust sandbox/HookSet/session lifecycle、独立 validator、目标部署环境及每个 AC 当前均 OPEN / NOT_RUN。不得把本 DD、UI tab、mock、preview 或静态合同标成实现闭环。

| 版本 | 日期 | 修订内容 | 审核状态 |
|---|---|---|---|
| v0.1 | 2026-12-04 | 建立 profile、binding、context、memory、GUI、生命周期和独立验证的候选详细契约，并关联 SRS、BD 与 TD。 | Draft；实现和目标验收 OPEN / NOT_RUN |
