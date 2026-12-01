# G08 设置、凭证与接入

> 状态摘要: `/settings` 外壳、高级设置四个标签、MCP、Skills、Plugins 的浏览器本地登记（带未接通标注）与 Hook 策略编辑器已在代码中实现；能力的服务端 CRUD、凭证服务的挂载与持久化、Hook 的工具调用阶段、PreToolUse 守卫在 bash、write、edit 上的接线、引导的真实连通性测试与审计写入仍未接通。

> 代码基线: 68ac4b8f; 核对方法: git reads at the baseline (paths and grep); 核对日期 2026-12-01.

## 1. 目标与边界

### 1.1 目标

1. 设置总览：`/settings` 以分组左导航承载账户、组织与权限、集成、扩展、开发者面板，并支持 `?tab=` 深链。
2. 能力配置：对 MCP 服务器、Skills、Plugins、Hook 策略、Mod 目录提供添加、启停、移除与配置。
3. 中性术语：连接类型 `stdio` / `sse` / `http`，作用域 `user` / `project`，健康状态 `unknown` / `connecting` / `healthy` / `error`。
4. 凭证：第三方模型与服务凭证以密文入库；明文只在写入请求中出现一次；列表与详情只返回掩码摘要；创建、取用、轮换、撤销写入 append-only 审计。
5. Hook 与守卫：Hook 规则以无代码 typed 方式编辑，发布后形成不可变版本，由 Rust evaluator 给出 `allow` / `deny` / `require_human` / `defer`；PreToolUse 守卫在工具调用前按危险模式库决策。
6. 首次引导：首次进入时探测本机 LLM key，关联到 Agent，连通性测试失败时重试，最终失败写入审计。
7. 未接入的能力显式标注为本地持久化或未接入，不以示例数据冒充真实状态（`AGENTS.md:22`）。

### 1.2 范围

范围内：

- `/settings` 及其 `?tab=` 分派、页内左导航、页内头部。
- `/settings/advanced` 与 `/settings/advanced/[tab]`（hooks、mcp、skills、plugins）。
- `/settings/api-keys`、`/settings/cli-profiles`、`/settings/credentials`。
- Agent 窗口的 API Key 弹窗，以及根布局的首次引导。
- Hook 策略的领域模型、evaluator 与 Group API 路由，Worktree 归档门禁，Run admission 接缝。
- PreToolUse 守卫（`scripts/automation/guardian`）及其在 console 与 dispatcher 中的接入。
- 凭证与 Key 存储：`crates/star-credential`、`crates/domain-cli`、`crates/domain-kms` 的端口。

范围外：

- 成员与身份、角色与权限、租户、个人资料业务（`frontend/src/components/settings/IdentityPanels.tsx`）。
- 总记忆（`frontend/src/components/settings/MemorySettingsPanel.tsx`）。
- `/settings/developer` 与 API、Webhook 的行为（开发者 API 功能，本文件只记录入口，见 `frontend/src/app/(app)/settings/page.tsx:105-106`）。
- 代码托管与自动化触发的业务数据。
- Lane 设置页（`frontend/src/app/(app)/lane/[laneId]/settings/page.tsx`，属 Lane 功能）。
- Star 自身登录凭证（`crates/domain-identity` 的 `Credential`，只存 hash）。
- 开发者 REST 入站鉴权（`crates/star-api-rest/src/middleware/auth.rs`，归开发者 API 功能）。
- OAuth、mTLS、IP 白名单、Redis 限流等 Phase 2+ 能力。

## 2. 用户与场景

| 角色 | 场景 | 主要入口 |
|---|---|---|
| 个人开发者 | 添加 MCP 服务器，登记 Skills 与 Plugins，启停 | `/settings?tab=mcp`；`/settings/advanced/mcp` |
| 项目或租户管理员 | 编辑 Project 基线 Hook 策略，保存草稿、发布、回滚 | `/settings/advanced/hooks` |
| Worktree 管理者 | 编辑 Worktree 覆盖规则（只能增加限制），查看生效版本与阻断摘要 | `/settings/advanced/hooks` |
| 安全与运维人员 | 查看 Hook 执行事件与 summary，了解覆盖范围（partial、unknown） | `/settings/advanced/hooks` |
| 开发者与 Agent 运维 | 为 Claude、Codex、Gemini 等 Agent 录入 API Key，选择存储模式，绑定到 Agent 标签 | 顶栏 Agent 窗口齿轮；`/settings/api-keys` |
| 配置维护者 | 查看内置 CLI Profile，启用、禁用、重命名 | `/settings/cli-profiles` |
| 首次使用者 | 启动时探测本机 LLM key，测试通过后关联到 Agent | 根布局引导弹层 |
| 任意用户 | 通过左导航或深链切换面板 | 顶栏齿轮；右上角用户菜单；`/settings?tab=<id>` |

## 3. 需求

优先级 P0 为核心，P1 为重要，P2 为扩展。源文档中的 MVP、V1、V2 分期映射为 P0、P1、P2（见 §8）。表中仅写文件名的引用，指向 §5 中同名模块的完整路径，或同一行前文给出的目录。

### 3.1 设置壳与入口

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-08-01 | 左导航 5 组：账户、组织与权限、集成、扩展、开发者 | P1 | 🟡 | 代码为 6 组，多出 Agent 组：`frontend/src/app/(app)/settings/page.tsx:61-111`（Agent 组 `:70-75`）；页头注释仍写"5 组"（`:14-15`） |
| FR-08-02 | 左导航每个条目都有面板或跳转目标 | P1 | ✅ | 导航 `page.tsx:180-201`；分派 `:220-252`；未实现面板的条目使用 `StubPanel`，`:124-140`、`:242-251` |
| FR-08-03 | 默认面板为 MCP 服务器；`?tab=` 深链与旧 tab 名映射 | P1 | 🟡 | 映射表 `page.tsx:142-164`；读取 `:168-172`；未映射值回落到 MCP `:173`。映射表不含 `permissions`、`members`、`workspace`、`integrations` |
| FR-08-04 | 页内搜索设置与开发者模式开关 | P2 | ⬜ | `page.tsx:212-217` 两个按钮无 `onClick`，无状态 |
| FR-08-05 | 顶栏与用户菜单的设置入口 | P1 | ✅ | 顶栏齿轮 `frontend/src/components/AppHeader.tsx:131`；用户菜单 `frontend/src/components/UserMenu.tsx:352` |
| FR-08-06 | 用户菜单"个人资料"入口有效 | P2 | 🟡 | 入口指向 `/settings/profile`（`UserMenu.tsx:343`），`frontend/src/app` 下无 profile 路由（`git ls-tree` 检索无结果）；页内 `?tab=profile` 可用（`page.tsx:226-227`） |

### 3.2 高级设置与能力登记

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-08-07 | 高级设置四个并列标签 skills、hooks、mcp、plugins；`/settings/advanced` 重定向到 hooks；未知 tab 返回 404 | P0 | ✅ | 标签数组与导航 `frontend/src/app/(app)/settings/advanced/layout.tsx:37-42`、`:55-74`；重定向 `frontend/src/app/(app)/settings/advanced/page.tsx:12`；分派与 404 `frontend/src/app/(app)/settings/advanced/[tab]/page.tsx:37-41` |
| FR-08-08 | MCP、Skills、Plugins 面板标注"未接通，仅保存在本浏览器 localStorage" | P1 | ✅ | 状态条 `frontend/src/app/(app)/settings/advanced/[tab]/CapabilityConnectionStatus.tsx:27-41`；调用 `McpSettingsPanel.tsx:81`、`SkillsPluginsPanels.tsx:53`、`:155` |
| FR-08-09 | 能力配置以浏览器本地持久化，刷新后保留 | P1 | ✅ | 键 `frontend/src/lib/settings/capabilityRegistry.ts:76`；写入 `:161-168`（`persistRegistry`）；设置页面板写入 `frontend/src/components/settings/McpSettingsPanel.tsx:151` |
| FR-08-10 | 高级面板登记 MCP 服务器，支持启停与移除 | P0 | ✅ | 新增 `frontend/src/app/(app)/settings/advanced/[tab]/McpSettingsPanel.tsx:63`；启停 `:240`；移除 `:254`；注册表 `capabilityRegistry.ts:193-198` |
| FR-08-11 | 连接类型 `stdio`、`sse`、`http` | P1 | 🟡 | 注册表类型含三种 `capabilityRegistry.ts:31`；设置页面板仅 `stdio` 与 `http`：`frontend/src/components/settings/McpSettingsPanel.tsx:74`、`:343` |
| FR-08-12 | 作用域 `user`、`project` | P1 | 🟡 | 类型 `capabilityRegistry.ts:32`，服务器字段 `:43`；设置页 MCP 面板无 scope 字段（`frontend/src/components/settings/McpSettingsPanel.tsx` 检索 scope 无命中） |
| FR-08-13 | 健康徽章 `unknown`、`connecting`、`healthy`、`error` 与 `last_error` | P1 | 🟡 | 四种图标 `frontend/src/app/(app)/settings/advanced/[tab]/McpSettingsPanel.tsx:194-197`；写入只产生 `unknown` 与 `last_error: null`（`capabilityRegistry.ts:198-199`），无更新路径 |
| FR-08-14 | 客户端健康探测：HEAD 失败或 405 回退 GET，超时，认证头 | P2 | 🟡 | `frontend/src/components/settings/McpSettingsPanel.tsx:191-195`（认证头）、`:200`（超时）、`:204-212`（HEAD、GET）；仅在浏览器内执行 |
| FR-08-15 | 服务端健康检查（异步回写）与能力 REST CRUD（`/api/v1/capabilities/*`） | P1 | ⬜ | `crates/star-api-rest/src` 无 `capabilities`、`mcp-servers` 路由（`git grep` 无命中）；注册表 API 仅 `add`、`remove`、`toggle`（`capabilityRegistry.ts:192-270`），无 PATCH |
| FR-08-16 | MCP 移除需确认 | P1 | 🟡 | 设置页有确认 `frontend/src/components/settings/McpSettingsPanel.tsx:495`（`window.confirm`）；高级面板直接删除 `frontend/src/app/(app)/settings/advanced/[tab]/McpSettingsPanel.tsx:254` |
| FR-08-17 | 连接参数校验：名称、URL 或命令、超时 1000–60000 毫秒 | P1 | 🟡 | 设置页校验 `frontend/src/components/settings/McpSettingsPanel.tsx:158-174`、`:273-274`；高级面板仅校验名称与命令 `frontend/src/app/(app)/settings/advanced/[tab]/McpSettingsPanel.tsx:54-61` |
| FR-08-18 | 认证方式 bearer、api_key 与凭据字段 | P2 | 🟡 | 认证值字段 `frontend/src/components/settings/McpSettingsPanel.tsx:81`、`:94`；整体写入 localStorage `:151`；请求头 `:191-195`；高级 `McpServerConfig` 无认证字段（`capabilityRegistry.ts:35-48`） |
| FR-08-19 | MCP 官方目录与"已连接"徽标 | P2 | ⬜ | 目录常量 `frontend/src/app/(app)/settings/page.tsx:113-120` 未被渲染；基线无"已验证"标签（`git grep` 无命中） |
| FR-08-20 | Skills 列表、新增、启停、移除；名称、版本、描述、作用域字段 | P1 | ✅ | 组件 `frontend/src/app/(app)/settings/advanced/[tab]/SkillsPluginsPanels.tsx:32`；新增 `:47`；启停 `:110`；移除 `:114` |
| FR-08-21 | Skills 从 URL 或 JSON 安装，并支持 configSchema | P2 | 🟡 | 设置页 `frontend/src/components/settings/SkillsSettingsPanel.tsx:160`（`fetchSkillFromUrl` 函数）；configSchema 未核实；高级面板无此功能 |
| FR-08-22 | Skills 卸载二次确认 | P2 | 🟡 | 设置页确认弹窗符号 `frontend/src/components/settings/SkillsSettingsPanel.tsx:542`（`UninstallConfirmModal`）；高级面板直接删除 `frontend/src/app/(app)/settings/advanced/[tab]/SkillsPluginsPanels.tsx:114` |
| FR-08-23 | Skills 官方目录 | P2 | ❓ | 设置页目录提示与提交禁用的行号未逐行核实（`frontend/src/components/settings/SkillsSettingsPanel.tsx`）；需打印该文件相关段落后确认 |
| FR-08-24 | Skill 生命周期 draft、active、deprecated、archived；SKILL.md 五字段模板；local、server、workspace 三级作用域 | P0 | ⬜ | 注册表 `capabilityRegistry.ts:50-58` 的 `SkillEntry` 仅含 `enabled` 与 `scope`；作用域 `:32` 仅 `user` 与 `project`；基线无 SKILL.md 读写代码，`docs/skills` 不存在 |
| FR-08-25 | Skill 按 (title, description) 关键词匹配，自动加载进入 Agent 上下文 | P0 | ⬜ | 基线检索 `SkillMatcher`、`skill_match`、`SKILL.md` 在 crates、frontend、scripts 中无代码命中（`scripts/automation/hooks/__init__.py:24` 仅为注释） |
| FR-08-26 | 独立 Skill CLI 注册表（in-memory MVP） | P2 | 🟡 | `crates/star-cli/src/skill_registry.rs:122`（`pub(crate) struct SkillRegistry`）、`:202`（`list_for_agent`）、`:210`（`remove`）；仅 crate 内可见，不对外暴露 |
| FR-08-27 | Plugins 新增、启停、移除；权限 chip；权限字符串以逗号或空白分隔 | P1 | ✅ | 组件 `frontend/src/app/(app)/settings/advanced/[tab]/SkillsPluginsPanels.tsx:126`；解析 `:147`（`split(/[,\s]+/)`）；chip `:214-219`；启停 `:224`；移除 `:228` |
| FR-08-28 | 插件运行时隔离与执行 | P1 | ⬜ | 无执行代码；设置页插件面板为本地预览数据 `frontend/src/components/settings/IntegrationPanels.tsx:129-131`，启停只改界面状态 |
| FR-08-29 | `/settings` 集成面板组 7 个 tab 可切换 | P2 | 🟡 | `frontend/src/components/settings/IntegrationPanels.tsx:540-548`：`active` 受控时点击 tab 只回调 `onActiveChange`，面板不切换；`frontend/src/app/(app)/settings/page.tsx:240` 未传 `onActiveChange` |

### 3.3 Hook 策略与 PreToolUse 守卫

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-08-30 | Hook 配置唯一入口位于高级设置的 Hooks 标签 | P0 | 🟡 | 规则 `AGENTS.md:22`（"Hook 配置必须沿用既有'高级设置 → Hooks'选项卡"）；设置页仍渲染 `HooksSettingsPanel`（`page.tsx:234-235`），写入 localStorage 键 `star-hooks`（`frontend/src/components/settings/HooksSettingsPanel.tsx:53`） |
| FR-08-31 | 策略编辑器的决策 Deny、RequireHuman、Defer；阶段 BeforeRunAdmission、BeforeWorktreeArchiveCleanup | P0 | ✅ | 决策 `frontend/src/app/(app)/settings/advanced/[tab]/HookPolicyPage.tsx:128-132`；阶段 `:135-138` |
| FR-08-32 | Run admission 阶段仅在服务端 producer 能力为真时可选 | P0 | 🟡 | UI 门禁 `HookPolicyPage.tsx:611`（`runAdmissionEnabled`）、`:854-855`（禁用并标注"producer 未安装"）；trait 默认值 `crates/star-api-rest/src/group_api/cli_sessions.rs:254-258`，门禁 `:556`；仓内无返回 true 的实现 |
| FR-08-33 | 草稿保存带 CAS；发布与回滚生成新版本；发布仅限 tenant_admin、project_admin | P0 | ✅ | 路由 `crates/star-api-rest/src/group_api/hook_policies.rs:301-343`（10 条）；发布角色门禁 `:865-869`；版本冲突 `:1072`、`:1105`、`:1132` |
| FR-08-34 | 无宿主认证时不显示策略样例、不发起读写 | P0 | ✅ | 仅在 run-directory session 存在时挂载 `frontend/src/app/providers.tsx:54-59`；`frontend/src/lib/group/groupProjection.tsx:104-106`；需要宿主认证提示 `frontend/src/app/(app)/settings/advanced/[tab]/HookPolicyPage.tsx:530-537` |
| FR-08-35 | Hook 策略服务端路由与持久化：Project 基线与 Worktree 有效策略 | P0 | 🟡 | 路由 `hook_policies.rs:301-343`；合并 `crates/star-api-rest/src/group_api.rs:827`；迁移 `db/migrations/2026-09-30-multica-hook-policy.sql` 存在；目标环境迁移应用状态 ❓ |
| FR-08-36 | Hook 执行事件只读列表、summary、显式 partial coverage | P0 | 🟡 | 覆盖文案 `HookPolicyPage.tsx:776`、`:793-794`（"未接入范围不按 0 次处理"）；仅 archive 阶段接入（`crates/domain-hook/src/lib.rs:96-101` 与页面文案） |
| FR-08-37 | Rust evaluator 为纯函数，输出 allow、deny、require_human、defer；无效或超界策略 fail-closed | P0 | ✅ | 决策枚举 `crates/domain-hook/src/lib.rs:105-113`；`evaluate` `:548`；策略大小上限校验 `:373-376`；版本与上界常量 `:80-92` |
| FR-08-38 | 内置安全基线始终装载，用户策略不能禁用、覆盖或放宽 | P0 | 🟡 | 基线原因码 `domain-hook/src/lib.rs:120`；自定义规则不得输出 Allow `:280`；工具调用、validation、review 无内置规则（`:96-101` 仅两个阶段） |
| FR-08-39 | Worktree 归档与清理在 Domain Command 事务内调用 evaluator，结果写入审计投影 | P0 | ✅ | 调用 `crates/star-api-rest/src/group_api/worktrees.rs:713`；投影 `:734`；函数 `:1214-1229`（`evaluate_hook` 于 `:1229`）；阶段 `:1188` |
| FR-08-40 | Hook 阶段覆盖工具调用前后、validation 前后、review 与 complete | P0 | ⬜ | `crates/domain-hook/src/lib.rs:96-101` 的 `HookPhase` 仅两个变体 |
| FR-08-41 | PreToolUse 规则库 15 条：BLOCK 8、ASK 5、WARN 2 | P0 | ✅ | `scripts/automation/guardian/rules/pre_tool_use_rules.json`（level 计数 BLOCK 8、ASK 5、WARN 2）；决策枚举 `scripts/automation/guardian/pre_tool_use_guard.py:22-27` |
| FR-08-42 | 对 bash、write、edit 工具调用按规则扫描 | P0 | 🟡 | 扫描目标提取 `pre_tool_use_guard.py:63`；运行时调用方仅 `run_script`（`scripts/automation/console_server.py:267-272`）与 `mcp_dispatch`（`scripts/automation/dispatcher.py:260-265`），无 bash、write、edit 调用方 |
| FR-08-43 | ASK 走 ask_user；WARN 注入 system_reminder | P0 | 🟡 | dispatcher 中 ASK 在无 ask_user 集成时按 BLOCK 处理 `dispatcher.py:273-280`；console 中 ASK、WARN 仅注释，无动作（`console_server.py:278-279`）；WARN 无注入路径 |
| FR-08-44 | 守卫 fail-closed：规则不可用、评估异常、审计写失败 | P0 | 🟡 | 守卫内部 `pre_tool_use_guard.py:153-158`、`:167-172`、`:193-196` 均返回 BLOCK；dispatcher `dispatcher.py:284-288` fail-closed；console `console_server.py:282-284` fail-open |
| FR-08-45 | 每次守卫决策写入 append-only 审计 | P0 | 🟡 | 写入 `pre_tool_use_guard.py:177-192`；`scripts/automation/guardian/audit_logger.py:54`（`AuditLogger`）、`:74-83`（append 模式）、`:91`（query）；append-only 的权限层未核实 |
| FR-08-46 | 规则文件变更热更新 | P1 | 🟡 | `scripts/automation/guardian/rule_database.py:108`（`enable_watcher` 默认 True）、`:167`（`reload`）、`:180`（watcher）；dispatcher `dispatcher.py:255` 与 console `console_server.py:53` 使用 `enable_watcher=False` |
| FR-08-47 | Hook 注册中心、内置 Hook 装载（Python 兼容侧）与 14 类事件词汇 | P2 | ❓ | `scripts/automation/hooks/registry.json`、`builtin_hook_loader.py`、`event_emitter.py` 未逐行核实，需确认条目与事件枚举 |

### 3.4 Mod 目录

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-08-48 | Mod 目录浏览与本地安装（本地模拟）；从文件安装；用模板新建 | P2 | 🟡 | 本地常量模拟官方目录 `frontend/src/components/settings/ModDirectory.tsx:37`；已安装列表为 `useState`，刷新即丢（`:63`）；模板新建 `:99-108` |
| FR-08-49 | Mod 官方与自定义双源切换 | P1 | ⬜ | `ModDirectory.tsx` 无源切换；切换按钮只存在于未被渲染的 `ModPanel`（`frontend/src/app/(app)/settings/page.tsx:264-284`） |
| FR-08-50 | Mod 表含启用列，可启停 | P1 | ⬜ | `ModDirectory.tsx` 检索 启用、enabled、toggle 无命中 |
| FR-08-51 | Mod 在隔离运行时执行，只能使用声明的能力；隔离说明 | P1 | ⬜ | 隔离说明文案只在未渲染的 `page.tsx:316-320`；无 Mod 执行代码 |
| FR-08-52 | Mod 面板的本地预览标注 | P1 | ✅ | 声明 `ModDirectory.tsx:21`；徽标块 `:120` |

### 3.5 凭证与 API Key

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-08-53 | 凭证明文只在写入请求中出现一次；入库前经 KMS 信封加密，密文落库 | P0 | 🟡 | 存储入口 `crates/star-credential/src/lib.rs:202`（`store`）；服务路由未挂载（见 FR-08-62）；Next 路由回显请求体 `frontend/src/app/api/api-keys/route.ts:19-22` |
| FR-08-54 | 列表与详情只返回掩码摘要，不含 secret | P0 | 🟡 | Next 路由返回 `MOCK_API_KEYS`（`route.ts:15-17`）；页面类型含掩码 `frontend/src/app/(app)/settings/api-keys/page.tsx:22`；页面示例为常量 `:29` |
| FR-08-55 | 凭证的新增、轮换、撤销与审计查看界面与接口 | P0 | 🟡 | 界面 `frontend/src/app/(app)/settings/credentials/page.tsx:88`（新增）、`:152`（审计）、`:158`（轮换）、`:165`（撤销）、`:77-78`（撤销确认）；客户端 `frontend/src/lib/api/credentials.ts:6`（`/api/v2`）；`frontend/next.config.js:53-54` 只代理 `/api/v1`；服务路由 `crates/star-credential/src/api.rs:59-69` 未挂载 |
| FR-08-56 | 轮换生成新密文，旧记录标记 deprecated，弃用记录可回退取用 | P1 | 🟡 | `crates/star-credential/src/lib.rs:334`（`rotate`）、`:260`（`retrieve`）；轮换写入内存，未写数据库（未核实行号细节） |
| FR-08-57 | 撤销只标记不物理删除，撤销后不可解密 | P1 | 🟡 | `crates/star-credential/src/lib.rs:372`（`revoke`） |
| FR-08-58 | 创建、取用、轮换、撤销各写一条 append-only 审计事件 | P1 | ⬜ | `crates/star-credential/src/lib.rs` 的 `store`、`retrieve`、`rotate`、`revoke` 无审计调用（`git grep append_audit` 在 lib.rs 无命中） |
| FR-08-59 | 凭证按 tenant_id 隔离，tenant_id 必填 | P0 | 🟡 | 按租户过滤 `crates/star-credential/src/lib.rs:410`（`list`）；租户来自构造期值 `api.rs:35-36`（注释称 PoC 用 header） |
| FR-08-60 | Provider 覆盖四个必备 LLM（openai、claude、gemini、minimax）及 OpenClaw、Hermes、KMS | P0 | 🟡 | 枚举 `crates/star-credential/src/lib.rs:30-49`，含 `LlmOpenAi`、`LlmAnthropic`、`LlmGoogle`、`LlmGitHubCopilot`，无 minimax；必备清单含 minimax `frontend/src/components/agent-windows/AgentSettingsModal.tsx:68` |
| FR-08-61 | API Key 双存储模式：加密存库（encrypted_rust）与仅存环境变量名（environment_var） | P0 | 🟡 | 模式枚举 `crates/domain-cli/src/lib.rs:80-84`；`new_encrypted` `:123`；`new_env_var` `:141`；`add_env_var_key` 校验变量存在 `:576-584`；弹窗模式 `AgentSettingsModal.tsx:65`；运行路径未接入（见 FR-08-65） |
| FR-08-62 | 凭证服务挂载到服务端并带鉴权 | P0 | ⬜ | `crates/star-credential/src/api.rs:59-69` 的 `router()` 无调用方，无 crate 依赖 star-credential；`crates/star-api-rest/src/lib.rs:143` 挂载 `auth_layer_stub`，`middleware/auth.rs:23-31` 为 pass-through |
| FR-08-63 | tenant_id 与 user_id 来自请求身份，不来自构造期常量 | P0 | 🟡 | `api.rs:35-36`（PoC 注释）；`frontend/src/components/OnboardingGuard.tsx:42` 与 `frontend/src/lib/onboarding/retry.ts:260-263` 硬编码租户 |
| FR-08-64 | API Key 与 Agent 标签或 CLI Profile 绑定 | P1 | 🟡 | 领域侧 Profile 指向 Key：`crates/domain-cli/src/lib.rs:210`（`api_key_id`）；领域 `ApiKey` 无 agent 字段，前端字段 `agent_id` 与 `cli_profile_id` 由弹窗与引导写入，两套模型不一致 |
| FR-08-65 | 运行时取用 Key：解析并注入 CLI 环境或 HTTP 鉴权头 | P0 | ⬜ | `CliAdapter` trait `crates/domain-cli/src/lib.rs:475` 无实现；`resolve_key` `:604-625` 仅测试调用（`:893`、`:906`） |
| FR-08-66 | CLI Profile 列表、启用、禁用、重命名 | P1 | 🟡 | 页面常量 `frontend/src/app/(app)/settings/cli-profiles/page.tsx:29`；本地 state `:40`；重命名 `:97`；启停 `:106`；后端 `CliService` 为内存实现 `crates/domain-cli/src/lib.rs:526`、`:534`、`:550` |
| FR-08-67 | 新建 CLI Profile 并持久化 | P1 | ⬜ | "新 Profile"按钮无处理函数 `cli-profiles/page.tsx:55`；自定义区固定显示 0 条 `:119-121` |
| FR-08-68 | Agent 窗口齿轮打开 API Key 弹窗，按标签列出、新增、删除 Key | P1 | 🟡 | 存储模式与必备清单 `frontend/src/components/agent-windows/AgentSettingsModal.tsx:65-68`；必填校验 `:200-205`；数据来自页面侧夹具，持久化未接入 |
| FR-08-69 | 明文不进入日志、错误消息与前端持久化 | P0 | 🟡 | 反例：Next 路由 POST 回显请求体（含 `secret` 字段）`frontend/src/app/api/api-keys/route.ts:19-22`；前端凭证 store 只保存环境变量名（未逐行核实） |
| FR-08-70 | KMS 端口：generate_dek、encrypt、decrypt、rotate_dek、health | P0 | 🟡 | 端口 `crates/domain-kms/src/lib.rs:167-195`（`KmsClient`）；本地实现 `:239`（`LocalMockKms`）、`:280-415` |
| FR-08-71 | 生产 KMS 适配器（Vault、AWS KMS）；KmsKey 聚合与删除前轮换 | P0 | ⬜ | `KmsMode` 仅为枚举 `crates/domain-kms/src/lib.rs:213-219`；`KmsProvider` trait `crates/domain-kms/src/provider_contract.rs:350` 无生产实现；无 KmsKey、SecretString 类型 |
| FR-08-72 | identity.credential 统一凭证表（7 类型、owner XOR、RLS） | P1 | ⬜ | `db/migrations/` 无对应 DDL（`git grep` 无命中）；设计文档 `docs/data-design/ipa-detail/tables/identity_credential.md` 存在 |
| FR-08-73 | 凭据与 API Key、CLI 配置从设置与用户菜单可达 | P2 | ✅ | 导航项 `frontend/src/app/(app)/settings/page.tsx:66-67`；用户菜单 `frontend/src/components/UserMenu.tsx:219`、`:231` |
| FR-08-74 | 凭证管理页 `/settings/credentials` 有导航入口 | P2 | ⬜ | 设置导航无该项（`page.tsx:63-68`）；用户菜单无该路径（`UserMenu.tsx`） |
| FR-08-75 | 请求失败与空列表区分显示 | P1 | ⬜ | `credentials/page.tsx:116-119` 只分 `isLoading` 与空数组，无错误分支 |

### 3.6 首次启动与引导

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-08-76 | 首次进入任意页面自动弹出引导，由根布局全局挂载 | P0 | ✅ | `frontend/src/app/layout.tsx:22`（import）、`:111`（`<OnboardingGuard />`，位于 `<Providers>` 内 `:78`） |
| FR-08-77 | 完成或跳过后不再自动弹出；提供重置入口 | P0 | 🟡 | 标记 `frontend/src/lib/onboarding/scanner.ts:145-158`；`resetOnboarding` `:164` 无 UI 调用方（`onboarding.test.ts:153`、`:170` 仅测试） |
| FR-08-78 | 三类探测器并行扫描，按 provider 与 label 去重 | P0 | 🟡 | 入口 `scanner.ts:19`（`scanAllDetectors`）；三类声明 `:5-7`；去重逻辑未逐行核实 |
| FR-08-79 | 读取 localStorage `star:api-keys` 中已存 key 的元数据 | P0 | 🟡 | 读取 `scanner.ts:41`、`:44-66`；产品代码无写入方（`star:api-keys` 仅出现在 scanner 与测试中） |
| FR-08-80 | 环境变量提示只检测变量存在，不输出取值 | P0 | 🟡 | `scanner.ts:84-98`：以 `process.env[varName] === "true"` 判断，不输出取值；浏览器构建的注入方式未核实 |
| FR-08-81 | IDE 残留探测器读取常见编辑器的 LLM 配置路径 | P1 | ⬜ | `scanner.ts:105-118` 直接返回空数组 |
| FR-08-82 | 列出检测到的 key；每个 key 选择关联 agent 或"暂不关联"；未选择时确认禁用；4 必备 provider 标记"必备" | P0 | ✅ | 确认禁用 `frontend/src/lib/onboarding/Guide.tsx:178`；必备标记 `:236`、`:259`；暂不关联 `:288` |
| FR-08-83 | 关联结果写入 ApiKey，携带 agent_id、cli_profile_id、agent_kind | P1 | 🟡 | `frontend/src/components/OnboardingGuard.tsx:130-135`（`agent_id`、`cli_profile_id` 已赋值，`agent_kind` 未赋值）；`:137-138` POST `/api/api-keys`；`frontend/src/app/api/api-keys/route.ts:21-22` 只校验并回显 201，不存储 |
| FR-08-84 | 4 必备 provider（openai、claude、gemini、minimax）的连通性测试端点映射 | P0 | 🟡 | 映射 `frontend/src/types/onboarding.ts:146-160`（openai、claude、gemini）；其他 provider 返回 `unknown provider`（`frontend/src/lib/onboarding/retry.ts:89-92`） |
| FR-08-85 | 测试失败后共 5 次尝试，退避 3、6、12、24、48 秒；单次测试 10 秒超时 | P0 | 🟡 | 次数与退避表 `frontend/src/types/onboarding.ts:106-114`（`MAX_RETRY_ATTEMPTS` 为 5）；循环 `retry.ts:146-192`，实际 4 段等待，48 秒段不可达（`:192`）；10 秒计时 `:158-161`，但 `testKeyOnce` 不接收信号也不发起请求（`:84-87`、`:101-104` 为随机模拟） |
| FR-08-86 | 重试过程展示当前 attempt 与下次重试秒数 | P0 | ✅ | 进度 `retry.ts:148-155`；展示 `Guide.tsx:343` |
| FR-08-87 | 对 provider 发起真实连通性测试 | P1 | ⬜ | `retry.ts:99-105` 以 `Math.random()` 决定结果，约 10% 返回 401（`:102-104`） |
| FR-08-88 | 按 HTTP 状态分类为 6 类错误码，每类给出解决步骤、文档链接与 curl 测试命令 | P0 | 🟡 | 错误码联合类型 `frontend/src/types/onboarding.ts:117`；分类 `Guide.tsx:416-417`；解决步骤 `:464`；curl `:482-489` |
| FR-08-89 | 全部失败进入错误阶段，列出失败 key；失败 key 可单独重试 | P0 | 🟡 | 错误阶段文案 `Guide.tsx:407-410`；单 key 重试按钮 `:435`；混合结果的呈现未核实 |
| FR-08-90 | 最后一次失败写入审计：先 POST 后端，失败则回落 localStorage | P0 | 🟡 | POST `frontend/src/lib/onboarding/retry.ts:211-216`；回落 `:221-225`；生产环境无该路由（`frontend/next.config.js:53-54` 只代理 `/api/v1`）；MSW 仅在 `NEXT_PUBLIC_API_MOCKING=enabled` 时启用（`frontend/src/instrumentation.ts:11`，开发 mock `frontend/src/mocks/handlers/audit.ts:32`） |
| FR-08-91 | 审计负载不含明文 key 或 secret | P0 | ✅ | 负载字段 `retry.ts:201-209` 不含 secret 与 preview |
| FR-08-92 | 后端将失败审计写入既有 audit 表（T 类、追加写、按 tenant 隔离） | P1 | 🟡 | 领域命令 `crates/domain-audit/src/lib.rs:826`（`RecordOnboardingFailedCommand`）、`:849`（`into_record_command`）；无 HTTP 路由，基线中 `onboarding-failed` 仅见于前端与测试 |
| FR-08-93 | tenant_id 由调用上下文注入 | P0 | 🟡 | 默认值硬编码 `OnboardingGuard.tsx:36-42`；根布局未传参 `layout.tsx:111`；审计负载内硬编码 `retry.ts:260-263` |
| FR-08-94 | 提供 env-hint 与 test-key 后端接口 | P1 | ⬜ | `crates/star-api-rest/src` 与 `frontend/src/app/api` 无对应路由（`git grep` 无命中） |
| FR-08-95 | 提供失败审计查看页 | P2 | ⬜ | `readAuditLog`（`retry.ts:267`）无调用方；设置目录下无审计页 |
| FR-08-96 | `AUDIT_*` 环境变量影响审计后端地址、超时、开关与失败模式 | P1 | ⬜ | `.env.example:69-84` 声明；`crates`、`frontend/src`、`scripts` 无读取方（`git grep` 无命中） |

### 3.7 开发者模式入口（原型）

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-08-97 | 开发者模式总开关；开启后顶栏显示标记，并出现调试入口 | P2 | ⬜ | 切换按钮无状态与处理 `frontend/src/app/(app)/settings/page.tsx:212-214`；调试工具入口指向 `/settings/developer`（`page.tsx:106`、`:248`） |

## 4. 设计

### 4.1 概念模型

- 设置壳（Settings Shell）：左导航分组，主区按 `?tab=` 分派到面板。
- 能力（Capability）：MCP 服务器、Skill、Plugin、Mod、Hook 策略。前两类在浏览器本地登记，服务端接口未接入。
- 注册表（Capability Registry）：`frontend/src/lib/settings/capabilityRegistry.ts` 以 localStorage 保存 MCP、Skill、Plugin 三类条目，对外提供 `add`、`remove`、`toggle`。
- Hook 策略（Hook Policy）：Project 基线与 Worktree 覆盖规则。经发布形成不可变版本。Rust evaluator 给出决策。内置安全基线总是装载。
- 守卫（PreToolUse Guard）：Python 侧规则库与决策路由，BLOCK、ASK、WARN、PASS 四级，优先级 BLOCK > ASK > WARN > PASS（`pre_tool_use_guard.py:30-32`）。
- 凭证（Credential）与 API Key：凭证以密文入库，API Key 有加密与环境变量两种模式，Profile 绑定 Key。
- 引导（Onboarding）：根布局覆盖层，四阶段流程，不是路由。

### 4.2 数据模型

| 实体 | 关键字段 | 存储 | 证据 |
|---|---|---|---|
| MCP 服务器配置 | id、name、transport（stdio/sse/http）、scope（user/project）、health、last_error、command、url | localStorage `star-capability-registry:v1` | `capabilityRegistry.ts:31-48`、`:76` |
| Skill 条目 | id、name、version、scope、enabled、description | 同上 | `capabilityRegistry.ts:50-58` |
| Plugin 条目 | id、name、version、permissions、enabled | 同上 | `capabilityRegistry.ts:59-68` |
| Hook 策略（Project 基线、Worktree 覆盖） | policy、producer_capabilities.run_admission、version（CAS） | 数据库（迁移 `db/migrations/2026-09-30-multica-hook-policy.sql`） | `hook_policies.rs:301-343`；`HookPolicyPage.tsx:611` |
| 凭证（Credential） | credential_id、tenant_id、provider、status（active、deprecated、revoked）、密文 | 内存索引与 SQLite 表（服务未挂载） | `crates/star-credential/src/lib.rs:30-49`、`:202`、`:372`、`:410` |
| ApiKey | id、mode（EncryptedRust、EnvironmentVar）、env_var_name、preview（掩码） | 领域模型；前端夹具 | `crates/domain-cli/src/lib.rs:80-120`；`frontend/src/mocks/schemas/cli.ts:16` |
| CliProfile | id、name、enabled、api_key_id | 内存（`CliService`） | `crates/domain-cli/src/lib.rs:193-210`、`:507` |
| 检测到的 Key（DetectedKey） | id、provider、label、preview、source、env_var_name | 只在内存中 | `frontend/src/lib/onboarding/scanner.ts:19`、`:41-66` |
| 守卫审计事件 | ts、session_id、tool、tool_args_hash、args_excerpt、decision、rule_id、reason、latency_ms | JSON Lines 追加写 | `pre_tool_use_guard.py:177-192`；`audit_logger.py:74-83` |

### 4.3 接口（routes、APIs、ports）

| 接口 | 形式 | 状态 | 证据 |
|---|---|---|---|
| Hook 策略 Group API（10 条） | REST，`/api/v1` 下的 group 路由，权限键 `hook:read`、`hook:write`、`hook:publish` | ✅ | `crates/star-api-rest/src/group_api/hook_policies.rs:301-343`、`:851-853`；合并 `group_api.rs:827` |
| 能力 REST（`/api/v1/capabilities/*`） | REST | ⬜ | 基线无路由 |
| 凭证 API（`/api/v2/credentials/*`：import、export、rotate、revoke、audit） | REST，未挂载 | ⬜ | `crates/star-credential/src/api.rs:59-69` |
| 前端凭证客户端 | `fetch` 到 `/api/v2` | 🟡（无路由、无代理） | `frontend/src/lib/api/credentials.ts:6`、`:65`；`frontend/next.config.js:53-54` |
| Next API Key 路由 | GET、POST，夹具 | 🟡 | `frontend/src/app/api/api-keys/route.ts:15-23` |
| Next CLI Profile 路由 | 夹具 | 🟡 | `frontend/src/app/api/cli-profiles/route.ts`、`[id]/route.ts` |
| 审计 `POST /api/audit/onboarding-failed` | 开发 mock | 🟡 | `frontend/src/mocks/handlers/audit.ts:32` |
| env-hint 与 test-key 接口 | REST | ⬜ | 基线无路由 |
| 守卫调用点 | Python 函数调用 `PreToolUseGuard.evaluate` | 🟡 | `scripts/automation/console_server.py:267-272`；`scripts/automation/dispatcher.py:260-265` |
| KMS 端口 `KmsClient` | Rust trait | 🟡 | `crates/domain-kms/src/lib.rs:167-195` |
| CLI 适配器端口 `CliAdapter` | Rust trait | ⬜ | `crates/domain-cli/src/lib.rs:475`，无实现 |

### 4.4 状态机与关键流程

Hook 策略版本：草稿保存使用 CAS（不匹配返回冲突，`hook_policies.rs:1105`、`:1132`）；发布生成新的不可变版本并要求 `tenant_admin` 或 `project_admin`（`:865-869`）；回滚生成新版本；策略版本冲突返回冲突错误（`:1072`）。

Worktree 归档门禁：归档命令在事务内加载已验证的有效策略快照，调用 `evaluate_hook`（`worktrees.rs:1214-1229`），把结果写入 `hook_evaluation` 投影（`:734`）。阶段仅为 `BeforeWorktreeArchiveCleanup`（`:1188`）。

Run admission：trait 默认 `supports_run_admission()` 返回 false（`cli_sessions.rs:256-258`）；`:556` 在能力不足时拒绝发布 run-admission 策略。事务内重授权、Allow 原子写入等流程（设计要求）在基线中没有生产实现。

PreToolUse 决策路由：`DecisionRouter.route` 按 BLOCK > ASK > WARN > PASS 选择（`pre_tool_use_guard.py:109-117`）。规则不可用、评估异常、审计写失败均返回 BLOCK（`:153-196`）。调用方：dispatcher 在 BLOCK 或 ASK 时抛出 `DispatchBlockedError`，WARN 直接继续，异常 fail-closed（`dispatcher.py:266-288`）；console 在 BLOCK 时返回 403，ASK 与 WARN 继续，异常 fail-open（`console_server.py:273-284`）。

凭证生命周期：`store` 写入 active 记录；`rotate` 把同租户同 provider 的 active 记录标记为 deprecated 并写入新记录；`revoke` 标记 revoked；`retrieve` 依次尝试 active、deprecated，两者都无时返回 revoked 或 deprecated 错误（`lib.rs:260`、`:334`、`:372`）。

首次引导：四阶段流程（扫描、关联、测试、完成或错误）。`Guide.tsx:167` 体现 `scanning`、`associating` 阶段。测试按 `MAX_RETRY_ATTEMPTS` 次尝试；每次失败发出进度；最后一次失败写审计并返回（`retry.ts:146-189`）。

### 4.5 权限与安全

- Hook 策略：读取、写入、发布分别需要 `hook:read`、`hook:write`、`hook:publish`（`hook_policies.rs:851-855`）；发布仅限 `tenant_admin` 与 `project_admin`（`:865-869`）；Worktree 作用域先做授权（`:859-860`）。
- 守卫：fail-closed 是默认立场（`pre_tool_use_guard.py:145-146`）；控制台路径例外（`console_server.py:282-284`），属于差距。
- 凭证：明文只允许出现在写入请求中；列表与详情只允许掩码摘要；审计 append-only；tenant_id 来自请求身份。以上为设计要求，基线中 Next 回显 secret（`route.ts:22`）、租户硬编码（`OnboardingGuard.tsx:42`）、服务未挂载，均为未满足项。
- 浏览器本地存储：MCP 认证值整体写入 localStorage（`frontend/src/components/settings/McpSettingsPanel.tsx:151`），与"明文不落地"的设计不一致。
- 认证中间件：`auth_layer_stub` 为 pass-through（`crates/star-api-rest/src/middleware/auth.rs:23-31`），凭证接口挂载前必须替换为真实鉴权。
- 环境变量：引导只允许 environment_var 模式写入，不接触明文（`OnboardingGuard.tsx:117` 注释）；检测器只读取 hint 是否为 `"true"`（`scanner.ts:88`）。

### 4.6 依赖关系

- `/settings` 页面依赖：`McpSettingsPanel`、`ModDirectory`、`IdentityPanels`、`MemorySettingsPanel`、`HooksSettingsPanel`、`SkillsSettingsPanel`、`IntegrationPanels`（`page.tsx:220-252`）。
- 高级设置依赖：`HookPolicyPage` 依赖 `WorktreeGroupApiProvider` 与 `useWorktreeGroupApi`（`frontend/src/lib/group/groupProjection.tsx:104-106`）。
- `crates/star-api-rest` 依赖 `domain-hook`（`worktrees.rs:68` 导入 `evaluate`），不依赖 `star-credential`。
- `crates/star-credential` 不被任何 crate 依赖（`git grep` 在 Cargo.toml 与 src 中无引用，仅有注释）。
- `crates/domain-mcp` 无 crate 外调用方（`git grep` 无命中）。
- 引导依赖 `/api/cli-profiles`（`OnboardingGuard.tsx:58`）与 `/api/api-keys`（`:137`）两个夹具路由。
- PreToolUse 守卫依赖 `rules/pre_tool_use_rules.json` 与 `AuditLogger`；`RuleDatabase` 在两个调用方中都以 `enable_watcher=False` 构造。

### 4.7 页面设计

本功能的页面路由为 `/settings` 与 `/settings/advanced/[tab]`，以及 `/settings/api-keys`、`/settings/cli-profiles`、`/settings/credentials`。引导（`OnboardingGuard`）为根布局覆盖层，不是路由，见 §4.4。`/settings/developer` 属开发者 API 功能，入口见 `frontend/src/app/(app)/settings/page.tsx:105-106`、`:248`。Lane 设置页属 Lane 功能，不在本文件范围。

布局：顶栏由 `frontend/src/components/AppHeader.tsx:44`（`AppHeader`）、`:62`（`<header>`）提供，设置齿轮 `:131`，用户菜单 `:185`。(app) 外壳注释指向 AppShell（`frontend/src/app/(app)/layout.tsx:9-12`）；右侧栏与底栏的具体文件未核实。

### 4.7.1 /settings

- 文件：`frontend/src/app/(app)/settings/page.tsx`。
- 布局：顶栏 `AppHeader.tsx:62`；左导航 `page.tsx:179`（`w-64` 的 `<aside>`）；主区 `page.tsx:205-253`；页内头部（面包屑、开发者模式按钮、搜索按钮）`:207-218`；右侧栏与底栏由外壳提供（未核实）。
- 组件树：`SettingsPage` `page.tsx:325` → `SettingsInner` `:166` → 导航 `:180-201` → 面板分派 `:220-252`：`McpSettingsPanel`（`frontend/src/components/settings/McpSettingsPanel.tsx:450`）、`ModDirectory`、`IdentityPanel`、`ProfilePanel`、`PermissionPanel`、`TenantPanel`、`MemorySettingsPanel`、`HooksSettingsPanel`、`SkillsSettingsPanel`、`IntegrationPanels`（`frontend/src/components/settings/IntegrationPanels.tsx:540`）、`StubPanel`（`page.tsx:124-140`）。`ModPanel`（`:264-323`）已定义但未被分派使用。

状态矩阵：

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | 默认或未知 tab | MCP 面板 | ✅ `page.tsx:173` |
| 加载 | 页面级 | 无页面级加载态；面板各自处理 | ❓ |
| 空 | 无条目 | 各面板自行呈现 | ❓ |
| 错误 | 无页面级错误 | 无 | ⬜ |
| 未授权 | 无身份校验 | 无 | ⬜ |
| 未接入 | 未实现面板的条目 | `StubPanel` "该面板待接入" `page.tsx:136`；dev-mode、debug 指向子路由 `:248` | 🟡 |
| 禁用 | 开发者模式与搜索按钮 | 无 `onClick` `:212-217` | ⬜ |

交互：

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 点击导航项 | 无 | 切换 `?tab=` | 浏览器地址 `page.tsx:187` | ✅ |
| 点击"高级设置" | 无 | 跳转 `/settings/advanced/hooks` | 路由 `page.tsx:99`、`:187` | ✅ |
| 切换集成面板 tab | 受控 `active` | 只回调，面板不变 | `IntegrationPanels.tsx:545-548` | 🟡 |
| 搜索设置 | 无 | 无 | 无 | ⬜ |
| 开发者模式切换 | 无 | 无 | 无 | ⬜ |

数据：面板数据来源为 localStorage（MCP、Skills、Hooks 设置面板，`star-hooks`、`star-skills`）、页面常量（`MCP_SERVERS`、插件与集成预览，`IntegrationPanels.tsx:129-131`）；Mod 面板的已安装列表为 React state；Store 只读 `projects`（`page.tsx:233`）；无 REST。

原型对照（原型文件：`docs/prototypes/6 · 设置-html/Settings.dc.html`）：

| 原型元素 | 原型文件 | 代码状态 | 证据 |
|---|---|---|---|
| 顶栏品牌与标题"设置" | Settings.dc.html 页头 | 部分 | `AppHeader.tsx:62`；面包屑 `page.tsx:207-210` |
| 顶栏"开发者模式"徽标 | Settings.dc.html 页头 | 缺失 | `page.tsx:212-214` 无状态 |
| 顶栏搜索输入框 | Settings.dc.html 页头 | 部分 | `page.tsx:215-217` 为按钮，无输入与处理 |
| 顶栏用户按钮 | Settings.dc.html 页头 | 一致 | `AppHeader.tsx:185`（UserMenu） |
| 左导航 5 组 | Settings.dc.html 导航数组 G | 部分 | `page.tsx:61-111`（6 组） |
| 账户：个人资料、凭据与 API Key、CLI 配置 | 同上 | 部分 | `page.tsx:65-67`；无指向 `/settings/credentials` 的项 |
| 组织与权限：成员与身份、角色与权限、租户 | 同上 | 一致 | `page.tsx:79-81` |
| 集成：代码托管、自动化触发 | 同上 | 一致 | `page.tsx:87-88` |
| 扩展：Mod、MCP 服务器、Skills、Plugins、Hooks | 同上 | 一致 | `page.tsx:94-98` |
| 开发者：开发者模式、调试工具、API 与 Webhook、Feature Flags | 同上 | 部分 | `page.tsx:104-108`；"API 与 Webhook"指向集成面板而非 `/settings/developer` |
| Mod 操作按钮（浏览、从文件安装、用模板新建） | Settings.dc.html Mod 面板 | 部分 | `ModDirectory.tsx:37-120`；同名按钮仅在未渲染的 `page.tsx:291-300` 中 |
| Mod 类型筛选（全部、主题、面板、状态栏、斜杠命令、工具钩子） | 同上 | 缺失 | `ModDirectory.tsx` 无类型筛选（检索无命中） |
| Mod 表（类型、声明的能力、版本、启用开关） | 同上 | 部分 | `ModDirectory.tsx`；启用列缺失（FR-08-50） |
| MCP 来源页签（官方目录、自定义、已连接·N） | Settings.dc.html MCP 面板 | 缺失 | 设置页 MCP 面板无官方目录页签（FR-08-19） |
| 官方目录 6 张卡片（已验证徽标、安装按钮） | 同上 | 缺失 | `page.tsx:113-120` 常量未渲染；"已验证"无命中 |
| 自定义接入表单（名称、传输 stdio/http/sse、地址、凭据引用、三级作用域、工具授权、测试连接、保存、从 JSON 导入） | 同上 | 部分 | `frontend/src/components/settings/McpSettingsPanel.tsx:74`、`:343`、`:369-401`；SSE、三级作用域、工具授权、JSON 导入无 |
| 已连接列表（服务器、来源、范围、状态、工具数） | 同上 | 部分 | 状态 `McpSettingsPanel.tsx:194-197`；无范围与工具数列 |
| 开发者模式开关与 8 个功能开关 | Settings.dc.html 开发者模式面板 | 缺失 | `page.tsx:212-214` 无状态 |
| 调试工具（事件流、网络、前端状态、Agent 工具调用、脚本控制台） | 同上 | 缺失 | 入口指向 `/settings/developer`（`page.tsx:106`、`:248`），本页无对应面板 |
| 开发者动作（打开调试面板、导出诊断包、清除本地缓存、重置引导） | 同上 | 缺失 | 基线无这些标签；重置引导的底层函数无入口（FR-08-77） |
| Hook 规则表（触发时机、动作、作用范围）与"新建 Hook（可视化编辑）" | Settings.dc.html Hooks 面板 | 部分 | `frontend/src/components/settings/HooksSettingsPanel.tsx:53`（设置页列表）；`frontend/src/app/(app)/settings/advanced/[tab]/HookPolicyPage.tsx:546`、`:850` |
| "拦截写入 Worktree 外路径（原生，不可关闭）"规则行 | 同上 | 缺失 | 基线无该固定规则文本 |
| 其他面板占位（"沿用现有页面字段，下一轮细化"） | Settings.dc.html 其他 | 部分 | `page.tsx:242-251` |

与文档设计的差距：

- 导航为 6 组，与设计 5 组不一致（FR-08-01）。
- 搜索与开发者模式开关无行为（FR-08-04、FR-08-97）。
- Hook 在 `/settings` 下有第二套本地面板（FR-08-30）。
- 集成面板 tab 不可切换（FR-08-29）。
- Mod 双源、启用列、隔离执行缺失（FR-08-49、FR-08-50、FR-08-51）。

### 4.7.2 /settings/advanced 与 /settings/advanced/[tab]

- 文件：`frontend/src/app/(app)/settings/advanced/layout.tsx`、`frontend/src/app/(app)/settings/advanced/page.tsx`（重定向）、`frontend/src/app/(app)/settings/advanced/[tab]/page.tsx`（分派），面板 `frontend/src/app/(app)/settings/advanced/[tab]/HookPolicyPage.tsx`、`McpSettingsPanel.tsx`、`SkillsPluginsPanels.tsx`、`CapabilityConnectionStatus.tsx`。
- 布局：顶栏 `AppHeader.tsx:62`；页内头部与返回链接 `frontend/src/app/(app)/settings/advanced/layout.tsx:45-53`（链接到 `/settings` 于 `:52`）；标签栏 `:55-74`；主区 `:75`；右侧栏与底栏由外壳提供（未核实）。
- 组件树：`AdvancedSettingsLayout` `frontend/src/app/(app)/settings/advanced/layout.tsx:33` → `[tab]/page.tsx` → `HookPolicyPage`（`frontend/src/app/(app)/settings/advanced/[tab]/HookPolicyPage.tsx`）或 `McpSettingsPanel`（`frontend/src/app/(app)/settings/advanced/[tab]/McpSettingsPanel.tsx`）或 `SkillsSettingsPanel`、`PluginsSettingsPanel`（`SkillsPluginsPanels.tsx:32`、`:126`）→ `LocalOnlyConnectionNotice`（`CapabilityConnectionStatus.tsx:27`）。

状态矩阵（按标签）：

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常（Hooks） | 有宿主会话 | 策略编辑器与规则 | 🟡（运行时未逐项核实） |
| 未授权（Hooks） | 无宿主认证 | "需要宿主认证会话"，不显示策略、不允许保存或发布 `HookPolicyPage.tsx:530-537` | ✅ |
| 禁用（Hooks） | 当前角色不可编辑或不可发布 | 控件 `disabled`，`HookPolicyPage.tsx:610`、`:619` | ✅ |
| 禁用（Hooks Run admission） | producer 能力为假 | 选项禁用并标注"producer 未安装" `:854-855` | ✅ |
| 错误（Hooks） | 版本冲突 | 服务端返回冲突错误 `hook_policies.rs:1072` | 🟡 |
| 正常（MCP、Skills、Plugins） | 本地注册表 | 列表与表单 | ✅ |
| 未接入（MCP、Skills、Plugins） | 恒定 | 未接通标注 `CapabilityConnectionStatus.tsx:37-38` | ✅ |
| 空 | 无条目 | 列表为空 | ❓ |
| 错误 | 无网络请求 | 无错误态 | ⬜ |

交互：

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 新增 MCP 服务器 | 名称与命令非空 | 写入注册表 | localStorage `capabilityRegistry.ts:193-198`、`:161-168` | ✅ |
| 启停 MCP 服务器 | 无 | 切换 enabled | localStorage | ✅ |
| 移除 MCP 服务器 | 无 | 直接删除，无确认 | localStorage `frontend/src/app/(app)/settings/advanced/[tab]/McpSettingsPanel.tsx:254` | 🟡 |
| 新增 Skill | 名称非空 | 写入注册表 | `SkillsPluginsPanels.tsx:47` | ✅ |
| 启停、移除 Skill | 无 | 切换或删除 | `:110`、`:114` | ✅ |
| 新增、启停、移除 Plugin | 无 | 权限按逗号或空白解析 | `:147`、`:224`、`:228` | ✅ |
| Hook 发布 | 角色为 tenant_admin 或 project_admin | 生成新版本 | `hook_policies.rs:865-869` | 🟡（前端入口已有，运行时未核实） |
| Hook 回滚 | 同上 | 生成新版本 | `hook_policies.rs:301-343` | 🟡 |

数据：MCP、Skills、Plugins 来自 localStorage `star-capability-registry:v1`（`capabilityRegistry.ts:76`），首次使用时取默认种子 `DEFAULT_CAPABILITY_REGISTRY`（`:78`）；Hooks 来自 Group API（`providers.tsx:54-59`），字段包括策略文档与 `producer_capabilities.run_admission`（`HookPolicyPage.tsx:611`）。

原型对照（只比对与 Hook、MCP、扩展相关的元素）：

| 原型元素 | 原型文件 | 代码状态 | 证据 |
|---|---|---|---|
| Hook 规则表（触发时机、动作、作用范围） | Settings.dc.html Hooks 面板 | 部分 | `HookPolicyPage.tsx:850`（可视化规则）；表头形式未一致 |
| "新建 Hook（可视化编辑）" | 同上 | 部分 | 有规则编辑器，文案不同（`HookPolicyPage.tsx:850`） |
| "拦截写入 Worktree 外路径（原生，不可关闭）" | 同上 | 缺失 | 基线无该固定规则行；基线说明为内置基线不可关闭（`HookPolicyPage.tsx:546`） |
| MCP 自定义表单 | Settings.dc.html MCP 面板 | 部分 | 见 §4.7.1 |

与文档设计的差距：

- 唯一入口与设置页重复（FR-08-30）。
- Run admission 无生产 producer（FR-08-32）。
- Hook 阶段仅 archive（FR-08-40）。
- MCP、Skills、Plugins 无服务端接口，移除部分无确认（FR-08-15、FR-08-16）。

### 4.7.3 /settings/api-keys

- 文件：`frontend/src/app/(app)/settings/api-keys/page.tsx`。
- 布局：顶栏 `AppHeader.tsx:62`；主区为页面内容；外壳未核实。
- 组件树：页面组件，含 `adding` 状态 `page.tsx:47`、表单状态 `:49`、示例数据常量 `:28-31`、输入占位 `:168`。
- 状态矩阵：

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | 页面加载 | 常量列表（示例 `sk-***xyz1`） | 🟡 |
| 加载 | 无异步请求 | 无 | ⬜ |
| 空 | 列表为空 | 未核实 | ❓ |
| 错误 | 无 | 无 | ⬜ |
| 未授权 | 无身份校验 | 无 | ⬜ |
| 未接入 | 数据为夹具 | 无"未接通"标注 | ⬜ |
| 禁用 | 无 | 无 | ⬜ |

- 交互：新增（表单状态，不保存）、删除（页面状态）。Next 路由 POST 只回显（`frontend/src/app/api/api-keys/route.ts:19-22`），不存储。
- 数据：页面常量 `page.tsx:28-31`；Next 路由 GET 返回 `MOCK_API_KEYS`（`route.ts:15-17`）；无 star-credential 调用。
- 原型对照：原型"凭据与 API Key"（Settings.dc.html 账户组）一致（label 一致，`page.tsx:66`）；原型中没有该页面内容，此处无额外元素。
- 与文档设计的差距：数据为夹具而非服务端（FR-08-54、FR-08-55）；secret 被回显（FR-08-69）；存储模式与绑定未接入（FR-08-61、FR-08-64）；provider 列表缺 minimax 于后端（FR-08-60）。

### 4.7.4 /settings/cli-profiles

- 文件：`frontend/src/app/(app)/settings/cli-profiles/page.tsx`。
- 布局：顶栏 `AppHeader.tsx:62`；主区为页面内容；外壳未核实。
- 组件树：页面组件；内置常量 `PROFILES` `page.tsx:29`；状态 `:40-42`；自定义区 `:117-121`。
- 状态矩阵：

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | 页面加载 | 内置 6 个 Profile（标题"内置 Profiles (6)"`:62`） | 🟡 |
| 空（自定义） | 无自定义 | "暂无自定义 Profile"`:119-121` | ✅ |
| 加载 | 无 | 无 | ⬜ |
| 错误 | 无 | 无 | ⬜ |
| 未授权 | 无 | 无 | ⬜ |
| 未接入 | 页面常量 | 无标注 | ⬜ |
| 禁用 | 启停按钮 | 切换本地 `enabled` `:106` | 🟡 |

- 交互：重命名（`:79-97`，本地）、启停（`:106`，本地）、"新 Profile"（`:55`，无处理函数）。
- 数据：页面常量；Next 路由 `frontend/src/app/api/cli-profiles/route.ts` 存在；后端 `CliService` 内存实现（`crates/domain-cli/src/lib.rs:507-553`）。
- 原型对照：原型"CLI 配置"导航项（Settings.dc.html 账户组）一致；原型无页面内容。
- 与文档设计的差距：Profile 不持久化（FR-08-66）；新建缺失（FR-08-67）；与 Key 绑定未接入（FR-08-64）。

### 4.7.5 /settings/credentials

- 文件：`frontend/src/app/(app)/settings/credentials/page.tsx`。
- 布局：顶栏 `AppHeader.tsx:62`；主区为页面内容（`PageHeader` 导入 `:15`）；外壳未核实。
- 组件树：页面组件；数据 hooks `useCredentials`、`useRotateCredential`、`useRevokeCredential`（`frontend/src/lib/hooks/use-credentials.ts:12-40`）、`useAuditLog`（`:44-50`）；状态 `adding` `page.tsx:34`、`auditing` `:36`、表单 `:40`、轮换表单 `:49`。
- 状态矩阵：

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | 请求成功且有数据 | 凭证列表 | 🟡（接口未挂载） |
| 加载 | `isLoading` | 加载态 `page.tsx:116` | ✅ |
| 空 | 无数据 | "尚未配置凭证" `:118-119` | ✅ |
| 错误 | 请求失败 | 无分支，显示为空 | ⬜ |
| 未授权 | 无鉴权 | 无 | ⬜ |
| 未接入 | `/api/v2` 无路由与代理 | 无标注 | ⬜ |
| 禁用 | 已撤销 | 撤销按钮 `disabled` `:166` | ✅ |

- 交互：新增（`:88`）；轮换（`:158`，表单 `:234-266`，提交调用 `:64-69`）；撤销（`:165`，确认 `:77-78`，调用 `revokeMut`）；审计（`:152`，`useAuditLog`）。
- 数据：`frontend/src/lib/api/credentials.ts:6`（`API_BASE` 为 `/api/v2`），`:65` 发起 fetch；查询键 `["credentials", provider]`（`use-credentials.ts:14`）；无 Next 路由，`frontend/next.config.js:53-54` 只代理 `/api/v1`，MSW 无 `/api/v2/credentials` 处理（`frontend/src/mocks` 仅有 annotations 的 `/api/v2` 处理）。
- 原型对照：原型"凭据与 API Key"（Settings.dc.html 账户组）为合并入口，部分一致（label 与本页相符）；原型无页面内容。
- 与文档设计的差距：服务未挂载（FR-08-62）；接口与 Next 代理缺失（FR-08-55）；错误与空列表不区分（FR-08-75）；导航无入口（FR-08-74）；轮换与撤销的后端语义未接通（FR-08-56、FR-08-57）。

## 5. 当前实现

| 模块 | 路径 | 状态 | 证据 |
|---|---|---|---|
| 设置壳与分派 | `frontend/src/app/(app)/settings/page.tsx` | 🟡 | 导航 `:61-111`；分派 `:220-252` |
| 高级设置外壳 | `frontend/src/app/(app)/settings/advanced/layout.tsx` | ✅ | 标签 `:37-42`；导航 `:55-74` |
| Hook 策略页 | `frontend/src/app/(app)/settings/advanced/[tab]/HookPolicyPage.tsx` | 🟡 | 决策 `:128-132`；阶段 `:135-138`；门禁 `:530-537` |
| MCP 面板（高级） | `frontend/src/app/(app)/settings/advanced/[tab]/McpSettingsPanel.tsx` | ✅ | 新增 `:63`；启停 `:240`；移除 `:254` |
| MCP 面板（设置） | `frontend/src/components/settings/McpSettingsPanel.tsx` | 🟡 | 类型 `:74`；认证值 `:151`；探测 `:204-212` |
| 能力注册表 | `frontend/src/lib/settings/capabilityRegistry.ts` | 🟡 | 类型 `:31-33`；键 `:76`；API `:192-270` |
| Skills 与 Plugins 面板（高级） | `frontend/src/app/(app)/settings/advanced/[tab]/SkillsPluginsPanels.tsx` | ✅ | `:32`、`:126`、`:147` |
| 未接通标注 | `frontend/src/app/(app)/settings/advanced/[tab]/CapabilityConnectionStatus.tsx` | ✅ | `:27-41` |
| Hook 面板（设置） | `frontend/src/components/settings/HooksSettingsPanel.tsx` | 🟡 | 键 `:53`；说明 `:37-38` |
| Skills 面板（设置） | `frontend/src/components/settings/SkillsSettingsPanel.tsx` | 🟡 | `:7`、`:11`、`:70` |
| 集成面板（设置） | `frontend/src/components/settings/IntegrationPanels.tsx` | 🟡 | 预览 `:129-131`；受控 `:540-548` |
| Mod 目录 | `frontend/src/components/settings/ModDirectory.tsx` | 🟡 | `:21`、`:37`、`:63` |
| Hook 策略路由 | `crates/star-api-rest/src/group_api/hook_policies.rs` | ✅ | `:301-343`；权限 `:851-855`；门禁 `:865-869` |
| Group API 合并 | `crates/star-api-rest/src/group_api.rs` | ✅ | `:827` |
| 归档门禁 | `crates/star-api-rest/src/group_api/worktrees.rs` | ✅ | `:713`、`:734`、`:1214-1229` |
| Run admission 接缝 | `crates/star-api-rest/src/group_api/cli_sessions.rs` | 🟡 | `:254-258`、`:556` |
| Hook evaluator | `crates/domain-hook/src/lib.rs` | ✅ | `:80-113`、`:548` |
| PreToolUse 规则与守卫 | `scripts/automation/guardian/pre_tool_use_guard.py`、`rules/pre_tool_use_rules.json` | 🟡 | `:22-27`、`:141-198`；规则 BLOCK 8、ASK 5、WARN 2 |
| 守卫审计 | `scripts/automation/guardian/audit_logger.py` | 🟡 | `:54`、`:74-83`、`:91` |
| 守卫调用方（console） | `scripts/automation/console_server.py` | 🟡 | `:267-284` |
| 守卫调用方（dispatcher） | `scripts/automation/dispatcher.py` | 🟡 | `:249-288` |
| 规则数据库 | `scripts/automation/guardian/rule_database.py` | 🟡 | `:108`、`:167`、`:180` |
| 凭证存储 | `crates/star-credential/src/lib.rs`、`api.rs` | 🟡 | 枚举 `:30-49`；`store` `:202`；`revoke` `:372`；路由未挂载 `api.rs:59-69` |
| CLI 领域 | `crates/domain-cli/src/lib.rs` | 🟡 | 模式 `:80-84`；Profile `:193-210`；端口 `:475`；服务 `:507-553` |
| KMS 端口 | `crates/domain-kms/src/lib.rs`、`provider_contract.rs` | 🟡 | `:167-195`、`:239`、`provider_contract.rs:350` |
| 凭证页 | `frontend/src/app/(app)/settings/credentials/page.tsx` | 🟡 | `:88`、`:116-119`、`:152-165` |
| 凭证客户端 | `frontend/src/lib/api/credentials.ts`、`frontend/src/lib/hooks/use-credentials.ts` | 🟡 | `credentials.ts:6`、`:65`；`use-credentials.ts:12-40` |
| API Key 页 | `frontend/src/app/(app)/settings/api-keys/page.tsx` | 🟡 | `:28-31` |
| CLI Profile 页 | `frontend/src/app/(app)/settings/cli-profiles/page.tsx` | 🟡 | `:29`、`:40`、`:55` |
| API Key 路由（Next） | `frontend/src/app/api/api-keys/route.ts` | 🟡 | 回显 `:19-22` |
| Agent API Key 弹窗 | `frontend/src/components/agent-windows/AgentSettingsModal.tsx` | 🟡 | `:65-68`、`:200-205` |
| 引导挂载 | `frontend/src/app/layout.tsx` | ✅ | `:22`、`:111` |
| 引导检测器 | `frontend/src/lib/onboarding/scanner.ts` | 🟡 | `:19`、`:41-66`、`:84-98`、`:105-118`、`:145-167` |
| 引导测试与重试 | `frontend/src/lib/onboarding/retry.ts` | 🟡 | `:84-105`、`:146-192`、`:198-226`、`:260-263` |
| 引导 UI | `frontend/src/lib/onboarding/Guide.tsx` | 🟡 | `:170-178`、`:236`、`:288`、`:343`、`:407-489` |
| 引导控制器 | `frontend/src/components/OnboardingGuard.tsx` | 🟡 | `:42`、`:58`、`:130-138` |
| 引导类型 | `frontend/src/types/onboarding.ts` | 🟡 | `:35`、`:106-114`、`:117`、`:146-160` |
| 审计领域命令 | `crates/domain-audit/src/lib.rs` | 🟡 | `:826`、`:849` |
| 认证中间件 | `crates/star-api-rest/src/middleware/auth.rs` | 🟡 | pass-through `:23-31`；挂载 `lib.rs:143` |
| Skill CLI 注册表 | `crates/star-cli/src/skill_registry.rs` | 🟡 | `:122`、`:202`、`:210` |
| 环境变量声明 | `.env.example` | 🟡 | `:69-84`（声明，无读取） |

## 6. 差距与后续

| 差距 | 影响 | 闭合它的下一步 |
|---|---|---|
| 设置导航为 6 组，原型与页头注释为 5 组（原型差异） | 导航结构与设计不一致 | 将 Agent 组的"总记忆"并入账户组，或更新设计以接受 6 组（FR-08-01） |
| 作用域仅 user、project；原型为仅我、当前 Project、整个组织（原型差异） | 原型的三级作用域无法表达 | 以 user、project 为准（§8 裁决）；如改用三级，需扩展 `CapabilityScope` 与注册表（FR-08-12） |
| 原型"凭据与 API Key"为一个入口，代码为两页且 `/settings/credentials` 无导航（原型差异） | 凭证管理页不可达 | 在导航加入 `credentials` 项，或按 §8 裁决保留两页并分别指向（FR-08-74） |
| 原型 Plugins 为占位，代码有高级面板与设置页预览两处（原型差异） | 插件入口重复，状态不一致 | 以高级设置 Plugins 为唯一入口，设置页改为深链（FR-08-28、FR-08-29） |
| `/settings` 下 Hooks 面板写入 localStorage `star-hooks`，与唯一入口规则冲突 | 两套 Hook 配置并存，策略不生效 | 设置页 Hooks 分派改为跳转 `/settings/advanced/hooks`，并移除本地存储写入（FR-08-30） |
| 搜索设置与开发者模式开关无行为（原型差异：原型为输入框与开关） | 入口看似可用实则无效 | 实现搜索与开关状态，或从页面移除（FR-08-04、FR-08-97） |
| Mod 类型筛选、官方与自定义双源、启用列缺失（原型差异） | Mod 面板与原型不一致 | 补齐筛选与启用控件；双源待目录服务接入（FR-08-49、FR-08-50） |
| MCP 官方目录 6 张卡片与"已验证"徽标缺失（原型差异） | 原型的一键安装路径不存在 | 目录服务接入后渲染目录（FR-08-19） |
| MCP 的 SSE 传输、工具授权、JSON 导入缺失（原型差异） | 原型的接入路径不完整 | 补充传输选项；工具授权需 MCP 连接后列工具（FR-08-11） |
| 开发者模式的 8 个功能开关与开发者动作缺失（原型差异） | 原型的调试入口不可达 | 实现开关状态与动作，或指向 `/settings/developer`（FR-08-97） |
| "拦截写入 Worktree 外路径（原生，不可关闭）"规则行缺失（原型差异） | 原型中的固定内置规则不可见 | 在 Hook 页显示内置基线条目（FR-08-38） |
| MCP 认证值整体写入 localStorage | 明文凭据落在浏览器存储 | 改为引用凭据存储，只保存引用名（FR-08-18、FR-08-53） |
| Next 路由 POST 回显 secret | 明文可能出现在响应中 | 删除回显，只返回掩码与 id（FR-08-69） |
| 凭证服务未挂载、无鉴权，`auth_layer_stub` 为 pass-through | 凭证接口无法安全上线 | 挂载路由，替换为真实鉴权，并接入 tenant 与 user 身份（FR-08-62、FR-08-63） |
| 前端 `/api/v2` 无路由或代理 | 凭证页无法读写 | 补 Next 代理或后端路由（FR-08-55） |
| 凭证页无错误分支 | 请求失败显示为空 | 增加错误与未授权分支（FR-08-75） |
| 凭证的轮换、撤销、审计写入未接线 | 不满足 append-only 审计与撤销语义 | 在 `store`、`retrieve`、`rotate`、`revoke` 写审计（FR-08-58） |
| `minimax` 不在 Provider 枚举中 | 必备 provider 无法入库 | 增加 `LlmMiniMax` 枚举与映射（FR-08-60） |
| API Key 与 CLI Profile 两套模型不一致，运行时无 `CliAdapter` 实现 | Key 无法注入运行时 | 统一绑定模型，实现 `CliAdapter` 并接入注入（FR-08-64、FR-08-65） |
| 生产 KMS（Vault、AWS）未实现 | 凭证只能使用 mock 加密 | 实现 provider 适配器与 KmsKey（FR-08-71） |
| `identity.credential` 统一表无 DDL | 统一凭证模型不存在 | 按设计文档落 DDL 与 RLS（FR-08-72） |
| Hook 阶段仅 archive，无工具调用、validation、review 阶段 | 守卫的同步决策覆盖不足 | 增加阶段并接入调用点（FR-08-40） |
| Run admission producer 无生产实现 | 运行前门禁不可用 | 实现 producer 并使 `supports_run_admission` 可为真（FR-08-32） |
| PreToolUse 无 bash、write、edit 调用方；ASK 无 ask_user；WARN 无注入 | 规则库覆盖范围有限 | 在工具调用路径接入扫描；ASK 接 ask_user；WARN 注入提醒（FR-08-42、FR-08-43） |
| console 路径守卫 fail-open | 守卫异常时放行 | 与 dispatcher 对齐为 fail-closed（FR-08-44） |
| 守卫审计的 append-only 权限层未核实 | 审计防篡改无证据 | 核实文件权限或改为服务端存储（FR-08-45） |
| 能力 REST 与服务端健康检查缺失 | 能力无法跨设备共享，状态不真实 | 按 `docs/api-design-mcp-capabilities.md` 实现路由（FR-08-15） |
| Skill 生命周期、SKILL.md、自动匹配缺失 | Skill 无法进入 Agent 上下文 | 实现 Skill 存储与匹配器（FR-08-24、FR-08-25） |
| 插件与 Mod 的运行时隔离缺失 | 无安全执行边界 | 在隔离运行时中执行，只提供声明能力（FR-08-28、FR-08-51） |
| 首次引导的测试为随机模拟，48 秒退避不可达，10 秒超时不生效 | 连通性结果不真实 | 接入真实 provider 请求，修正退避段与超时信号（FR-08-85、FR-08-87） |
| 引导的审计 POST 无生产路由，后端无 HTTP 接口 | 失败审计不落库 | 实现 `POST /api/audit/onboarding-failed` 并接入 domain-audit（FR-08-90、FR-08-92） |
| 引导 tenant 硬编码 | 多租户下写错租户 | 从请求上下文注入（FR-08-93） |
| 引导的 env-hint 与 test-key 接口，以及 `AUDIT_*` 变量读取缺失 | 配置不可控 | 实现接口与配置读取（FR-08-94、FR-08-96） |
| 引导的重置与审计查看入口缺失 | 用户无法重新引导，审计不可见 | 在设置页增加入口（FR-08-77、FR-08-95） |
| 个人资料入口指向不存在的路由 | 点击无效 | 实现 `/settings/profile` 或改为页内 `?tab=profile`（FR-08-06） |
| Hook 策略目标环境迁移应用状态未核实 | 数据库表可能不存在 | 在目标环境核对迁移应用记录（FR-08-35） |
| 右侧栏与底栏的外壳文件未核实 | 页面布局区域未完全确认 | 打开 AppShell 相关文件后补充（§4.7） |
| 旧 tab 映射中 `permissions`、`members`、`workspace`、`integrations` 的重定向目标未逐行核对 | 旧深链可能落到错误面板 | 核对 `frontend/src/lib/redirects.shim.cjs` 后补映射（FR-08-03） |

## 7. 验收与测试

| 测试 | 位置 | 验证内容 | 未验证内容 |
|---|---|---|---|
| 未接通标注 | `frontend/src/app/(app)/settings/advanced/[tab]/CapabilityConnectionStatus.test.tsx` | 状态条文案与 localStorage 说明（`:34-42`） | 其他页面的标注一致性 |
| 注册表持久化 | `frontend/src/app/(app)/settings/advanced/[tab]/CapabilityPanels.test.tsx:103-108` | 注册表写入 `star-capability-registry:v1` | 跨刷新的读取恢复 |
| Hook 覆盖文案 | `frontend/src/app/(app)/settings/advanced/[tab]/HookPolicyPage.test.tsx:222` | "未接入范围不按 0 次处理"文案 | 策略编辑与发布流程 |
| 高级设置布局 | `frontend/src/app/(app)/settings/advanced/[tab]/layout.test.tsx` | 布局测试存在 | 具体断言未核实 |
| 设置面板 | `frontend/src/components/settings/*.test.tsx`（MCP、Hooks、Skills、IntegrationPanels、ModDirectory、IdentityPanels、MemorySettingsPanel） | 各面板单元测试存在 | 多数测试的断言内容未逐一核实 |
| 集成面板切换 | `frontend/src/components/settings/IntegrationPanels.test.tsx:56-62` | 点击 tab 调用 `onActiveChange` | 面板是否切换（当前不切换，测试不覆盖） |
| 引导状态机 | `frontend/src/lib/onboarding/onboarding.test.ts` | 读取 `star:api-keys`、空态、`resetOnboarding`（`:18`、`:35`、`:53`、`:153`、`:167`） | 真实连通性、审计 POST、混合结果 |
| 凭证库 | `frontend/src/lib/agent/__tests__/credentials.test.ts`、`frontend/src/lib/api/__tests__/credentials.test.ts` | 客户端存在 | 与后端的契约 |
| 领域 CLI | `crates/domain-cli/src/lib.rs:893`、`:898-906`、`:914` | `resolve_key` 与 `add_env_var_key` 单元测试 | 运行时注入（未实现） |
| 领域 KMS | `crates/domain-kms/src/lib.rs:430-460`（测试块 `:434` 可见） | LocalMockKms 加解密 | 生产 provider |
| Hook 归档门禁 | `crates/star-api-rest/src/group_api/worktrees.rs:2211`、`:2327` | 过期或未标记观测为 unknown；拒绝过期与未来观测 | 发布、回滚与 evaluator 的端到端 |
| 守卫 | `scripts/automation/guardian/tests/test_pre_tool_use_guard.py`、`test_rule_database.py` | 决策与热更新相关测试 | bash、write、edit 扫描；console fail-closed |
| 审计模拟 | `tools/star-flash-mock/mock_data/db-wtm/transaction/v1--db-wtm--transaction--onboarding-failed--POST.json` | 审计请求样例 | 后端持久化 |

未验证：Hook 策略的数据库迁移应用状态；守卫审计文件的 append-only 权限；引导的混合结果呈现；设置页 Skills 官方目录；Mod 的文件安装路径；浏览器端的 env-hint 注入方式。

## 8. 来源与裁决

| 源文档 | 吸收内容 | 与代码或其他源的差异 | 裁决 |
|---|---|---|---|
| 需求草稿 F17-settings-capabilities.md（归档副本） | 设置壳、导航、MCP、Skills、Plugins、Mod、高级设置的需求与边界 | 行号取自归档副本；导航 6 组为代码事实；多项状态与代码不一致（如未接通标注已存在于代码） | 状态以 68ac4b8f 代码为准；需求与边界保留 |
| 需求草稿 F18-mcp-skills-hooks-guard.md（归档副本） | Hook 策略、evaluator、归档门禁、Run admission、PreToolUse 守卫、MCP 与 Skill 登记 | 守卫 fail-open 与 ASK 无动作的描述与代码不一致（dispatcher 为 fail-closed，ASK 视为 BLOCK）；worktrees 行号不同 | 以基线为准；守卫的目标立场取 fail-closed（§4.5） |
| 需求草稿 F19-credentials-api-keys.md（归档副本） | 凭证、API Key、CLI Profile、KMS 的需求与数据模型 | 代码中 star-credential、domain-cli、domain-kms 与描述一致；minimax 仍缺失；Next 路由仍回显 secret | 以基线为准；需求保留 |
| 需求草稿 F41-onboarding.md（归档副本，基线中无同名文件） | 首次引导的四阶段、探测、重试、错误分类、审计 | 基线重试循环与需求描述一致；MAX_RETRY_ATTEMPTS 为 5 次尝试 | 以 5 次尝试（基线常量）为当前行为，48 秒段列为差距；优先级 MVP、V1、V2 映射 P0、P1、P2 |
| `docs/prototypes/6 · 设置-html/Settings.dc.html` | 页面结构、导航、Mod、MCP、开发者模式、调试、Hooks 的视觉与元素 | 原型为 5 组；作用域为三级；凭据与 API Key 合并；与代码多处不一致 | 原型作为设计参考；对于作用域，取代码与设计一致的 user、project（理由：代码与设计源一致，三级作用域未被接受） |
| `docs/prototypes/6 · 设置-html/README.md` | 原型为参考稿件，不是生产代码 | 无 | 仅作参考说明 |
| `docs/prototypes/INDEX.md` | 原型 6 与权威文档 SRS-SETTINGS-001 的映射 | 该 SRS 原文未核实 | 设置为待核实，见 §6 |
| `AGENTS.md:22`（68ac4b8f） | Hook 配置唯一入口为高级设置 Hooks；未接入能力显式标注 | 设置页 Hooks 面板与之冲突 | 以规则为准；设置页 Hooks 视为差距 |
| 源文档：ADR-0051 凭证 UX 路由（被 F19 引用） | 每 Agent 的 AI 凭证在 Agent 界面录入，其他凭证在设置界面录入 | ADR 未核实 | 采用此分工，理由是 F19 的需求依据；ADR 原文未核实 |
| 源文档：ADR-0042 与引导存储模式（被 F41、F19 引用） | 引导只写 environment_var，不接触明文 | ADR 原文未核实；代码以 environment_var 写入（`OnboardingGuard.tsx:117`） | 采用代码行为：引导只写 environment_var，理由是不让探测器接触明文 |
| 源文档：`docs/api-design-mcp-capabilities.md`、`docs/frontend/design/settings-capabilities-design.md`、`docs/specs/domain-kms-spec.md`、`docs/requirements/SRS-SETTINGS-001.md` | 能力接口、设计、KMS 规格、设置 SRS | 存在于基线，但未核实 | 搁置，理由是本功能以代码与原型为核对依据；上述文件与本文件的对齐待核对 |
| F19、F41 归档副本 | 需求来源 | 基线中无同名文件 | 作为需求来源使用；事实以基线代码为准 |
| 设置决策：导航取 5 组（原型与页头注释） | 5 组为设计 | 代码为 6 组 | 取 5 组，理由是设计源与页头注释一致，Agent 组为代码新增 |
| 设置决策：凭据与 API Key 分两页保留 | 按 ADR-0051 的分工 | 原型合并为一个入口 | 保留两页，理由是两类凭证的录入位置与存储不同 |
| 设置决策：Hook 唯一入口为高级设置 | AGENTS.md:22 | `/settings` 有重复面板 | 以 AGENTS 为准 |
| 设置决策：守卫 fail-closed | 守卫自身的 FR-6 与 dispatcher 基线 | console 为 fail-open | 取 fail-closed，理由是 dispatcher 与守卫自身已采用，console 为例外 |
| 设置决策：ASK 在无集成时按 BLOCK | dispatcher 基线 | 设计要求走 ask_user | 暂取 BLOCK，理由是无 ask_user 集成时的安全默认 |
| 设置决策：引导只写 environment_var | `OnboardingGuard.tsx:117` 注释与 F41 范围说明 | ADR-0042 原文未核实 | 采用，理由是探测器不应接触明文 |
