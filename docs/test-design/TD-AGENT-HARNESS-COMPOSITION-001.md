# Agent Harness 组合测试设计

**编号：** TD-AGENT-HARNESS-COMPOSITION-001<br>
**版本：** v0.4，2026-12-05<br>
**状态：** Draft / 测试尚未执行；全部 AC 为 OPEN / NOT_RUN<br>
**要件：** [SRS-AGENT-HARNESS-COMPOSITION-001](../requirements/SRS-AGENT-HARNESS-COMPOSITION-001.md)<br>
**基本设计：** [BD-AGENT-HARNESS-COMPOSITION-001](../basic-design/BD-AGENT-HARNESS-COMPOSITION-001.md)<br>
**详细设计：** [DD-AGENT-HARNESS-COMPOSITION-001](../detailed-design/DD-AGENT-HARNESS-COMPOSITION-001.md)

## §1 测试目的与验收原则

验证 Star 在 Task Card 中安全编排 versioned external Agent CLI/GUI harness、独立 Runtime target，并通过 canonical Memory Management module/Memory Owner 共享最少且有来源的数据。Shared Memory tab 作为模块 consumer；每个测试必须使用实际实现的 adapter/profile、resource-owner 授权、session/operation receipt、cancel/drain 和独立 validation 流程。模拟器可用于本地逻辑用例，但不能代替 AC-AHC-08 要求的每个 provider/version 实机与目标环境证据，也不能替代独立 Memory Management workstream 的模块验收。

本文件只定义测试矩阵与通过条件，不表示有真实 Provider、数据库、OAuth、GUI、Runtime sandbox、Memory Management module、RLS/grants 或生产环境可用。除本文档契约检查外，AC-AHC-01 至 AC-AHC-13 当前均 OPEN / NOT_RUN。任何集成环境未配置、测试被忽略或使用 mock 的结果不得折算为目标验收通过。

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
| AC-AHC-08 | 每个 provider/version 的目标环境端到端验收 | 对用户指定首批优先家族 Google、OpenAI Codex、Anthropic Claude、Hermes、MiniMax 的每个实际支持 release 与 adapter version，在真实目标 DB/RLS、身份、CLI、每种已声明 GUI mode、sandbox、预算、validation 与 owner writeback 矩阵逐项通过；提供可复查原始结果和 receipts，不以一个 Provider 的结果代替其他 Provider。 | OPEN / NOT_RUN |
| AC-AHC-09 | Star Host Broker pairing、grant fencing 与启动安全 | 每次本地 CLI/GUI operation 都有成对 Host/Worktree/Task/Run/Provider/capability/nonce/generation/expiry；任意 browser command/path/URL、无认证 localhost、错配/过期/重放/撤销/断连 grant、GUI-to-CLI fallback 均在进程/窗口启动或 payload egress 前 fail closed 并留有限 evidence。 | OPEN / NOT_RUN |
| AC-AHC-10 | Runtime tab identity、binding、grant、nonce 与 currentness | 每次本机/paired Runtime 操作都复验 actor/tenant/Project/Lane/Task/Run/Worktree/Host/Runtime owner bindings、generation/profile/capability、nonce/expiry/replay；Sandtree/online/UI state 不授予权限；任意 shell/path/跨 tenant/runtime 操作均在启动或 payload egress 前被拒绝。 | OPEN / NOT_RUN |
| AC-AHC-11 | Runtime context/memory bridge、budget、cancel/drain/recovery | Context/MemoryRef/Worktree 内容仅按显式 source/target owner 授权和 packet scope 导入导出，含 source revision/digest/lineage、target generation、budget 和 receipt；撤权停止新 I/O 并隔离 packet；恢复使用新 grant/generation/consent；独立 validator + owner receipt 才可完成。 | OPEN / NOT_RUN |
| AC-AHC-12 | Windows Sandbox version/capability/ephemeral 与 Linux infrastructure 分离 | 版本 profile 与能力 probe 决定启用；network/clipboard/mapped folder 不会静默开放；WSB close 视为 disposed，恢复需新 generation，不假定持久或多实例、不以 `exec` 任意运行或证明结果；Multipass/K3s binding/reservation 不授权此 Runtime。 | OPEN / NOT_RUN |
| AC-AHC-13 | Shared Memory module consumer 与 adapter 防旁路 | Task Card tab、CLI/GUI/Runtime source adapter 只能经 canonical Memory Management module/Memory Owner 处理授权引用与 candidates；无私建 Star durable memory、无模块旁路读写；source origin (Star/CLI/GUI/Runtime/Provider/session) 与 owner scope (Task Card/Canvas/Worktree/Lane/Project/actor-global) 正交，origin 不授权且不决定存储位置；currentness、lineage/revision、receipt 与独立 module workstream 依赖可追溯。 | OPEN / NOT_RUN |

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
| TC-AHC-010 Provider/version target matrix | AC-AHC-01..08 / FR-001..011 | 分别为 Google、OpenAI Codex、Anthropic Claude、Hermes、MiniMax 确认官方产品/发行和实际版本；对每个声明支持的 release × adapter version 执行真实 CLI、各自声明的 GUI mode、Memory exchange、授权撤销、DB/RLS/grants、sandbox、budget、independent validation、writeback 与 recovery。 | 每个产品/版本/平台/capability 矩阵单元各有真实身份/digest、环境、原始测试结果、owner/provider receipts、缺陷与复验；未支持 capability 明确 unavailable；缺项 OPEN / NOT_RUN，不由另一个 provider/mock 推断。 | OPEN / NOT_RUN |
| TC-AHC-011 Concurrent writable surfaces | AC-AHC-07、08 / FR-005、010 | 为同一 Task/Worktree 打开两个 CLI/GUI provider session；并发请求写操作，分别测试 lease 成功/拒绝、lease expiry、撤销、expected-revision CAS 冲突、取消中写入和未知结果恢复。 | 当前 lease 只授予获准 holder 和 operation；另一 writer 只读或收到确定冲突；冲突固定 revision 并可审阅；无静默覆盖、双重写或未知结果盲目重放。 | OPEN / NOT_RUN |
| TC-AHC-012 Paired Host Broker grant enforcement | AC-AHC-02、04、07、09 / FR-001、002、003、004、009、011 | 连接已配对 Host 后请求 CLI 与两种 GUI mode；分别篡改 actor/Task/Run/Worktree generation/Host/profile/capability、nonce、expiry、channel version 与 owner receipt；提交 browser arbitrary command/path/URL、localhost 请求、重放、撤权及 Host disconnect；诱发 GUI launch unsupported/failure。 | 合法 grant 仅启动精确注册 adapter target 并消耗一次 nonce；所有错配/过期/重放/撤权/断连请求在 process/window/payload egress 前拒绝；无 arbitrary shell/URL；GUI unsupported/failure 不改开 CLI；有限审计不含 secret/cookie。 | NOT_RUN |
| TC-AHC-013 Runtime operation grant and owner fencing | AC-AHC-10 / FR-002、009、012、013 | 分别测试本地与 paired Runtime 的发现、选择、连接、状态、输入/输出、取消/恢复；篡改 actor/tenant/Project/Lane/Task/Run/Worktree/Host/Runtime id/generation、profile/capability、nonce/expiry/replay、owner receipt 与 Sandtree observation state。 | 每个 operation 都实时向 owner 复验并消费当前 grant；Unknown/not-connected/陈旧观察不被放行；任意 shell/command/path、跨 tenant/runtime 或 grant 重用在副作用前拒绝。 | NOT_RUN |
| TC-AHC-014 Windows Sandbox capability and ephemeral recovery | AC-AHC-12 / FR-014 | 对不支持/未知与已验证 Windows/WSB version profile 进行 probe；检查网络、clipboard、mapped folder 缺省与逐项审批；关闭 Sandbox 后尝试复用 context/grant、恢复旧内容、启动第二实例及调用 `exec` 任意字符串/依其 exit result。 | 未知或不匹配版本 disabled；默认桥接关闭/只读并精确 allowlist；close 后旧 generation/profile/input disposed，需新授权和新 packet；不假定多实例/持久性，也不把 `exec` 作为任意 command 或可信结果源。 | NOT_RUN |
| TC-AHC-015 Runtime scope bridge, backpressure and recovery | AC-AHC-07、11 / FR-009、010、013 | 对 Runtime 请求显式选中的 Context、MemoryRef 和有限 Worktree ref；注入未选 sibling scope、其他 tenant/runtime、过期 source revision、预算/队列耗尽、慢消费者、撤权、断连、cancel/writeback unknown；尝试 resume 与重复写。 | 只有当前 source/target owner receipt 和用户 packet consent 的项可出域；metadata 固定 revision/digest/lineage/target generation；队列有界；撤权隔离并 drain；unknown 不重放；恢复使用新 grant/generation/consent，完成需独立 validator 与 owner receipt。 | NOT_RUN |
| TC-AHC-016 Canonical Memory module only path | AC-AHC-06、13 / FR-006、007、015 | 以 Star/CLI/GUI/Runtime/Provider/session 等 source origin 逐项组合 Task Card/Canvas/Worktree/Lane/Project/actor-global scope，分别经 Shared Memory tab 与 source adapter 请求 retrieve、candidate/import、approve、forget、conflict/writeback；注入模块不可用、adapter 私有 Star memory 写入/绕过 API、Memory Owner receipt/currentness 缺失、origin 错映射成 scope、不同 module/API version。 | 所有源只能经 versioned Memory module + Memory Owner；origin 只保留 provenance，不授权、不创建 per-origin Star store、不改变 owner scope；adapter 私有 Star durable memory、直接 DB/API 旁路与缺授权/receipt 请求 fail closed；tab 显示 unavailable/partial；模块能力与性能目标按独立 Memory Management workstream 验收，不由 Harness mock/测试代替。 | NOT_RUN |

## §4 环境、数据与证据保存

### §4.1 必需测试环境

- 对应发布候选的 Rust Runtime、原生 HookSet、隔离 sandbox、bounded event/log queue 与独立 validator；dev/mock executable 只能支持局部测试。
- 实际 Star resource owners 与 Memory Owner，使用目标支持的持久化引擎；PostgreSQL role/grant/RLS 行为须在受控数据库环境执行并保存 schema、role 与 query evidence。数据库未配置的测试不得跳过后标 pass。
- canonical Memory Management module 的实际版本化 API 与 source adapter registry；模块自身数据库/RLS/能力/性能验收须由独立 Memory Management workstream 提供，不可用 Harness stub 替代。
- Windows Sandbox 仅在目标 Windows/WSB release、feature probe 与隔离 capability 有可复核证据的环境执行；UNKNOWN host probe 保持 OPEN / NOT_RUN。
- 首批优先 Provider 家族的具体官方发行版本、adapter artifact 与 provider-owned credential store；记录版本和 digest，不输出 secret。Google OAuth 或其他登录只在真实配置的目标身份环境验收。不同 provider/version/platform capability 分别建立测试单元。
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
| FR-AHC-001 | AC-AHC-01、08、09、10 | TC-AHC-001、010、012、013 |
| FR-AHC-002 | AC-AHC-02、08、09、10 | TC-AHC-002、003、010、012、013 |
| FR-AHC-003 | AC-AHC-02、03、07、08、09 | TC-AHC-002、003、008、009、010、012 |
| FR-AHC-004 | AC-AHC-02、04、07、08、09 | TC-AHC-002、004、008、010、012 |
| FR-AHC-005 | AC-AHC-02、05 | TC-AHC-002、005 |
| FR-AHC-006 | AC-AHC-02、05、06 | TC-AHC-002、005、006、016 |
| FR-AHC-007 | AC-AHC-06 | TC-AHC-006、007、016 |
| FR-AHC-008 | AC-AHC-05、06 | TC-AHC-005、007 |
| FR-AHC-009 | AC-AHC-07、09、10、11 | TC-AHC-003、004、008、012、013、015 |
| FR-AHC-010 | AC-AHC-03、04、07、08、11 | TC-AHC-003、004、008、009、010、011、015 |
| FR-AHC-011 | AC-AHC-01、08、09 | TC-AHC-001、010、012 |
| FR-AHC-012 | AC-AHC-10、12 | TC-AHC-013、014、015 |
| FR-AHC-013 | AC-AHC-10、11 | TC-AHC-013、015 |
| FR-AHC-014 | AC-AHC-12 | TC-AHC-014 |
| FR-AHC-015 | AC-AHC-06、13 | TC-AHC-006、016 |

本 lane 的 contract/结构检查仅验证文档和追踪结构，不是上述功能测试。当前十三项 AC、十六项测试场景、Memory Management module 自身验收、所有外部环境、RLS/grants、OAuth、各 Provider CLI/GUI、Host Broker、Runtime Broker/配对、Windows Sandbox、cancel/drain 与 Memory Owner 持久化验收均为 OPEN / NOT_RUN。

| 版本 | 日期 | 修订内容 | 执行状态 |
|---|---|---|---|
| v0.1 | 2026-12-04 | 定义 AC-AHC-01..08 的目标矩阵、负例、安全用例、真实环境门禁与证据保留要求。 | 测试未运行；OPEN / NOT_RUN |
| v0.2 | 2026-12-04 | 扩充首批中美 Provider 版本/GUI-mode 矩阵，新增 Host Broker pairing/grant 负例 AC-AHC-09 与 TC-AHC-012，并更新追溯数量。 | 测试未运行；OPEN / NOT_RUN |
| v0.3 | 2026-12-05 | 新增 Runtime grant/currentness、scope bridge/recovery 与 Windows Sandbox version/ephemeral 验收 AC-AHC-10..12 和 TC-AHC-013..015。 | 测试未运行；OPEN / NOT_RUN |
| v0.4 | 2026-12-05 | 将 Shared Memory 定义为 canonical Memory Management module consumer，增加 source adapter 防旁路验收 AC-AHC-13、TC-AHC-016 与独立 Memory workstream 前置条件。 | 测试未运行；OPEN / NOT_RUN |
