# Agent Harness 组合测试设计

**编号：** TD-AGENT-HARNESS-COMPOSITION-001<br>
**版本：** v0.1，2026-12-04<br>
**状态：** Draft / 测试尚未执行；全部 AC 为 OPEN / NOT_RUN<br>
**要件：** [SRS-AGENT-HARNESS-COMPOSITION-001](../requirements/SRS-AGENT-HARNESS-COMPOSITION-001.md)<br>
**基本设计：** [BD-AGENT-HARNESS-COMPOSITION-001](../basic-design/BD-AGENT-HARNESS-COMPOSITION-001.md)<br>
**详细设计：** [DD-AGENT-HARNESS-COMPOSITION-001](../detailed-design/DD-AGENT-HARNESS-COMPOSITION-001.md)

## §1 测试目的与验收原则

验证 Star 在 Task Card 中安全编排 versioned external Agent CLI/GUI harness，并通过 Star Memory Owner 共享最少且有来源的数据。每个测试必须使用实际实现的 adapter/profile、resource-owner 授权、session receipt、cancel/drain 和独立 validation 流程。模拟器可用于本地逻辑用例，但不能代替 AC-AHC-08 要求的每个 provider/version 实机与目标环境证据。

本文件只定义测试矩阵与通过条件，不表示有真实 Provider、数据库、OAuth、GUI、Runtime sandbox、RLS/grants 或生产环境可用。除本文档契约检查外，AC-AHC-01 至 AC-AHC-08 当前均 OPEN / NOT_RUN。任何集成环境未配置、测试被忽略或使用 mock 的结果不得折算为目标验收通过。

## §2 验收标准与执行矩阵

| AC | 主要验证范围 | 通过标准 | 当前状态 |
|---|---|---|---|
| AC-AHC-01 | HarnessProfile identity、version、digest、capability、budget 与不匹配拒绝 | 受支持 profile 被固定到新 session；未知版本、adapter digest、binary/protocol identity、policy 或 capability 不一致均拒绝启动并产生有限审计证据。 | OPEN / NOT_RUN |
| AC-AHC-02 | actor 与 Project/Lane/Task/Run/Worktree binding currentness | 每个操作执行 owner-side authorization；任一缺失、陈旧、撤销或跨资源混淆均在 payload/副作用前拒绝，且不以 JWT、名称、路径或 UI cache 放行。 | OPEN / NOT_RUN |
| AC-AHC-03 | 真实 Agent CLI session、sandbox、预算、cancel/recovery、独立验证 | CLI session 可追到当前 Task/Run/Worktree binding 与 Star generation；命令使用独立 operation capability/credential，并在 Runtime/sandbox 与 HookSet 内执行；输出有限；撤销能取消/drain；仅独立 validator + Task/Run owner receipt 才完成。 | OPEN / NOT_RUN |
| AC-AHC-04 | Agent GUI embedded 与 companion window 安全性 | 每个平台支持目标来自版本化 adapter；origin/scheme/session binding 精确匹配；GUI 与 CLI 使用同一 binding/context，但 GUI operation capability 与 credential 独立；任意 URL、任意 iframe、cookie/token 访问、越权副作用、未知状态重放均被阻止并留 evidence。 | OPEN / NOT_RUN |
| AC-AHC-05 | CLI/GUI 共用 bounded Context packet 与默认 scope 隔离 | 同一 session 的 CLI/GUI packet id/digest 与 Task/Run/Worktree binding 一致；未选择 sibling Task、Canvas、其他 Worktree/Lane/Project 与 user-global 不出现在 packet；每项来源、owner revision、freshness、visibility、sensitivity、lineage 可核验。 | OPEN / NOT_RUN |
| AC-AHC-06 | Memory Owner read/import/candidate/review/receipt | 读取通过当前 scope authorization；导入保留来源 lineage；Agent/provider 不能自审/自批；无 Memory Owner 持久 receipt 不显示保存成功。 | OPEN / NOT_RUN |
| AC-AHC-07 | revoke、binding/profile change、cancel/drain、背压、并发写保护与恢复 | 失效时停止新 I/O、隔离 context、cancel/drain；同一资源的并发写由 writer lease/CAS 冲突防止静默覆盖；未知结果不重放；恢复必须新授权、新 generation 和新 packet。 | OPEN / NOT_RUN |
| AC-AHC-08 | 每个 provider/version 的目标环境端到端验收 | 对真实支持的 provider release 与 adapter version，在真实目标 DB/RLS、身份、CLI、GUI、sandbox、预算、validation 与 owner writeback 矩阵逐项通过；提供可复查原始结果和 receipts。 | OPEN / NOT_RUN |

## §3 详细测试用例

本节用例为计划；前置实现与环境未齐备时记为 BLOCKED/NOT_RUN，禁止以模拟成功填补产品验收。

| 用例 | 覆盖 AC / FR | 前置与步骤摘要 | 通过期望 | 状态 |
|---|---|---|---|---|
| TC-AHC-001 Profile pinning and tamper | AC-AHC-01 / FR-001 | 注册已知 HarnessProfileV1；分别改 adapter digest、CLI binary identity、capability、policy digest、过期时间和未知版本后尝试 start/resume。 | 有效 profile 固定完整 digest；每个 tamper/unknown 组合 fail closed，session 不启动，保留可审计拒绝原因。 | NOT_RUN |
| TC-AHC-002 Stale actor and resource authorization | AC-AHC-02 / FR-002、005 | 在 open/start/attach/send/read-memory/import/approve/writeback 每个边界前撤销 actor 或修改 Project、Task、Run、Lane、Worktree binding；也注入陈旧 JWT、相同标题、旧 branch text 和 Provider thread ID。 | 每次请求都重新由相应 owner 验证；失效项无 protected payload、GUI operation、Memory access 或 owner mutation。 | NOT_RUN |
| TC-AHC-003 Task Card CLI execution closure | AC-AHC-02、03 / FR-003、009、010 | 选中授权 Worktree；由真实 adapter 启动 CLI；检查 profile/session/binding；提交有限输入，制造预算超限、cancel 与断线恢复；返回 criterion evidence 并运行独立 validator 与 owner writeback。 | 真实 session 有新鲜 receipt；命令仅在 Star-controlled Runtime/sandbox 与 HookSet 内运行；preview/terminal text 不算执行；撤权隔离且 drain；仅 validator 与 owner receipt 通过后 complete。 | NOT_RUN |
| TC-AHC-004 GUI mode and origin enforcement | AC-AHC-04 / FR-004 | 分别调用受支持 embedded descriptor 与 companion deep link；尝试任意 URL、未 allowlist origin/scheme/query、跨 Task session、页面脚本、cookie/token read、未授权 GUI side effect 与 close failure。 | 只有 profile 明示且 digest/session 完全匹配的目标打开；无 arbitrary URL/iframe、cookie/token 或越权写；无法证实的 GUI 只读/禁用并标明 unknown。 | NOT_RUN |
| TC-AHC-005 Shared bounded context parity | AC-AHC-05 / FR-005、006、008 | 选取 task requirement 与部分文件/MemoryRef；确认后分别打开绑定同一 Provider session 的 CLI 和 GUI；加入未选 sibling Task、Canvas、另一个 Worktree/Lane/Project 与 user-global canary；再使用不支持 context_packet_input 的 Provider profile。 | CLI/GUI 收到相同 packet id/digest、scope 与预算；所有未选 canary 缺席；每一项都含 source owner/revision/freshness/visibility/sensitivity/lineage；内容变动使 consent 失效并要求重确认；不支持的 Provider 显示 bridge unavailable 且不伪造同步成功。 | NOT_RUN |
| TC-AHC-006 Memory candidate lineage and two-person approval | AC-AHC-06 / FR-006、007 | 从 Provider 导出经选中的结构化摘要；尝试导入 transcript、hidden reasoning/CoT 与 private memory；分别由 proposer agent、同一 actor 的另一 session、无权 actor、自身批准；制造陈旧 source、重叠 candidate 与 expected revision 冲突，再由合格的不同 actor 审批/解决。 | hidden reasoning/CoT 一律不采集或发送；private memory 与未选原文拒绝；合法 candidate 保存 source/session/digest/target/policy lineage；自批和无权审批失败；陈旧/重叠内容固定双方精确 revision 并显式解决，无 last-write-wins；成功仅以 Memory Owner revision/receipt 确认。 | NOT_RUN |
| TC-AHC-007 user-global actor isolation | AC-AHC-05、06 / FR-007、008 | 在 actor A personal/home tenant 保存一条通用 preference candidate；尝试未确认写入、actor B 读取、team tenant/JWT 切换后读取，以及 actor A 在其他 tenant context 经明确确认和逐次授权读取。 | 默认不进入 Task packet；home tenant 只是物理 RLS anchor；actor B/team membership/JWT 不得访问；actor A 每次须有当前 actor-level authorization 并明确同意目标 packet。 | NOT_RUN |
| TC-AHC-008 Revocation, cancel/drain and recovery | AC-AHC-07 / FR-009、010 | active CLI/GUI 会话期间撤销 Project/Task/Worktree/Memory 权限、profile/policy 失效、source forget、队列满、provider timeout；制造未知 cancel/start/writeback outcome 后尝试自动重试和 resume。 | 先停止新 I/O 并隔离 packet；cancel/drain receipt 或 unknown 明确可见；unknown write 不重放；恢复要求 fresh owner checks、new session generation、new packet consent 与已确认预算。 | NOT_RUN |
| TC-AHC-009 Independent validation and result commit | AC-AHC-03、08 / FR-010 | 提供缺 criterion、伪造 Provider self-report、exit code success、HTTP 2xx、错误 evidence digest、validator fail、owner revision conflict 与正常成功轨迹。 | 只有 criterion-linked evidence 经独立 validator 通过且目标 owner 在当前 revision 持久化后 complete；冲突/未知保持 failed/unknown 并能安全对账。 | NOT_RUN |
| TC-AHC-010 Provider/version target matrix | AC-AHC-01..08 / FR-001..010 | 对每个产品实际声明支持的 Provider release × adapter version 执行一套真实 CLI、GUI、Memory、授权撤销、DB/RLS/grants、sandbox、budget、independent validation、writeback 与 recovery 测试。 | 每个矩阵单元有环境身份、真实版本/digest、完整原始测试结果、owner/provider receipts、缺陷与复验记录；缺项标 OPEN / NOT_RUN，不由另一个 provider/mock 推断。 | OPEN / NOT_RUN |
| TC-AHC-011 Concurrent writable surfaces | AC-AHC-07、08 / FR-005、010 | 为同一 Task/Worktree 打开两个 CLI/GUI provider session；并发请求写操作，分别测试 lease 成功/拒绝、lease expiry、撤销、expected-revision CAS 冲突、取消中写入和未知结果恢复。 | 当前 lease 只授予获准 holder 和 operation；另一 writer 只读或收到确定冲突；冲突固定 revision 并可审阅；无静默覆盖、双重写或未知结果盲目重放。 | OPEN / NOT_RUN |

## §4 环境、数据与证据保存

### §4.1 必需测试环境

- 对应发布候选的 Rust Runtime、原生 HookSet、隔离 sandbox、bounded event/log queue 与独立 validator；dev/mock executable 只能支持局部测试。
- 实际 Star resource owners 与 Memory Owner，使用目标支持的持久化引擎；PostgreSQL role/grant/RLS 行为须在受控数据库环境执行并保存 schema、role 与 query evidence。数据库未配置的测试不得跳过后标 pass。
- 每个声明支持的 Provider release、adapter artifact 与 provider-owned credential store；记录版本和 digest，不输出 secret。Google OAuth 或其他登录只在真实配置的目标身份环境验收。
- 实际 GUI host/WebView 与 companion OS target；记录目标应用、origin/scheme、权限与可关闭能力。截图仅是辅助证据，不能代替 adapter session receipt 或授权验证。
- 受限、可恢复、可观测的网络与容量配置，用于超时、撤权、慢消费者、队列满及故障注入。

任何目标缺失、测试 fixture 使用内存 mock、数据库用例被忽略、没有真实 Provider credential/environment 或没有 host GUI 时，相关 AC 都保留 OPEN / NOT_RUN。

### §4.2 数据集与负例

使用隔离的合成 actor/tenant/Project/Task/Worktree 和唯一 canary 文本；绝不使用生产 credential、个人 transcript 或真实用户数据。构造同名 Task、过期授权 receipt、跨 tenant reference、被撤权 MemoryRef、候选 self-approval、异常长 Context、恶意 GUI URL、重复 request、provider timeout 与未知写入等负例。确认测试结束时数据被按环境策略清理并产生审计记录。

### §4.3 必须留存的证据

每个测试结果记录：test ID/版本、时间、目标环境与部署 generation、provider/adapter/artifact digest、profile/policy digest、owner authorization receipt refs、Context packet digest/size、GUI origin 或 CLI executable identity、资源预算与实际量、cancel/drain/recovery receipt、Memory lineage/approval receipt、validator version/outcome、owner commit revision、原始 exit status/日志摘要及缺陷链接。对秘密、cookie、hidden reasoning、完整 Provider transcript 只保存排除/脱敏证明，不存原文。

## §5 追溯矩阵与当前运行状态

| 需求 | Acceptance | 用例 |
|---|---|---|
| FR-AHC-001 | AC-AHC-01、08 | TC-AHC-001、010 |
| FR-AHC-002 | AC-AHC-02、08 | TC-AHC-002、003、010 |
| FR-AHC-003 | AC-AHC-02、03、07、08 | TC-AHC-002、003、008、009、010 |
| FR-AHC-004 | AC-AHC-02、04、07、08 | TC-AHC-002、004、008、010 |
| FR-AHC-005 | AC-AHC-02、05 | TC-AHC-002、005 |
| FR-AHC-006 | AC-AHC-02、05、06 | TC-AHC-002、005、006 |
| FR-AHC-007 | AC-AHC-06 | TC-AHC-006、007 |
| FR-AHC-008 | AC-AHC-05、06 | TC-AHC-005、007 |
| FR-AHC-009 | AC-AHC-07 | TC-AHC-003、004、008 |
| FR-AHC-010 | AC-AHC-03、04、07、08 | TC-AHC-003、004、008、009、010 |

本 lane 可运行的 purpose-script contract check 仅验证文档和追踪结构，不是上述功能测试。当前八项 AC、十一项测试场景、所有外部环境、RLS/grants、OAuth、Provider GUI、sandbox、cancel/drain 与 Memory Owner 持久化验收均为 OPEN / NOT_RUN。

| 版本 | 日期 | 修订内容 | 执行状态 |
|---|---|---|---|
| v0.1 | 2026-12-04 | 定义 AC-AHC-01..08 的目标矩阵、负例、安全用例、真实环境门禁与证据保留要求。 | 测试未运行；OPEN / NOT_RUN |
