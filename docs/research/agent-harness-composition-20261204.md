# Task Card 外部 Agent Harness 组合研究

**日期：** 2026-12-04
**状态：** 一手资料调研；不是产品批准、集成证明或实现验收
**用户要求：** Task Card 可打开其他 Agent 的 CLI 和 GUI，并由 Star 组织它们之间受控的记忆/上下文；Star 组合现有 harness，不取代它们。

## 0. 研究范围与名称

“T3 Code” 对应 [T3 Code 官方文档](https://t3.codes/docs) 及其 [官方代码仓库](https://github.com/pingdotgg/t3code)。本报告把 “Orca” 限定为 Stably 的 [Orca 桌面 Agent Development Environment](https://orca.dev/docs/cli/overview)：它的一手文档描述 `orca` CLI、agent terminal、worktree 和内置浏览器，与本任务描述的桌面组合工作流相符。名称确有歧义；例如 [Orca Agent Engine](https://docs.runorca.ai/) 和 [VirtusLab Orca](https://orca.virtuslab.com/stable/) 是不同产品，本报告不把它们的能力混入 Stably Orca。

## 1. 结论

- **T3 Code 是控制层，使用已有 Agent harness。** 官方文档称其为 coding-agent control plane；它把机器上已安装的 Claude Code、Codex、Grok Build、Antigravity、OpenCode、Kiro、Pi、Muse Code、fx 或 ACP Agent 放进桌面、Web 和移动界面。每个任务使用 thread，可绑定主 checkout 或新的隔离 Git worktree；它自身也提供 Terminal、Browser、子代理与权限模式。[T3 Code 用户指南](https://t3.codes/docs)
- **Stably Orca 是桌面开发环境，直接管理 CLI Agent 与工作区。** 官方 `orca` CLI 可管理 worktree、驱动 agent terminal、控制内置浏览器并读取/展示文件差异；每个 Orca worktree 有自己的 Chromium 浏览器面板。[Orca CLI 概览](https://orca.dev/docs/cli/overview)、[Orca per-worktree browser](https://orca.dev/docs/browser/overview)
- **二者都展示了“复用现有 Agent + 由上层 GUI/CLI 编排”的可行模式。** T3 Code 文档明确说它不是一个新的 harness，而是驱动已有 harness。[T3 Code 用户指南](https://t3.codes/docs) Orca 文档也把可在 terminal 中启动的 Agent 作为 provider 来管理。[Orca supported agents](https://orca.dev/docs/agents/supported)
- **它们公开的跨 Agent context 能力不是 Star 的统一记忆系统。** T3 Code 在 provider 切换时转交预算内的对话历史，但不复制 reasoning trace、原始 tool-call state 或附件。[T3 Code portable handoffs](https://t3.codes/docs/portable-handoffs) Orca 尊重 Claude Code/Codex 的 repo 配置及 `CLAUDE.md` / `AGENTS.md` 等 Agent 所有的记忆文件；所查页面没有定义跨 provider 的持久化记忆同步协议。[Orca hooks & memory](https://orca.dev/docs/agents/hooks-memory)
- **公开文档没有给出通用的“嵌入任意 Agent 原生 GUI”协议。** 两者展示的是自己的控制界面、terminal、browser 和 worktree 面板。Star 的 GUI tab 应使用 provider 明确支持的 URL、deep link、SDK/API 或 MCP；无法安全嵌入的 provider 应以关联的独立窗口打开，并继续保留 Task Card 会话关联。这是基于所查文档的范围性结论，不代表所有产品都没有其他未记录接口。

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

保留现有 Task Card 详情、评论、历史。增加明确的 **Agent CLI**、**Agent GUI** 和 **Memory** surfaces：

1. **Agent CLI**：选择已配置的 provider/session；显示 CLI/TUI、连接状态、权限模式、固定的 Task Card / Branch / Worktree、execution profile 与取消状态。命令通过 Star 批准的 Runtime / adapter 执行，输出和回执写入有限、可审计的 task session。没有可验证 provider 时维持禁用状态。
2. **Agent GUI**：显示 provider 发布的 GUI 能力（`embedded_tab`、`deep_link` 或 `external_window`）和来源域名；只有明确支持的 URL/API 才嵌入 allowlist 内页面。不得用任意 iframe、页面脚本注入或借用 provider cookie/token 绕过限制。若 GUI 只能外开，Star 仍保存 provider session ID、任务绑定和最近回执。
3. **Memory**：展示将提供给当前 provider 的明确记忆 scope、版本/摘要、来源与 authorization receipt。Task Card scope 是默认最小范围；可选 Worktree、Lane、Project 或 user-global 必须另行通过对应 owner 的当前 ACL 检查。将 Agent 的“记忆写入”表现为待确认 candidate；由 actor 审阅后进入 Memory Owner 的版本化写入/冲突流程。

### 3.2 Context exchange

- 将 Star Memory Owner 作为多 provider 共享的**受控交换层**，而不是把各家 transcript 直接合并。每个 provider session 收到一个有界、可撤销的 context packet：Task Card identity、授权的 scope、所选 memory revision IDs、内容 digest、来源 owner/revision、profile digest、创建/失效时间及关联 request ID。
- Star 在每次读取、导入、导出或 provider resume 前复验 actor 与 Task Card / Worktree / memory capability。home-tenant anchor 仅是 RLS 分区锚点，不作为读取/写入授权。源权限撤销、scope 变化或 memory revision 失效时拒绝旧 context 并生成新 generation；不靠共享 JWT 或 provider thread id 推导授权。
- 会话 transcript、tool 输出、截图、浏览器 cookie、provider 私有记忆不自动跨 Agent。actor 可选择将特定的决策/偏好/证据摘要提交为 Memory candidate；持久化记录需保留来源和可审计回执。跨 provider handoff 只传所选且符合接收 provider 数据政策的摘要。
- UI 在启动前明确列出将发送给 provider 的 task metadata、文件/Worktree 引用和 Memory revisions。provider 自带登录凭据留在 provider 所有的 credential store；Star 不读取或复制。

### 3.3 Provider adapter & safety gates

- 使用版本化、内容寻址的 adapter/profile 合约，包括 provider/harness identity、版本与实现 digest、协议/可执行文件身份、capabilities、auth mode、workspace/Worktree attachment、GUI launch mode、context size limits、network/data egress policy、cancel/resume semantics 与 evidence format。
- 对 T3 Code 的候选路径：其官方 `t3` CLI 或 MCP surface 可启动/管理 provider threads；adapter 必须固定 Star Worktree，并确认外部 thread 没有创建未映射 checkout。对 Orca 的候选路径：通过官方 `orca` CLI 连接已运行的 Orca runtime，限定到当前 Worktree 和允许的 terminal/browser commands。两条路径都须完成机器级测试、真实授权、撤销与失败恢复后才能标为可用。
- **关键安全门：** Orca 文档显示其默认 CLI 参数可能跳过 Agent 自身的 permission prompts。Star 不应照单采用；必须拒绝该 launch profile 或在 Star-controlled sandbox 内提供更严格、已验证的等价限制。T3 的 Auto/Full access 也不能取代 Star 的 capability authorization。
- 不能从 HTML/iframe 的成功加载推导 GUI 内的操作安全；GUI 操作应通过显式的 provider API、MCP 或受约束的 computer-use bridge，按 Task Card session identity 重新授权并留证。
- 每个 provider adapter 都要验证输入/输出限额、终端与浏览器资源预算、背压、取消、drain、恢复、审计和不重放不确定写操作。单纯显示 provider GUI、命令窗、mock session 或静态任务上下文不构成 Agent 执行闭环。

## 4. Star 现状证据与限制

Parent CodeGraph 提供的当前证据显示：`frontend/src/components/board/WorkItemDetailDrawer.tsx` 目前有 `details`、`cli`、`comments`、`history` tab；`TaskCardCommand.tsx` 仍是输入/交接控件，并显示 agent 执行未接通的诚实状态。drawer 使用 terminal REST 且在后端不可用时存在 preview fallback。Rust Agent execution 已有 provider reference、versioned execution profile、签名 task execution grant、Task/Worktree context 与 verifier；Memory contracts 已定义 TaskCard scope 与精确 Run snapshot。

因此，现有 `cli` 标签不能作为外部 Agent 已运行的证明，也不能把 T3 Code/Orca 文档中的功能视为 Star 已集成。Codebase-memory MCP 在此任务中返回 `Transport closed`，索引 coverage 为 **UNKNOWN**；CodeGraph 结果来自 root checkout，并非本研究 lane 当前完整源码验证。

## 5. 待决项与验收建议

1. 在实现 provider UI 前确认首批接入对象：本报告按用户举例推荐评估 **T3 Code** 与 **Stably Orca** 两个控制面，但不代表集成已获 SDK/许可/运行环境验证。
2. 确认 Star Task Card 下 Agent GUI 的目标形态：打开 provider 的桌面应用、嵌入受支持的 Web UI，或打开 side-by-side companion window。provider-specific auth 与 session 生命周期需分别验证。
3. 定义哪些 Memory scopes 可跨 provider，哪些内容要求用户逐项确认，以及退出 provider / 撤权 / 删除记忆后怎样关闭或重建旧 sessions。
4. 为 CLI、GUI 和 memory exchange 分别建立 acceptance tests：Task Card → 当前授权 Worktree → provider session → bounded context packet → tool/output evidence → cancel/revoke → owner receipts。目标 DB/RLS、真机 OAuth/GUI、Provider 真实版本与生产授权仍须分别实测。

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
