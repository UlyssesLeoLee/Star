# 15. STAR MCP Resources + Prompts Specification

> **状态**：🟡 实现切片记录 v0.2
> **更新日期**：2026-12-04
> **依赖**：[spec/mcp/01-mcp-spec.md §4-§5](./01-mcp-spec.md) · [arch/03 §2.3](../../arch/03-star-ai-compat-arch.md) · [arch/03 §4.3 Fallback Ladder](../../arch/03-star-ai-compat-arch.md) · [ADR-0026 STAR AI Compat](../../adr/0026-star-ai-compat.md)

## H.0. v0.1历史目的（2026-08-27）

定义 STAR MCP server 的 **Resources**（只读 URI 资源）和 **Prompts**（预置 prompt 模板）规范。本 spec 显式覆盖 [spec/mcp/01-mcp-spec.md §4 Resources](./01-mcp-spec.md) 和 §5 Prompts 中 "MVP 不实现（Level 1-2 不含）" 的占位声明（per F-28 / arch/03 §2.3 v0.3 fix），为 **Phase 2+**（Level 3+ Full MCP 2026-07-28）提供可落地的 URI 命名表 / content type / 权限矩阵和 prompt 模板清单。

> **MVP 范围重申（per F-28 修复 2026-08-27）**：MVP（Level 1-2）不实现 Resources / Prompts，IDE 通过 `tools/call` 即可获得全部 MVP 能力（per arch/03 §2.3 + [acceptance/04 §3](../acceptance/04-mvp.md)）。本 spec 是 Phase 2+ 的**设计预研**，不进 MVP 退出条件。

## 0. 当前实现契约（2026-12-04）

本文 v0.2 记录 Star MCP Resources 与 Prompts 的协议约束、当前本地实现和未关闭的接入门槛。它不声明 owner 数据、授权、部署或外部验收已完成。H.0–H.6 保留 2026-08-27 v0.1 材料作为历史记录，不代表当前实现。

### 0.1 当前实现状态

| 范围 | 当前行为 | 证据状态 |
|---|---|---|
| Prompts | prompts/list 列出 5 个本地模板；prompts/get 校验参数并返回一条 user guidance message。模板不会调用工具或产生副作用。 | 本地 Rust handler 与定向单元/JSON-RPC 测试；未代表外部客户端验收 |
| PromptArgument | 输出 name、description、required；不输出非协议字段 type。 | 与 [MCP 2026-07-28 schema](https://modelcontextprotocol.io/specification/2026-07-28/schema) 的 PromptArgument 对齐 |
| Resources | 当前没有 owner-backed provider。resources/list 返回空数组；旧示例 URI 与 domain fixtures 不再列出或读取。 | 本地 fail-closed handler；真实 owner/provider 未接入 |
| resources/read | URI 语法错误或未知 scheme 返回 RESOURCE_URI_INVALID；已知 scheme 没有具体、授权的 provider 记录时返回 RESOURCE_NOT_FOUND，retriable=false。 | 本地 JSON-RPC error envelope 测试；不证明 owner 授权 |
| Resource templates | 未实现 resources/templates/list handler；URI pattern 不会作为 concrete resource 返回。 | 保持 OPEN |

本次只完成 MCP 资源/提示的本地契约切片。WBS §5.2.4 的 owner 数据接入、逐次授权、持久化/部署与外部验收继续保持 OPEN / NOT_RUN。Codebase Memory 覆盖检查对两个 Rust 源文件返回 metadata_changed，对本 spec 返回 excluded；覆盖结论仍未知/不完整。

### 0.2 当前 Prompts 合约

PromptArgument 对象仅包含协议字段 name、description、required。请求参数形状由本地 handler 校验，descriptor 不携带 JSON Schema type。

| Prompt | 参数 | 当前校验 |
|---|---|---|
| submit | worktree_id（必填）；force、include_validation（可选） | 非空字符串；两个可选值必须是 boolean |
| review | mr_id（必填）；reviewers、depth（可选） | 非空字符串；reviewers 为非空字符串数组；depth 为 shallow / normal / deep |
| context | root_node（必填）；depth、relations（可选） | 非空字符串；depth 为 0–5 的非负整数（默认 2）；relations 为非空字符串数组 |
| workflow | current_level、capability_missing（必填）；ide（可选） | current_level 为 1–4 整数；capability_missing 为 mcp_client / cli_binary / http_client / git；ide 为非空字符串 |
| debug | error_code（必填）；retry_count、include_trace（可选） | error_code 为大写字母/数字/下划线；retry_count 为非负整数（默认 0）；include_trace 为 boolean（默认 false） |

所有模板都只提供建议和检查清单。它们不声称已查询 owner、读取资源、执行验证、提交变更、创建 review 请求或触发重试；实际行为必须由另一个已授权的调用方执行并核验回执。

### 0.3 当前 Resources 合约与扩展边界

- resources/list 只可返回 provider 显式列出的 concrete URI；URI template 不能伪装成具体资源。
- 当前 domain resource trait 的 list_resources 默认返回空集合。旧 sample handlers 即使被注册，也不会让 fixture URI 可见或可读。
- resources/read 只读取与 provider concrete descriptor 完全匹配的 URI。缺少已连接且授权的 owner-backed provider 时，返回非重试 RESOURCE_NOT_FOUND，不返回 fixture payload。
- 后续 provider 必须在列举和每次读取时落实真实 owner 授权。当前 handler 没有这类授权证据，因此不能启用任何资源记录。
- resources/templates/list 尚无 handler；以后要支持模板须新增独立的协议对象与路由，并单独验收。

## H.1. v0.1历史设计：Resources 类型

### 1.1 4 类总览

| 类型 | URI scheme | 数量级 | Phase |
|---|---|---|---|
| **workspace** | `workspace://` | 1 per workspace | Phase 2 |
| **worktree** | `worktree://` | N per workspace | Phase 2 |
| **agent** | `agent://` | 1 per active agent session | Phase 2 |
| **decision** | `decision://` | N per workspace（ADR / approval） | Phase 2+ |

### 1.2 workspace 类型

- **URI 模式**：`workspace://<workspace_id>`（per agent-api/v1 §3.15 WorkspaceSummary）
- **content_type**：`application/json`（WorkspaceSummary schema）
- **read 权限**：`agents/{any}` — 所有 agent 可读（聚合视图）
- **write 权限**：❌ 只读，**不**通过 Resources 写（写入走 `update_*` tool）
- **缓存 scope**：`workspace` / `ttlMs=30000`（与 [mcp/01 §2.2 cacheScope](./01-mcp-spec.md) 对齐）
- **典型字段**（per agent-api/v1 §3.15）：`workspace_id` / `name` / `default_branch` / `active_worktrees[]` / `active_agents[]`

### 1.3 worktree 类型

- **URI 模式**：`worktree://<workspace_id>/<worktree_id>`（per agent-api/v1 §3.2 Worktree）
- **content_type**：`application/json`（Worktree schema）
- **read 权限**：
  - `agents/{any}` — 可读 basic（id / branch / status）
  - `agents/{owner}` — 可读全部（含 `worktree_binding[]` per F-24）
- **write 权限**：❌ 只读
- **缓存 scope**：`workspace` / `ttlMs=30000`
- **典型字段**（per agent-api/v1 §3.2）：`worktree_id` / `branch` / `base` / `status` / `worktree_binding[]` / `lease_expires_at`

### 1.4 agent 类型

- **URI 模式**：`agent://<workspace_id>/<agent_id>`（per agent-api/v1 §3.16 Resume）
- **content_type**：`application/json`（Resume schema — 11 字段：id/agent_id/state/last_heartbeat_at/lease_expires_at/current_state/current_step/retry_count/artifacts/checkpoint/recovery_hint，per agent-api/v1 §3.16 v0.2 fix B-19）
- **read 权限**：
  - `agents/{self}` — 读全部
  - `agents/{peer}` — 读脱敏版（去掉 `artifacts` / `checkpoint`，仅留 `id` / `state` / `last_heartbeat_at`）
  - `ide/{owner}` — 读 `current_state` / `current_step`（per ADR-0024 IDE session 边界）
- **write 权限**：❌ 只读（agent 状态变更走 `submit` / lease heartbeat，per ADR-0030）
- **缓存 scope**：`session` / `ttlMs=5000`（per mcp/01 §2.2 cacheScope=session 约定）
- **典型字段**：见 agent-api/v1 §3.16

### 1.5 decision 类型

- **URI 模式**：`decision://<workspace_id>/<decision_id>`（per ADR-0018 Decision Record）
- **content_type**：`application/json`（Decision schema — `decision_id` / `kind` / `decided_by` / `decided_at` / `rationale` / `evidence_refs[]` / `supersedes?`）
- **read 权限**：
  - `agents/{any}` — 读 `decided_at` / `kind` / `decided_by`
  - `agents/{peer-of-decider}` — 读 `rationale` / `evidence_refs[]`
  - `ide/{any}` — 读脱敏版（per ADR-0022 IDE Placement）
- **write 权限**：❌ 永久只读（decision 不可改写，只能 supersede）
- **缓存 scope**：`workspace` / `ttlMs=300000`（decision 变更频率低，5 分钟缓存）
- **典型字段**：见 ADR-0018

> **F-28 守门**：4 类 Resources 在 MVP（Level 1-2）不实现，本节仅为 Phase 2+ 设计。MVP 退出条件 [acceptance/04 §3](../acceptance/04-mvp.md) 不含 Resources 数量。

### 1.6 Resources 通用属性

跨 4 类 resource 的统一约定（per MCP 2026-07-28 spec + arch/03 §2.3）：

- **`mimeType`** 必填 — 4 类全部为 `application/json`（per mcp/01 §1.1 ① Stateless core），二进制资源（图片 / 视频）Phase 3+ 再评估
- **annotations** — `audience: ["user", "assistant"]` / `priority: 0.5`（默认）；高优先级 resource（agent 启动必需）标 `priority: 0.9`
- **size** — server 端在 `resources/list` 响应里返回估算字节数（per MCP 2026-07-28 §4 Resources），client 据此分页
- **MIME 不一致 → 错误码 `MIME_MISMATCH`**（per [03 §2 标准错误码表](./03-error-model-spec.md)）—— 写 Phase 2+ 评估
- **`resources/subscribe` 协议** — Phase 3+ 才落地（依赖 Streamable HTTP server-push，per arch/03 §5.1 F-22）；MVP 无订阅语义
- **list 结果可缓存**（per mcp/01 §1.1 ④）— `resources/list` 响应 metadata 含 `ttlMs=30000` + `cacheScope=workspace`

## H.2. v0.1历史设计：Prompts 模板

### 2.1 5 个模板总览

| Prompt name | 用途 | 触发场景 | Phase |
|---|---|---|---|
| `submit` | Universal Submit 12 步流程模板 | agent 准备提交 MR 时 | Phase 2 |
| `review` | Code review 模板 | `request_review` 触发后 | Phase 2 |
| `context` | Context Graph 拉取模板 | agent 启动 / 切换 worktree 时 | Phase 2+ |
| `workflow` | Fallback Ladder 降级模板 | IDE 能力降级时 | Phase 2+ |
| `debug` | Trace + retry 调试模板 | agent 失败后 | Phase 2 |

### 2.2 `submit`

- **name**：`submit`
- **description**："Universal Submit 12 步流程模板（per [spec/flows/05](../flows/05-universal-submit.md)）—— 让 agent 按 12 步顺序准备 submission payload，再调 `submit` tool（per mcp/01 §2.3 P1-F）"
- **arguments[]**：
  - `{name: "worktree_id", required: true, description: "目标 worktree（per agent-api/v1 §3.2）"}`
  - `{name: "force", required: false, description: "是否跳过 conflict 检查（与 `submit` tool 的 `force` 参数对齐）"}`
  - `{name: "include_validation", required: false, description: "是否在第 7 步强制 `run_validation`"}`

### 2.3 `review`

- **name**：`review`
- **description**："Code review 模板 —— 输出 review checklist + reviewers 列表 + 期望 SLA"
- **arguments[]**：
  - `{name: "mr_id", required: true, description: "待 review 的 MR ID（per agent-api/v1 §3.7）"}`
  - `{name: "reviewers", required: false, description: "指定 reviewers（5 域 Lead 不接受兼任 per 8/21 JST）"}`
  - `{name: "depth", required: false, description: "review 深度：`shallow` | `normal` | `deep`"}`

### 2.4 `context`

- **name**：`context`
- **description**："Context Graph 拉取模板（per ADR-0031 Context Graph — MVP 4 节点 / 5 关系）—— 让 agent 启动时按节点 / 关系剪裁必要上下文"
- **arguments[]**：
  - `{name: "root_node", required: true, description: "根节点（`issue` | `worktree` | `agent` | `decision`）"}`
  - `{name: "depth", required: false, description: "BFS 深度（默认 2，最大 5）"}`
  - `{name: "relations", required: false, description: "关系类型白名单（per ADR-0031 §3 关系集）"}`

### 2.5 `workflow`

- **name**：`workflow`
- **description**："Fallback Ladder 降级模板（per arch/03 §4.3）—— 当 IDE 能力不足时，按 Level 1 → Level 2 → Level 3 → Level 4 顺序降级 + 提示用户"
- **arguments[]**：
  - `{name: "current_level", required: true, description: "当前 Level（1-4，per arch/03 §4.3 表）"}`
  - `{name: "capability_missing", required: true, description: "缺失的能力名（`mcp_client` | `cli_binary` | `http_client` | `git`）"}`
  - `{name: "ide", required: false, description: "目标 IDE 名（Cursor / Junie / Claude Code / VS Code / Web / Git-only）"}`

### 2.6 `debug`

- **name**：`debug`
- **description**："Trace + retry 调试模板 —— 输出 6 字段 Error 的 `code` / `source_module` / `retriable` / `hint`，按 [spec/mcp/03-error-model-spec.md §3 retriable 矩阵](./03-error-model-spec.md) 决定是否重试"
- **arguments[]**：
  - `{name: "error_code", required: true, description: "SCREAMING_SNAKE_CASE 错误码（per 03 §2 标准错误码表）"}`
  - `{name: "retry_count", required: false, description: "已重试次数（per ADR-0030 lease + retry policy）"}`
  - `{name: "include_trace", required: false, description: "是否包含 trace_id（默认 false，敏感字段）"}`

> **F-28 守门**：5 个 Prompts 在 MVP 不实现（per mcp/01 §5 + arch/03 §2.3）。MVP agent 调 `tools/call` 完成同样目标，prompts 是 **Phase 2+** 优化（让 IDE 端可发现 preset 模板）。

## H.3. v0.1历史设计：Resources URI 命名表

| URI scheme | 模板 | 引用 schema | 权限矩阵 | Phase |
|---|---|---|---|---|
| `workspace://` | `workspace://<workspace_id>` | agent-api/v1 §3.15 WorkspaceSummary | `agents/{any}: R` | Phase 2 |
| `worktree://` | `worktree://<workspace_id>/<worktree_id>` | agent-api/v1 §3.2 Worktree | `agents/{any}: R(basic)` / `agents/{owner}: R(all)` | Phase 2 |
| `agent://` | `agent://<workspace_id>/<agent_id>` | agent-api/v1 §3.16 Resume (11 字段) | `agents/{self}: R(all)` / `agents/{peer}: R(redact)` / `ide/{owner}: R(public)` | Phase 2 |
| `decision://` | `decision://<workspace_id>/<decision_id>` | ADR-0018 Decision Record | `agents/{any}: R(meta)` / `agents/{peer-of-decider}: R(all)` / `ide/{any}: R(redact)` | Phase 2+ |

> **权限矩阵符号**：R = read / R(basic) = 只读基础字段 / R(redact) = 脱敏 / R(all) = 全部 / R(meta) = 仅元数据。**不**存在 W（write）—— Resources 全部只读，写入统一走 `create_*` / `update_*` / `request_*` tools（per mcp/01 §3.1 禁止直接暴露）。

## H.4. v0.1历史设计：Prompts 列表

| name | arguments | 引用 | Phase |
|---|---|---|---|
| `submit` | worktree_id / force / include_validation | flows/05 §2 | Phase 2 |
| `review` | mr_id / reviewers / depth | mcp/01 §2.3 `request_review` | Phase 2 |
| `context` | root_node / depth / relations | ADR-0031 §3 | Phase 2+ |
| `workflow` | current_level / capability_missing / ide | arch/03 §4.3 | Phase 2+ |
| `debug` | error_code / retry_count / include_trace | 03 §3 retriable 矩阵 | Phase 2 |

> **命名约定（per mcp/01 §2.1）**：prompts name 用 snake_case（与 tools name 一致）；`workflow` / `debug` 是 `noun_verb` 风格；`submit` / `review` / `context` 是单动词（MCP 2026-07-28 spec 允许）。

## H.5. v0.1历史设计：客户端集成

### 5.1 stdio transport（per mcp/01 §1）

- `resources/list` — 列出当前 scope 可见的全部 resources（按 URI scheme 分组返回）
- `resources/read` — 单 resource 读取（uri + 可选 `range` 参数，Phase 2+ 评估）
- `prompts/list` — 列出全部 prompts（按 name 字典序升序，与 mcp/01 §2.2 工具表排序约定对齐）
- `prompts/get` — 单 prompt 渲染（name + arguments[] → 渲染后 messages[]）

### 5.2 Streamable HTTP transport（per arch/03 §5.1 F-22 — Phase 2+）

- **POST `/mcp/resources/list`** — 列出 resources（per [MCP Streamable HTTP Transport](../../../mcp-streamable-http.md) Phase 2+ 设计）
- **POST `/mcp/resources/read`** — 读取 resource
- **POST `/mcp/prompts/list`** — 列出 prompts
- **POST `/mcp/prompts/get`** — 渲染 prompt
- **GET `/mcp/resources/subscribe?uri=...`** — resource 变更订阅（Phase 3+ 评估，依赖 Streamable HTTP server-push）

> **MVP 守门（per F-22）**：Streamable HTTP 是 **Phase 2+**，MVP 仅 stdio。resources/prompts 4 个 endpoint 在 Streamable HTTP 阶段才落地。

### 5.3 错误响应（与 [03-error-model-spec.md](./03-error-model-spec.md) 对齐）

resources / prompts 操作的 6 字段 Error 行为（per agent-api/v1 §3.14 + 03 §1）：

- **`resources/read` 失败** — `code: RESOURCE_NOT_FOUND`（`retriable=false` / `source_module=mcp` / `hint: 检查 uri 命名是否匹配 03 §3 命名表`）
- **`resources/read` 权限不足** — `code: POLICY_DENIED`（`retriable=false` / `source_module=policy` / `hint: 申请更高权限`）
- **`prompts/get` 缺 required argument** — `code: VALIDATION_FAILED`（`retriable=false` / `source_module=mcp` / `hint: 补 required arguments 后重试`）
- **`resources/subscribe` 未实现** — `code: NOT_IMPLEMENTED`（`retriable=false` / `source_module=mcp` / `hint: Streamable HTTP Phase 3+ 才落地`）
- **`prompts/get` 渲染失败** — `code: PROMPT_RENDER_FAILED`（`retriable=true` / `source_module=mcp` / `hint: 检查 arguments 类型，1s 后重试`）

## H.6. v0.1历史设计：已知缺口

1. **Resources **Phase 2** 评估延迟**：MVP 不实现（per F-28），4 类资源设计完整但无 Rust 代码实装（per 任务授权："不实装 Rust 代码"）；Phase 2 启动时需重新评估 URI scheme 是否与 2026-07-28 spec 后续版本冲突。
2. **Prompts 模板内容待填**：5 个 prompt 仅 `name` / `description` / `arguments[]`，**不含** `messages[]` 模板正文（mcp/01 §5 也未给正文）。Phase 2 启动时需补每个 prompt 的 实际消息模板（当前是 placeholder）。
3. **subscribe 协议未定**：resources 变更订阅（5.2 GET endpoint）依赖 Streamable HTTP server-push，协议细节 Phase 3+ 再定。
4. **权限矩阵与 ADR-0021 Zero Vendor Cooperation 关系**：本 spec 假设 5 域 Lead 独立（per 8/21 JST），但具体 enforcement（policy engine 拒绝越权 read）依赖 `spec/policy/01-policy-engine.md`（尚未创建，Phase 2+ 落地）。
5. **decision 类型的 supersede 链**：decision 不可改写只能 supersede，但 URI 表未定义 `decision://.../superseded-by:...` 跳转关系，Phase 2+ 需补 supersede 关系 URI。
6. **与 agent-api/v1 §3.21 Decision schema 对齐**：上面 1.5 提到的 Decision 字段（`decision_id` / `kind` / ...）需以 [agent-api/01 §3.21](../agent-api/01-schema.md) 落盘版本为准，**目前仅引用 ADR-0018 历史记录**（per F-21 强化交叉引用原则，Phase 2+ 需重新对齐）。

## H.7. v0.2 当前实现状态与未关闭契约

- `prompts/list` 与 `prompts/get` 提供本地 guidance 模板，不执行工具、不读取项目数据，也不代表执行或验证已发生。`include_validation=false` 必须省略验证清单指导；`include_trace=false` 必须省略 trace，即使调用方提供了 trace。
- `resources/list` 仅发布 provider 明确列出的具体 URI；URI scheme 必须与该 provider 的 `uri_pattern` scheme 相符。`resources/read` 仅读取同一 provider 列出的精确 URI。现有 domain fixture 未列出 concrete resources，所以当前返回空列表且不读取 fixture 示例。
- 当前尚未接入 owner-backed resource provider、授权运行态校验或独立 provider acceptance；不得把 URI 模板、fixture 或空列表描述成已接通资源。
- `resources/templates/list` 尚未实现。MCP `2026-07-28` schema 要求 prompt/resource results 带 `resultType`；`prompts/list`、`resources/list`、`resources/read` 与 resource templates list 还要求 `ttlMs` 和 `cacheScope`。当前 response 未实现这些字段。transport 初始化目前固定返回 `2025-06-27`，而官方协议版本协商示例列出 `2026-07-28` 和 `2025-11-25`；版本协商、`server/discover` 和兼容性验收仍 OPEN。详见 [MCP 2026-07-28 schema](https://modelcontextprotocol.io/specification/2026-07-28/schema) 与 [versioning](https://modelcontextprotocol.io/specification/2026-07-28/basic/versioning)。
- 因此本节仅记录当前契约切片与明确缺口，WBS §5.2.4 仍为进行中，不能据此标记 MCP Prompts/Resources 阶段完成。

## 7. 修订历史

| 版本 | 日期 | 修订人 | 修订内容 | 触发 |
|---|---|---|---|---|
| v0.1 | 2026-08-27 | Mavis（接手 agent per DEC-008）| 初版：4 类 Resources（workspace/worktree/agent/decision）+ 5 个 Prompts（submit/review/context/workflow/debug）+ URI 命名表 + prompts 列表 + stdio/Streamable HTTP 集成 + 6 项已知缺口；显式标 "MVP 不实现（Level 1-2 不含），Phase 2+ 评估" 守 mcp/01 §4-§5 + F-28 修复 | Phase E spec 子代理任务（per parent 19:39 JST 代签授权）|
| v0.2 | 2026-12-04 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 与 MCP 2026-07-28 PromptArgument 合约对齐；prompt 参数与校验改为当前 spec；声明模板只提供 guidance；资源 mock 与示例从 list/read 面移除；保留 v0.1 设计为历史材料并记录 owner/provider、templates/list 与外部验收缺口 | WBS §5.2.4 本地 MCP Prompts/Resources 契约切片 |
| v0.3 | 2026-12-06 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 明确 prompt 布尔参数实际语义；资源 descriptor 与 provider `uri_pattern` scheme 绑定；同步记录当前 fixture 空列表事实及 MCP 2026-07-28 response metadata、protocol negotiation、`resources/templates/list` 与 owner-backed provider 缺口 | WBS §5.2.4 truthfulness lane 复核与官方 schema 对照 |
