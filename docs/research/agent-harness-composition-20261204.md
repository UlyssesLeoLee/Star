# Task Card 外部 Agent Harness 组合研究

**日期：** 2026-12-04；Runtime 补充：2026-12-05
**状态：** 一手资料调研与设计建议；不是产品批准、集成证明或实现验收
**用户要求：** Task Card 可打开其他 Agent 的 CLI 和 GUI，选择 Windows Sandbox 或已配对的其他电脑作为 Runtime，并由 Star/Sandtree 组织它们之间受控的上下文与记忆；Star 组合现有 harness，不取代它们。

## 0. 研究范围与名称

“T3 Code” 对应 [T3 Code 官方文档](https://t3.codes/docs) 及其 [官方代码仓库](https://github.com/pingdotgg/t3code)。本报告把 “Orca” 限定为 Stably 的 [Orca 桌面 Agent Development Environment](https://orca.dev/docs/cli/overview)：它的一手文档描述 `orca` CLI、agent terminal、worktree 和内置浏览器，与本任务描述的桌面组合工作流相符。名称确有歧义；例如 [Orca Agent Engine](https://docs.runorca.ai/) 和 [VirtusLab Orca](https://orca.virtuslab.com/stable/) 是不同产品，本报告不把它们的能力混入 Stably Orca。

## 1. 结论

- **T3 Code 是控制层，使用已有 Agent harness。** 官方文档称其为 coding-agent control plane；它把机器上已安装的 Claude Code、Codex、Grok Build、Antigravity、OpenCode、Kiro、Pi、Muse Code、fx 或 ACP Agent 放进桌面、Web 和移动界面。每个任务使用 thread，可绑定主 checkout 或新的隔离 Git worktree；它自身也提供 Terminal、Browser、子代理与权限模式。[T3 Code 用户指南](https://t3.codes/docs)
- **Stably Orca 是桌面开发环境，直接管理 CLI Agent 与工作区。** 官方 `orca` CLI 可管理 worktree、驱动 agent terminal、控制内置浏览器并读取/展示文件差异；每个 Orca worktree 有自己的 Chromium 浏览器面板。[Orca CLI 概览](https://orca.dev/docs/cli/overview)、[Orca per-worktree browser](https://orca.dev/docs/browser/overview)
- **二者都展示了“复用现有 Agent + 由上层 GUI/CLI 编排”的可行模式。** T3 Code 文档明确说它不是一个新的 harness，而是驱动已有 harness。[T3 Code 用户指南](https://t3.codes/docs) Orca 文档也把可在 terminal 中启动的 Agent 作为 provider 来管理。[Orca supported agents](https://orca.dev/docs/agents/supported)
- **它们公开的跨 Agent context 能力不是 Star 的统一记忆系统。** T3 Code 在 provider 切换时转交预算内的对话历史，但不复制 reasoning trace、原始 tool-call state 或附件。[T3 Code portable handoffs](https://t3.codes/docs/portable-handoffs) Orca 尊重 Claude Code/Codex 的 repo 配置及 `CLAUDE.md` / `AGENTS.md` 等 Agent 所有的记忆文件；所查页面没有定义跨 provider 的持久化记忆同步协议。[Orca hooks & memory](https://orca.dev/docs/agents/hooks-memory)
- **公开文档没有给出通用的“嵌入任意 Agent 原生 GUI”协议。** 两者展示的是自己的控制界面、terminal、browser 和 worktree 面板。Star 的 GUI tab 应使用 provider 明确支持的 URL、deep link、SDK/API 或 MCP；无法安全嵌入的 provider 应以关联的独立窗口打开，并继续保留 Task Card 会话关联。这是基于所查文档的范围性结论，不代表所有产品都没有其他未记录接口。
- **Runtime 是与 Agent CLI、Agent GUI、Memory 分开的第四个 Task Card surface。** Runtime 选择负责执行该 Task/Run 的本机 Windows Sandbox 或已配对计算机；CLI/GUI 仍由所选 Provider 的 harness 提供。Windows Sandbox 是依赖 Windows 版本与主机能力的临时虚拟化环境，关闭会删除其状态；Sandtree 当前资源模型能表示 Host/Sandbox 与 Provider 宣告的能力，但不能代替 actor/Project/Task/Run 授权或 Memory Owner。此设计推断与现有 Star 源码边界详见 §3.4、§4。

## 2. 能力对照

| 能力 | T3 Code（一手资料） | Stably Orca（一手资料） | 对 Star 的启示 |
|---|---|---|---|
| Harness 边界 | T3 Code 驱动机器上已安装的 Agent harness；可接 ACP Agent，不自建替代 harness。[用户指南](https://t3.codes/docs)、[ACP providers](https://github.com/pingdotgg/t3code/blob/main/docs/user/providers-acp.md) | 支持以 CLI 进程启动的 Agent；`orca` CLI 控制运行中的 Orca 编辑器。[Supported agents](https://orca.dev/docs/agents/supported)、[CLI 概览](https://orca.dev/docs/cli/overview) | Star 建 provider adapter / registry，保存版本、能力、身份和执行 profile；不实现第二套 Agent loop。 |
| CLI / TUI | `t3` CLI 可启动/打开项目、管理 thread、选择 provider/model/worktree；外部 Agent 也可通过 MCP 获得显式授权后读取、启动或发送到 T3 threads。[CLI reference](https://t3.codes/docs/cli)、[Outside agents](https://t3.codes/docs/outside-agents) | `orca` CLI 提供 worktree、terminal 与 browser 操作；适合在 GUI 外由脚本/Agent 控制运行中的 Orca。[CLI 概览](https://orca.dev/docs/cli/overview) | Star 的 CLI tab 必须绑定指定 Task Card/Worktree 和授权；不能只把输入内容写入终端缓冲后就称为 Agent 执行。 |
| GUI / browser | T3 有 Desktop/Web/mobile control plane，并在 thread 侧栏放 Browser、Terminal 等 panel；其 built-in browser 供查看本地开发服务器和测试 Web app。[用户指南](https://t3.codes/docs)、[Browser](https://t3.codes/docs/browser) | Orca 是桌面 IDE-like 环境，提供 per-worktree Chromium browser、terminal、editor 和差异视图。[Supported agents](https://orca.dev/docs/agents/supported)、[per-worktree browser](https://orca.dev/docs/browser/overview) | Star 提供独立 Agent GUI tab；只有 provider 能力声明支持嵌入时才在 Star 内加载。其他情况使用受控 deep link / companion window。browser tab 与 Agent GUI 不是同一能力。 |
| Worktree / task 绑定 | T3 thread 可在项目主 checkout 或隔离 worktree 运行；thread 同 checkout 时共享分支。[Working with threads](https://t3.codes/docs/thread-sidebar) | Orca 支持多 worktree，每个 worktree 有独立 browser，CLI 可显式指定 worktree。[CLI 概览](https://orca.dev/docs/cli/overview)、[browser](https://orca.dev/docs/browser/overview) | 外部 thread/worktree ID 只能是 provider mapping；Star 的 owner API 才是 Task Card、Branch、Worktree 与当前授权的真源。每次执行都重验绑定与授权。 |
| Context / 记忆 | provider 切换时使用有 token ceiling 的历史选择；reasoning、tool-call 状态和附件不复制；省略内容用 thread references 延迟读取。[Portable handoffs](https://t3.codes/docs/portable-handoffs) | Orca 原样保留并展示 `.claude/` / `.codex/` 配置；`CLAUDE.md` 和 `AGENTS.md` 属于 Agent，Orca 不接管。[Hooks & memory](https://orca.dev/docs/agents/hooks-memory) | Star 的 Memory Owner 提供显式授权的 scope/revision/context snapshot。跨 Agent 分享经过用户选择、限量、来源标记与授权收据；不自动转存私人 transcript。 |
| 授权 / 风险 | T3 的 thread permission mode 从 Supervised 到 Full access；外部 MCP client 的 thread 操作受授权权限级别限制。[用户指南](https://t3.codes/docs)、[Outside agents](https://t3.codes/docs/outside-agents) | Orca 的 supported-agent 文档说明新 CLI 会预填各 Agent 的 permission-bypass 参数，并把可丢弃 worktree 作为该默认的理由。[Supported agents](https://orca.dev/docs/agents/supported) | Star 不得把 provider 的 Full access、绕审批参数或 disposable-worktree 假设当作授权。Star 原生 Rust policy、sandbox、预算、取消与审计必须强制生效。 |
| 多 Agent 编排 | T3 支持 provider-native 与 T3-delegated 子代理；delegated 子代理可选 provider/model 和独立 worktree。[Subagents](https://t3.codes/docs/subagents) | Orca 将 Runs、Tasks、Dispatches、supervised workers 与 decision gates 作为结构化编排；其文档同时标注编排功能为 experimental，且面板暂时不可用。[Orchestration](https://orca.dev/docs/cli/orchestration) | Provider adapter 只在产品能力已验证后启用；未验证的 CLI/MCP/GUI 流程不得显示为生产可用。 |

## 3. Star 的组合式设计建议（推断）

下列内容是基于上述第一方事实及已提供 Star 源码证据得出的设计推断，不是 T3 Code 或 Orca 对 Star 集成的承诺。

### 3.1 Task Card surfaces

保留现有 Task Card 详情、评论、历史。增加明确的 **Agent CLI**、**Agent GUI**、**Runtime** 和 **Memory** surfaces：

1. **Agent CLI**：选择已配置的 provider/session；显示 CLI/TUI、连接状态、权限模式、固定的 Task Card / Branch / Worktree、execution profile 与取消状态。命令通过 Star 批准的 Runtime / adapter 执行，输出和回执写入有限、可审计的 task session。没有可验证 provider 时维持禁用状态。
2. **Agent GUI**：显示 provider 发布的 GUI 能力（`embedded_tab`、`deep_link` 或 `external_window`）和来源域名；只有明确支持的 URL/API 才嵌入 allowlist 内页面。不得用任意 iframe、页面脚本注入或借用 provider cookie/token 绕过限制。若 GUI 只能外开，Star 仍保存 provider session ID、任务绑定和最近回执。
3. **Runtime**：显示资源 owner 实际观察到的已授权 Host 与 Runtime、generation、Provider/version、已声明 capability、健康状态和预算；经显式选择后，才能向已选 Runtime 申请创建/连接/停止等操作。目标包括本机或 paired Host 的 Windows Sandbox，以及被用户显式配对的其他电脑 Runtime。Runtime 只承载执行环境，不隐含 Agent Provider 选择、GUI 权限、Memory scope 或跨 Runtime 通信授权。Sandtree 负责可观测的资源拓扑与 capability discoverability；Host Broker/对应资源 owner 复验每次操作的身份、绑定、当前授权和容量。
4. **Memory**：展示 Memory management module 中将提供给当前 provider/runtime 的明确记忆 scope、版本/摘要、来源与 authorization receipt。Task Card scope 是默认最小范围；可选 Worktree、Lane、Project 或 user-global 必须另行通过对应 owner 的当前 ACL 检查。将 Agent 的“记忆写入”表现为待确认 candidate；由独立 Memory manager / Memory Owner 统一维护 source registry、provenance、consent、retrieval、版本化写入与冲突流程。Agent/runtime provider 私有记忆可以保持 provider-owned，但不是 Star canonical memory，也不得绕过 Star manager 被其他 Runtime 读取。GBrain 仅作记忆管理/性能对照模式，不是 Star 的授权或持久化 owner；确切产品能力和可量化指标须在独立 Memory 设计 lane 核验。

### 3.2 Context exchange

- 将独立 Star Memory management module + Memory Owner 作为 Runtime、CLI、GUI 共用的**canonical source registry 与受控 retrieval/交换层**，而不是把各家 transcript 直接合并。每个 provider/runtime session 收到一个有界、可撤销的 context packet：Task Card identity、授权 scope、所选 MemoryRef/revision IDs、content digest、来源 owner/revision/provenance、profile/Runtime generation、consent receipt、创建/失效时间及 request ID。
- Star 在每次读取、导入、导出或 provider resume 前复验 actor 与 Task Card / Worktree / memory capability。home-tenant anchor 仅是 RLS 分区锚点，不作为读取/写入授权。源权限撤销、scope 变化或 memory revision 失效时拒绝旧 context 并生成新 generation；不靠共享 JWT 或 provider thread id 推导授权。
- 会话 transcript、tool 输出、截图、浏览器 cookie、provider 私有记忆不自动跨 Agent。actor 可选择将特定的决策/偏好/证据摘要提交为 Memory candidate；持久化记录需保留来源和可审计回执。跨 provider handoff 只传所选且符合接收 provider 数据政策的摘要。
- **Runtime handoff** 也按显式 source/target 执行：actor 选择来源 Runtime、目标 Runtime、purpose、允许的 MemoryRef/context/file refs 和 egress capability；两侧的 Task/Run/Worktree/Host/Runtime binding 与当前授权都分别复验。Memory manager 从 canonical registry retrieval 经授权的 packet，经 Star Host/Runtime bridge 交付并记录 source owner revision、provenance、consent、digest、destination receipt、budget 与幂等身份；禁止广播、自动同步 sibling scope 或因两个 Runtime 同属一台机器而合并权限。
- UI 在启动前明确列出将发送给 provider 的 task metadata、文件/Worktree 引用和 Memory revisions。provider 自带登录凭据留在 provider 所有的 credential store；Star 不读取或复制。

### 3.3 Provider adapter & safety gates

- 使用版本化、内容寻址的 adapter/profile 合约，包括 provider/harness identity、版本与实现 digest、协议/可执行文件身份、capabilities、auth mode、workspace/Worktree attachment、GUI launch mode、context size limits、network/data egress policy、cancel/resume semantics 与 evidence format。
- 对 T3 Code 的候选路径：其官方 `t3` CLI 或 MCP surface 可启动/管理 provider threads；adapter 必须固定 Star Worktree，并确认外部 thread 没有创建未映射 checkout。对 Orca 的候选路径：通过官方 `orca` CLI 连接已运行的 Orca runtime，限定到当前 Worktree 和允许的 terminal/browser commands。两条路径都须完成机器级测试、真实授权、撤销与失败恢复后才能标为可用。
- **关键安全门：** Orca 文档显示其默认 CLI 参数可能跳过 Agent 自身的 permission prompts。Star 不应照单采用；必须拒绝该 launch profile 或在 Star-controlled sandbox 内提供更严格、已验证的等价限制。T3 的 Auto/Full access 也不能取代 Star 的 capability authorization。
- 不能从 HTML/iframe 的成功加载推导 GUI 内的操作安全；GUI 操作应通过显式的 provider API、MCP 或受约束的 computer-use bridge，按 Task Card session identity 重新授权并留证。
- 每个 provider adapter 都要验证输入/输出限额、终端与浏览器资源预算、背压、取消、drain、恢复、审计和不重放不确定写操作。单纯显示 provider GUI、命令窗、mock session 或静态任务上下文不构成 Agent 执行闭环。

### 3.4 Task Card Runtime：Windows Sandbox 与 paired computers（设计推断）

Runtime 与 Provider 是两个可独立选择的身份：Provider 声明“由谁运行 Agent loop / CLI / GUI”；Runtime 声明“在哪个受控环境执行”。一个 Task Card 可有多个 Runtime session，但每个 session 固定单一的 Task、Run、Worktree、Provider profile、Host、Runtime generation、policy digest、预算和授权 receipt。Runtime tab、CLI tab、GUI tab 与 Memory tab 通过这些 owner facts 关联，互不代授权。

#### Target types 与版本门

| Target | 设计职责 | 启用门 / 限制 |
|---|---|---|
| `windows_sandbox_v1` | 由可信本地 Host Provider 或 paired Windows Host 创建、列出、连接、停止一个 Windows Sandbox session。资源 graph 将 Host 作为 root、Sandbox 作为 child。该目标是 Windows Sandbox 产品，不等同任意 Hyper-V VM 管理 API。 | Host 必须证明 Windows Sandbox feature / edition / build / CLI 和 policy capability。Microsoft 当前文档将 `wsb` CLI 标为 Windows 11 24H2 起可用；较老版本仅以已核验的 `.wsb` 配置能力呈现。当前文档仍说明单用户一次只能运行一个 Windows Sandbox，因此需 Host owner 容量预留；如果目标 build 的真实能力未知/冲突，拒绝 start。[Windows Sandbox CLI](https://learn.microsoft.com/en-us/windows/security/application-security/application-isolation/windows-sandbox/windows-sandbox-cli)、[FAQ](https://learn.microsoft.com/en-us/windows/security/application-security/application-isolation/windows-sandbox/windows-sandbox-faq) |
| `paired_computer_runtime_v1` | 通过显式配对的另一台 Windows/macOS/Linux 电脑执行已批准的 Agent Runtime adapter；该 Host 可提供其本机 Sandbox 作为 child Runtime。 | Host registration、device identity/generation、authenticated channel、capability catalog、heartbeat freshness 与 resource-owner authorization 均有效。不得将远端机器名称、IP、RDP、WinRM、SMB 或“在线”指示当作配对/授权证明。具体 pairing/channel 需单独的安全设计和真机验收。 |

Microsoft 文档描述 Windows Sandbox 使用 Hyper-V based virtualization 隔离，并在关闭时删除软件、文件及状态；Windows 11 22H2 起只保留 sandbox 内部重启的状态，关闭实例仍不可恢复。当前文档列出 Windows Pro、Enterprise、Pro Education/SE 与 Education editions，并明确不支持 Windows Home。[Windows Sandbox overview](https://learn.microsoft.com/en-us/windows/security/threat-protection/windows-sandbox/windows-sandbox-overview) 因此 Star 不能把 Sandbox 内部磁盘当作 Task 的持久 owner：任务结果、审计、Memory candidate 与需恢复的 Context 必须在 Star 的相应 owner 事务中持久化。再次打开是一个**新 generation**；只有重新核验当前授权并获 actor 同意的引用才可 rehydrate。

Microsoft 文档还说明 Windows Sandbox 默认启用 networking 和 clipboard；`.wsb` 可配置 networking、mapped folders、logon command、clipboard、内存等，映射的可写 host folder 的修改可在 sandbox 删除后继续影响宿主。[Windows Sandbox configuration](https://learn.microsoft.com/en-us/windows/security/application-security/application-isolation/windows-sandbox/windows-sandbox-configure-using-wsb-file) Star profile 应以 network/clipboard disabled、无 host folder mapping 作为默认值；如某个 capability 确需启用，必须显示目标、范围与数据流并单独批准。禁止将整个 repository checkout 作为可写映射目录；Worktree bridge 只能经限路径、限量、可校验且可审计的 transfer 操作提交。

Windows 11 24H2 起的 `wsb` CLI 文档列出 `start/list/exec/stop/share/connect`；其中 `exec` 没有 process I/O 输出，并要求先有 active user session/RDP `connect`，`share` 会把指定 host path 暴露给 Sandbox。[Windows Sandbox CLI](https://learn.microsoft.com/en-us/windows/security/application-security/application-isolation/windows-sandbox/windows-sandbox-cli) 因而 Star 不能把 `wsb exec` 包装成可输入任意命令的 API，也不能假设 CLI 能取回 Agent log/context。只允许 versioned Host adapter 使用固定 executable/arguments 与受控 operation capability；screen/window attach 和 process I/O 是不同 capability。任何目标版本不支持的动作都必须显示 unavailable，不能静默回退到任意 PowerShell、RDP 参数或共享目录。

#### Sandtree 与 context / memory contract

1. **Discovery**：Sandtree ResourceNode 给出 opaque resource identity、kind、provider ID、state、parent、provider-declared capabilities、non-secret metadata 和 provider last-seen。它可显示最近一次确认的 Host/Sandbox/runtime topology；列表项不存在、capability 缺失或 observation 过期时，UI 不显示对应操作，policy 也必须拒绝绕过 UI 的请求。Sandtree resource/capability graph 是发现及呈现，不是身份 authority、owner authorization、实时容量 reservation、Memory store 或跨 Runtime command bus。
2. **Memory/context**：Runtime、CLI、GUI 均从独立 Memory management module 的 canonical registry 读取经授权的 MemoryRef，并记录 source owner/revision/provenance、consent、packet digest 与 retrieval receipt。写入先成为 candidate，再由 Memory Owner 依当前 policy/version/CAS 进行持久化。Sandtree 可关联 typed Resource/MemoryRef identity（若实现对应 provider），但不得直接扫描 Runtime 目录、Agent 私有 memory DB、credential store 或 Provider transcript。GBrain 仅是管理能力/性能目标的比较参考，不取代 Star 的授权、持久化、审计和 lifecycle owners。
3. **Channel**：每台远端计算机使用独立 Host identity、generation、配对状态与认证 channel。Host Broker grant 绑定 actor、tenant、Project、Lane、Task、Run、Worktree、Host、Runtime、Provider profile、capability、purpose、nonce、expiry 与 operation digest；receiver 验签/验代次、检查 nonce 单次消费与授权 currentness，再在自身 owner fence 内执行并持久化 receipt。身份、grant、channel、scope、generation 或 receipt 任一未知/过期时 fail closed。
4. **Cross-Runtime interaction**：不存在“Sandtree 可见即 Runtime 可互相操作”的默认规则。发起者必须有明确的 source-read、target-write 与 cross-runtime-interaction capabilities；两端的 Resource Owner 对当前角色/tenant/Project binding 各自核验。请求包含有界 payload、source revision/digest、destination generation、correlation/idempotency key 和 TTL；重复/超时/断线先读取 owner receipt，未知写入不盲重放。
5. **Lifecycle**：Runtime session 有限状态可见（`unpaired / offline / discovered / ready / starting / running / degraded / revoked / stopping / stopped / failed / unknown`）；state 来自 owner receipt/新鲜 observation，不从 GUI tab 是否开启猜测。每次 attach/send/read/write/resume/revoke/cancel/stop 均作新授权检查；撤权后先停止新 I/O、撤销旧 generation、cancel/drain 并保留 terminal receipt。队列、上下文包、日志、并发和网络 egress 必须有界；每个完成状态仍要满足 Star 独立验证和 owner result writeback。

具体的 pairing key provisioning、channel wire protocol、Windows Sandbox version matrix、跨操作系统 provider package、host attestation 与容量/性能目标均是后续详细设计/Memory design lane 的研究项，当前没有实现或 target-environment acceptance 证据。桌面 UI 加一枚“Runtime”选项卡并不会满足上述闭环。

## 4. Star 现状证据与限制

本节对照的是当前本地 `dev@0e74769c2a31886dcae0a03f0a8b2aebbf973b74`；研究 lane `0fc846aa43f1e2c69c794eed2dd01c6352999eb2` 对下列列出的 source files 的 `git diff dev HEAD -- <path>` 均为空。CodeGraph 查询定位到有关 symbol；codebase-memory coverage 对这些 source 返回 `no_recorded_issue`，但 `freshness=metadata_changed` 且建议读源码。以下结论以本次直接读到的 source 为依据，coverage 是 best-effort，不是完整性证明。

- `crates/domain-work-item/src/run_task_card.rs:304-310` 的 `RunTaskCardAiData` 是 Agent objective 加显式 repository allowlist；`crates/infrastructure/src/run_task_card_pg.rs:344-355` 在写入前授权 Run Task scope 并把 allowlist 与当前 Run repository binding 对照。这证明任务卡已有 Run/Worktree 约束入口，但不证明 Runtime UI 或外部 computer session 已连接。
- `crates/domain-agent/src/execution_profile.rs:453-496` 将 profile 的 Task scope、Provider、Memory policy、Context policy、validation、budget、HookSet 与 grant snapshot 封装为 profile document digest 和 `VerifiedAgentExecutionProfile`；这是 execution profile / admission 的边界，不包含 Windows Host pairing 实现。
- `crates/sandtree-core/src/model/resource.rs:19-30` 把 Windows Sandbox、Docker Sandbox 与 Multipass instance 归入通用 `Sandbox` kind；`:208-233` 的 `ResourceNode` 有 opaque ID、provider、state、parent、provider-declared capability、metadata、last_seen。`crates/sandtree-core/src/model/capability.rs:186-238` 的 capability set 默认空且有 `allows` 判定。它支持 Sandtree resource/capability 描述；单靠这个通用 kind 无法识别 Windows Sandbox 的不同物理语义或建立 actor 授权。
- `crates/sandtree-core/src/model/id.rs:202-229` 定义 sandbox observation session id，并在注释中指向 `schemas/windows_probe_protocol_v1.md`；本次在仓库文件名搜索中未找到该协议文件，所以只把它记作 probe identity seam，不作为可运行 Windows Sandbox probe 的实现证据。
- `crates/domain-local-runtime/src/lib.rs:165-188` 的 `LocalRuntime` 已有 tenant/user/device、status、version、capability 和 heartbeat 字段，但不是 paired remote Host 的密钥/attestation/currentness 证明。`crates/domain-local-runtime/src/task_execution.rs:251-290` 有 RuntimeWorktreeBinding（runtime-reported `mounted_path` 不能单独信任，需与 canonical checkout path 对照）及 server-owned `ApprovedTaskLaunchProfile`（executable/args 固定、禁止用户任意命令文本）。它可作为 Host/Runtime 设计的 reuse seam，仍未定义跨机 pairing / Sandtree context bridge。
- `crates/domain-infrastructure/src/lib.rs:216-224,345-390` 明确将 `MultipassK3sCluster` 定义为 Multipass 管理的 Linux guest K3s provider，Run Infrastructure binding 固定 HostEnvironment、K3s cluster/generation、provider profile、Agent Runtime profile 与预算；`crates/infrastructure/src/infrastructure_owner_admission.rs:133-145,1246-1278` 分别持久化 host 和 exact-cluster reservations。这是 Linux Infrastructure plane；不得把该 Kubernetes/Multipass reservation 直接用作 Windows Sandbox 或 paired computer Agent Runtime。
- `crates/sandboxd/src/backend/windows.rs:6-15,32-34,123-177` 实现的是 Windows Job Objects / process sandbox backend，且报告网络、文件系统和 capability enforcement 部分仍是 `PolicyAuditOnly`。它不是 Hyper-V Windows Sandbox 生命周期管理器，不能替代上面的 `windows_sandbox_v1` adapter。
- `frontend/src/app/(app)/sandbox/page.tsx:52-79` 把多种 Host/VM/Container/Windows Sandbox 名称写进静态 `RESOURCES` 常量。该展示数据不是 owner-backed discovery/Runtime 证据，也不能作为任务卡上“可连接”状态来源。

因此，当前 code evidence 包含资源与 capability 结构、Sandbox probe identity 注释、Rust process sandbox 与本机/Run Runtime contracts；本次没有发现可证明的 Hyper-V Windows Sandbox lifecycle adapter、pairing/authenticated remote-host channel、Sandtree→Memory Owner retrieval bridge 或 Task Card Runtime tab。这个结论限于上列已检查路径和检索词，不把旧图、静态 `RESOURCES`、sandboxd Windows backend 或未找到的协议文件提升为实现完成。独立 Memory manager、Memory Owner、Agent CLI/GUI、Runtime UI、host pair、跨 Runtime exchange、目标 DB/RLS/grants、真实 machine acceptance 仍 OPEN / NOT_RUN。

## 5. 待决项与验收建议

1. 在实现 provider UI 前确认首批接入对象：本报告按用户举例记录 Google、OpenAI Codex、Anthropic Claude、Hermes、MiniMax 优先家族，并建议评估 **T3 Code** 与 **Stably Orca** 两个控制面；不代表集成已获 SDK/许可/运行环境验证。
2. 确认 Star Task Card 下 Agent GUI 的目标形态：打开 provider 的桌面应用、嵌入受支持的 Web UI，或打开 side-by-side companion window；provider-specific auth 与 session 生命周期需分别验证。
3. 确认 Runtime 第一批 host/guest 矩阵：本机 Windows Sandbox、paired Windows computer、paired non-Windows computer；为每种 Host OS/版本/edition/Runtime adapter/capability 分别留证。Microsoft 当前文档对 WSB 的 CLI 与单实例限制均要求版本/环境门，不能用 mock/单设备结果外推。
4. 把独立 Memory management module 设计成 Runtime、CLI、GUI 共用的 canonical registry/retrieval/write path；明确 GBrain 对照的具体能力、可量化性能指标，以及哪些数据可进入 Star scope。GBrain 不是 Star 的授权、持久化或审计 owner。
5. 定义哪些 Memory scopes 可跨 provider/runtime，哪些内容要求用户逐项确认，以及退出 provider / 撤权 / 删除记忆 / sandbox close 后怎样关闭或重建旧 sessions。首选仅在新的 runtime generation 中 rehydrate 经 owner 重验的 MemoryRef。
6. 为 CLI、GUI、Runtime attach、context/memory transfer、跨 Runtime interaction 分别建立 acceptance tests：Task Card → 当前授权 Worktree → paired Host/Runtime binding → bounded packet → provider/runtime evidence → cancel/revoke/drain/recovery → independent validator → owner receipts。目标 DB/RLS、真机 OAuth/GUI/WSB versions、pairing、不同 OS 和生产授权仍须分别实测。

## Sources

- [T3 Code User Guide](https://t3.codes/docs)
- [T3 Code Working with threads](https://t3.codes/docs/thread-sidebar)
- [T3 Code ACP providers (official source repository)](https://github.com/pingdotgg/t3code/blob/main/docs/user/providers-acp.md)
- [T3 Code Subagents and delegation](https://t3.codes/docs/subagents)
- [T3 Code Context in portable handoffs](https://t3.codes/docs/portable-handoffs)
- [T3 Code Terminal](https://t3.codes/docs/terminal)
- [T3 Code built-in Browser](https://t3.codes/docs/browser)
- [T3 Code outside agents](https://t3.codes/docs/outside-agents)
- [T3 Code CLI reference](https://t3.codes/docs/cli)
- [Stably Orca CLI overview](https://orca.dev/docs/cli/overview)
- [Stably Orca supported agents](https://orca.dev/docs/agents/supported)
- [Stably Orca agent hooks and memory](https://orca.dev/docs/agents/hooks-memory)
- [Stably Orca orchestration](https://orca.dev/docs/cli/orchestration)
- [Stably Orca per-worktree browser](https://orca.dev/docs/browser/overview)
- [Other product: Orca Agent Engine](https://docs.runorca.ai/)
- [Other product: VirtusLab Orca](https://orca.virtuslab.com/stable/)
- [Microsoft Learn: Windows Sandbox overview](https://learn.microsoft.com/en-us/windows/security/threat-protection/windows-sandbox/windows-sandbox-overview)
- [Microsoft Learn: Windows Sandbox configuration files](https://learn.microsoft.com/en-us/windows/security/application-security/application-isolation/windows-sandbox/windows-sandbox-configure-using-wsb-file)
- [Microsoft Learn: Windows Sandbox command line](https://learn.microsoft.com/en-us/windows/security/application-security/application-isolation/windows-sandbox/windows-sandbox-cli)
- [Microsoft Learn: Windows Sandbox FAQ](https://learn.microsoft.com/en-us/windows/security/application-security/application-isolation/windows-sandbox/windows-sandbox-faq)
