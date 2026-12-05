# Agent Harness 组合基本设计

**编号：** BD-AGENT-HARNESS-COMPOSITION-001<br>
**版本：** v0.1，2026-12-04<br>
**状态：** Draft / 候选设计；外部 Provider、Runtime、Memory Owner 和目标环境未验收<br>
**要件：** [SRS-AGENT-HARNESS-COMPOSITION-001](../requirements/SRS-AGENT-HARNESS-COMPOSITION-001.md)<br>
**详细设计：** [DD-AGENT-HARNESS-COMPOSITION-001](../detailed-design/DD-AGENT-HARNESS-COMPOSITION-001.md)<br>
**测试设计：** [TD-AGENT-HARNESS-COMPOSITION-001](../test-design/TD-AGENT-HARNESS-COMPOSITION-001.md)<br>
**研究：** [Task Card 外部 Agent Harness 组合研究](../research/agent-harness-composition-20261204.md)

## §1 设计目标与现状

Star 以 Task Card 为交互焦点，调用已安装或已配置的外部 Provider harness。Star 提供授权、作用域、资源、安全策略、Context packet 与 Memory Owner 交换控制；Provider 继续拥有 native agent loop、会话与私有数据。Star 提供 UI surface 和适配器编排，不实现第二套 Agent loop 来替换这些 harness。

当前源码线索（Parent CodeGraph 的 root dev checkout）显示，Task Card detail drawer 有 details、cli、comments、history；CLI 使用 useTerminalStackWs({sessionId: null}) 关联 terminal REST surface 并有 preview fallback；TaskCardCommand 当前是输入/交接控件并明确标注命令执行未接入。这里必须区分 Star UI tab、versioned provider adapter、实际 Runtime/provider session 三层：UI 或 terminal REST/preview 不证明后两层已连接。该源证据只是本地代码截面，不代表实际 Agent、Provider GUI 或目标 Runtime 已运行。Research report 的 T3 Code 和 Stably Orca 描述仅为一手资料调研及 Star 设计输入，不能据此认定接入。

## §2 逻辑架构

一次交互从获授权的 Task Card actor 开始，由 Task/Project/Run/Worktree owners 提供当前 binding 与 authorization；Star Harness Coordinator 固定版本化 adapter/profile，向 Memory Owner 获取经过过滤的 MemoryRef，组成有界 Context packet，随后把批准的数据交给 Provider 的 CLI/TUI 或 GUI。adapter 事件返回 Star Runtime 的有界接收与独立验证，再由 Task/Run owner 提交结果。各 owner 保留权威事实和事务边界。

| 组件 | 主要责任 | 不负责 |
|---|---|---|
| Task Card UI | 选择 CLI/GUI/Memory surface、显示绑定和权限、逐项预览外发内容、显示真实状态与失败原因。 | 不存储授权快照、不执行任意 shell、不把 preview 标记为 session。 |
| Harness Coordinator | 解析版本化 profile、请求 owner currentness、生成有限 context packet、调用 adapter、接收有限事件并触发 cancel/drain。 | 不取代 Task/Project/Run/Worktree/Memory owner。 |
| Provider adapter | 将 Star 的 session 命令映射到明确版本的 Provider API/CLI/GUI 能力；提供身份、能力、GUI mode、生命周期及 evidence。 | 不决定 Star 授权、不扩大 profile grant、不导入私有 Memory。 |
| Star Runtime / native policy | 为 CLI 与有副作用的 GUI bridge 提供能力、sandbox、HookSet、取消、预算、审计及独立验证。 | 不把有 UI 的外部应用视为安全隔离。 |
| Memory Owner | 按当前 actor 与 resource scope 过滤记忆；生成 MemoryRef、Run snapshot 和 Memory candidate/receipt。 | 不把 Task Card、Provider transcript 或记忆摘要作为源资源授权事实。 |

## §3 Task Card surfaces

以下三项是 Task Card 子窗口内独立的选项卡；它们共享 Task identity 与当前授权过程，但各自显示真实 session、能力和数据状态。GUI 选项卡按 adapter 与操作系统平台能力选择嵌入或 companion window，不保证任一 provider 具备两种模式。

| Surface | 功能 | 启用门 |
|---|---|---|
| Agent CLI | 启动/附加某个已注册 Provider 的 CLI/TUI session；显示当前 Task/Run/Worktree binding、profile、实际会话、预算、输出和取消状态。 | 当前 actor、Task owner、Run/Worktree binding、profile、能力、native HookSet、Runtime sandbox 与资源预算均可验证。 |
| Agent GUI | 对某个 Provider 打开受支持的 embedded view 或 companion window/deep-link；同 Task Card 显示 session reference 和授权状态。 | Provider adapter 声明真实 GUI mode 与安全操作边界。embedded origin 必须固定 allowlist；非 Star 可控的 writable GUI 不得作为可执行能力开放。 |
| Shared Memory | 预览 Star-owned canonical Memory fabric 中可共享的 MemoryRef、scope、来源摘要、revision、digest、freshness、visibility 和审批/冲突状态；读取/提议/审批/forget 分别验证权限。 | Memory Owner 当前授权与 currentness 可用。Provider 缺少 context packet input 或 memory exchange capability 时，仅显示 Star 本地状态，provider sync/import 标为未接入并禁用；不模拟成功。 |

三类 surface 在卡片内是同一 Task identity 的不同视图。CLI 与 GUI 是否连接同一个 Provider session，由 adapter 的真实能力决定；Star 不把同一 Task ID 当作同一外部 session 的证明。

## §4 身份与 context

1. 用户从 Task Card 进入执行 surface 时，Coordinator 从 owner APIs 解析当前 tenant、actor、Project、Task、Branch、Lane、Worktree 和 Run identities。Task Card 位于 Branch 下；branch_name 字符串不能替代 owner resource ID。
2. Coordinator 固定 HarnessProfile、Star execution profile、HookSet、权限和预算的 version/digest。版本变更只对新 session 生效，已有 session 依其策略失效/重启规则处理。
3. Coordinator 用 Memory Owner 的当前事实构造 Context packet。最小 packet 包含 Task 的明示需求、用户选择的文件/引用、已授权 MemoryRef 与 source lineage。Memory scope 包括 task-card、canvas、worktree、lane、project 和 user-global；用户须逐项选择，且每个 scope 的 source/target owner 当前授权后才能组合。隐藏推理/CoT 一律不采集或发送；raw transcript、兄弟卡内容和 user-global 默认不进入 packet。
4. UI 在 Provider 接收数据前显示 packet 将包含的类型、来源、scope、revision、大小预算及 Provider egress。actor 确认后 packet 被固定为 session generation 并传给获批 CLI/GUI adapter。
5. CLI 与 GUI 读取的是同一个有界只读 packet generation/digest，并复用当前 Task/Run/Worktree binding；CLI command 与 GUI operation capability、Provider credential 分开授权。任何新增 scope、Memory revision、文件引用或授权变化都须重新构造并确认新的 packet。
6. Provider 输出若建议形成记忆，只能经过 Memory Owner proposal/import endpoint 形成带来源、版本、freshness、visibility、lineage 与 evidence references 的 candidate。重叠或陈旧候选进入 owner 冲突处理并固定双方准确 revision；审批由可识别且有权、不同于 proposer 的 actor 完成，Memory Owner 返回实际持久结果/冲突解决 receipt 后 UI 才显示保存成功。

user-global 记忆默认不进入 Task Card。其逻辑 owner 是 actor，personal/home tenant 只作不可变物理 RLS 锚点；每次在任意 tenant/Team context 读取仍由 Memory Owner 验证当前 actor capability。此锚点不能授权 Provider 或 Team 成员。

## §5 Provider 适配与 GUI 模式

| 模式 | 要求 | 失败状态 |
|---|---|---|
| CLI/TUI | 只经版本化 adapter 在 Star Runtime 内调用明确的 Provider binary/API/protocol；命令、参数、环境、cwd、文件范围、网络、预算和 output 必须来自 profile/grant。 | 无 binary/API identity、scope mapping、sandbox、current authorization 或取消能力时保持禁用。 |
| Embedded GUI | 只接受 adapter 返回并绑定 profile digest、Provider session 和已批准 origin 的 view descriptor；遵守 CSP、最小 browser sandbox 和 UI 生命周期。副作用操作必须回到显式受权的 Star/Provider API。 | 不允许 arbitrary URL/iframe、脚本注入、借用 Cookie、透传 token 或页面加载推导授权。若无法证明可控写入，将 view 限制为只读或禁用。 |
| Companion window / deep link | 仅由 adapter 构造允许的 URI/scheme 和 session reference；Star 显示打开结果及 Provider session 映射。 | 未列入 profile allowlist 的 scheme/参数、无法映射到当前 Task 的窗口或未知打开结果均 fail closed/unknown。 |

本设计不规定某一品牌/Provider 是默认目标，也不假定 native GUI 可嵌入。用户界面统一使用 Agent CLI、Agent GUI、Shared Memory 等中性能力名。

## §6 Shared memory 与 source of truth

- Star-owned canonical Memory fabric 经 Memory Owner 提供跨 Provider 的唯一共享记忆 exchange boundary。它按 task-card、canvas、worktree、lane、project、user-global scope 组织引用与受控写回；CLI/GUI Provider 不直接访问 Memory 数据库、其他 Provider session 或其他资源 owner。scope 隔离和 allowlist 规则遵循候选 [Memory Management DD](../detailed-design/DD-MEMORY-MANAGEMENT-001.md) §5.1：Task Card 不隐式读取兄弟卡、Canvas 或 Branch-wide memory。
- 默认检索为当前 Task Card scope。任何组合 scope 都须用户逐项加入 allowlist，并逐次由每个 source/target owner 授权。Canvas 与 Task Card 是兄弟资源，互不自动继承；worktree/lane/project 与 actor user-global 也不因层级较高自动可见。
- 每个 MemoryRef 固定 scope、owner revision、content digest、freshness/expiration、visibility、source lineage 与当前授权 receipt；run context 消费固定 Run snapshot。source owner 的当前事实、ACL、forget/tombstone 与 revision 优先于摘要。过期、陈旧或权限变化使引用失效并要求重建 packet。
- Provider export 要通过显式 capability 和用户选择转成 Memory candidate；保留 provider session、source identity/revision/generation/digest、target scope、actor、profile、policy、freshness 与 evidence/request receipt。候选不自动晋升。陈旧或重叠候选须记录冲突并固定双方 revision，禁止静默 last-write-wins。
- Provider native memory 可继续由 Provider 自己使用。没有其明确 export capability、数据外发许可和 Star candidate receipt 时，它不属于跨 Agent shared memory。
- 已审批的写回和冲突解决必须由 Memory Owner 产生带最终 revision/digest、actor、来源 lineage、evidence 与 request identity 的持久 receipt；客户端乐观状态或 Provider 成功响应不算完成。
- 用户 forget、撤权、session revoke 时，Star 停止其自有 retrieval/context packet 的后续使用并触发 owner events。不能证明 Provider 侧删除/遗忘时报告 unknown/partial。

## §7 授权和生命周期

每次 list/start/attach/open GUI/send/receive/import memory/approve/revoke/resume/result writeback 均重新验证当前 actor 和涉及资源 owner 的 currentness。Tenant membership、JWT snapshot、Task ID、Provider session ID、cached receipt 和 UI state 都不能授权。

| 状态 | 含义 |
|---|---|
| unavailable | profile、Provider、owner 或必要 capability 尚未接入。 |
| authorizing | 正在验证 actor 与 Task/Run/Worktree/Memory 授权。无敏感 payload 输出。 |
| context_review | 已准备有限 packet，等待 actor 选择或确认数据外发。 |
| starting / connecting | adapter 正在启动 Provider session；此时不表示 Agent 正在执行。 |
| active | Provider session 有新鲜 Star session receipt 和有效 binding。 |
| cancel_requested / draining | 拒绝新输入并等待 Runtime/adapter 确认结束进程树、GUI bridge 和队列。 |
| complete | 独立 validator 和目标 owner 均提交结果后才可进入。 |
| blocked / revoked / unknown | 授权或状态不可证明；清除/隔离 packet，按已知 evidence 说明原因。unknown 不自动重发可能已发生的写命令。 |

撤权或 binding/profile/Memory generation 失效时，Coordinator 先拒绝新数据，再请求 cancel/drain；未能确认 Provider 停止则显示 unknown，并保持相关 scope 禁止 resume。恢复必须重新授权和显式确认新的 Context packet generation。

## §8 资源、审计与验证

每个 Project/Task/Run/Provider 配置有可审计的并发 session、CPU/RSS、运行时长、provider call、输入/输出 bytes、事件缓冲、GUI process、Memory source 与 cache 预算。CLI stdout/stderr、GUI bridge events、Memory packet 和审计队列有限并有背压。资源耗尽不允许无限缓存或静默丢弃完成回执。

CLI 与 GUI 同时运行但需写入相同 Task/Worktree 时，使用 resource owner writer lease 或 owner revision/CAS conflict policy；命令权限与 GUI 操作权限不得因共享 Context packet 而合并。未能取得 lease、revision 冲突或写结果未知时阻止写回，并进入显式冲突/对账状态。

Star 记录 profile 与 capability digests、Task binding generation、owner authorization/currentness receipt refs、context packet digest/size、用户确认、adapter start/attach/cancel/drain receipt、有限输出 evidence、validator receipt 和 owner result revision。不得记录 Provider secret、Cookie 或不必要的 raw transcript。

任务成功需要独立 validator 根据 acceptance criteria 验证并由 Task/Run owner 持久化结果。Provider GUI 内显示成功、终端有文本、adapter 返回进程 exit code 或调用接口的 HTTP 2xx 都不是最终任务完成证明。

## §9 追溯与状态

FR-AHC-001–010 映射至详细设计 DD §2–§5、测试设计 TD §2–§4。AC-AHC-01–08 全部 NOT_RUN。有关真实 Provider、PostgreSQL/Neon、RLS/grants、Google OAuth、Runtime sandbox、host GUI、生产 egress、性能预算、revoke recovery 与 memory forget 的验收保持 OPEN。

| 版本 | 日期 | 修订内容 | 状态 |
|---|---|---|---|
| v0.1 | 2026-12-04 | 建立与 SRS 对齐的组合架构、provider-neutral CLI/GUI surfaces、owner authorization、Context packet、Memory exchange 与生命周期设计。 | Draft；实现与 AC 未运行 |
