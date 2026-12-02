# F50 插件与 Mod

> 状态摘要: 插件的服务端只读导航投影 (`GET /api/v1/worktrees/{worktree_id}/group-apps`) 与 Plugin Registry 表结构已在代码中存在，但没有任何注册、启用、授权或 manifest ingest 写路径；设置页的 Mod 目录、Plugins 面板与 Lane 级 Plugins 页签均为本地态或种子数据预览，插件运行时隔离与 capability gateway 未实现。

> 代码基线: 637ed19d; 核对方法: git reads at the pin (`git show 637ed19d:<path>`, `git grep -n <pattern> 637ed19d -- <paths>`, `git ls-tree`); 核对日期 2026-11-19。

## 1. 目标与边界

### 1.1 目标

- 让用户在 Worktree Group（Engineering Run）内看到并使用已注册、已启用且授权有效的插件（Plugin App），作为与内置 App 同级的导航入口。
- 让设置中心能够浏览 Mod 目录、从文件安装 Mod、用模板新建 Mod，并管理 Skills/Plugins 能力条目（启停、权限声明、移除）。
- 插件执行必须在隔离运行时中进行，经版本化 capability 授权，并在每次调用时由 capability gateway 重新校验；插件不得在主进程加载任意 native code。
- 插件生命周期（注册、配置、启用、降级、排空、禁用）可审计，禁用后立即撤销能力且不删除既有业务事实。

### 1.2 范围

范围内:

- 插件导航投影与 Plugin Registry 持久化结构（`crates/star-api-rest/src/group_api/group_apps.rs`, `db/migrations/2026-09-29-worktree-group-phase-6-plugin-registry.sql`）。
- Group 页面的插件入口渲染（`frontend/src/app/worktree/[id]/group/page.tsx`）与客户端投影（`frontend/src/lib/group/groupAppsRegistry.ts`, `frontend/src/lib/group/worktreeGroupApi.ts`）。
- 设置中心的 Mod 目录（`frontend/src/components/settings/ModDirectory.tsx`）、`/settings` 的 Plugins 预览（`frontend/src/components/settings/IntegrationPanels.tsx`）与高级设置 `/settings/advanced/plugins`（`frontend/src/app/(app)/settings/advanced/[tab]/SkillsPluginsPanels.tsx`）及能力注册表（`frontend/src/lib/settings/capabilityRegistry.ts`）。
- Lane 级 Plugins 页签（`frontend/src/components/run/BranchWorkspace.tsx`）。
- 域层插件生命周期状态机（`crates/domain-agent/src/plugin_lifecycle.rs`）。
- NEMA 解释器插件契约（`crates/nema-codec/src/interpreter_plugin.rs`, `crates/nema-codec/NEMA_INTERPRETER_PLUGIN_CONTRACT.md`）。

范围外（各有专题，本文件只记录入口与状态）:

- Hook 策略与原生 Hook 引擎（`docs/requirements.md` 第 HOOK 系列，`/settings/advanced/hooks`）。
- MCP 服务器目录与能力 REST（见 `docs/api-design-mcp-capabilities.md`）。
- Group Context、Worktree/Run 导航与 Lane 结构（F02 与 `docs/requirements.md` §50）。
- 测试用 mock 开关（`docs/architecture/2026-09-22-mock-switches/` 中的 app cluster / app plugin / plugin module 开关，属测试目标切换，不是产品插件）。
- `sandtree-core` 的插件词汇模型（见第 5 节，在仓内但未被其它 crate 依赖）。

## 2. 用户与场景

| 角色 | 场景 | 主要入口 |
|---|---|---|
| Worktree 成员 | 在 Group 页面查看当前 Worktree 已授权的 Plugin App 并进入其页面 | `/worktree/[id]/group?app=plugins` 与 `?app=plugin:<plugin_id>` |
| 个人开发者 | 在设置中浏览 Mod 目录、从 JSON 文件安装 Mod、用模板新建 Mod | `/settings?tab=mod` |
| 个人开发者 | 管理 Skills 与 Plugins 能力条目（添加、启停、移除） | `/settings/advanced/plugins`, `/settings/advanced/skills` |
| Worktree 管理员（目标角色） | 注册 manifest、分配 binding、授予 `group_app:open` grant、禁用插件 | 无页面；生命周期命令未实现（见第 6 节） |
| 平台审核者（目标角色） | 核验插件来源与签名后将 manifest 标记为 verified | 无页面；可信 ingest 未实现（见第 6 节） |

## 3. 需求

优先级约定: P1 = 需求文档或设计文档明确要求的能力; P2 = 预览、占位或扩展能力。状态按代码实测给出；需求编号引用 `docs/requirements.md` §50.7（PLG-001..005）与 `docs/requirements.md` AC-PLG-001 / PERF-004 / AC-PERF-003 / HOOK-007。

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-50-01 | 插件 Manifest 声明标识与版本、兼容范围、UI surface、路由、命令与工具能力、事件订阅、EntityRef 类型、所需权限、数据模式版本、迁移策略与资源限制（PLG-001） | P1 | 🟡 | 表结构仅存 `manifest JSONB` 与 `host_api_min/max` 与 `plugin_id`、`manifest_version`、`label`、`publisher`、`manifest_digest`、`signature_ref`（`db/migrations/2026-09-29-worktree-group-phase-6-plugin-registry.sql:25-51`）；无 manifest 解析或校验代码；`docs/basic-design.md:4499` 列出语义字段，代码未消费。 |
| FR-50-02 | 插件生命周期 `registered → configuring → active → degraded → draining → disabled` 可审计（PLG-002） | P1 | 🟡 | `group_app_binding.lifecycle_state` CHECK 允许 `registered,validating,configuring,active,degraded,draining,disabled`（SQL:80-96）；`plugin_lifecycle.rs` 有另一套内存状态机 `Installed/Active/Draining/Drained/Uninstalled`（`crates/domain-agent/src/plugin_lifecycle.rs:123-133, 162-183`）；两者均无写入调用点（见 FR-50-08）。 |
| FR-50-03 | 插件产生的命令、事件与资源引用携带 Group Context、`correlation_id` 与 `schema_version`（PLG-003） | P1 | ⬜ | 无插件事件或命令代码；导航投影响应携带 `correlation_id`（`group_apps.rs:259-264`），但这是读路径的 correlation，不是插件命令的 Group Context 约束。 |
| FR-50-04 | 导航只能来自服务端当前授权 Registry 投影（PLG-004） | P1 | 🟡 | 服务端: `GET /api/v1/worktrees/{worktree_id}/group-apps` 路由 (`group_apps.rs:266-272`)，只读 provider 在单一事务内重验 membership version、Worktree/Project binding 与 `group_app:open` grant（`group_apps.rs:109-254`）；客户端: `page.tsx:952-976` 只渲染 live 投影。未满足部分见 FR-50-05。 |
| FR-50-05 | 投影查询须重验 Project membership、Worktree binding、兼容状态与 capability grant；provider 缺失时仅允许明确标记的本地原型预览 | P1 | 🟡 | 已重验 membership、binding、归档状态、Host API 区间与 `group_app:open`（`group_apps.rs:138-228`）；provider 缺失时返回 `feature_unavailable("group_app_registry_unavailable")`（`group_apps.rs:297`，映射为 503 于 `group_api.rs:623-628`）；页面 preview 模式显示"Plugin Registry 尚未连接"且不显示示例插件（`page.tsx:3283-3287`）。缺口: 客户端从未发出 `worktree:read` 之外的 capability 校验，且 `group_apps.rs` 无任何测试（见第 7 节）。 |
| FR-50-06 | Plugin Registry 持久化拆分为 manifest/version、Registry revision、binding、`group_app:open` grant 与 append-only Audit，全部 tenant RLS 且 Master 禁物理删除（PLG-005） | P1 | ✅ | 五张表与 FORCE RLS（SQL:201-233）、SCD2 守卫触发器 `plugin.guard_group_app_master_scd2`（SQL:171-197）、Audit 拒绝 UPDATE/DELETE 触发器（SQL:158-167）。表结构与守卫在迁移中存在；目标数据库是否已应用 ❓（见第 6 节）。 |
| FR-50-07 | 只有受信任 ingest 可把 manifest 标为 `verified`，签名与来源验证是信任根 | P1 | ⬜ | 迁移注释明示 "this migration does not establish the publisher trust root"（SQL:21-24）；代码中无 `verification_status` 写入、无签名验证（`git grep` `signature_ref`/`manifest_digest` 在 `crates/` 与 `frontend/src` 仅命中 domain-agent 的 execution profile 与 domain-local-runtime 的 grant 签名，不属于插件 manifest）。 |
| FR-50-08 | 启用、禁用、授权 `group_app:open`、manifest 注册有生命周期命令 | P1 | ⬜ | 代码中对 `plugin.*` 表无任何 INSERT/UPDATE/DELETE（`git grep -E "(INSERT INTO|UPDATE|DELETE FROM) +plugin\." 637ed19d -- crates frontend tools scripts db` 无匹配）；迁移注释 "Registry ingestion / lifecycle commands are intentionally separate from this read model"（SQL:14）。 |
| FR-50-09 | 禁用后立即撤销入口与新调用，已有业务事实、Canvas 链接与审计保持可读 | P1 | ⬜ | 无禁用命令；导航投影仅在 SQL 过滤 `lifecycle_state = 'active'` 与未过期 grant（`group_apps.rs:200-218`），撤权后下一次读取会隐藏入口，但没有 drain 或新调用拒绝路径。 |
| FR-50-10 | 插件执行隔离: 不在主进程加载 native code，经 capability broker 与隔离 worker 运行（AGENTS 多代理并行与 Rust 桌面性能硬约束；PERF-004、AC-PERF-003） | P1 | ⬜ | 无插件执行代码。`plugin_lifecycle.rs:3-6` 明示 "骨架期不加载任何插件代码进主进程 … 真实插件执行将由隔离 worker + capability broker 调度 —— 均属未完成范围"；NEMA 契约 `NEMA_INTERPRETER_PLUGIN_CONTRACT.md:42-49` 同样声明第三方执行不可用。 |
| FR-50-11 | 每次 capability 调用由 gateway 按 actor、Project、Worktree、manifest 与 grant 版本重新授权 | P1 | ⬜ | 页面文案 "插件执行界面尚未安装 … 每次运行仍须由后端 capability gateway 按当前 actor … 重新授权"（`page.tsx:3334`）；`group_api` 中无 plugin gateway 模块（`git grep -i gateway crates/star-api-rest/src` 未见插件 gateway）。 |
| FR-50-12 | Group UI 在加载、错误、Worktree 切换、provider 或 session 切换期间清除旧插件投影，错误可重试，不回退本地预览 | P1 | ✅ | 状态机 `preview | loading | live | error` 与 `requestKey`/`client` 代际比较（`page.tsx:766-822`）；错误分支 `page.tsx:3293-3298` 提供"重试"；Worktree 切换重新请求（effect 依赖 `worktreeId`，`page.tsx:993`）。 |
| FR-50-13 | 客户端对投影做防御性校验（worktree_id、UUID correlation_id、registry_version、≤100 条、plugin ID 唯一与格式、控制字符、sort_order int32） | P1 | ✅ | `groupAppsRegistry.ts:42-96`（校验与排序）；`groupAppsRegistry.test.ts` 6 个用例覆盖重复 ID、控制字符、超长列表、非法 correlation 与版本、非法 sortOrder（`frontend/src/lib/group/__tests__/groupAppsRegistry.test.ts:56-92`）。 |
| FR-50-14 | 投影每 30 秒轮询并在 tab 恢复可见时刷新 | P2 | 🟡 | 已实现（`page.tsx:981-986`）；与 AGENTS.md 实时协作条款"已连接用户不得依赖固定周期轮询获取实时更新"（`AGENTS.md:42`）的关系未裁定（见第 6 节）。 |
| FR-50-15 | 设置 Mod 目录: 双源（官方/自定义）、浏览、从文件安装 `.json`、模板新建、启用列、隔离运行时说明（SRS-SETTINGS-001 FR-ST-003） | P1 | 🟡 | 浏览、文件安装与模板新建存在（`ModDirectory.tsx:39-44, 72-116`），但仅为本地 `useState`（`:63`），无双源切换、无启用列；隔离说明文字仅存于未被引用的 `ModPanel`（`frontend/src/app/(app)/settings/page.tsx:313-315`）。 |
| FR-50-16 | Mod 目录的安装与新建须持久化并写入运行时 | P1 | ⬜ | `ModDirectory.tsx:22-23` 与 `:125` 明示"刷新即丢，不写入磁盘或运行时"；无后端 Mod 目录或安装 API。 |
| FR-50-17 | Plugins 能力条目: 添加、启停、移除、权限 chip、作用域（user/project） | P1 | 🟡 | 高级面板完整实现（`SkillsPluginsPanels.tsx:124-235`）；数据存 `localStorage` 键 `star-capability-registry:v1`（`capabilityRegistry.ts:76, 161-168`）；权限字符串按逗号或空白解析（`SkillsPluginsPanels.tsx:145`）。无服务端持久化。 |
| FR-50-18 | `/settings` 的 Plugins 面板展示真实插件状态 | P1 | ⬜ | `IntegrationPanels.tsx:397-431` 渲染静态 `PLUGINS` 种子（`:128-132`）；面板文案标注"启停仅本地 UI 状态 — 插件运行时未接入，不持久化"（`:404`）。 |
| FR-50-19 | Lane 级 Plugins 页签列出该 Lane 的 Plugin App | P1 | 🟡 | 页签存在（`BranchWorkspace.tsx:32, 39`），但渲染的是 `store.integrations` 种子数组（`:53, 196-206`），而非 Plugin Registry 投影；空态链接指向 `/settings?tab=integrations`（`:210`），该 id 不在 `LEGACY_TAB_MAP`（`frontend/src/app/(app)/settings/page.tsx:138-154`）中，回落到 MCP（`:169`）。 |
| FR-50-20 | 插件与 Hook: 插件 Hook 仅能提供受 grant 的 advisory/post-commit capability，不得替代或减弱 Rust builtin guard（HOOK-007；AGENTS 原生 Hook 强约束） | P1 | ⬜ | 无插件 Hook 代码；原生 Hook 引擎在 `crates/star-api-rest/src/group_api/hook_policies.rs` 的策略端点范围内，插件与其交互未实现。 |
| FR-50-21 | 插件与 Agent/Canvas 节点注册表的统一接口（`docs/design/BD-CANVAS-001.md:189`） | P2 | ⬜ | 无对应代码。 |
| FR-50-22 | 第三方 NEMA 解释器插件可独立安装并按 profile 分派 | P2 | ⬜ | `NemaInterpreterRegistry::register` 仅被单元测试调用（`interpreter_plugin.rs:271-283`），生产路径只调用 `NemaInterpreterRegistry::bundled()`（`crates/nema-codec-wasm/src/lib.rs:119, 127, 142`）；契约文档声明"Independently installing and running a third-party interpreter … is not supported yet"（`NEMA_INTERPRETER_PLUGIN_CONTRACT.md:17-21`）。 |

## 4. 设计

### 4.1 概念模型

设计目标（以 `docs/requirements.md` §50.7 与 `docs/basic-design.md` §16.8 为准）:

- **Plugin Manifest**: 插件的版本化声明，`plugin_id / version / compatibility_range / publisher / signature_ref / ui_surfaces / routes / capabilities[] / commands[] / event_subscriptions[] / entity_ref_types[] / permission_scopes[] / data_schema_versions[] / resource_limits / lifecycle_policy`（`docs/basic-design.md:4499`）。Manifest 注册不等于能力授权。
- **Registry revision**: 每个 scope 的当前注册版本号，SCD2。
- **Binding**: 某 scope 下某插件的安装与生命周期状态，SCD2，当前行唯一。
- **Access grant**: actor 级 `group_app:open` 授权，可过期；工具与数据 capability 另行逐次校验。
- **Audit**: 注册、验证、binding、grant 与 runtime 状态变更的追加式事实，不含 Secret。
- **Navigation projection**: 由 Registry 派生的只读最小字段集合（`plugin_id / manifest_version / label / sort_order`），非授权凭证。

Scope 设计冲突（见第 8 节裁决）: `docs/basic-design.md:4499` 与 `:4526-4527` 以及 `docs/requirements.md` AC-PLG-001（行 2547）指定 Engineering Run 为 binding 与 registry revision 的 scope；`docs/requirements.md:2467` 与 §50.7 的"群组级别启用"、以及 `docs/design/DD-WORKTREE-GROUP-001.md` §8.3 对 Phase 6 的描述，都承认当前代码的 Worktree-scoped 迁移是"已知兼容实现"，迁移需增加 Run binding/current projection。

### 4.2 数据模型

| 表 | 分类 (W/T/M) | 关键字段（代码） | 约束与守卫 | 证据 |
|---|---|---|---|---|
| `plugin.group_app_manifest` | M | `manifest_id, tenant_id, plugin_id, manifest_version, label, publisher, manifest_digest(32B), signature_ref, verification_status ∈ {pending,verified,rejected,revoked}, host_api_min/max, manifest JSONB, verified_at, valid_from/to` | CHECK `plugin_id` 正则 `^[a-z0-9][a-z0-9._-]{0,63}$`；`verified ⇔ verified_at NOT NULL`；current-row 唯一 `(tenant_id, plugin_id, manifest_version) WHERE valid_to IS NULL`；SCD2 守卫 | SQL:25-57 |
| `plugin.group_app_registry_state` | M (SCD2) | `registry_state_id, tenant_id, project_id, worktree_id, registry_version BIGINT, valid_from/to` | FK `(tenant_id, worktree_id) → worktree_canvas_worktree` ON DELETE RESTRICT；current 唯一 `(tenant_id, worktree_id)` | SQL:59-78 |
| `plugin.group_app_binding` | M (SCD2) | `binding_id, tenant_id, project_id, worktree_id, plugin_id, manifest_id, lifecycle_state, sort_order, version, assigned_by, valid_from/to` | FK 到 manifest 与 worktree；current 唯一 `(tenant_id, worktree_id, plugin_id)`；投影索引 | SQL:80-109 |
| `plugin.group_app_access_grant` | M (SCD2) | `grant_id, ..., binding_id, actor_id, capability CHECK = 'group_app:open', granted_by, expires_at, version, valid_from/to` | FK 到 binding；current 唯一 `(tenant_id, worktree_id, plugin_id, actor_id, capability)` | SQL:111-138 |
| `plugin.group_app_audit_event` | T | `event_id, ..., event_type ∈ {manifest.registered, manifest.verified, binding.changed, access.granted, access.revoked, runtime.changed}, correlation_id, details JSONB, occurred_at` | 触发器拒绝 UPDATE/DELETE | SQL:140-167 |

RLS: 四张 Master 表与 Audit 均 ENABLE + FORCE RLS，策略以 `app.tenant_id` 与 `app.actor_id` 限定（SQL:201-233）；迁移不授予应用写策略（SQL:199-200 注释）。

页面侧本地数据（非服务端）:

| 实体 | 字段 | 存储 | 位置 |
|---|---|---|---|
| `PluginEntry` | id, name, version, scope, enabled, permissions[], description | `localStorage["star-capability-registry:v1"]` | `frontend/src/lib/settings/capabilityRegistry.ts:59-68, 76` |
| `ModEntry` | id, name, type, abilities[], version, source (directory/file/template) | 组件 `useState`，不持久 | `frontend/src/components/settings/ModDirectory.tsx:28-35, 63` |
| `PLUGINS` 种子 | id, name, version, description, enabled | 代码常量 | `frontend/src/components/settings/IntegrationPanels.tsx:128-132` |
| `GroupAppNavigationEntry` | plugin_id, manifest_version, label, sort_order | 请求期内存 | `frontend/src/lib/group/worktreeGroupApi.ts:373-378` |

### 4.3 接口

| 类型 | 标识 | 位置 | 状态 |
|---|---|---|---|
| REST | `GET /api/v1/worktrees/{worktree_id}/group-apps` | 路由 `group_apps.rs:266-272`，合并入 `build_group_router` `group_api.rs:826`，生产装配 `main.rs:137-155` | ✅ |
| REST | Plugin 生命周期命令（注册、启停、grant）| — | ⬜ |
| REST | `GET/POST/PATCH/DELETE /api/v1/capabilities/plugins`（设计） | `docs/api-design-mcp-capabilities.md:46-51`；代码无对应路由 | ⬜ |
| Trait | `GroupAppRegistryProvider::authorized_projection` | `group_apps.rs:80-84` | ✅（只读） |
| Struct | `PgGroupAppRegistryProvider::new(pool, host_api_version)`, `HOST_API_VERSION = 1` | `group_apps.rs:95-101` | ✅ |
| Client | `WorktreeGroupApiClient.listGroupApps(worktreeId)` | `frontend/src/lib/group/worktreeGroupApi.ts:863-865` | ✅ |
| Client | `projectGroupAppsForNavigation(value, worktreeId)` | `frontend/src/lib/group/groupAppsRegistry.ts:42-96` | ✅ |
| Domain | `PluginLifecycleManager::{install, activate, admit, begin_drain, cancel_drain, complete_drain, uninstall, upgrade, release_lease, record, state, leases, versions}` | `crates/domain-agent/src/plugin_lifecycle.rs:229-420` | 🟡（仅内存；仓内无调用方，见第 5 节） |
| Domain | `NemaInterpreterAdapter` / `NemaInterpreterRegistry::{register, bundled, parse, format, profiles}` | `crates/nema-codec/src/interpreter_plugin.rs:252-345` | 🟡（生产仅 `bundled()`） |
| Vocabulary | `sandtree-core`: `PluginId`, `CapabilityNamespace`, `EventType::PluginGenerationChanged`, `ST-PLG-001..003` | `crates/sandtree-core/src/model/{id,capability,event,error}.rs` | 🟡（不被其他 crate 依赖） |

### 4.4 状态机与关键流程

Worktree Group 插件导航（代码现状）:

```text
[服务端] binding.lifecycle_state='active' AND manifest.verification_status='verified'
         AND host_api 区间包含 1 AND actor 持有未过期 group_app:open grant
         → 投影出现 ;  任一条件不满足 → 投影不出现
[客户端] preview(无 provider) | loading → live(投影通过校验) | error(可重试)
         Worktree 切换 / requestKey 变化 → 回到 loading，清除旧投影
```

- 服务端投影的重验顺序: 锁定 `permission.project_role_binding` 的 membership version → 锁定 `worktree_canvas_worktree` 与 `multica.worktree_project_binding`，拒绝归档 Worktree → 读 `plugin.group_app_registry_state` 当前 `registry_version`（缺失时为 0） → 联查 binding/manifest/grant 并 LIMIT 101（`group_apps.rs:138-228`）。超过 100 条返回 internal 错误。
- 客户端轮询: 挂载后立即加载，之后每 30 秒且页面可见时加载，`visibilitychange` 时加载（`page.tsx:981-992`）。

设计目标的生命周期（`docs/basic-design.md:4496-4502`, `docs/requirements.md:2457`）:

```text
REGISTERED → VALIDATING → CONFIGURING → ACTIVE ↔ DEGRADED → DRAINING → DISABLED
启用: 验证来源/签名与兼容范围 → 校验权限与依赖 → 执行兼容迁移 → 启动隔离 Adapter → 建立订阅 → 公布入口
禁用: 立即拒绝新命令并撤销 Tool/Secret capability → DRAINING → 限时完成或取消在途调用 → 删除订阅与入口 → 写 Audit
```

- 代码中的 `PluginLifecycleManager`（`plugin_lifecycle.rs:162-183`）允许的转移: `Installed→Active`、`Installed→Uninstalled`、`Active→Draining`、`Draining→Drained`、`Draining→Active`（取消排空）、`Drained→Uninstalled`；`admit` 仅在 `Active` 下递增租约计数（`:269-284`）。这套状态机与 DB 的 `lifecycle_state` 集合不一致（DB 有 `registered/validating/configuring/degraded/disabled`，内存有 `Drained/Uninstalled`）。
- 该 manager 只提供内存态，不与 Registry 表或投影联动。

Lane 级插件页签与 Group 页面的插件入口是两条不同的数据路径: Lane 页签读 `store.integrations`（`BranchWorkspace.tsx:53, 196-206`，数据来自 `frontend/src/lib/seed.ts:337`），Group 页面读服务端投影（`page.tsx:952-976`）。

### 4.5 权限与安全

- 导航投影的鉴权: `validate_actor` 与 `require_scope(&actor, "worktree:read")`（`group_apps.rs:278-279`），然后经 `resolve_worktree_context` 解析 Project 与 `context_version`（`group_apps.rs:283`）；provider 在事务内锁定 membership 版本比对（`group_apps.rs:138-155`），不一致即 `Unavailable`，实现 fail-closed。
- 响应头 `Cache-Control: no-store`（`group_apps.rs:340`）。响应只包含 `plugin_id / manifest_version / label / sort_order`，不返回 capability、Secret、外部 URL 或原始 manifest（`group_apps.rs:246-250, 259-264`，与 `docs/basic-design.md:4512` 一致）。
- 插件导航可见性不等于执行权限（`page.tsx:3321, 3334`）。
- 本地持久化的能力条目不含凭据字段（`PluginEntry` 仅 name/version/scope/enabled/permissions/description，`capabilityRegistry.ts:59-68`）。
- 迁移的 FORCE RLS 与 append-only 守卫是数据库层防线（第 4.2 节）；目标环境是否已应用 ❓。
- 未实现: 签名信任根（`docs/basic-design.md:4512` 与 `docs/design/DD-WORKTREE-GROUP-001.md` §8.3 列为 release blocker）、进程沙箱承载、capability broker、每次调用的 gateway 复验。
- `AGENTS.md:40` 要求插件具备版本化 capability 边界与隔离运行时，禁止在主进程加载任意 native code；当前代码满足"不加载"（插件执行代码不存在），但隔离运行时本身不存在。
- Plugin Hook 不得替代原生 Hook（`docs/requirements.md:2789` HOOK-007；`AGENTS.md:44`）。

### 4.6 依赖关系

- `group_apps.rs` 依赖 `super::{require_scope, validate_actor, AuthenticatedUser, GroupApiError, GroupApiState}`（`group_apps.rs:38`）与 `sqlx::PgPool`；表依赖 `worktree_canvas_worktree` 与 `multica.worktree_project_binding`（SQL:70-71, 96-99, 124-126）与 `permission.project_role_binding`（`group_apps.rs:141-153`）。
- 前端 Group 页面依赖 `worktreeGroupApi` 与 `groupAppsRegistry`（`page.tsx:509`），导航的 worktree 上下文来自 `GroupContext`。
- `domain-agent::plugin_lifecycle` 依赖 `crate::capability_profile::CapabilityProfileDigest`（`plugin_lifecycle.rs:65`）。
- `nema-codec` 插件契约引用 `domain-agent::PluginLifecycleManager` 与 `sandboxd` 作为可复用基础设施，但声明两者之间的连接仍是 runtime gap（`NEMA_INTERPRETER_PLUGIN_CONTRACT.md:51-56`）。
- `sandboxd` 的进程隔离服务（`crates/sandboxd`）在仓内存在，与插件运行时的关系为设计意图，未接线。

### 4.7 页面设计

### 4.7.1 /worktree/[id]/group

文件: `frontend/src/app/worktree/[id]/group/page.tsx`

布局:

| 区域 | 位置 | 说明 |
|---|---|---|
| 主区 | `page.tsx` 中央 `<section>` 分派 `currentApp` | `currentApp === "plugins"` 显示授权插件列表（`page.tsx:3272-3325`）；`selectedPlugin` 显示单个插件页（`page.tsx:3327-3336`） |
| 侧栏 | `visibleGroupApps` 同级 App 列表，插件项与 `GROUP_APPS` 合并（`page.tsx:842-852`） | 插件项 `subtitle = "Plugin App · v{manifestVersion}"`，图标 `Plug` |
| 右侧栏 | `<aside aria-label="聊天、Worktree 与团队面板">`（`page.tsx:3340`） | 与插件无关 |
| 顶栏 / 底栏 | 由 Group 页面 layout 提供 | 未在本功能范围内核实 |

组件树（插件相关）: `GroupPage` → `visibleGroupApps` 计算（`page.tsx:842`）→ `loadGroupAppsEffect`（`page.tsx:939-993`）→ `PluginsRegistryView`（内联于 `page.tsx:3272-3325`）→ `PluginAppView`（内联于 `page.tsx:3327-3336`）。

状态矩阵:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 (live) | 投影返回且通过校验 | 版本与计数条 + 插件卡片 `data-testid="group-plugin-{id}"`（`page.tsx:3300-3316`） | ✅ |
| 空 | live 且 `apps.length === 0` | "当前 Worktree 没有已授权显示的 Plugin App。"（`page.tsx:3319`） | ✅ |
| 加载 | 挂载、刷新或代际变化 | "正在读取当前 Worktree 的授权 Plugin Registry；读取期间不显示本地预览项。"（`page.tsx:3289-3291`） | ✅ |
| 错误 | 请求失败或投影校验失败 | 红色 alert + "重试"按钮（`page.tsx:3293-3298`） | ✅ |
| 未授权 | 服务端 401/403 | 错误分支展示 `message`（`page.tsx:973`） | 🟡（错误文案未区分未授权与服务不可用） |
| 未接入 | `groupApi` 为空（无 API provider） | "Plugin Registry 尚未连接。当前不显示本地示例插件，也不提供安装、启用或授权操作。"（`page.tsx:3283-3287`） | ✅ |
| 禁用 | 插件 binding 非 active 或 grant 撤销 | 不出现在投影中 | 🟡（仅服务端 SQL 过滤，无 UI 禁用态） |

交互:

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 进入插件页 | 插件出现在投影中 | 设置 `?app=plugin:{id}`，`selectedPlugin` 渲染 | 本地 URL 状态 | ✅（`resolveAppId` `page.tsx:604-612`） |
| 刷新授权列表 | `groupApi` 存在且非 loading | 重新请求投影 | `listGroupApps` | ✅（`page.tsx:3277-3279`） |
| 重试 | 错误态 | 同上 | `listGroupApps` | ✅（`page.tsx:3296`） |
| 安装、启用、授权插件 | — | 不提供入口 | 无 | ⬜（文案明示未提供，`page.tsx:3285`） |
| 运行插件功能 | — | 页面仅显示"插件执行界面尚未安装" | 无 | ⬜（`page.tsx:3334`） |

数据: 来源为服务端 REST 投影（`GroupAppRegistryProjection`），字段 `worktree_id, registry_version, correlation_id, apps[]`（`worktreeGroupApi.ts:380-385`）；`apps` 每项 `plugin_id, manifest_version, label, sort_order`（`worktreeGroupApi.ts:373-378`）。无 mock 回落（preview 模式不展示示例）。

与文档设计的差距:

- FR-50-05、PLG-004: provider 缺失时须为"明确标记的本地原型预览"，当前页面只显示"未连接"说明（`page.tsx:3283-3287`），无可选的预览开关；文档可接受，但与 `docs/basic-design.md:4512` 的"UI 预览开关"表述不一致。
- FR-50-14: 30 秒轮询与 AGENTS 实时协作条款的关系未裁定（`page.tsx:981-983`；`AGENTS.md:42`）。
- AC-PLG-001（撤权后移除入口并拒绝新 capability 调用）: 入口移除已由投影 SQL 满足，capability 拒绝未实现。
- PLG-003: 插件页未展示 `correlation_id` 与 `schema_version`，仅 `registry_version` 可见（`page.tsx:3303`）。

### 4.7.2 /settings?tab=mod

文件: `frontend/src/app/(app)/settings/page.tsx`（分派 `activeId === "mod"` → `ModDirectory`，`page.tsx:218-219`）；组件 `frontend/src/components/settings/ModDirectory.tsx`。

布局: `/settings` 左导航"扩展"分组含 Mod（`page.tsx:89-95`），主区渲染 `ModDirectory`（`page.tsx:218-219`）；顶栏与侧栏由 `/settings` 布局提供，未核实。

组件树: `SettingsPage` → `ModDirectory`（`ModDirectory.tsx:62`）→ 徽标、浏览区 `LOCAL_DIRECTORY_MODS`（`:39-44`）、文件安装区（`:170-188`）、模板区（`:190-225`）、已安装列表（`:227-259`）。

状态矩阵:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | 有已安装 Mod | 已安装列表（`mod-dir-installed-item-*`） | ✅（本地） |
| 空 | 无已安装 | "暂无已安装 Mod — 从上方目录 / 文件 / 模板添加"（`ModDirectory.tsx:231-233`） | ✅ |
| 错误 | 文件非 JSON 或缺字段 | `mod-dir-file-error`（`:183-187`） | ✅ |
| 未接入 | 始终 | 徽标"本地目录预览 — 目录服务未接入"（`:122-124`） | ✅（诚实标注） |
| 加载 / 未授权 / 禁用 | — | 无 | ⬜ |

交互:

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 安装目录 Mod | 未安装 | 加入已安装列表 | 组件 state | 🟡（不持久，`ModDirectory.tsx:22-23`） |
| 从文件安装 | 选择 `.json`，含 name/type/version/abilities | 加入列表或显示错误 | 组件 state | 🟡（`:72-95`） |
| 用模板新建 | 名称非空 | 生成 `abilities: []`、版本 `0.1.0` 的 Mod | 组件 state | 🟡（`:97-116`） |
| 启用或停用 | — | 无启用列 | 无 | ⬜ |

数据: 来源为组件内常量与 state，无 REST。

与文档设计的差距:

- FR-50-15: 无双源切换、无启用列、隔离说明未出现在该组件中（`ModDirectory.tsx` 全文）；SRS-SETTINGS-001 FR-ST-003 标 ✅ 与代码不符（`docs/requirements/SRS-SETTINGS-001.md:31`）。
- FR-50-16: 安装不持久、不写运行时。
- FR-50-10: 无隔离执行说明与实现。
- 文件安装接受 `.json`，但提示文字写 `.mod.json`（`ModDirectory.tsx:174`，`accept` 属性见 `:178`）。

### 4.7.3 /settings/advanced/plugins

文件: `frontend/src/app/(app)/settings/advanced/[tab]/page.tsx`（分派 `tab === "plugins"` → `PluginsSettingsPanel`，`:40`）；面板 `frontend/src/app/(app)/settings/advanced/[tab]/SkillsPluginsPanels.tsx:124-235`。

布局: 高级设置 layout 的 tab 导航含 Plugins（`frontend/src/app/(app)/settings/advanced/layout.tsx:41`）；主区为 `PluginsSettingsPanel`。

组件树: `AdvancedSettingsTabPage` → `PluginsSettingsPanel`（`SkillsPluginsPanels.tsx:124`）→ 添加表单（`:167-193`）→ 列表（`:195-232`）。

状态矩阵:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | 有条目 | 卡片含名称、版本、作用域、描述、权限 chip、启停与移除按钮 | ✅（`:198-230`） |
| 空 | `registry.plugins.length === 0` | "尚未安装任何 Plugin。"（`:195-196`） | ✅ |
| 错误 | 添加时名称为空 | `role="alert"` 文案 | ✅（`:137, 187`） |
| 未接入 | 始终，无后端 | 无标注 | 🟡（与 `/settings` 面板不同，未标注本地持久化，见 F17 差距 FR-17-45 的对照） |
| 禁用 | `enabled=false` | 卡片 `opacity-60`，按钮显示"关" | ✅（`:200, 222-223`） |

交互:

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 添加插件 | 名称非空 | `capabilityRegistryApi.addPlugin` | `localStorage` | 🟡（`:135-149`） |
| 启停 | — | `togglePlugin` | `localStorage` | 🟡（`capabilityRegistry.ts:260-267`） |
| 移除 | — | 直接移除，无二次确认 | `localStorage` | 🟡（`:225-227`；无确认） |

数据: `useCapabilityRegistry()` 订阅 `registryState.plugins`（`capabilityRegistry.ts:185-186`）；种子 `plugin-seed-kanban-orchestrator`（`:125-133`）。

与文档设计的差距:

- FR-50-17 与 PLG-001: 无服务端持久化；`docs/api-design-mcp-capabilities.md:46-51` 的 `/api/v1/capabilities/plugins` 未实现。
- 无 manifest、版本兼容或权限授予校验；权限字符串仅解析（`:145`）。
- 启停不产生生命周期事件（PLG-002）。

### 4.7.4 /settings?tab=plugins

文件: `frontend/src/app/(app)/settings/page.tsx`（分派 `plugins` → `IntegrationPanels active="plugins"`，`page.tsx:234-236`）；面板 `frontend/src/components/settings/IntegrationPanels.tsx:397-431`。

布局: `/settings` 左导航"扩展"分组含 Plugins（`page.tsx:94`）；主区为 `IntegrationPanels`。

组件树: `SettingsPage` → `IntegrationPanels`（`IntegrationPanels.tsx:540`）→ `PluginsPanel`（`:397`）→ `PanelIntro` 与 `Toggle`。

状态矩阵:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | 始终（种子） | 三条插件种子 | 🟡（静态） |
| 未接入 | 始终 | 说明文案"启停仅本地 UI 状态 — 插件运行时未接入，不持久化"（`:404`） | ✅（诚实标注） |
| 空、加载、错误 | — | 无 | ⬜ |

交互:

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 切换启停 | — | 仅组件 state | 无 | 🟡（`:420-425`，不持久） |

数据: `PLUGINS` 常量（`IntegrationPanels.tsx:128-132`），与 `/settings/advanced/plugins` 的 registry 不共享数据源（F17 差距 FR-17-26 同样记录）。

与文档设计的差距:

- FR-50-18: 不展示真实插件状态；与高级面板两套数据源并存。
- PLG-002: 启停无生命周期语义。

### 4.7.5 Lane 级 Plugins 页签（/worktree 页面的 BranchWorkspace）

文件: `frontend/src/components/run/BranchWorkspace.tsx`（由 `frontend/src/app/worktree/page.tsx:583, 618` 渲染）。

布局: Lane 应用页签集合 `LANE_APP_TABS` 含 `plugins`（`BranchWorkspace.tsx:32-40`），主区渲染 `lane-app-plugins`（`:195-215`）。

组件树: `BranchWorkspace` → 页签切换 → `lane-app-plugins` 列表（`:196-206`）或空态与跳转链接（`:197-198, 210`）。

状态矩阵:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | `integrations.length > 0` | 列表最多 8 项，显示 `display_name` 与 `status`（`:200-206`） | 🟡（数据为 `store.integrations` 种子，非插件） |
| 空 | `integrations.length === 0` | "尚未安装任何 Plugin。"（`:198`，文案来自 `zh-CN.ts:828`） | ✅ |
| 未接入 | 始终 | 无说明 | 🟡 |

交互:

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 前往设置 | — | 链接 `/settings?tab=integrations` | URL | 🟡（`:210`；该 tab 无映射，回落 MCP，`frontend/src/app/(app)/settings/page.tsx:169`） |

数据: `store.integrations`（`frontend/src/lib/store.ts:167, 423`，种子 `frontend/src/lib/seed.ts:337-345`）；字段 `id, kind, display_name, status`。

与文档设计的差距:

- FR-50-19: 应显示 Lane 的 Plugin App 投影，当前显示集成种子。
- 链接目标 `integrations` 不是设置页有效 tab。

## 5. 当前实现

| 模块 | 路径 | 状态 | 证据 |
|---|---|---|---|
| 群组插件导航投影 REST | `crates/star-api-rest/src/group_api/group_apps.rs` | ✅（只读，无测试） | 路由 `:266-272`；provider `:109-254`；无 `#[test]` |
| 群组 API 装配 | `crates/star-api-rest/src/group_api.rs`，`crates/star-api-rest/src/main.rs` | ✅ | `group_api.rs:436-437, 826`；`main.rs:137-155` |
| Plugin Registry 迁移 | `db/migrations/2026-09-29-worktree-group-phase-6-plugin-registry.sql` | 🟡（DDL 存在；目标库应用状态 ❓） | 表与守卫 `:25-233` |
| Plugin 写路径 | （无） | ⬜ | 无 INSERT/UPDATE/DELETE 到 `plugin.*`（见 FR-50-08） |
| Manifest ingest 与签名验证 | （无） | ⬜ | 见 FR-50-07 |
| Group 页面插件视图 | `frontend/src/app/worktree/[id]/group/page.tsx:823-852, 952-993, 3272-3336` | ✅（live/preview/error） | 见第 4.7.1 节 |
| 群组投影客户端与校验 | `frontend/src/lib/group/worktreeGroupApi.ts:373-385, 863-865`，`frontend/src/lib/group/groupAppsRegistry.ts:42-115` | ✅ | — |
| Mod 目录 | `frontend/src/components/settings/ModDirectory.tsx` | 🟡（本地态） | `:39-44, 63, 122-125` |
| 设置页 Mod 分派 | `frontend/src/app/(app)/settings/page.tsx:218-219, 89-91` | ✅ | — |
| 设置页内联 ModPanel | `frontend/src/app/(app)/settings/page.tsx:256-319` | 🗑（死代码，无 JSX 引用） | 全文件仅定义行 `:260`，无 `<ModPanel` 调用；含隔离说明文案 `:313-315` |
| 设置页 Plugins 预览 | `frontend/src/components/settings/IntegrationPanels.tsx:128-132, 397-431` | 🟡（静态种子） | — |
| 高级 Plugins 面板 | `frontend/src/app/(app)/settings/advanced/[tab]/SkillsPluginsPanels.tsx:124-235` | 🟡（localStorage） | — |
| 能力注册表 | `frontend/src/lib/settings/capabilityRegistry.ts:59-68, 76, 185-270` | 🟡（localStorage，无服务端） | — |
| Lane Plugins 页签 | `frontend/src/components/run/BranchWorkspace.tsx:32-40, 195-215` | 🟡（integrations 种子） | — |
| 插件生命周期状态机 | `crates/domain-agent/src/plugin_lifecycle.rs` | 🟡（内存；无调用方） | `lib.rs:2277` 导出；11 个 `#[test]`；`check_lifecycle_transition` `:162-183` |
| NEMA 解释器插件 | `crates/nema-codec/src/interpreter_plugin.rs` | 🟡（生产仅 bundled；8 个 `#[test]`） | `:252-345`；wasm 调用 `crates/nema-codec-wasm/src/lib.rs:119-156` |
| NEMA 插件契约文档 | `crates/nema-codec/NEMA_INTERPRETER_PLUGIN_CONTRACT.md` | ✅（文档） | `:17-21, 42-56` |
| sandtree 插件词汇 | `crates/sandtree-core/src/model/{id,capability,event,error}.rs` | 🟡（仓内 crate，`Cargo.toml` 中无其它 crate 依赖它） | `Cargo.toml:74`；`crates/sandtree-core/src/lib.rs:1-30` |
| 插件隔离运行时 / capability broker / gateway | （无） | ⬜ | `AGENTS.md:40`；`plugin_lifecycle.rs:3-6` |

## 6. 差距与后续

| 差距 | 影响 | 闭合它的下一步 |
|---|---|---|
| 没有插件注册、启用、grant、manifest ingest 的任何写路径（FR-50-07, FR-50-08） | 投影永远为空或依赖手工 SQL；"启用插件"无法在产品内完成 | 实现受权的 lifecycle command 与 ingest 作业，写入 `plugin.*` 并写 Audit；ingest 作业须独立授权 |
| 签名与来源信任根未定（FR-50-07） | `verified` 无法被可信地置位，导航投影无法启用任何插件 | 在 ADR/详细设计中选定签名算法与信任根，并列为 release blocker |
| 插件运行时与 capability gateway 未实现（FR-50-10, FR-50-11） | 无法执行插件功能；页面只能显示占位文案 | 选定隔离承载（进程沙箱或 WASM）并接入 `sandboxd`，实现逐次调用的 gateway 复验 |
| Registry scope 冲突: 代码 Worktree-scoped，设计 Engineering Run-scoped（第 4.1 节与第 8 节） | 迁移需新增 Run binding/current projection；现有数据迁移策略未定 | 按第 8 节裁决实施 Run 级迁移，并保留 Worktree 投影兼容期 |
| 投影 provider 无测试（`group_apps.rs` 无 `#[test]`；前端无 `listGroupApps` 测试） | fail-closed 逻辑与 SQL 重验无回归保护 | 增加 provider 的集成测试（含 membership 变化、归档 Worktree、grant 过期、超 100 条）与客户端 `listGroupApps` 单测 |
| Mod 目录、`/settings` Plugins、高级 Plugins 三处各自本地态且互不一致（FR-50-15..18） | 用户在一处添加的条目在另一处不可见；与 SRS FR-ST-003 不符 | 统一为单一数据源（服务端 Plugin Registry 或 capability REST），删除种子与死代码 `ModPanel` |
| Lane Plugins 页签显示 integrations 种子（FR-50-19） | 页签内容与 Plugin 无关，链接目标无效 | 改为消费 Run 级 Plugin 投影；修正链接或在 `LEGACY_TAB_MAP` 增加映射 |
| 30 秒轮询与 AGENTS 实时协作条款（FR-50-14） | 若条款适用于导航投影则违反；若不适用需写明 | 裁定适用范围；若适用，改用服务端推送或版本化变更通知 |
| 禁用路径无 drain/cancel（FR-50-09） | 撤权后在途调用无收敛策略 | 按 `docs/requirements.md` PERF-004 与 AC-PERF-003 定义 drain/cancel policy |
| 插件 Hook 无实现（FR-50-20） | HOOK-007 无法验收 | 在插件运行时落地后补 advisory hook 的 grant 检查，并保持 builtin guard 不可替代 |
| `PluginLifecycleManager` 状态集合与 DB lifecycle 不一致（第 4.4 节） | 两套模型难以互相映射 | 以 DB 状态集合为准统一转移表，或明确内存 manager 为运行时缓存 |
| NEMA 第三方解释器无独立安装（FR-50-22） | 解释器只能随产品构建发布 | 按契约文档的隔离 worker 方案实现 request/response 协议后再开放注册 |
| `sandtree-core` 无消费者（第 5 节） | 插件词汇可能与 Registry 命名漂移 | 决定复用或移出；若复用，统一 `PluginId` 与 `plugin_id` 的格式规则 |

## 7. 验收与测试

| 测试 | 位置 | 覆盖 | 验证状态 |
|---|---|---|---|
| groupAppsRegistry 投影校验（6 个用例） | `frontend/src/lib/group/__tests__/groupAppsRegistry.test.ts` | 重复 ID、控制字符、超长、非法 correlation 与版本、非法 sortOrder | 静态计数，未执行 |
| 高级 Plugins 面板（7 个用例，含 Capability 面板） | `frontend/src/app/(app)/settings/advanced/[tab]/CapabilityPanels.test.tsx` | 添加、启停、移除、权限解析、localStorage | 静态计数，未执行 |
| `/settings` Integration 面板组（15 个用例） | `frontend/src/components/settings/IntegrationPanels.test.tsx` | 各面板列表与本地 toggle | 静态计数，未执行 |
| Mod 目录（8 个用例） | `frontend/src/components/settings/ModDirectory.test.tsx` | 本地安装、文件安装与校验、模板新建 | 静态计数，未执行 |
| 插件生命周期（11 个 `#[test]`） | `crates/domain-agent/src/plugin_lifecycle.rs`（模块 `tests`，`:514` 起） | 转移表、drain、租约计数 | 静态计数，未执行 |
| NEMA 解释器插件（8 个 `#[test]`） | `crates/nema-codec/src/interpreter_plugin.rs`（模块 `tests`，`:497` 起） | profile 精确选择、未知 profile 不回落、重复 profile fail-closed | 静态计数，未执行 |

无测试覆盖:

- `crates/star-api-rest/src/group_api/group_apps.rs`（文件内无 `#[test]`；全仓 `group_apps` 相关 Rust 测试为 0，见 `git grep` 结果）。
- `worktreeGroupApi.listGroupApps` 客户端方法与 Group 页面的 live/preview/error 渲染（前端测试中无 `group-plugin-` 或 `plugin-app-` 选择器）。
- Lane Plugins 页签（`lane-app-plugins` 无测试选择器引用）。
- Plugin Registry 迁移的 RLS 与 SCD2 守卫（设计文档 DD-WORKTREE-GROUP-001 §8.3 称已在隔离 PostgreSQL 验证，但未核实其证据）。

未验证: 核对为静态阅读，未执行任何测试，未在浏览器中验证页面，未核实目标数据库是否已应用迁移或 `GroupApiState` 在生产环境的装配结果之外的运行时行为。

## 8. 来源与裁决

| 源文档 | 吸收内容 | 与代码或其他源的差异 | 裁决 |
|---|---|---|---|
| `docs/specs/domain-app-spec.md`（seed，Draft v0.1，2026-09-03） | 独立 `domain-app` crate、`app.*` 表、AppVersion 审核流、INV-APP-01..06、APP-001..006 错误码、§0 现状描述 | `crates/domain-app` 不存在（`git ls-tree -d 637ed19d crates/` 仅有 `crates/application` 匹配 `app`）；`app` schema 不存在；AppDefinition、AppManifest、AppInstallation、AppVersion 在 crates 与 frontend 中零匹配；§0 所称 `ALL_MODULES` 静态数组与 `AppMatrixDrawer` 直接导入仍成立（`frontend/src/lib/nav/registry.ts`、`frontend/src/components/nav/AppMatrixDrawer.tsx:15`）；§0 所称"`app_registry` 零匹配"在严格词匹配下成立，但子串 `group_app_registry` 已存在 | 设计冲突。后续接受的设计（`docs/basic-design.md` §16.8-16.9 与 `docs/requirements.md` §50.7，日期 2026-11-08）改用 `plugin` schema、Worktree/Run 级 binding 与 grant，并明确 manifest 注册不等于授权。裁决: 本文件以后者为当前设计；domain-app-spec 作为未接受的草案被取代，仅保留与后续设计不矛盾的意图（INV-APP-01 的"插件不直连数据库"见 `docs/basic-design.md:4502` 与 `docs/requirements.md:2455`；INV-APP-03 的"已发布版本不可变"见 `plugin.group_app_manifest` 的 SCD2 守卫，SQL:171-197）。INV-APP-04（安装时租户可裁剪授权）与 INV-APP-05/06（审核流与分类受控）未被后续设计采纳，记为 ⬜ 设计意图待定。 |
| `docs/requirements.md` §50.7 PLG-001..005、AC-PLG-001、PERF-004、AC-PERF-003、HOOK-007（版本 v7.09，2026-11-08） | 插件 Manifest、生命周期、导航投影、Registry 持久化拆分、性能与热插拔要求 | 行 `:1544-1548`（追溯索引）与行 `:2467-2471`（§50.7 表）的 PLG 文字不完全相同，内容一致；AC-PLG-001 使用 Engineering Run 范围，§50.7 使用"群组级别启用" | 采用 §50.7 表（`:2467-2471`）为 PLG 权威文本；范围采用 Engineering Run（见下一行） |
| `docs/basic-design.md` §16.8 Plugin App Registry 与热插拔、§16.9 W/T/M 表（2026-11-08） | 语义字段、生命周期图、运行时隔离原则、导航读取步骤、五张表分类 | §16.8 与 §16.9 写的是 Engineering Run 级 binding 与 revision，但 `plugin.group_app_binding`、`plugin.group_app_registry_state` 迁移列为 `worktree_id`；§16.8 同段承认 "migration 不提供……manifest ingest、enable/disable、grant lifecycle 或 capability gateway" | 采用为目标设计，记录 Worktree 与 Run 的 scope 冲突。裁决: 目标 scope 为 Engineering Run（最新已接受设计）；当前代码为 Worktree-scoped 兼容实现（🟡），迁移须新增 Run binding/current projection。 |
| `docs/design/DD-WORKTREE-GROUP-001.md` §8.3 与 §8.4、版本 v5.33（2026-10-25） | 插件 binding 目标 scope 为 Engineering Run；Phase 6 为"已知兼容实现，不是 Run registry 完成证据"；发布者签名信任根与沙箱承载为 release blocker | 版本日期早于 requirements v7.09 与 basic-design 2026-11-08 版本；但其 §8.3 与后续 basic-design 在 scope 上一致 | 采用 §8.3 的 release-blocker 清单与 scope 判断；不采用其"enable/disable 仅 Worktree 投影"等早期表述 |
| `docs/features/F17-settings-capabilities.md`（基线 1643559f，非 637ed19d） | Mod 目录、Plugins、高级 vs `/settings` 双数据源差距的清单 | 基线不同（1643559f 与 637ed19d）；F17 标 FR-17-26 为 🟡、FR-17-35..41 为 ⬜/🟡 | 仅作线索；各状态依 637ed19d 的代码核对给出，与 F17 的结论在 Mod 目录（FR-50-15..16）与 Plugins 面板（FR-50-17..18）上一致 |
| `docs/requirements/SRS-SETTINGS-001.md` FR-ST-003（标 ✅） | Mod 目录双源、启用列、隔离说明 | 代码中 ModDirectory 无双源、无启用列、无隔离说明；标 ✅ 与代码不符 | 以代码为准，FR-50-15 标 🟡 |
| `docs/api-design-mcp-capabilities.md` §Plugins（行 46-51） | `/api/v1/capabilities/plugins` CRUD 设计 | 代码无对应路由（`git grep "api/v1/capabilities"` 无匹配） | 作为设计意图，记 ⬜ |
| `docs/frontend/design/settings-capabilities-design.md` | 高级设置 Plugins 面板的设计与 seed | 面板已实现；设计未提及 `/settings` 并行实现 | 采用面板设计，并行实现记为差距 |
| `docs/design/DD-WORKTREE-CANVAS-001.md:3533-3537`、`docs/design/BD-CANVAS-001.md:189` | GroupAppDeepLink 为导航引用而非授权 token；GroupAppRegistry 热插拔扩展 | 与 §50.7 一致；无代码 | 采用 deep link 不授权的原则；代码未实现 deep link 的插件分支 |
| `docs/architecture/2026-09-22-mock-switches/00-design-analysis.md` | "app cluster / app plugin / plugin module" 三层开关 | 该文档的 plugin 是测试目标的功能开关（KMS、RBAC、audit、billing 等），不是产品插件 | 舍弃，不作为产品插件来源 |
| `docs/design/DD-WORKTREE-GROUP-001.md` 等 Phase 6 实施记录 | 迁移应用与 RLS 验证记录 | 文档声称在隔离 PostgreSQL 验证，但证据未在仓内核实 | 作为待核实项记入第 7 节，不据此判 ✅ |
| `NEMA_INTERPRETER_PLUGIN_CONTRACT.md` | 插件执行与生命周期的当前限制、可复用基础设施（`PluginLifecycleManager`、`sandboxd`） | 与代码一致：生产仅 bundled 解释器；无 request/response 协议 | 采用为 NEMA 插件的当前状态来源 |
| `AGENTS.md` §0 多代理并行与 Rust 桌面性能、实时协作与冲突保护、原生 Hook 强约束（pin 版本第 40、42、44 行） | 插件版本化 capability 边界与隔离运行时；已连接用户不得依赖固定轮询；插件不得替代原生 Hook | 当前代码未满足隔离运行时；Group 页面 30 秒轮询 | 采用为约束；轮询的适用范围列入第 6 节差距 |
| 环境中的 `plugin-authoring` 技能 | 关键词要求 | pin 中不存在该名称的文件或引用（`git grep -i "plugin-authoring" 637ed19d` 无匹配） | 舍弃，因为它是外部 Claude Code 技能，不是仓内来源 |
| `crates/sandtree-core`（仓内，移植自 SandTree，Apache-2.0） | `PluginId`、deny-by-default capability 模型、`PluginGenerationChanged` 事件、`ST-PLG-001..003` | 仓内无其它 crate 依赖（`Cargo.toml:74` 仅作为 workspace member）；与 Registry 的 `plugin_id` 格式规则是否一致未核对 | 记为 🟡 词汇资产，不作为 Registry 实现依据 |
| `crates/domain-agent/src/plugin_lifecycle.rs` 注释（`:1-16`） | 状态机与热卸载语义 | 与 DB 状态集合不一致 | 采用为运行时缓存的候选实现，状态集合以 DB 为准统一 |
