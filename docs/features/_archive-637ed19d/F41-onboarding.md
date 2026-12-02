# F41 首次启动与 Onboarding

> 状态摘要: 首次启动引导弹层 (OnboardingGuard + OnboardingGuide) 已在根布局全局挂载，四阶段界面可渲染；探测源写入、关联落库、真实连通性测试、后端审计写入与重置入口均未接通，当前扫描与测试结果不能作为真实数据使用。
> 代码基线: 637ed19d; 核对方法: git reads at the pin (paths and grep); 核对日期 2026-11-19.

## 1. 目标与边界

### 1.1 目标

- 用户首次进入 Star 时，自动发现本机已存的 LLM API key（三类探测源：localStorage、环境变量提示、IDE 残留），让用户为每个 key 选择关联的 agent 或暂不关联。
- 连通性测试失败时自动重试，重试耗尽后按错误类别给出解决步骤，并写入一条失败审计事件。
- 用户可以"稍后再做"跳过；跳过或完成后不再自动弹出。引导只展示 key 的 masked preview，不展示明文。

### 1.2 范围

范围内:

- 根布局全局挂载的引导弹层与其四阶段流程（`frontend/src/app/layout.tsx:107`）。
- 三类探测器、key 关联、5 次尝试的测试与退避、错误分类与解决步骤、失败审计的客户端实现。
- 失败审计的 HTTP 契约（`POST /api/audit/onboarding-failed`）与领域层命令。

范围外:

- encrypted_rust 模式的凭证加密与保存，由 `/settings/api-keys` 与 agent tab 的设置弹窗承担（`frontend/src/mocks/schemas/cli.ts:21`；`frontend/src/components/agent-windows/AgentSettingsModal.tsx`）。
- agent 会话与 CLI profile 的管理本身。
- KMS 密钥管理，以及 `audit_audit_event` 表的物理迁移脚本（设计见 ADR-0043，本文件不核对数据库实现）。

## 2. 用户与场景

| 角色 | 场景 | 现状 |
|---|---|---|
| 首次进入的用户 | 首次打开任意页面时看到引导（FR-41-01） | ✅ 已实现（`frontend/src/app/layout.tsx:107`） |
| 已有 LLM key 的用户 | 希望把已有 key 关联到 agent，无需重新输入 | 🟡 部分实现（探测源无写入方，见 FR-41-04：`frontend/src/lib/onboarding/scanner.ts:41-66`；`frontend/src/app/(app)/settings/api-keys/page.tsx:28`、`:46`） |
| 没有 key 的用户 | 跳过引导，或前往 `/settings/api-keys` 手动管理 | ✅ 已实现（`frontend/src/lib/onboarding/Guide.tsx:217-227`） |
| 合规审阅者 | 查看连通性测试失败的审计记录 | ⬜ 未实现（FR-41-23） |

用户故事:

- US-1 作为首次进入的用户，我希望系统自动发现我已有的 key，以便不必重新输入。
- US-2 作为用户，我希望为每个 key 选择关联的 agent，或暂不关联。
- US-3 作为用户，我希望测试失败时自动重试，最终失败时看到具体的解决步骤。
- US-4 作为用户，我希望跳过引导，并能之后手动重新打开它。
- US-5 作为合规审阅者，我希望每次失败的 key 测试都被审计记录，且记录中不含明文。

## 3. 需求

优先级按 `docs/requirements.md` §49.11 的分期划分：MVP（第一期）、V1（真实接入）、V2（后端关联与 KMS）。

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-41-01 | 首次进入任意页面时自动弹出引导，由根布局全局挂载 | MVP | ✅ 已实现 | `frontend/src/app/layout.tsx:19`、`:107`（挂载在 `<Providers>` 内，`:75-129`）；`frontend/src/components/OnboardingGuard.tsx:72-81` |
| FR-41-02 | 完成或跳过后不再自动弹出；提供重置入口 | MVP | 🟡 部分实现 | 判定 `frontend/src/lib/onboarding/scanner.ts:145-149`、`OnboardingGuard.tsx:75-78`；写入仅来自页脚"稍后再做"（`Guide.tsx:166`）与"完成"（`Guide.tsx:189`）；关闭按钮与遮罩点击不写入（`Guide.tsx:60-63`、`:73`、`:90-100`；`OnboardingGuard.tsx:171-173`）；重置函数 `scanner.ts:164-167` 无调用方，无页面入口 |
| FR-41-03 | 三类探测器并行扫描，按 provider 与 label 去重 | MVP | 🟡 部分实现 | 并行与去重 `scanner.ts:19-36`；各探测源缺口见 FR-41-04 至 FR-41-06 |
| FR-41-04 | 读取 localStorage `star:api-keys` 中已存 key 的元数据 | MVP | 🟡 部分实现 | 读取 `scanner.ts:41-66`；仓内无写入方：`frontend/src/app/(app)/settings/api-keys/page.tsx:28`、`:46` 为组件内常量与 React state，不写 localStorage |
| FR-41-05 | 环境变量提示只检测变量是否存在，不读取取值 | MVP | ❓ 未核实 | `scanner.ts:81-102`；取值方式为动态 `process.env[varName]`（`scanner.ts:88`）；`frontend/next.config.js` 未配置 `env` 注入。需在设置了 `NEXT_PUBLIC_*_API_KEY_HINT` 的浏览器构建中运行确认 |
| FR-41-06 | IDE 残留探测器读取常见编辑器的 LLM 配置路径 | V1 | ⬜ 未实现 | `scanner.ts:115-118` 直接返回 `[]`；路径列表 `scanner.ts:107-113` 含重复项（`:109` 与 `:112` 相同） |
| FR-41-07 | 列出检测到的 key；每个 key 可选择关联的 agent 或"暂不关联"；未选任何 agent 时确认按钮禁用 | MVP | ✅ 已实现 | `frontend/src/lib/onboarding/Guide.tsx:229-238`、`:276-295`、`:177-178`；候选 agent 取自 `OnboardingGuard.tsx:55-69` |
| FR-41-08 | 4 必备 provider（openai / claude / gemini / minimax）以"必备"标记突出 | MVP | ✅ 已实现 | `Guide.tsx:243`、`:255-260`；provider 联合类型 `frontend/src/types/onboarding.ts:35` |
| FR-41-09 | 关联结果写入 ApiKey 记录，携带 agent_id、cli_profile_id、agent_kind | V2 | 🟡 部分实现 | 请求构造与发送 `OnboardingGuard.tsx:118-147`；`agent_id` 与 `cli_profile_id` 已赋值（`:134-135`）；`agent_kind` 未赋值（`:126-136`）；`frontend/src/app/api/api-keys/route.ts:19-22` 只校验并回显 201，不存储 |
| FR-41-10 | 对 4 必备 provider 提供连通性测试端点映射 | MVP | 🟡 部分实现 | 映射仅覆盖 openai、claude、gemini、minimax（`frontend/src/types/onboarding.ts:146-170`）；其余 provider 在 `frontend/src/lib/onboarding/retry.ts:89-92` 直接返回 `unknown provider` |
| FR-41-11 | 测试失败后重试，最多 5 次重试（共 6 次尝试），退避 3-6-12-24-48s | MVP | 🟡 部分实现 | 退避表 `frontend/src/types/onboarding.ts:106-114`；循环 `retry.ts:146-193` 实际为 5 次尝试与 4 段等待（3、6、12、24s；最后一次失败后不等待，`:186-192`），48s 段不可达 |
| FR-41-12 | 单次测试 10 秒超时 | MVP | 🟡 部分实现 | 计时器与 `AbortController` 已建立（`retry.ts:157-161`）；`testKeyOnce` 不接收信号也不发起请求（`retry.ts:84-87`，真实 fetch 仅在注释中，`:106-118`） |
| FR-41-13 | 重试过程展示当前 attempt 与下次重试秒数 | MVP | ✅ 已实现 | 进度回调 `retry.ts:148-155`、`:183`；展示 `frontend/src/lib/onboarding/Guide.tsx:340-345` |
| FR-41-14 | 对 provider 发起真实连通性测试 | V1 | ⬜ 未实现 | `retry.ts:99-105` 以 `Math.random()` 决定结果（约 10% 返回 401） |
| FR-41-15 | 按 HTTP 状态分类为 6 类错误码 | MVP | ✅ 已实现 | `retry.ts:124-131`；页面侧同名映射 `Guide.tsx:451-458` |
| FR-41-16 | 每类错误给出解决步骤、文档链接与 curl 测试命令 | MVP | 🟡 部分实现 | `retry.ts:26-81`；展示 `Guide.tsx:460-493`，仅在全部失败的错误阶段渲染（`Guide.tsx:413-446`）；混合结果时不展示（§6） |
| FR-41-17 | 5 次尝试全部失败后进入错误阶段，列出失败 key；失败 key 可单独重试 | MVP | 🟡 部分实现 | 错误阶段与错误卡片只在全部失败时出现（`OnboardingGuard.tsx:150-151`；`Guide.tsx:394-449`）；混合结果（部分成功、部分失败）进入完成阶段（`OnboardingGuard.tsx:150-151`），该阶段只显示计数与提示（`Guide.tsx:361-389`），失败 key 没有错误卡片、解决步骤与重试入口（§6）；单 key 重试按钮 `Guide.tsx:427-437`、处理 `OnboardingGuard.tsx:175-204`，只重跑测试（§6） |
| FR-41-18 | 最后一次尝试失败时写入审计：先 POST 后端，失败则回落 localStorage | MVP | 🟡 部分实现 | 写入流程 `retry.ts:198-226`（POST 返回成功即直接返回，不写 localStorage，`:217-220`）；回落 `retry.ts:228-254`；POST 仅在 MSW 开发模式可用（`frontend/src/mocks/handlers/audit.ts:32-55`；`frontend/src/instrumentation.ts:10-15`）；生产环境无路由，`frontend/next.config.js:48-57` 只代理 `/api/v1/*` |
| FR-41-19 | 审计负载不含明文 key 或 secret | MVP | ✅ 已实现 | 负载字段 `retry.ts:201-209` 不含 preview 与 secret；preview 仅为 masked 值（`frontend/src/types/onboarding.ts:38`） |
| FR-41-20 | 后端将失败审计写入既有 audit 表（T 类、追加写、按 tenant 隔离） | V1 | 🟡 部分实现 | 领域命令与记录器 `crates/domain-audit/src/lib.rs:147-148`、`:173`、`:799-800`、`:821-861`；无 HTTP 路由与持久化适配器（全仓 crates 中无 `onboarding-failed` 路由） |
| FR-41-21 | tenant_id 由调用上下文注入（REQ-SEC-001） | MVP | 🟡 部分实现 | prop 存在但默认值硬编码（`OnboardingGuard.tsx:37`、`:42`）；根布局未传入（`layout.tsx:107`）；审计负载内 `retry.ts:260-264` 硬编码 |
| FR-41-22 | 提供 env-hint 与 test-key 后端接口 | V1 | ⬜ 未实现 | 契约 `docs/architecture/2026-08-26-upgrade/spec/agent-api/onboarding.md:331-359`；仓内无对应路由 |
| FR-41-23 | 提供失败审计查看页与重置入口 | V2 | ⬜ 未实现 | `retry.ts:266-274` 的 `readAuditLog` 无调用方；`scanner.ts:163-167` 的 `resetOnboarding` 无调用方；`frontend/src/app/(app)/settings/` 下无 `reset-onboarding` 或 `onboarding-audit` 页面 |
| FR-41-24 | `AUDIT_*` 环境变量影响审计后端地址、超时、开关与失败模式 | V1 | ⬜ 未实现 | 声明于 `.env.example:61-84`；全仓无读取方（`git grep` 仅命中 `.env.example` 与 ADR-0043） |

## 4. 设计

### 4.1 概念模型

| 概念 | 含义 | 实现位置 |
|---|---|---|
| DetectedKey | 一个被探测到的 key，只含 id、provider、label、preview、source、source_label、env_var_name 等元数据 | `frontend/src/types/onboarding.ts:31-48` |
| 探测源 DetectorSource | `localStorage`、`env_var_hint`、`ide_residual` 三类 | `types/onboarding.ts:19-28` |
| 关联 Association | 把 DetectedKey 写成 ApiKey 记录（`environment_var` 模式，携带 agent_id 与 cli_profile_id） | `OnboardingGuard.tsx:126-136`；ApiKey 结构 `frontend/src/mocks/schemas/cli.ts:16-32` |
| TestResult | 单个 key 的测试进度与结果（status、attempt、status_code、error_message、audit_event_id） | `types/onboarding.ts:66-83` |
| OnboardingStage | `idle`、`scanning`、`reviewing`、`associating`、`completed`、`error` | `types/onboarding.ts:86-92` |
| ProviderErrorCode 与 ErrorResolution | 6 类错误码，每类附解决步骤、文档链接、curl 命令 | `types/onboarding.ts:117-133`；`retry.ts:26-81` |
| 完成标记 | localStorage `star:onboarding-completed`，取值 `true` 或 `skipped` | `scanner.ts:145-161` |
| 失败审计事件 | 动作 `onboarding.test_key.failed`，先 POST 后端，回落 localStorage 数组 | `retry.ts:198-254`；领域动作 `crates/domain-audit/src/lib.rs:148`、`:173` |

未被使用的声明：`AssociationRequest`（`types/onboarding.ts:51-63`）与 `OnboardingState`（`types/onboarding.ts:94-103`）无任何消费者，不构成现有实现。

### 4.2 数据模型

客户端存储：

| 存储键 | 读写方 | 结构 | 现状 |
|---|---|---|---|
| `star:api-keys` | 仅读（`scanner.ts:41-46`） | JSON 数组，元素含 id、provider、label、preview、createdAt | 🟡 无写入方（FR-41-04） |
| `star:onboarding-completed` | 读：`scanner.ts:147`；写：`scanner.ts:154`、`:160`；删：`scanner.ts:166` | `"true"` 或 `"skipped"` | 🟡（写入只来自页脚按钮，FR-41-02） |
| `star:onboarding-audit` | 写：`retry.ts:247-249`；读：`retry.ts:270` | JSON 数组，元素含 id、action、detected_key_id、provider、label、attempts、status_code、error_message、tenant_id、timestamp | 🟡（仅在 POST 不成功时写入；读取无调用方） |

创建 ApiKey 的请求体（`OnboardingGuard.tsx:126-136`）：

| 字段 | 取值 | 说明 |
|---|---|---|
| id | `k_onboard_<DetectedKey.id>` | 由前端拼装 |
| provider、label、preview | 来自 DetectedKey | 不含明文 |
| mode | 固定 `"environment_var"` | 探测结果不含明文，故不使用 `encrypted_rust` |
| envVarName | 来自 `env_var_name` | 仅环境变量来源有值 |
| createdAt | 当日日期（`YYYY-MM-DD`） | 前端生成 |
| agent_id、cli_profile_id | 用户选择的 agent 与其 profileName | `agent_kind` 未赋值 |

审计负载与各端字段的对应关系：

| 字段 | 前端负载（`retry.ts:201-209`） | MSW 校验（`audit.ts:12-22`、`:42`） | 领域命令（`crates/domain-audit/src/lib.rs:826-845`） | 差异 |
|---|---|---|---|---|
| detected_key_id | 字符串，形如 `ls-*` 或 `env-*`（来自 `scanner.ts:55`、`:90`） | 必填 | `Uuid` | 类型不一致 |
| provider、label | 字符串 | 必填（provider） | `String` | 一致 |
| attempts | 数字，固定 5（`retry.ts:205`） | 不校验 | `u8` | 一致 |
| status_code | 数字，0 表示网络错误 | 不校验 | `u16` | 一致 |
| error_message | 字符串 | 不校验 | `String` | 一致 |
| tenant_id | 字符串 `tenant-physis-corp`（`retry.ts:263`） | 必填 | `TenantId`（由 `define_uuid_id!` 宏生成，`lib.rs:45`、`:105`） | 类型不一致 |
| client_ip、request_id | 未发送 | 可选 | `Option<String>`、`Option<Uuid>` | 未接入 |

### 4.3 接口

| 接口 | 位置 | 现状 |
|---|---|---|
| `POST /api/audit/onboarding-failed` | MSW 处理器 `frontend/src/mocks/handlers/audit.ts:32-55`（缺字段返回 400，成功返回 201 与 `audit_event_id`、`occurred_at`）；仅在开发模式且 `NEXT_PUBLIC_API_MOCKING=enabled` 时启动（`frontend/src/instrumentation.ts:10-22`） | 🟡 仅 mock，无 Next 路由，无 Rust 路由 |
| `POST /api/api-keys` | Next 路由 `frontend/src/app/api/api-keys/route.ts:19-22`：校验后回显 201，不存储；MSW `frontend/src/mocks/handlers/cli.ts:97-105` 同样只回显 | 🟡 回显，不落库 |
| `GET /api/api-keys` | `route.ts:15-17`，返回 `MOCK_API_KEYS` | 🟡 mock 数据 |
| `GET /api/cli-profiles` | `frontend/src/app/api/cli-profiles/route.ts:15-17`，返回 `MOCK_CLI_PROFILES`；候选 agent 来源（`OnboardingGuard.tsx:55-69`） | 🟡 mock 数据 |
| `GET /api/onboarding/env-hint` | 设计契约 `spec/agent-api/onboarding.md:331-340` | ⬜ 未实现 |
| `POST /api/onboarding/test-key` | 设计契约 `spec/agent-api/onboarding.md:342-359` | ⬜ 未实现 |
| 领域端口 `AuditRecorder` 与命令 `RecordOnboardingFailedCommand` | `crates/domain-audit/src/lib.rs:799-800`、`:826-861`（`into_record_command` 在 `:849`） | 🟡 仅领域层，无 HTTP 适配器与 SQL 持久化 |
| 客户端函数 `readAuditLog` | `frontend/src/lib/onboarding/retry.ts:266-274` | 🟡 存在，无调用方 |

### 4.4 状态机与关键流程

```
mount ──► isOnboardingCompleted() ──► true ──► completed（不弹出）
   │
   └─► false ──► scanning ──► scanAllDetectors()
                     │
                     ├─ 异常 ──► error（显示文案见 §6）
                     └─ 正常 ──► reviewing
                                   │
                  "确认关联" ◄─── 至少选择 1 个 agent
                                   │
                                   ▼
                              associating ──► 串行测试全部检测到的 key（当前为 5 次尝试，见 FR-41-11）
                                   │                    │
                                   │                    └─ 失败的 key 写入审计
                                   ▼
                    全部失败 ──► error ──► 单 key "重试" ──► associating
                    否则 ──────► completed
   completed / error ──► "完成" ──► markOnboardingCompleted()，关闭
   reviewing / 无 key ──► "稍后再做" ──► markOnboardingSkipped()，关闭
```

| 阶段 | 进入条件 | 呈现 | 退出 |
|---|---|---|---|
| completed（静默） | mount 时完成标记为 `true` 或 `skipped` | 不渲染弹层（`OnboardingGuard.tsx:75-77`，`open` 保持 false） | — |
| scanning | mount 且未完成（`OnboardingGuard.tsx:83-85`） | 旋转图标与"正在扫描本地凭证"（`Guide.tsx:106-114`），页脚"稍后再做"禁用（`Guide.tsx:167`） | `scanAllDetectors` 返回 |
| reviewing | 扫描返回，无论是否有 key（`OnboardingGuard.tsx:92`） | 无 key 时显示空态（`Guide.tsx:217-227`）；有 key 时每个 key 一行，含 agent 下拉（`Guide.tsx:229-295`） | "确认关联"或"稍后再做" |
| associating | 点击"确认关联"（`OnboardingGuard.tsx:160-164`） | 每个 key 显示 attempt 与下次重试秒数（`Guide.tsx:340-345`） | 全部测试结束（`OnboardingGuard.tsx:150-151`） |
| completed | 测试结束且不是全部失败（`OnboardingGuard.tsx:150-151`），或用户点击"稍后再做"（`OnboardingGuard.tsx:166-169`） | 成功与失败计数（`Guide.tsx:367-375`），失败时提示查看 agent 齿轮入口或 `/settings/api-keys`（`Guide.tsx:378-386`） | "完成" |
| error | 所有 key 失败（`OnboardingGuard.tsx:150-151`），或扫描抛出异常（`OnboardingGuard.tsx:93-95`） | 每个失败 key 的错误卡片与解决步骤（`Guide.tsx:413-446`） | "完成"，或单 key "重试" |

关键细节：

- 测试对所有检测到的 key 执行，与是否选择了 agent 无关（`OnboardingGuard.tsx:103-113`）；测试按 key 串行执行，而非并行。
- POST 只为"测试成功且选择了 agent"的 key 发起（`OnboardingGuard.tsx:118-122`）；POST 的网络异常被吞掉（`:141-144`），非 2xx 响应也不检查。
- 单 key 重试只重跑测试并更新结果，不重新发起关联（`OnboardingGuard.tsx:175-204`）。
- 弹层在扫描开始时即打开（`OnboardingGuard.tsx:85`），扫描中显示加载态。
- 关闭（右上角 X、遮罩点击）在 reviewing、completed、error 阶段均只隐藏弹层，不写入完成标记（`Guide.tsx:60-63`、`:73`、`:90-100`；`OnboardingGuard.tsx:171-173`）。

### 4.5 权限与安全

| 项目 | 设计要求 | 现状 |
|---|---|---|
| 明文 key | 永不落盘、永不显示（REQ-ONB-001 AC-3） | ✅ 探测结果只含 preview（`types/onboarding.ts:38`）；环境变量只检测存在性（`scanner.ts:88`、`:96-97`）；创建 ApiKey 的请求不带 `secret`（`OnboardingGuard.tsx:126-136`；`schemas/cli.ts:41-44` 中 secret 为可选字段） |
| 审计内容 | 不含 preview 或明文（REQ-ONB-005） | ✅ 负载字段不含 preview（`retry.ts:201-209`） |
| tenant 隔离 | 13 类 tenant_id 必带（REQ-SEC-001） | 🟡 默认值硬编码（`OnboardingGuard.tsx:42`；`retry.ts:260-264`），根布局未注入（`layout.tsx:107`） |
| 身份校验 | `/settings/api-keys` 沿用 JWT 校验（REQ-ONB-005 与 §49.5） | ⬜ 未实现：`/api/api-keys` 路由无鉴权（`route.ts:19-22`）；引导流程不携带身份上下文 |
| 审计完整性 | WORM 追加写，不可更新或删除（ADR-0043） | ⬜ 未实现：无后端写入，localStorage 数组可被任意修改 |
| 角色 | 无角色门槛（首次引导对所有用户开放） | 无角色判断，符合设计 |

### 4.6 依赖关系

| 依赖 | 用途 | 位置 | 现状 |
|---|---|---|---|
| React Query | 获取 `/api/cli-profiles` 候选 agent | `OnboardingGuard.tsx:21`、`:55-64`；`frontend/src/app/providers.tsx:50` | ✅ |
| React Portal | 弹层渲染到 body | `Guide.tsx:19`、`:198` | ✅ |
| 根布局 Providers | 提供上下文 | `frontend/src/app/layout.tsx:75-129` | ✅ |
| `/settings/api-keys` 页面 | 文案中的跳转目标 | `Guide.tsx:223`、`:383` | ✅ 页面存在，但不读写 `star:api-keys`（FR-41-04） |
| agent 设置弹窗（齿轮入口） | 文案中的补救入口 | 齿轮按钮弹出 AgentSettingsModal：`frontend/src/components/agent-windows/WindowsTabBar.tsx:92` | ✅ 已实现（`WindowsTabBar.tsx:92`） |
| MSW 处理器 | 开发模式下模拟 API | `frontend/src/mocks/handlers/index.ts:27`、`:48`、`:71`；`providers-llm.ts:90` | 🟡 `providersLlmHandlers` 已注册，但连通性测试不调用它 |
| domain-audit | 失败审计领域命令 | `crates/domain-audit/src/lib.rs:821-861` | 🟡 无 HTTP 适配器 |
| ADR-0043 与 audit 表设计 | 审计持久化设计 | `docs/architecture/2026-08-26-upgrade/adr/0043-audit-onboarding-failed.md` | ⬜ 未实现（仅设计） |

### 4.7 页面设计

4.7 页面设计: 本功能无独立页面，入口见 F41 首次启动与 Onboarding 的 §4.4，弹层全局挂载于 `frontend/src/app/layout.tsx:107`。

## 5. 当前实现

| 模块 | 路径 | 状态 | 证据 |
|---|---|---|---|
| 全局挂载 | `frontend/src/app/layout.tsx` | ✅ 已实现 | `:19`、`:107` |
| 守卫组件（状态与调度） | `frontend/src/components/OnboardingGuard.tsx` | 🟡 部分实现 | `:40-221`；测试、关联与审计路径不完整（§6） |
| 四阶段弹层 UI | `frontend/src/lib/onboarding/Guide.tsx` | 🟡 部分实现 | 阶段渲染 `:106-158`；页脚 `:162-196`；错误卡片 `:394-493`；混合结果缺失错误卡片（§6） |
| 探测器 | `frontend/src/lib/onboarding/scanner.ts` | 🟡 部分实现 | localStorage 读取 `:43-66`；环境变量 `:81-102`；IDE 残留 `:115-118` 为空实现 |
| 测试、重试与审计 | `frontend/src/lib/onboarding/retry.ts` | 🟡 部分实现 | 循环 `:146-193`；测试为随机 mock `:99-105`；审计 `:198-254` |
| 类型与常量 | `frontend/src/types/onboarding.ts` | ✅ 已实现 | 类型 `:16-171`；退避与 provider 端点 `:106-170` |
| 错误分类 | `retry.ts:124-131`、`Guide.tsx:451-458` | ✅ 已实现 | 两处为重复映射 |
| 解决步骤 | `retry.ts:26-81` | 🟡 部分实现 | 内容存在，展示仅限全部失败的错误阶段（`Guide.tsx:413-446`）；文档链接固定为个别厂商（§6） |
| MSW 审计处理器 | `frontend/src/mocks/handlers/audit.ts` | 🟡 部分实现 | 仅开发模式（`instrumentation.ts:10-15`） |
| MSW 连通性处理器 | `frontend/src/mocks/handlers/providers-llm.ts` | 🟡 部分实现 | 已注册（`mocks/handlers/index.ts:27`、`:71`），但 `retry.ts` 不调用 |
| 失败审计领域层 | `crates/domain-audit/src/lib.rs:147-148`、`:173`、`:821-861` | 🟡 部分实现 | 仅领域命令，无 HTTP 或 SQL 适配器 |
| 审计 HTTP 路由 | 无 | ⬜ 未实现 | `frontend/src/app/api/` 无 audit 目录；全仓 crates 无 `onboarding-failed` 路由 |
| env-hint 与 test-key 接口 | 无 | ⬜ 未实现 | 仅设计文档 `spec/agent-api/onboarding.md:331-359` |
| 重置页与审计查看页 | 无 | ⬜ 未实现 | `frontend/src/app/(app)/settings/` 下无对应目录 |
| AUDIT_* 配置读取 | 无 | ⬜ 未实现 | `.env.example:61-84` 仅声明 |

## 6. 差距与后续

| 差距 | 影响 | 闭合它的下一步 |
|---|---|---|
| 本地 key 探测源无写入方（FR-41-04）；`GET /api/api-keys` 只返回 mock 数据（`route.ts:15-17`） | 真实用户首次进入时通常检测不到任何 key，弹层落在空态（`Guide.tsx:217-227`），必须主动"稍后再做"；e2e 也需要预置完成标记绕过（`frontend/e2e/diff-annotation.spec.ts:64-65`） | 确定 key 元数据的唯一数据源（例如由 `/api/api-keys` 提供）并让 `/settings/api-keys` 写入；`star:api-keys` 若保留，需补写入方 |
| 关联结果不落库（FR-41-09）：页面显示"关联完成"，但 `POST /api/api-keys` 只回显（`route.ts:19-22`） | 用户以为 key 已关联，实际未保存；违反 AGENTS.md:22 "未接通授权数据的功能须显示未接入状态"的要求 | 后端实装持久化；在未接入时显示未接入状态，而不是"关联完成" |
| 连通性测试为随机 mock（`retry.ts:99-105`） | 成功或失败与 key 的真实有效性无关，审计与错误分类都基于随机结果 | 按 `PROVIDER_TEST_ENDPOINTS` 发起真实 fetch，接入 `AbortController` 与 10 秒超时（`retry.ts:106-118` 注释） |
| 退避与尝试次数不一致（FR-41-11）：5 次尝试、4 段等待，48s 不可达 | 总等待约 45 秒，与设计的 5 段退避不符（§8 裁决） | 按 §8 裁决统一常量与循环，同时更新测试 `onboarding.test.ts:113` 的期望值 |
| 审计路由与持久化缺失（FR-41-18、FR-41-20） | 生产环境 POST 返回 404（`next.config.js:48-57` 无代理），审计只能落在 localStorage，不满足 REQ-ONB-005 AC-3 | 在 `crates/star-api-rest` 增加 `POST /api/audit/onboarding-failed`，调用 `RecordOnboardingFailedCommand` 并写入 audit 表 |
| 审计字段类型不一致（§4.2） | 前端 `ls-*`、`env-*` 与 `tenant-physis-corp` 无法解析为领域命令要求的 UUID（`lib.rs:830`、`:45`、`:105`） | 服务端分配 UUID 形式的 DetectedKey 标识，tenant_id 从认证上下文取得 |
| tenant_id 硬编码（FR-41-21） | 违反 REQ-SEC-001 注入要求；多租户下审计归属错误 | 根布局从认证上下文传入 `tenantId`，删除 `retry.ts:260-264` 的硬编码 |
| env-var-hint 行为未证明（FR-41-05） | 环境变量提示可能恒为空 | 在设置了 `NEXT_PUBLIC_*_API_KEY_HINT` 的构建中确认；或改由 `GET /api/onboarding/env-hint` 提供 |
| IDE 残留探测器为空实现（FR-41-06） | 第三类探测源不可用，且路径列表有重复 | 实装 service worker 或 Next 路由读取（`spec/agent-api/onboarding.md:195`）；去重路径列表 |
| 关闭不写入完成标记（FR-41-02） | 无 key 或点 X 关闭的用户，每次刷新都会重新弹出 | 明确 X 与遮罩的语义（等同"稍后再做"或保留提示），统一写入或统一不写入 |
| 重置入口与审计查看页缺失（FR-41-23） | 用户无法重新打开引导，审计无法被查看 | 增加设置页入口，复用 `resetOnboarding`（`scanner.ts:164-167`）与 `readAuditLog`（`retry.ts:266-274`） |
| `AUDIT_*` 配置无读取方（FR-41-24） | `.env.example` 中的后端地址、超时、开关与失败模式不生效；`AUDIT_ONBOARDING_RETRY_ENABLED` 的注释与变量名语义相反（`.env.example:80-81`） | 读取配置，或删除声明；统一注释语义 |
| 重试成功的 key 不关联（FR-41-17 与 `handleRetryTest`） | 错误阶段重试成功后，关联与审计状态不一致 | 让单 key 重试复用 `runTests` 中的关联逻辑（`OnboardingGuard.tsx:118-147`） |
| 未配置测试端点的 provider 误归类（FR-41-10） | openclaw 与 hermes 的 key 因 `unknown provider` 返回 status 0（`retry.ts:89-92`），页面却按网络超时展示解决步骤（`Guide.tsx:456`） | 为兼容 provider 配置端点，或明确显示"暂不支持测试" |
| 未知 provider 静默回落为 openai（`scanner.ts:139-140`） | 未知 key 被错误归入 openai 测试与展示 | 保留原值并标记为未知 |
| 解决步骤的文档链接固定为个别厂商（`retry.ts:26-81`） | 所有 provider 的失败都指向 OpenAI 或 Anthropic 页面 | 按 provider 选择链接 |
| 扫描异常时错误阶段显示"0 个 key"（`Guide.tsx:403-407`，`OnboardingGuard.tsx:93-95`） | 文案不准确 | 为扫描异常使用单独文案 |
| 界面文案全部硬编码中文（如 `Guide.tsx:85`、`:109`、`:373`） | 不随 I18nProvider 切换语言（`layout.tsx:74`） | 接入 i18n 字典 |
| 完成阶段的"关联完成"基于 mock 结果（`Guide.tsx:373`） | 与 AGENTS.md:22 的未接入状态规则冲突 | 在数据未接通时显示未接入状态 |
| 混合结果时失败 key 没有解决步骤与重试入口（FR-41-16、FR-41-17） | 部分成功、部分失败时，进入完成阶段，只显示计数与提示（`Guide.tsx:361-389`），失败的 key 看不到错误卡片、解决步骤与重试按钮，违反 REQ-ONB-004 AC-1 的"每个失败 key 都有错误卡片" | 让完成阶段为每个失败 key 渲染 `ErrorResolutionCard` 与单 key 重试按钮，或把混合结果也纳入错误阶段 |
| 测试不足（§7） | 无组件测试，测试使用真实计时，标题与代码不符 | 见 §7 |

## 7. 验收与测试

现有测试:

- `frontend/src/lib/onboarding/onboarding.test.ts` 共 11 个用例：scanAllDetectors 3 个（`:35`、`:53`、`:61`）；testKeyWithRetry 2 个（`:76`、`:96`）；ERROR_RESOLUTIONS 与 classifyStatus 2 个（`:129`、`:139`）；状态机 4 个（`:152`、`:157`、`:162`、`:167`）。
- 审计路径经 `frontend/vitest.setup.ts:183` 启动的 MSW 服务器响应，因此 `:120` 的 `audit-<uuid>` 断言只覆盖 MSW 分支，未覆盖 localStorage 回落分支。
- Rust 侧：`crates/domain-audit/src/lib.rs:1568`、`:1602`、`:1627` 测试领域命令的记录；`crates/domain-audit/tests/audit_integration.rs:827` 测试 `into_record_command` 的形态。

已通过静态核对确认:

- 文件存在、用例数量与断言位置如上；组件层面没有任何测试导入 `OnboardingGuard` 或 `OnboardingGuide`。
- 测试的计时方式：文件第 14 行注释写明使用 `vi.useFakeTimers()`，但测试体内未调用，`testKeyWithRetry` 用例依赖真实等待（`:96-124` 的超时设为 60 秒）。
- 用例标题 `ERROR_RESOLUTIONS` 写为 "5 error codes"（`:129`），实际定义了 6 个错误码（`retry.ts:26-81`）。
- 失败用例通过将 `Math.random` 固定为 0 强制失败（`:98-99`）；成功用例依赖随机性（`:83-93`）。

未验证:

- 运行测试结果本文件未核对（❓ 未核实）。
- 浏览器中环境变量提示的取值（FR-41-05）。
- 真实 provider 的连通性与错误分类（FR-41-14）。
- 审计写入的持久化与 HTTP 路径（FR-41-18、FR-41-20）。
- 1 秒内完成三类探测（REQ-ONB-001 AC-1）与 48 秒退避的实际等待时间。
- 组件交互（弹层关闭、"稍后再做"写入、单 key 重试）没有自动化测试覆盖。

## 8. 来源与裁决

| 源文档 | 吸收内容 | 与代码或其他源的差异 | 裁决 |
|---|---|---|---|
| `docs/architecture/2026-08-26-upgrade/adr/0042-onboarding-first-run.md` | 触发、三类探测、重试、上报与四项拍板（§1、§2） | §1.3 流程为 6 次尝试；§2 与 §1.4 写 encrypted_rust 及新建审计表；§1.1 写"扫描完成后才弹出"；代码为 5 次尝试、environment_var、先弹出 | 当前状态以代码为准；存储采用 environment_var，理由是探测结果不含明文，且 `OnboardingGuard.tsx:117` 与 `mocks/schemas/cli.ts:34-44` 的注释说明 encrypted_rust 需要明文 secret；弹层先开后扫，理由是 `OnboardingGuard.tsx:89-91` 注释说明空结果需要在弹层中呈现；重试目标采用 6 次尝试与 5 段退避（见下行） |
| `docs/architecture/2026-08-26-upgrade/spec/agent-api/onboarding.md` | 模块划分、错误码表、UI 结构、§6 接口契约 | §3.1 循环为 5 次尝试与代码一致，§3.2 表与 §1.2 时序却列出 48 秒段；§1.1 写"并行 OK"，代码为串行；§2.3 写 5 路径，实际 4 个不同路径（`scanner.ts:109`、`:112` 重复） | 现状按代码描述；退避与尝试次数的目标采用 §3.2 表与 ADR-0042 §1.3、REQ-ONB-003 AC-1、`basic-design.md` §12.4 及 `retry.ts:4` 注释的一致口径（5 次重试、5 段退避、共 6 次尝试），`types/onboarding.ts:71` 的注释 "5+" 也与之相容；§3.1 与 `onboarding.test.ts:113` 所反映的现状是差距，列入 §6；路径数记为 4 个 |
| `docs/architecture/2026-08-26-upgrade/adr/0043-audit-onboarding-failed.md` | 复用既有 `audit_audit_event` 表，新增 action，定义 POST 契约与前端回落 | 与 ADR-0042 §1.4 的"新表"表述冲突；代码无路由 | 采用复用既有表（ADR-0043 §2.1，新表数量为 0）；契约以本文件 §4.3 与 §4.2 为准；现状为 🟡 |
| `docs/requirements.md` §49（REQ-ONB-001 至 005，NG-001 至 005，§49.11 分期） | 需求 ID、验收条件、非目标、分期 | REQ-ONB-002 AC-3 写 encrypted_rust 与三字段保存，代码为 environment_var 且缺 agent_kind；REQ-ONB-005 AC-1 要求 localStorage 中有记录，代码在 POST 成功时不写 localStorage（`retry.ts:217-220`） | 保留需求 ID 与验收条件作为目标；优先级采用 §49.11 分期；存储模式与审计位置以本文件为准；REQ-ONB-005 AC-1 在生产回落路径下成立，在 MSW 开发模式下不成立 |
| `docs/basic-design.md` §12（3 层、状态机、6 错误码、DB 三类） | 组件分层与状态机 | §12.4 表含 48 秒段与 6 列尝试；§12.6 写 encrypted_rust；§12.8 写 11 个用例 | 与 ADR-0042 的裁决一致；`onboarding.test.ts` 的用例数量以 §7 为准 |
| `docs/architecture/2026-08-26-upgrade/adr/0044-phase2-3-mock-full.md`（`:25`、`:59`） | 声称 retry.ts 已接入真实 fetch | 代码 `retry.ts:99-105` 为随机 mock，真实请求在注释中（`:106-118`） | 代码为准；真实 fetch 列为 ⬜（FR-41-14） |
| `docs/WBS.md:9`、`:159` | 进度声明：§49 要件与首次启动前端标为已完成 100% | 与代码冲突（探测源无写入、关联不落库、测试为 mock） | 不作为状态依据；差距见 §6 |
| `AGENTS.md:22` | "未接通授权数据的功能须显示未接入状态"的界面诚实规则 | 与"关联完成"文案冲突 | 采用为 §6 差距判断的依据 |
| `.env.example:61-84` | AUDIT_* 变量清单与默认值 | 全仓无读取方；`AUDIT_ONBOARDING_RETRY_ENABLED` 注释与变量名语义相反（`:80-81`） | 按 ⬜ 记录（FR-41-24）；语义冲突列入 §6 |
| `frontend/src/mocks/handlers/audit.ts`、`cli.ts`、`providers-llm.ts`、`frontend/src/instrumentation.ts`、`frontend/next.config.js` | 运行时模拟与代理范围 | 生产环境不启动 MSW；rewrites 只代理 `/api/v1/*` | 作为现状证据；生产行为按无 MSW、无审计路由处理 |
| `frontend/e2e/diff-annotation.spec.ts:57-65` | 用完成标记绕过弹层的 e2e 写法 | 反映弹层会拦截交互 | 作为现状证据，不作为设计来源 |
| 其他同名或相近的"引导"相关文件（`docs/runtime-design.md:1793` 设备 Bootstrap；`docs/architecture/2026-11-14-ops-console/OPS-CONSOLE-INDEPENDENT-RELEASE-001.md:22` 运维控制台初始管理员；`crates/star-api-rest/src/auth/google.rs:64` 占位租户；`crates/star-saga/src/saga_step.rs:35` 业务 OnboardUser） | 同名或相近概念 | 指向其他功能（设备引导、运维、认证、业务 saga） | 搁置，不属于本功能 |
| `docs/plans/post-merge-development-plan-2026-09-02.md:291` | 把 OnboardingGuard 标为缺失 | 历史计划，与当前挂载状态不符 | 搁置，不作为现状依据 |
| `AGENTS.md` 修订历史行（如 v0.32 至 v0.34 的 onboarding 记录） | 历史提交记录 | 只记录提交与拍板过程，不描述当前功能 | 搁置，不作为事实来源 |
