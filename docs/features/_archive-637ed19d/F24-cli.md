# F24 star 命令行与 Star Cursor

> 状态摘要: `star` 二进制（`crates/star-cli`）共 28 个叶子命令，其中 `task current`、`agent capabilities`、`worktree start-from-picker` 读取真实数据，`submit` 执行真实 git 与 cargo 操作，其余多为固定 mock 输出；P1-H 五个暴露命令、`agent describe/instructions/permissions`、`ide` 元命令与 6 字段错误模型未实现。Star Cursor 的聊天、补全、Composer、Agent 接口已在 `crates/api` 实现，但没有被任何可服务的路由装配，前端组件也没有路由消费者。

> 代码基线: 637ed19d; 核对方法: git reads at the pin (paths and grep); 核对日期 2026-11-19.

## 1. 目标与边界

### 1.1 目标

- **star 命令行**: 为 AI agent 与开发者提供 `star <领域> <动作>` 统一入口，覆盖项目、Issue、任务、上下文、代码、workspace、worktree、MR、测试、流水线、Skill 与 Universal Submit。目标输出为 `--json` 稳定结构，schema 标记为 `agent-api/v1`。
- **错误与能力发现**: 失败时输出 6 字段错误对象（`error`、`recoverable`、`suggested_actions`、`message`、`trace_id`、`details`）；`star agent capabilities` 返回能力清单。
- **Star Cursor**: 在 Star 平台内提供 AI 对话、行内补全、Cmd-K 行内编辑、Composer 多文件编辑与受限 Agent 循环。后端为 `crates/api` 的 HTTP 与 SSE 接口；前端通过 `NEXT_PUBLIC_BFF_URL` 访问，默认 `http://localhost:8080`（`frontend/src/components/chat/useChatStream.ts:5`）。
- **CLI Agent 注册（domain-cli）**: 管理 CLI 与 API 类 Agent 的类型、Profile 与 API Key，API Key 加密存储。该概念与 star 命令行不同，见 §4.1。

### 1.2 范围内 / 范围外

| 范围内 | 范围外 |
|---|---|
| `crates/star-cli`: clap 命令面、JSON 输出、错误与退出码、Skill Registry、Universal Submit、worktree start-from-picker | MCP 与 REST 协议层（`star-mcp`、`star-api-rest`） |
| `crates/api` 的 chat、completion、composer、agent 路由；`bff/src/routes/chat.rs` 的聊天 stub | GitHub、GitLab 等托管平台的真实 MR、review、pipeline 调用 |
| `crates/agent-bridge/src/sandbox.rs` 的拒绝列表与执行 | 持久化数据库（star 命令行为内存与文件；Star Cursor 为内存） |
| `crates/domain-cli`: Agent 类型、Profile、API Key 加密 | 真实 CI runner |
| Star Cursor 前端组件与 hooks（`frontend/src/components/{chat,composer,agent,editor}`） | `star cursor` 命令（不存在）；Star Cursor 与 star 二进制无依赖 |
| | 详细设计与性能指标 |

## 2. 用户与场景

| 角色 | 目标 | 主要场景 |
|---|---|---|
| AI agent | 通过 `--json` 获取任务与 Issue，提交变更 | US-1 `star task current` 读取当前任务，`star issue claim` 认领；US-2 `star worktree create` 后执行 `star submit` |
| 开发者（终端） | 查看 workspace 与 worktree，选择 worktree 起点 | US-3 `star worktree start-from-picker <repo>` 列出或解析候选 |
| 编辑器用户 | 使用补全、Cmd-K、Composer、Agent | US-4 行内补全；US-5 Composer 多文件改动后应用；US-6 Agent 运行 |
| 平台管理员 | 管理 CLI Agent Profile 与 API Key | US-7 注册 Profile，API Key 以密文保存或只记录环境变量名 |
| Skill 维护者 | 注册、查看、删除 Skill | US-8 `star skill add/list/show/remove` |

## 3. 需求

优先级: P0 为 MVP 核心，P1 为扩展，P2 为后续阶段。状态标记含义: ✅ 已实现，🟡 部分实现，⬜ 未实现，🗑 已退役，❓ 未核实。

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-24-01 | `star project list` 返回项目列表 | P0 | 🟡 | `crates/star-cli/src/commands/project.rs:30-54` 固定 3 项 mock；`project.rs:56-79` |
| FR-24-02 | `star issue list` 返回 Issue 列表 | P0 | 🟡 | `commands/issue.rs:44-91` 固定 4 项；`issue.rs:93-112` |
| FR-24-03 | `star issue show <id>`，未知 ID 返回占位 Issue | P0 | 🟡 | `commands/issue.rs:115-141` |
| FR-24-04 | `star issue claim <id>` 认领 Issue | P0 | 🟡 | `commands/issue.rs:143-160` 恒返回 `claimed: true`、`claimed_by: "agent-mock"` |
| FR-24-05 | `star task current` 读取 `STAR-CURRENT-TASK.json`，缺失或解析失败时回退默认任务 | P0 | ✅ | `commands/task.rs:111-127`、`134-165`、`168-191` |
| FR-24-06 | `star context get <id>` 返回上下文 | P0 | 🟡 | `commands/context.rs:43-73`（仅 `ctx-current`/`current` 返回样例）、`78-88` |
| FR-24-07 | `star code search <q>` 搜索代码 | P0 | 🟡 | `commands/code.rs:45-67` 固定 1 条匹配 |
| FR-24-08 | `star code symbol <name>` 定位符号 | P0 | 🟡 | `commands/code.rs:69-86`，`kind` 恒为 `function` |
| FR-24-09 | `star workspace list` 列出 workspace | P0 | 🟡 | `commands/workspace.rs:30-63` 固定 2 项；`workspace.rs:24-28` 无 `cursor` 字段 |
| FR-24-10 | `star workspace current` 返回当前 workspace | P0 | ⬜ | `commands/workspace.rs:9-12` 仅 `List` 变体 |
| FR-24-11 | `star worktree create <id>` 创建 worktree | P0 | 🟡 | `commands/worktree.rs:44`、`178-198` 只返回 mock JSON，不创建 checkout；无 `--branch` 参数 |
| FR-24-12 | `star worktree enter <id>` 向 stdout 输出路径供 shell 使用 | P0 | 🟡 | `commands/worktree.rs:200-205` 输出占位路径 `/repos/owner/repo/wt-<id>` |
| FR-24-13 | `star worktree status` 返回 worktree 状态 | P0 | 🟡 | `commands/worktree.rs:207-231` 固定 mock |
| FR-24-14 | `star mr create` 创建 MR，必填 `--title --base --head` | P0 | 🟡 | `commands/mr.rs:16-23`、`66-90`，返回 `MR-mock-<ts>` |
| FR-24-15 | `star mr show <id>` 返回 MR | P0 | 🟡 | `commands/mr.rs:24-26`、`91-103`、`52-63` |
| FR-24-16 | `star test affected` 运行受影响测试 | P0 | 🟡 | `commands/test.rs:8-12`、`14-37` 固定 `passed: 5`、`failed: 0` |
| FR-24-17 | `star submit` 按序执行 12 步并输出结果 | P0 | 🟡 | `commands/submit.rs:96-327`；步骤与副作用见 §4.4；无回滚，`--dry-run` 未生效 |
| FR-24-18 | `star context current` 返回当前上下文 | P1 | 🟡 | `commands/context.rs:91-102`，复用 `lookup_context` |
| FR-24-19 | `star code references <name>` 查找引用 | P1 | 🟡 | `commands/code.rs:87-107`，固定 1 条 |
| FR-24-20 | `star mr review <id>` 提交 review | P1 | 🟡 | `commands/mr.rs:104-121` 恒返回 `PENDING`、`approved: false`；`mr.rs:27-29` 无审核动作参数 |
| FR-24-21 | `star test run` 运行全部测试 | P1 | 🟡 | `commands/test.rs:17-18` 固定 `passed: 42` |
| FR-24-22 | `star pipeline run [--branch]` 启动流水线 | P1 | 🟡 | `commands/pipeline.rs:10-13`、`22-34`，返回 `QUEUED` mock |
| FR-24-23 | `star pipeline status [--id]` 查询流水线 | P1 | 🟡 | `commands/pipeline.rs:14-17`、`35-45`，恒返回 `SUCCESS` |
| FR-24-24 | `star diff` 输出 DiffResult（Submit 第 4 步暴露） | P1 | ⬜ | `main.rs:43-71` 无 Diff 变体；submit 内仅 `git diff --stat`（`submit.rs:442-458`） |
| FR-24-25 | `star policy check` 输出策略结果（Submit 第 6 步暴露） | P1 | ⬜ | `main.rs:43-71` 无变体；submit 第 6 步写死 `ALLOW`（`submit.rs:196-202`） |
| FR-24-26 | `star commit -m` 提交并注入策略、审计、worktree 上下文 | P1 | ⬜ | 无顶层变体；仅 submit 第 7 步执行 `git commit -am`（`submit.rs:481-512`），无审计或策略上下文 |
| FR-24-27 | `star push` 推送并注入审计上下文 | P1 | ⬜ | 无顶层变体；submit 第 8 步仅 `git push --dry-run`（`submit.rs:514-535`） |
| FR-24-28 | `star mr link <id> --issue <id>` 关联 Issue | P1 | ⬜ | `commands/mr.rs:9-30` 无 Link 变体；submit 第 10 步仅写 `.star/issue-link.json`（`submit.rs:542-553`） |
| FR-24-29 | `star skill add <URL> --name <n>` 注册 Skill | P1 | 🟡 | `skill_registry.rs:245-265`、`290-313`；来源仅允许 http、https、git（`41-56`）；存储为进程内存（`122-130`，`main.rs:76`） |
| FR-24-30 | `star skill list [--agent]` 列出 Skill | P1 | 🟡 | `skill_registry.rs:266-271`、`314-330` |
| FR-24-31 | `star skill show <name>` 显示 Skill | P1 | 🟡 | `skill_registry.rs:272-276`、`331-342` |
| FR-24-32 | `star skill remove <name>` 删除 Skill | P1 | 🟡 | `skill_registry.rs:277-281`、`343-355` |
| FR-24-33 | `star agent capabilities` 返回 workspace 信息与能力清单 | P1 | 🟡 | `commands/agent.rs:16-21`、`131-138`、`147-168`（读取 `.git/HEAD`）；能力数组仅 5 项（`agent.rs:285-291`） |
| FR-24-34 | `star agent describe/instructions/permissions` | P2 | ⬜ | `commands/agent.rs:16-21` 仅 `Capabilities` 变体 |
| FR-24-35 | `star ide capabilities/describe/instructions/permissions` | P2 | ⬜ | `commands/mod.rs:7-18` 无 ide 模块；git 历史中无 `commands/ide.rs` |
| FR-24-36 | `star worktree start-from-picker <repo>` 列出或解析 worktree 起点（`--resolve`、`--json`） | P1 | ✅ | `commands/worktree.rs:50`、`53-65`、`239-296`；git 访问经 `CliGitProvider`（`worktree.rs:92-96`） |
| FR-24-37 | 错误输出为 `agent-api/v1#Error` 6 字段 | P0 | ⬜ | `error.rs:13-34` 仅 4 个变体；`main.rs:79-82` 输出 `error: <msg>` 文本；star-cli 源码中无 `trace_id`、`recoverable`、`suggested_actions` |
| FR-24-38 | 退出码 0 成功、1 用户错误、2 内部错误 | P0 | 🟡 | `error.rs:36-48` 按变体映射；`submit.rs:379-382` 失败时直接 `exit(1)` |
| FR-24-39 | 输出顶层携带 `schema_version: "agent-api/v1"` | P0 | 🟡 | `output.rs:18`、`24-27`；mock envelope 示例 `project.rs:69-74`；`worktree enter` 不带 envelope（`worktree.rs:203`） |
| FR-24-40 | 全局 `--json` 标志 | P0 | 🟡 | `main.rs:28-37` 声明为 global，注释称子命令不分支 |
| FR-24-41 | `--help`、`--version` | P0 | ✅ | `main.rs:29`；`crates/star-cli/tests/binary_integration.rs:32-67` |
| FR-24-42 | `--schema-version <v>`，v2 返回 `SCHEMA_VERSION_UNSUPPORTED` | P1 | ⬜ | `main.rs:28-41` 无该参数；`error.rs:13-34` 无对应变体 |
| FR-24-43 | `--quiet`、`--fields`、`--limit`、`--cursor`、`--no-header` | P2 | ⬜ | `main.rs:28-41`、`output.rs` 无对应实现 |
| FR-24-44 | CLI Agent 类型: 6 个内置 + Custom，schema 不随意变更 | P1 | ✅ | `crates/domain-cli/src/lib.rs:26-57`（`CliKind`） |
| FR-24-45 | API Key 加密存储（AES-256-GCM），不以明文落库 | P1 | ✅ | `crates/domain-cli/src/lib.rs:80-84`、`99-112`、`122-132`；`add_encrypted_key` 调用 `encrypt`（`lib.rs:562-575`，调用于 `568`）；`resolve_key` 调用 `decrypt`（`lib.rs:604-620`，调用于 `618`）；加解密实现 `643-675` |
| FR-24-46 | EnvironmentVar 模式只记录环境变量名，不存值 | P1 | ✅ | `crates/domain-cli/src/lib.rs:140-150` |
| FR-24-47 | CLI Agent 聚合与端口: `CliAgentCommandPort`、`CliAgentQueryPort`、`ApiKeyResolver` | P1 | 🟡 | 以 `CliProfile`（`lib.rs:193-215`）与 `CliAdapter` trait（`lib.rs:475`）代替；三个 Port 标识符在 `crates/domain-cli` 与 `crates/application` 中未出现 |
| FR-24-48 | `agent_id` 全局唯一，跨 tenant 隔离 | P1 | ❓ | `CliProfile` 字段（`lib.rs:193-215`）中未见 tenant 字段，未找到唯一性约束；需核对持久化层 |
| FR-24-49 | `POST /v1/chat/send` 非流式回复；空 `content` 返回 `VALIDATION_FAILED` | P0 | 🟡 | `crates/api/src/chat.rs:180`、`191-284`、`126`；已挂载的是 stub（`bff/src/routes/chat.rs:113`、`243`），bff 无可执行入口 |
| FR-24-50 | `GET /v1/chat/stream` SSE 流式回复，15 秒 keep-alive | P0 | 🟡 | `crates/api/src/chat.rs:182`、`547`、`678`；bff 无该路由（`bff/src/routes/chat.rs:113-114`） |
| FR-24-51 | `GET /v1/chat/messages` 未知会话返回 404 `RESOURCE_NOT_FOUND` | P0 | 🟡 | `crates/api/src/chat.rs:181`、`287-307`（`298-305`） |
| FR-24-52 | `POST /v1/completion/inline`，prefix 与 suffix 各 8 KiB 上限 | P1 | 🟡 | `crates/api/src/completion.rs:40-41`、`70-72`、`86-90`、`118-122`、`129` |
| FR-24-53 | `POST /v1/composer/edit` 返回逐文件 diff 与 `new_content` | P1 | 🟡 | `completion.rs:406-416`、`418-461`；diff 为占位文本（`completion.rs:451`） |
| FR-24-54 | `POST /v1/composer/apply` 将选中文件应用到工作区 | P1 | ⬜ | `completion.rs:463-472` 仅回显 `paths`，无写文件逻辑 |
| FR-24-55 | `POST /v1/agent/run` 返回 steps 与 final_answer，`max_steps` 限 1 到 50 | P2 | 🟡 | `crates/api/src/agent_run.rs:86-90`、`106-118`；循环 `crates/domain-agent/src/lib.rs:2216-2259`，`tool_call` 恒为 `None`（`lib.rs:2243`） |
| FR-24-56 | 沙箱拒绝列表 10 项，大小写不敏感子串匹配 | P1 | 🟡 | `crates/agent-bridge/src/sandbox.rs:96-115`（10 项见 `107`）；测试 `209-217`；仅由 `run()` 与测试调用，`run()` 无生产调用方 |
| FR-24-57 | 沙箱 `run()` 拒绝命中项、拒绝空命令、校验工作目录 | P1 | 🟡 | `sandbox.rs:117-142`，经 `cmd.exe /C` 或 `sh -c` 执行；5 个测试（`208-250`）；无生产调用方 |
| FR-24-58 | `useChatStream` 返回 `{text, streaming, error, reset}` | P1 | 🟡 | `frontend/src/components/chat/useChatStream.ts:8-9`；无消费者，无对应测试 |
| FR-24-59 | `ComposerPanel` 返回 `{edits, busy, error, submit, apply, reject, accepted, toggleAccept}` | P1 | 🟡 | `frontend/src/components/composer/ComposerPanel.tsx:24-92`（`:92` 返回普通对象）；无消费者，无测试 |
| FR-24-60 | `useAgentRunner` 返回 `{steps, final_answer, busy, error, run, reset}` | P2 | 🟡 | `frontend/src/components/agent/AgentRunner.tsx:19-26`、`35`；无消费者，无测试 |
| FR-24-61 | 每条 ChatMessage、Action、ToolCall 写入审计日志 | P1 | ⬜ | `crates/api/src/chat.rs:16`、`completion.rs:14` 仅为注释；源码中无审计调用 |
| FR-24-62 | 聊天会话与消息持久化（`chat_sessions`、`chat_messages`） | P1 | ⬜ | 会话存于内存 `HashMap`（`chat.rs:74`）；DDL 存在但 Rust 侧无引用（见 §5） |
| FR-24-63 | 无 API Key 时回落到 mock provider | P1 | 🟡 | `crates/domain-llm/src/provider/registry.rs:38`、`80-98`（未匹配模型前缀回落 `MockProvider`）；`chat.rs:240-241` 为注释；各 provider 无 key 时的行为 ❓ |
| FR-24-64 | WebSocket 与 TCP 路径共用 mTLS 基线 | P2 | ❓ | 源码中未找到对应配置；需核对部署清单 |
| FR-24-65 | Star Cursor 与 star 命令行所在 crate 无 `unsafe` 代码块 | P1 | ❓ | 对 `crates/star-cli/src`、`crates/api/src`、`crates/agent-bridge/src`、`bff/src` 的检索 0 命中；需 CI lint 实测确认 |

## 4. 设计

### 4.1 概念模型

- **命令（Command）**: clap 派生的 13 个顶层子命令及其子命令（`crates/star-cli/src/main.rs:43-71`）。叶子命令共 28 个，包含 worktree 的 `start-from-picker` 与 skill 的 4 个子命令。
- **输出信封（Envelope）**: mock 类命令输出 `{schema_version, mock, tool, <key>}`（如 `commands/project.rs:69-74`）。`agent capabilities` 与 `task current` 直接输出结构体，无信封（`agent.rs:135`、`task.rs:124`）。
- **当前任务（Current Task）**: 工作区根目录的 `STAR-CURRENT-TASK.json`，从 CWD 向上查找（`task.rs:108`、`134-145`）。
- **工作区与 worktree**: `.star/` 目录承载 submit 产物（`submit.rs:586-593`）。worktree 的 create、enter、status 为 mock；start-from-picker 通过 git 读取真实分支与提交。
- **Universal Submit**: 12 步流水线与 `SubmitResult`（`submit.rs:52-80`）。
- **Skill**: 进程内 Skill 实体与注册表（`skill_registry.rs:70-88`、`122-130`）。
- **Star Cursor**: ChatSession 与 ChatMessage（`crates/api/src/chat.rs:98-`）、Composer 编辑、AiStep 与 AiSessionState（`crates/domain-agent/src/lib.rs:2200-2214`）、沙箱拒绝列表（`crates/agent-bridge/src/sandbox.rs:96-115`）。
- **CLI Agent 注册（domain-cli）**: `CliKind`、`CliProfile`、`ApiKey`（`crates/domain-cli/src/lib.rs`）。该 crate 被 `crates/application` 依赖（`crates/application/Cargo.toml:40`），不被 star 二进制依赖（`crates/star-cli/Cargo.toml:19-33` 中无该依赖）。

### 4.2 数据模型

| 实体 | 字段（源码） | 位置 | 持久化 |
|---|---|---|---|
| CurrentTask | `schema_version`、`id`、`title`、`status`、`assigned_to`、`context_refs`、`acceptance_criteria`、`labels`、`updated_at`、`source` | `commands/task.rs:52-76` | 只读 `STAR-CURRENT-TASK.json`（`task.rs:79-105`，`deny_unknown_fields`） |
| SubmitResult | `schema_version`、`status`、`commit_sha?`、`mr_id?`、`pipeline_run_id?`、`validation_passed`、`policy_checked`、`steps[]`、`task_id`、`started_at`、`finished_at` | `commands/submit.rs:52-80` | 不持久化，输出到 stdout |
| StepResult | `step`、`name`、`status`、`note?` | `submit.rs:82-94` | 不持久化 |
| submit 写入文件 | `.star/issue-link.json`、`.star/agent-state.json`、`.star/ide-session-state.json` | `submit.rs:542-581` | 覆盖写入 |
| submit 读取文件 | `.star/workspace.json`（可选） | `submit.rs:402-412` | 只读 |
| Skill | `name`、`source_url`、`version`、`description?`、`agent_compat[]`、`installed_at`、`metadata` | `skill_registry.rs:71-88` | 进程内 `HashMap`（`122-130`），进程结束即失效（`main.rs:76`） |
| Capabilities | `schema_version`、`capabilities[]`、`workspace{path, branch?, head?, git_present}`、`commands{agent[], ide[]}`、`resources`、`permissions` | `commands/agent.rs:52-80` | 运行时从 `.git/HEAD` 读取 |
| mock 实体 | Project、Issue、ClaimResult、Context、CodeRef、DocRef、MRRef、CodeMatch、CodeSearchResult、SymbolResult、ReferencesResult、WorkspaceSummary、WorkspaceList、Worktree、WorktreeStatus、MR、ReviewResult | 对应命令文件（见 §5） | 无 |
| mock 内联 JSON | TestResult（`test.rs:26-31`）、PipelineRun/Status（`pipeline.rs:22-45`） | 同上 | 无 |
| ChatSession | `id`、`user_id`、`messages[]`、`created_at`、`updated_at` | `crates/api/src/chat.rs:210-218` | 内存 `HashMap`（`chat.rs:74`） |
| ChatSendRequest | `session_id`、`user_id`、`content`、`model?` | `chat.rs:114-124` | 无 |
| ChatMessagesResponse | `session_id`、`messages[]`、`count` | `chat.rs:166-171` | 无 |
| ComposerEditApiRequest | `files[]`（`path`、`content`）、`instruction`、`user_id`、`model?`、`session_id?` | `crates/api/src/completion.rs:359-374` | 无 |
| ComposerApplyApiRequest | `session_id`、`paths[]`、`user_id` | `completion.rs:390-396` | 无 |
| AgentRunApiRequest | `session_id`、`user_id`、`prompt`、`model?`、`max_steps`（默认值） | `crates/api/src/agent_run.rs:30-38` | 无 |
| AiStep / AiSessionState | `step_id`、`thought`、`tool_call?`、`observation?` / `session_id`、`steps[]`、`final_answer?`、`max_steps` | `crates/domain-agent/src/lib.rs:2200-2214` | 无 |
| ApiError | `code`、`message`、`source_module`、`source_kind`、`retriable`、`hint` | `crates/api/src/lib.rs:173-186` | 无 |
| ApiKey | 密文（EncryptedRust）或环境变量名（EnvironmentVar），`mode` | `crates/domain-cli/src/lib.rs:80-84`、`99-112` | 由调用方持久化 |
| CliProfile | `id`、`name`、`kind`、`command`、`args`、`env`、`worktree_binding`、`api_key_id?`、`enabled`、`created_at`、`updated_at` | `lib.rs:193-215` | 无 tenant 字段 |

DDL: `db/migrations/2026-10-05-cursor-chat-sessions.sql` 定义了 chat_sessions 与 chat_messages 表。Rust 侧无引用（`crates/domain-llm/src/metering.rs:96` 仅为注释），因此该 DDL 当前未接入。

### 4.3 接口

**(a) star 命令面**

| 顶层 | 子命令与参数 | 实现文件 | 状态 |
|---|---|---|---|
| `agent` | `capabilities` | `commands/agent.rs:16-21` | 🟡 |
| `task` | `current [--json]` | `commands/task.rs:17-30` | ✅ |
| `submit` | `[--dry-run] [--json] [--no-commit]`（无子命令） | `commands/submit.rs:38-50` | 🟡 |
| `project` | `list` | `commands/project.rs:9-12` | 🟡 |
| `issue` | `list`、`show <id>`、`claim <id>` | `commands/issue.rs:9-14` | 🟡 |
| `context` | `get <id>`、`current` | `commands/context.rs:9-13` | 🟡 |
| `code` | `search <query>`、`symbol <name>`、`references <name>` | `commands/code.rs:9-14` | 🟡 |
| `workspace` | `list` | `commands/workspace.rs:9-12` | 🟡 |
| `worktree` | `create <id>`、`enter <id>`、`status`、`start-from-picker <repo> [--resolve KIND:VALUE] [--json]` | `commands/worktree.rs:40-65` | 🟡 |
| `mr` | `create --title --base --head`、`show <id>`、`review <id>` | `commands/mr.rs:9-30` | 🟡 |
| `test` | `affected`、`run` | `commands/test.rs:8-12` | 🟡 |
| `pipeline` | `run [--branch]`、`status [--id]` | `commands/pipeline.rs:8-18` | 🟡 |
| `skill` | `add <URL> --name`、`list [--agent]`、`show <name>`、`remove <name>` | `skill_registry.rs:237-282` | 🟡 |

**(b) HTTP 与 SSE 接口（crates/api 与 bff）**

| 方法与路径 | 处理函数 | 位置 | 装配状态 |
|---|---|---|---|
| `POST /v1/chat/send` | `chat_send` | `crates/api/src/chat.rs:180` | 仅在 `chat_routes` 中定义，非测试代码无调用方 |
| `GET /v1/chat/stream` | `chat_stream` | `chat.rs:182`、`547` | 同上 |
| `GET /v1/chat/messages` | `chat_messages` | `chat.rs:181`、`287` | 同上 |
| `POST /v1/completion/inline` | `completion_inline` | `completion.rs:120`、`129` | 仅在 `completion_routes` 中定义 |
| `POST /v1/composer/edit` | `composer_edit_handler` | `completion.rs:409-411`、`418` | 仅在 `extend_with_composer` 中定义 |
| `POST /v1/composer/apply` | `composer_apply_handler` | `completion.rs:412-415`、`463` | 同上 |
| `POST /v1/agent/run` | `agent_run` | `crates/api/src/agent_run.rs:88`、`92` | 仅在 `agent_routes` 中定义 |
| `POST /v1/chat/send`、`GET /v1/chat/messages` | `send_chat_message` 等（stub） | `bff/src/routes/chat.rs:113-114`、`297-299` | 经 `bff/src/lib.rs:58` 合并；bff 无 `main.rs` 与 `[[bin]]`，不可执行 |

以上 `chat_routes`、`completion_routes`、`extend_with_composer`、`agent_routes`（`agent_run.rs:86`）在非测试代码中没有调用方。测试调用位于 `chat.rs:456`、`492`，`completion.rs:324`、`480`，`agent_run.rs:189`。`crates/api/src/agent/controller.rs:67` 的同名函数属于另一模块。

**前端调用映射**

| 调用方 | 请求 | 位置 |
|---|---|---|
| `useChatStream` | `GET ${BFF}/v1/chat/stream?session_id&user_id&content[&model]` | `useChatStream.ts:19-21` |
| `ChatPanel` | `POST ${BFF}/v1/chat/send` | `frontend/src/components/chat/ChatPanel.tsx:265` |
| `ComposerPanel` | `POST /v1/composer/edit`、`POST /v1/composer/apply` | `ComposerPanel.tsx:36`、`63` |
| `AgentRunner` | `POST /v1/agent/run` | `frontend/src/components/agent/AgentRunner.tsx:55` |
| `inlineCompletion` | `POST /v1/completion/inline` | `frontend/src/components/editor/inlineCompletion.ts:55` |

**(c) Rust 端口**

domain-cli 仅定义 `CliAdapter` trait（`crates/domain-cli/src/lib.rs:475`）。规格中的 `CliAgentCommandPort`、`CliAgentQueryPort`、`ApiKeyResolver` 未实现（见 FR-24-47）。

### 4.4 状态机与关键流程

**Universal Submit（`star submit`）**

| 步骤 | 实现行为 | 副作用 | 失败时 | 证据 |
|---|---|---|---|---|
| 1 检查 Task | 读取 `STAR-CURRENT-TASK.json`，取 `id` | 无 | FAILED，立即结束（`submit.rs:112-120`） | `submit.rs:388-399` |
| 2 检查 Workspace | 读取 `.star/workspace.json`，缺失仅告警 | 无 | 读取错误 FAILED，立即结束（`131-139`） | `submit.rs:402-412` |
| 3 检查 Worktree | 读取 `HEAD`（支持 `gitdir:` 文件形态） | 无 | FAILED，继续（`150-156`） | `submit.rs:415-439` |
| 4 检查 Diff | `git diff --stat` | 无 | FAILED，继续（`166-171`） | `submit.rs:442-458` |
| 5 Required Validation | `cargo check -p star-cli --quiet` | 编译产物 | FAILED，继续（`185-194`） | `submit.rs:461-479` |
| 6 Policy | 写死 `ALLOW` | 无 | 不失败 | `submit.rs:196-202` |
| 7 Commit | 未指定 `--no-commit` 且 diff 非空时执行 `git commit -am "submit: <task_id>"` | 真实提交 | FAILED，继续（`233-241`） | `submit.rs:204-243`、`481-512`，`493-495` |
| 8 Push | `git push --dry-run` | 无 | 仅 stderr 告警 | `submit.rs:245-259`、`514-535` |
| 9 Create MR | 生成字符串 `MR-<task>-mock` | 无 | 不失败 | `submit.rs:261-268`、`537-540` |
| 10 Link Issue | 写 `.star/issue-link.json` | 文件写入 | FAILED，继续 | `submit.rs:270-284`、`542-553` |
| 11 Agent 状态 | 写 `.star/agent-state.json` | 文件写入 | FAILED，继续 | `submit.rs:286-300`、`555-567` |
| 12 IDE 状态 | 写 `.star/ide-session-state.json` | 文件写入 | FAILED，继续 | `submit.rs:302-316`、`569-581` |
| 汇总 | 逐步打印 `[STEP n/12]`；`--json` 时再输出 JSON；任一步 FAILED 则 `exit(1)` | stdout 同时含文本行与 JSON | — | `submit.rs:318-327`、`329-384`，`340-343`、`365-367`、`379-382` |

补充: `--dry-run` 字段仅声明，未被读取（`submit.rs:41-43`）。源码中没有回滚逻辑。`finish_result` 固定写入占位 `mr_id` 与 `pipeline_run_id`（`submit.rs:355-356`）。

**task current**: 从 CWD 逐级向上查找 `STAR-CURRENT-TASK.json`（`task.rs:134-145`）。找到并解析成功时 `source` 为 `file`（`task.rs:148-165`）。找到但解析失败时向 stderr 输出告警并回退默认任务（`task.rs:117-120`）。未找到时回退 `default_mock`，ID 为 `STAR-1024`（`task.rs:168-191`）。

**Skill 生命周期**: `main.rs:76` 为每次进程调用创建新的 `SkillRegistry`。`add` 后同一进程内的 `list`、`show`、`remove` 可见，跨进程不可见。`add` 不下载 `source_url`（`skill_registry.rs:136-137` 注释）。

**Agent 循环（star-cursor）**: `run_agent_loop` 最多执行 `max_steps` 步（`domain-agent/src/lib.rs:2229`）。每步调用 `provider.chat_completion`（`lib.rs:2238`），`tool_call` 恒为 `None`（`lib.rs:2243`）。输出包含 `done` 或 `final answer` 关键字，或达到步数上限时结束（`lib.rs:2253-2257`）。

**聊天 SSE 帧**: 每个增量块发送 `{"delta": ..., "done": false}`（`chat.rs:640-641`）。终止帧发送 `{"delta": "", "done": true}`（`chat.rs:663-664`）。`KeepAlive` 间隔为 15 秒（`chat.rs:678`）。

### 4.5 权限与安全

- 认证: star 命令行为本地进程，所有命令操作本地文件、本地 git 或 mock 数据，源码中未调用鉴权接口。
- 进程执行: submit 与 worktree 经 `Command::new("git")`、`Command::new("cargo")` 以参数数组调用，未经 shell（`submit.rs:443-447`、`462-466`、`484-495`、`504-507`、`516-520`）。worktree 经 `git-adapter`（`worktree.rs:92-96`）。
- 提交范围: submit 第 7 步使用 `git commit -am`，会提交全部已跟踪文件的修改（`submit.rs:493-495`）。`--no-commit` 可跳过（`submit.rs:47-49`）。
- 写入范围: submit 写入 `.star/` 下三个 JSON 文件（`submit.rs:542-581`）。
- 密钥: EncryptedRust 模式使用 AES-256-GCM 加密（`crates/domain-cli/src/lib.rs:643-675`）。EnvironmentVar 模式只保存变量名（`lib.rs:140-150`）。
- 沙箱: 拒绝列表为大小写不敏感的子串匹配（`crates/agent-bridge/src/sandbox.rs:110-115`），不能覆盖等价写法。执行经 `cmd.exe /C` 或 `sh -c`（`sandbox.rs:131-142`），与 star 命令行“不经 shell”的做法不同。该模块在非测试代码中没有 `run()` 调用方。
- 流式传输: `useChatStream` 把 `content` 放入 GET 查询串（`useChatStream.ts:19-21`），用户输入会出现在 URL 中。
- 权限字段: `agent capabilities` 的 `permissions` 为写死的字符串（`commands/agent.rs:319-323`），不读取策略引擎。
- 不可变约束: 源码中未发现 `unsafe` 代码块（`crates/star-cli/src` 检索 0 命中）。

### 4.6 依赖关系

| 依赖方 | 被依赖 | 位置 | 说明 |
|---|---|---|---|
| star-cli | clap 4.5、serde、chrono、uuid、thiserror | `crates/star-cli/Cargo.toml:21-27` | 命令解析与序列化 |
| star-cli | tokio | `Cargo.toml:29` | `#[tokio::main(current_thread)]`（`main.rs:73`） |
| star-cli | worktree-shared-dir、git-adapter（path） | `Cargo.toml:31`、`33` | start-from-picker 的候选列表与解析（`worktree.rs:29-35`） |
| crates/api | domain-llm、domain-agent、agent-bridge（path） | `crates/api/Cargo.toml:47`、`51`、`52` | 聊天、补全、Agent 循环与工具类型 |
| crates/api | 无 star-cli 依赖 | 全部 `Cargo.toml` 中无 `crates/api` 依赖 | crates/api 不被任何 crate 依赖 |
| bff | 独立 workspace，不依赖 crates/api | `bff/Cargo.toml:21`（空 `[workspace]`） | 聊天 stub 与协作路由 |
| frontend | BFF（环境变量 `NEXT_PUBLIC_BFF_URL`） | `useChatStream.ts:5`、`ChatPanel.tsx:33` | 默认 `http://localhost:8080` |
| application | domain-cli | `crates/application/Cargo.toml:40` | 使用 `HermesError` 等错误转换（`application/src/lib.rs:821-827`） |
| star-cli 与 Star Cursor | 无依赖 | — | 两者无共享代码路径 |

### 4.7 页面设计

本功能无独立页面，入口见 F24 命令行与 Star Cursor 接口（4.3）；Star Cursor 前端组件未挂载到任何 app 路由（见 §6）。

## 5. 当前实现

| 模块 | 路径 | 状态 | 证据 |
|---|---|---|---|
| 命令入口与分发 | `crates/star-cli/src/main.rs` | 🟡 | `main.rs:28-101`（13 个顶层变体，`run` 分发 `main.rs:88-100`） |
| 错误模型 | `crates/star-cli/src/error.rs` | 🟡 | `error.rs:13-48`，4 个变体，无 6 字段 |
| JSON 输出 | `crates/star-cli/src/output.rs` | ✅ | `output.rs:18`、`24-27` |
| project、issue、context、code、workspace、mr、test、pipeline | `crates/star-cli/src/commands/*.rs` | 🟡 | `project.rs:56-79`、`issue.rs:93-162`、`context.rs:75-105`、`code.rs:45-109`、`workspace.rs:30-63`、`mr.rs:66-123`、`test.rs:14-37`、`pipeline.rs:21-57`；见 §3 FR-24-01 至 FR-24-23 |
| task current | `commands/task.rs` | ✅ | `task.rs:111-191` |
| agent capabilities | `commands/agent.rs` | 🟡 | `agent.rs:16-21`、`131-168`、`282-325` |
| worktree（create、enter、status 为 mock；start-from-picker 为真实） | `commands/worktree.rs` | 🟡 | `worktree.rs:40-51`、`178-231`、`239-296` |
| Universal Submit | `commands/submit.rs` | 🟡 | `submit.rs:96-384` |
| Skill Registry | `crates/star-cli/src/skill_registry.rs` | 🟡 | `skill_registry.rs:70-355` |
| 二进制集成测试 | `crates/star-cli/tests/binary_integration.rs` | ✅ | 4 个测试 `binary_integration.rs:32-98` |
| CLI Agent 类型与 API Key | `crates/domain-cli/src/lib.rs` | 🟡 | `lib.rs:26-57`、`80-150`、`643-675` |
| 沙箱策略 | `crates/agent-bridge/src/sandbox.rs` | 🟡 | `sandbox.rs:96-142`；无 `run()` 生产调用方 |
| 聊天路由 | `crates/api/src/chat.rs` | 🟡 | `chat.rs:178-307`、`547-678`；未装配 |
| 补全与 Composer 路由 | `crates/api/src/completion.rs` | 🟡 | `completion.rs:118-472`；未装配 |
| Agent 运行路由 | `crates/api/src/agent_run.rs` | 🟡 | `agent_run.rs:86-121`；未装配 |
| Agent 循环 | `crates/domain-agent/src/lib.rs` | 🟡 | `lib.rs:2216-2259` |
| LLM provider 路由 | `crates/domain-llm/src/provider/registry.rs` | 🟡 | `registry.rs:38`、`80-98` |
| BFF 聊天 stub | `bff/src/routes/chat.rs` | 🟡 | `chat.rs:113-114`、`243`、`297-299`；bff 无可执行入口（`bff/` 下无 `main.rs`，`bff/Cargo.toml` 无 `[[bin]]`） |
| 聊天持久化 DDL | `db/migrations/2026-10-05-cursor-chat-sessions.sql` | 🟡 | DDL 存在，Rust 侧无引用 |
| 前端 Star Cursor 组件 | `frontend/src/components/{chat,composer,agent,editor}/` | 🟡 | `useChatStream.ts`、`ComposerPanel.tsx`、`AgentRunner.tsx`、`CmdKAction.tsx`、`inlineCompletion.ts`；无应用路由引用 |
| 应用壳右侧聊天栏 | `frontend/src/components/AppShell.tsx:77`、`chat/RightChatRail.tsx:268` | 🟡 | 渲染 `SideChatPanel`，该组件不调用 `/v1/chat` 接口（`SideChatPanel.tsx` 中无 `fetch` 调用） |

本功能范围内未发现已删除的命令或模块: `git log --diff-filter=D -- crates/star-cli` 无结果，因此无 🗑 项。

## 6. 差距与后续

| 差距 | 影响 | 闭合它的下一步 |
|---|---|---|
| 6 字段错误模型未实现（`error.rs:13-34`，`main.rs:79-82`） | agent 无法稳定解析错误，无 `trace_id` | 在 `error.rs` 实现 `agent-api/v1#Error` 序列化，`main.rs:79-82` 改为输出该结构 |
| 全局输出标志缺失（`--schema-version`、`--quiet`、`--fields`、`--limit`、`--cursor`、`--no-header`） | 下游无法裁剪输出 | 在 `Cli` 增加全局参数，在 `output.rs` 实现过滤与版本检查 |
| P1-H 五个暴露命令缺失（`diff`、`policy check`、`commit`、`push`、`mr link`） | 无法分步调用 Submit 的各步 | 把 `submit.rs` 的步函数改为 `pub(crate)` 单元，新增对应变体并复用 |
| `submit --json` 的 stdout 同时含文本步骤行与 JSON（`submit.rs:340-343`、`365-367`） | JSON 消费者无法直接解析 | 文本步骤行改为 stderr，或仅在非 JSON 模式输出 |
| submit 的 `--dry-run` 未生效（`submit.rs:41-43`） | 调用方无法预演 | 为 dry-run 增加分支，跳过第 7、8 步的写入与提交 |
| submit 无回滚，第 7 步真实提交，第 9 至 12 步写文件（`submit.rs:493-495`、`542-581`） | 失败后残留副作用 | 定义副作用边界与回滚策略；或在 spec 中明确“非回滚”语义 |
| Skill 注册不跨进程持久化（`main.rs:76`） | `add` 之后另一次 `list` 为空 | 持久化到 `.star/` 或接入 domain-cli 存储 |
| `agent describe/instructions/permissions` 与 `ide` 元命令缺失（`commands/agent.rs:16-21`，`commands/mod.rs:7-18`） | Capability 发现不完整 | 为 `AgentCommand` 增加变体，新增 ide 模块 |
| 能力数组仅 5 项（`agent.rs:285-291`） | 与规格的 15 项不一致 | 补全数组，并标注 `repositories`、`deployments` 为间接覆盖 |
| 多数命令为 mock 固定数据 | 无法用于真实 Issue、MR、测试、流水线 | 按命令接入 backend |
| `workspace current` 缺失（`workspace.rs:9-12`） | MVP 命令缺一项 | 增加 `Current` 变体，返回 `WorkspaceSummary` |
| `worktree create` 不创建 worktree（`worktree.rs:178-198`） | agent 认为已创建而实际未创建 | 调用 `git-adapter` 创建 worktree，返回真实 path、branch、head |
| 恒真测试（`commands/test.rs:41-55`、`commands/pipeline.rs:61-66`） | 测试不覆盖命令输出 | 改为调用 `run()` 并断言 JSON 结构 |
| Star Cursor 路由未装配，bff 无可执行入口（`bff/src/lib.rs:58`，`bff/Cargo.toml:21`） | 前端对 `/v1/*` 的请求无可服务端点 | 确定服务入口（bff 或 `crates/api`），装配路由，并让 `NEXT_PUBLIC_BFF_URL` 指向该服务 |
| Composer apply 请求体不匹配（`ComposerPanel.tsx:66` 发送 `{edits}`，`completion.rs:390-396` 要求 `session_id`、`paths`、`user_id`） | 应用请求必然失败 | 前端改为发送 `{session_id, paths, user_id}`，或后端兼容 `edits` |
| Composer apply 不写文件（`completion.rs:463-472`） | 编辑无法落地 | 通过 `git apply` 或受控写入实现，并写审计事件 |
| Composer edit 返回占位 diff（`completion.rs:451`） | 多文件编辑不可用 | 接入 `DispatchProvider` 与 action-engine 的 `AiComposerEdit` |
| Agent 循环无工具调用（`domain-agent/src/lib.rs:2243`） | Agent 无法执行动作 | 接入 `agent-bridge::tool` 调度，经沙箱执行 |
| `ComposerPanel` 在组件函数中返回普通对象（`ComposerPanel.tsx:92`） | 作为组件渲染时 React 报错（按 React 规则推断，未运行验证） | 把 hook 与展示组件拆分，hook 导出状态对象 |
| Star Cursor 前端组件无路由消费者（`AppShell.tsx:77` 渲染的 `SideChatPanel` 不调用 `/v1/chat`） | 用户无法访问 Star Cursor | 确定挂载位置（编辑器页或右侧栏）并接线 |
| 审计日志未实现（`chat.rs:16`、`completion.rs:14` 仅注释） | 与 Star Cursor 的审计要求不符 | 在 send、completion、agent 调用处写审计事件 |
| 聊天会话未持久化（`chat.rs:74`，DDL 未接入） | 进程重启后会话丢失 | 实现 repo 层读写 `chat_sessions` 与 `chat_messages` |
| 流式接口把用户内容放入 GET 查询串（`useChatStream.ts:19-21`） | 提示词进入访问日志 | 改为 POST 请求体，或使用分块上传 |
| 沙箱以 shell 执行且无生产调用（`sandbox.rs:131-142`） | 与 star 命令行“不经 shell”的做法不一致 | 明确调用路径，改为参数数组执行 |
| domain-cli 的 `CliAgent` 聚合、三个 Port 与规格不一致；tenant 隔离未见（`lib.rs:193-215`） | 规格中的不变量无法验证 | 对齐端口命名，补 tenant 字段与唯一性约束；或修订规格 |
| Star Cursor 的 `ApiError` 与 `agent-api/v1#Error` 字段集不同（`crates/api/src/lib.rs:173-186`） | 两套错误结构并存 | 统一为 `agent-api/v1#Error` |

## 7. 验收与测试

### 7.1 现有测试

| 位置 | 数量 | 覆盖 | 备注 |
|---|---|---|---|
| `crates/star-cli/src/commands/worktree.rs:301-446` | 7 | `parse_candidate_id`、`render_candidates_table`、`picker_err`、路径校验 | 不覆盖 `run_start_from_picker` 的输出 |
| `crates/star-cli/src/skill_registry.rs`（内联） | 9 | 安装、列表、按 agent 过滤、删除、序列化 | 不覆盖 CLI 参数解析 |
| `crates/star-cli/src/commands/test.rs:39-55` | 2 | 断言本地常量 | 恒真，不调用 `run()` |
| `crates/star-cli/src/commands/pipeline.rs:60-66` | 1 | 断言格式化字符串前缀 | 恒真，不调用 `run()` |
| `crates/star-cli/tests/binary_integration.rs:32-98` | 4 | `--version`、`--help`、`skill --help`、未知子命令退出码 | 唯一的进程级测试 |
| `crates/agent-bridge/src/sandbox.rs:208-250` | 5 | 拒绝列表、拒绝命中、空命令、`echo`、工作目录不存在 | 与 AC-SBX-002 的 5 个测试一致 |
| `crates/api/src/chat.rs`（内联） | 8 | 请求校验、send、messages、stream 帧 | 使用 `MockProvider` 注入 |
| `crates/api/src/completion.rs`（内联） | 8 | prefix 与 suffix 上限、补全、composer | composer 测试覆盖占位逻辑 |
| `crates/api/src/agent_run.rs`（内联） | 5 | 参数校验与循环 | 不覆盖工具调用 |
| `bff/src/routes/chat.rs`（内联） | 4 | stub 聊天 | 不覆盖真实 provider |
| `crates/domain-cli/src/lib.rs`（内联） | 20 | Agent 类型、API Key 加解密、Profile | 加密路径有测试 |
| `frontend/src/components/chat/ChatPanel.test.tsx` | ❓ | ChatPanel | 组件未挂载 |
| `frontend/src/components/editor/CmdKAction.test.tsx` | ❓ | CmdKAction | 组件未挂载 |
| `frontend/src/components/editor/inlineCompletion.test.ts` | ❓ | 补全 fetcher 调用 `/v1/completion/inline`（`inlineCompletion.test.ts:90-121`） | — |

### 7.2 已验证与未验证

- 已验证（静态）: 命令面、输出结构、Submit 步骤、接口路由定义、前端调用映射、依赖关系均与源码行号对照。
- 未验证: 未运行 `cargo test`、`npm test`，也未启动任何服务。上表数量为源码中 `#[test]` 与 `#[tokio::test]` 的计数，通过结果为 ❓。
- 未覆盖的需求: FR-24-37 错误模型、FR-24-42 与 FR-24-43 的全局 flag、P1-H 五个命令、`agent describe/instructions/permissions`、`ide`、`workspace current`、Skill 跨进程持久化、Submit 的 dry-run 与回滚、SSE 端到端、Composer apply 写入、三个前端 hook 的测试。
- 测试质量: `commands/test.rs:41-55` 与 `commands/pipeline.rs:61-66` 断言的是测试体内的局部常量或恒真字符串，不构成对命令输出的验收。

## 8. 来源与裁决

| 源文档 | 吸收内容 | 与代码或其他源的差异 | 裁决 |
|---|---|---|---|
| `docs/requirements/SRS-STAR-CLI-001.md` | FR-1 至 FR-35、AC-001 至 AC-012、NFR-1 至 NFR-6、通用 flag 清单、错误 6 字段 | FR-35 与 AC-004 标为已实现，源码无 6 字段；AC-005 要求 0 新依赖，但 `Cargo.toml:19-33` 含 tokio 与两个 path crate；Skill 参数为 `--skill`，源码为 `--name`（`skill_registry.rs:254-255`）；能力数组 15 项，源码 5 项（`agent.rs:285-291`） | 需求保留为目标；状态以源码为准 |
| `docs/design/BD-STAR-CLI-001.md` | 总冊索引、缺口归类、守门清单 | TopCommand 行号写为 `main.rs:36-74`，源码实为 `main.rs:43-71`；未收录 `worktree start-from-picker`（`worktree.rs:50`）与 `Picker` 错误变体（`error.rs:32-33`） | 仅作索引；以源码为准 |
| `docs/design/BD-STAR-CLI-002.md` | CL-1、CL-3 的 13 个命令 schema 与 mock 数据 | mock 数据与源码基本一致；称 `commands/worktree.rs` 仅 3 个子命令，源码另有 `start-from-picker` | 采纳 mock 细节；补入 start-from-picker 为已实现 |
| `docs/design/BD-STAR-CLI-003.md` | CL-2 的 11 个扩展命令；P1-H 暴露命令采用 `SubmitAction` 枚举的方案 | 源码无 `SubmitAction` 枚举（`submit.rs:38-50` 无子命令） | 方案作为目标设计，标 ⬜ |
| `docs/design/BD-STAR-CLI-004.md` | 9 类 ToError、`ToAgentApiError` trait、Skill 错误与 schema、meta 子命令 | `StarError` 仅 4 个变体（`error.rs:13-34`）；`SkillRegistryError` 为 4 个变体（`skill_registry.rs:95-109`）而非文档所列 3 个；未见 `ToAgentApiError` | 设计作为目标；状态按源码 |
| `docs/design/BD-STAR-CLI-005.md` | 12 步状态机、`SubmitResult` 字段、DRY 复用接口 | 步骤名与字段与源码不同（`submit.rs:52-80`）；文档称第 7、8 步为 dry-run，源码第 7 步真实提交（`submit.rs:493-495`）；文档称 `--dry-run` 不暴露 flag，源码声明了该 flag 但未读取（`submit.rs:41-43`） | 步骤语义与字段以源码为现状并标差距 |
| `docs/specs/domain-cli-spec.md` | 6 个内置类型加 Custom、双模式 API Key、INV-CLI-01 至 INV-CLI-04、端口契约 | 规格中的 `CliAgent` 聚合与三个 Port 在源码中不存在（源码为 `CliProfile` 与 `CliAdapter`）；规格的“CLI”指 CLI Agent 注册，与 star 二进制无关 | 不变量按源码核对；端口标 ⬜；与 star 命令行分开描述 |
| `docs/specs/star-cursor-min-spec.md`（DRAFT，2026-09-20） | AC-CHAT-001 至 003、AC-COMP-001 至 003、AC-AGT-001、AC-SBX-001 与 002、AC-FE-001 至 003、INV-CURSOR-001 至 005 | 挂载、持久化、审计、composer apply 写入、前端测试与源码不符（见 §6） | 作为 Star Cursor 最新验收源；AC 保留为目标，状态按源码 |
| `docs/architecture/2026-08-26-upgrade/spec/cli/01-cli-spec.md`（v0.2，仅读取 §2.2.1、§3、§4 相关行） | 命令清单、通用 flag、agent 与 ide 子命令、命名约定 | 与源码的差异同 SRS；`mr review --approve` 等 flag 在源码中缺失（`mr.rs:27-29`） | 作为目标设计来源；状态以源码为准 |
| `docs/rfc/star-cursor-min-v1.md`（全文读取） | 5 项功能、端点表、安全要求、已知缺口 | 端点表与源码路由一致；“每条 ChatMessage 走 audit log”未实现（`chat.rs:16` 仅注释）；已知缺口（W4.4 为 stub，composer diff 为占位）与源码一致 | 端点表与已知缺口采信；审计条款标 ⬜ |
| `docs/evidence/ulys-98-cursor-min-evidence.md`（全文读取） | commit 链、测试统计、守门清单 | 称“守门 #13 d audit log 通过”，源码中审计调用不存在；测试数量未执行 | 不作为现状依据；测试数量标 ❓ |
| `docs/briefs/ulys-98-star-cursor-min-v1.md`（512 行，未逐行读取） | 子任务拆分与文件路径建议 | brief 第 318 行路径 `frontend/components/chat/useChatStream.ts` 与实际 `frontend/src/components/chat/useChatStream.ts` 不同 | 仅用于定位引用，不作为现状依据 |
| `docs/architecture/2026-08-26-upgrade/spec/agent-api/01-schema.md` | schema canonical，各 BD 引用其节号 | 未读取 | 不采信；schema 节号标 ❓ |
| `docs/architecture/2026-08-26-upgrade/spec/flows/05-universal-submit.md` | Submit 流程 canonical | 未读取 | 不采信 |
| `docs/architecture/2026-08-26-upgrade/spec/acceptance/04-mvp.md`、`12-capability-discovery.md` | MVP 退出条件、能力发现样例（`agent.rs:21-22` 引用） | 未读取 | 不采信 |
| `crates/star-cli`、`crates/domain-cli`、`crates/api`、`crates/agent-bridge`、`crates/domain-agent`、`crates/domain-llm`、`bff`、`frontend` 源码 | 现状依据 | — | 采信，以 file:line 为准 |
| 提交 `3e510d2b`（ULYS-196 Skill Registry） | Skill 注册的来源 | 祖先关系已核对（`git merge-base --is-ancestor` 为真） | 采信 |
| `git log -- crates/star-cli/src/commands/ide.rs` | `ide` 元命令未实现的证据 | 无任何提交 | 采信 |
| `docs/features/`（目录） | 同目录功能文档的格式参考 | 仅确认目录存在，未读取其内容 | 不作为事实来源 |
| 平行 SRS（AGENT-VIEW、WORKTREE-CANVAS、MULTICA-RUNTIME、STAR-AGENT-RUNTIME） | 各 BD 的边界声明 | 不属于本功能，未读取 | 不采信 |
