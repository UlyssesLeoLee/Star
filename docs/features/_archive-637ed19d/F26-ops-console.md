# F26 Ops 控制台与原子化 App 发布

> 状态摘要: /ops 页面的五个页签骨架、集群灰度与回滚、日志上传（mock AI）、指标与文档列表已有前后端代码。原子化 App 表与兼容性检查仍是静态常量，平台管理员鉴权、告警、节点列表、按 App 的晋级与 Kargo/Argo 拆分均未实现。

> 代码基线: 637ed19d; 核对方法: git reads at the pin (paths and grep); 核对日期 2026-11-19.

## 1. 目标与边界

### 1.1 目标

- 为平台管理员提供仅管理员可见的运维控制台 `/ops`，集中查看运维数据、原子化 App 的版本与契约、单独更新与回滚、租户与用户权限、控制台操作审计（SRS-OPS-CONSOLE-001 §1；IRD §1.2）。
- 每个原子化 App 独立构建、独立晋级、独立回滚；晋级前必须通过兼容性门禁，失败只影响该 App（IRD §0、§3）。
- 未接通数据源的区域显示「未接入」，不以示例数据充当事实（IRD §1.2 末段）。

### 1.2 范围

范围内：

- `/ops` 页面、五个页签、入口与导航注册。
- star-ops 的 `/api/ops/*` 端点（集群、日志 AI、指标、文档）与健康检查。
- 原子化发布的目标层：App 清单、Kargo/Argo CD 拆分、渐进发布、兼容性门禁、控制台 `/ops/v1/*` API（当前多数为 ⬜）。
- W/T/M 数据表 DDL 与 RLS。

范围外（SRS-STAR-OPS-001 §3.2；TEST-DESIGN-OPS-001 §1.2）：

- 真实 K8s/Helm 变更：当前以 `scripts/automation/helm_canary_mock.sh` 子进程替代。
- 真实 LLM 调用：当前只有 mock 通道实际可用，真实通道代码存在但默认未启用。
- OAuth 2.0、mTLS、OpenAPI 自动生成。
- 跨 App 契约测试套件（IRD G-4）与 `db/migrations` 的 owner_schema 归属（IRD G-1）。

## 2. 用户与场景

| 角色 | 说明 | 现状 |
|---|---|---|
| 平台管理员（platform_operator） | 唯一运维使用者，负责 App 晋级与回滚、租户与权限管理（IRD §1.1） | 角色判断函数存在于 `crates/star-context/src/actor.rs:175-176`，控制台未接入 |
| 租户管理员（tenant_admin） | 用户菜单的 aria 标签写死为 tenant_admin（`frontend/src/components/UserMenu.tsx:123-126`） | 与目标角色不一致，见 §6 差距 2 |

主要场景：

- S1 查看集群 release 与状态，触发灰度或集群级回滚。已实现（ClusterTab）。
- S2 上传一段日志文本，查看 AI 摘要、异常与建议。部分实现（FR-26-27、FR-26-28）。
- S3 查看五个运维 KPI 与文档列表。部分实现（FR-26-23、FR-26-31）。
- S4 查看每个 App 的当前版本、可升级版本、契约与健康，并单独晋级或回滚。未实现（⬜）。
- S5 管理租户、用户与权限，查看控制台审计。未实现（⬜）。

## 3. 需求

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-26-01 | 用户菜单提供「运维」入口，链接到 `/ops` | 高 | ✅ | `frontend/src/components/UserMenu.tsx:242-253`；菜单容器 `UserMenu.tsx:142` |
| FR-26-02 | 入口与页面仅对 platform_operator 可见，服务端按角色返回 403 | 高 | ⬜ | `UserMenu.tsx:242-253` 无角色条件；`crates/star-ops/src/ops_api.rs:94-112` 路由无鉴权层；`crates/star-ops/Cargo.toml:45-46` 注明 star-context 未引入 |
| FR-26-03 | 页头显示「仅管理员」标识 | 中 | ✅ | `frontend/src/app/ops/page.tsx:175` |
| FR-26-04 | 环境切换（staging 等） | 中 | 🟡 | 按钮显示静态文本 `staging`，无处理函数（`page.tsx:198-200`）；原型 `docs/prototypes/7 · 运维控制台（仅管理员）-html/Ops.dc.html:32` 有该控件 |
| FR-26-05 | 五个页签：运维数据、App 集群、租户、用户与权限、审计 | 高 | 🟡 | 声明 `page.tsx:26`；切换按钮 `page.tsx:179-194`；默认页签 `page.tsx:163`；租户与用户权限为占位 `page.tsx:223-224`；审计页签渲染文档列表 `page.tsx:222` |
| FR-26-06 | 集群 release 列表与状态（FR-OP-001 集群部分） | 高 | 🟡 | 前端 `ClusterTab.tsx:65-68`、`ClusterTab.tsx:143-163`；后端 `ops_api.rs:116-150`；领域 `crates/star-ops/src/ops_domain/cluster.rs:137-149`（只返回脚本输出的一条记录） |
| FR-26-07 | 集群节点列表（FR-OP-001 节点部分） | 中 | ⬜ | 路由表无节点端点（`ops_api.rs:97-110`）；SRS-OPS-CONSOLE-001 FR-OP-001 注明节点列表未实现 |
| FR-26-08 | 灰度发布，权重 0-100 | 高 | 🟡 | 滑块 `ClusterTab.tsx:172-180`；触发 `ClusterTab.tsx:90-111`；端点 `ops_api.rs:152-178`；领域 `cluster.rs:152-175`（服务端不校验 0-100，`canary_weight` 为 u8，见 `cluster.rs:46`） |
| FR-26-09 | 集群级回滚到指定 revision | 高 | 🟡 | 输入与按钮 `ClusterTab.tsx:190-211`；触发 `ClusterTab.tsx:113-133`；端点 `ops_api.rs:180-201`；领域 `cluster.rs:178-195` |
| FR-26-10 | 集群状态查询 | 中 | 🟡 | `ClusterTab.tsx:76-88`、`ClusterTab.tsx:214-248`；端点 `ops_api.rs:212-259`，release 名固定为 `star-mcp`（`ops_api.rs:213`），失败时返回 `phase` 为 `Unknown`（`ops_api.rs:239-257`） |
| FR-26-11 | 原子化 App 表：每个 App 的当前版本、可升级版本、契约、健康（FR-OP-002） | 高 | 🟡 | 静态常量 `page.tsx:28-46`；表格 `page.tsx:64-100`；无数据接口 |
| FR-26-12 | 按 App 单独更新与回滚（按 App 的 Freight 晋级） | 高 | ⬜ | 行内按钮无处理函数（`page.tsx:92-93`）；`deploy/gitops/kargo/kargo-dev-staging.yaml:24-26` 仅一个 Warehouse |
| FR-26-13 | 兼容性检查结果展示（FR-OP-003） | 高 | 🟡 | 静态清单 `page.tsx:48-54`，渲染 `page.tsx:102-117`，不由任何检查计算 |
| FR-26-14 | 兼容性门禁自动计算，失败阻断晋级（IRD §3.3 五项） | 高 | ⬜ | 无实现；IRD G-4 注明跨 App 契约测试套件不存在 |
| FR-26-15 | 晋级路径 dev → staging → prod，prod 需审批 | 高 | ⬜ | 路径为静态文本 `page.tsx:119-126`；发布按钮无处理函数 `page.tsx:138-141` |
| FR-26-16 | 渐进发布 10/30/60/100，分析门禁失败自动回滚（FR-OP-004） | 高 | ⬜ | 步骤为静态文本 `page.tsx:128-136`；`deploy/` 中无 Rollout 与 AnalysisTemplate |
| FR-26-17 | 每个 App 独立构建并输出镜像摘要 | 高 | 🟡 | `.github/workflows/publish-star-canvas-services.yml:110-113` 按矩阵构建三个 canvas 镜像；`:426-429` 校验 digest；star-api-rest 与 star-bff 未纳入（IRD G-3） |
| FR-26-18 | App 清单 `deploy/apps/<app>/app.yaml` | 高 | ⬜ | `deploy/` 下无 `apps/` 路径 |
| FR-26-19 | Kargo 按 App 独立 Warehouse 与 Stage 链 | 高 | ⬜ | `deploy/gitops/kargo/kargo-dev-staging.yaml:24-26` 为单一 Warehouse `star-services`，订阅三个镜像（`:33-51`）；Stage 均引用它（`:74-75`、`:128`） |
| FR-26-20 | Argo CD ApplicationSet 按 App × 环境生成 | 中 | ⬜ | `deploy/gitops/argocd/argocd-applications.yaml:59-70`、`:100-111` 为按环境的 Application；全仓无 `ApplicationSet` |
| FR-26-21 | Argo Rollouts 每 App 的 Rollout 与 AnalysisTemplate | 中 | ⬜ | `deploy/` 中无 `kind: Rollout` 或 `kind: AnalysisTemplate` |
| FR-26-22 | 数据库迁移标注 owner_schema，支持 expand/contract | 中 | ⬜ | `db/migrations/` 中无 `owner_schema`（共 110 个文件） |
| FR-26-23 | 运维数据五个 KPI（cpu_avg、mem_avg、active_tasks、mcp_qps、llm_token_daily） | 高 | 🟡 | 卡片 `MetricsTab.tsx:81-127`；端点 `ops_api.rs:394-414`；`cpu_avg` 与 `mem_avg` 为常量比值（`crates/star-ops/src/ops_domain/metrics.rs:142-143`） |
| FR-26-24 | 运维数据趋势图 | 低 | ⬜ | 占位文本 `MetricsTab.tsx:131-139` |
| FR-26-25 | 在线用户、运行中 Run、API 错误率、事件积压（IRD §1.2 运维数据页签） | 中 | ⬜ | 无代码；IRD §1.2 为设计 |
| FR-26-26 | 告警列表（FR-OP-005） | 高 | ⬜ | SRS-OPS-CONSOLE-001 FR-OP-005 标为未实现；`MetricsTab.tsx:68-73` 只显示查询错误 |
| FR-26-27 | 日志上传，content 上限 1 MiB | 高 | 🟡 | 表单 `LogAITab.tsx:81-161`；后端 `ops_api.rs:284-341`，上限 `ops_api.rs:265`、`:289-295`；前端调用路径见 §6 差距 3 |
| FR-26-28 | 按 log_id 查询 AI 分析结果 | 高 | 🟡 | 端点 `ops_api.rs:369-387` 对任意 id 返回 `LogAnalysis::stub_for`（`crates/star-ops/src/ops_domain/log.rs:83-95`）；上传时的分析结果被丢弃（`ops_api.rs:318`） |
| FR-26-29 | AI 通道 Fallback Ladder，真实通道优先，mock 兜底 | 高 | 🟡 | 通道顺序 `crates/star-ops/src/ops_ai/mod.rs:43-50`；默认 `api_key: None` 使真实通道不启用（如 `ops_ai/gemini.rs:200-202`）；mock 兜底 `ops_ai/mock.rs:28-30`、`:46-50`；非重试错误直接返回 `ops_ai/ladder.rs:64-67` |
| FR-26-30 | 置信度低于 0.5 时标记需人工复核 | 中 | ✅ | `ops_api.rs:372`、`:382`；`LogAITab.tsx:72-76`、`:237-242` |
| FR-26-31 | 文档列表，扫描 docs 下四类子目录（F-04） | 低 | ✅ | 端点 `ops_api.rs:421-450`；扫描 `crates/star-ops/src/ops_domain/docs.rs:111-137`；卡片 `DocsTab.tsx:103-132` |
| FR-26-32 | 文档链接可打开 | 低 | ❓ | 链接为 `DocsTab.tsx:175-177` 的 `/${path}`；`frontend/src/app` 下无 docs 路由，`frontend/public` 下无 docs 目录；需在浏览器中点击确认 |
| FR-26-33 | 租户页签：租户列表、成员与 Project 数、配额、停用 | 中 | ⬜ | 占位 `page.tsx:223`、`page.tsx:154-160`；领域 crate `domain-tenant` 与 `star-quota` 存在但未被 star-ops 依赖 |
| FR-26-34 | 用户与权限页签：平台角色、租户角色、吊销、最后一名管理员保护 | 中 | ⬜ | 占位 `page.tsx:224`；IRD §1.1、§5 |
| FR-26-35 | 审计页签：控制台操作与自动回滚记录（WORM） | 高 | ⬜ | 审计页签渲染的是文档列表 `page.tsx:222`；`db/migrations/2026-09-08-ops-cluster.sql:62` 的审计表无写入代码 |
| FR-26-36 | 平台管理员引导（STAR_PLATFORM_BOOTSTRAP_ADMIN），最后一名保护 | 中 | ⬜ | 全仓无该变量名匹配 |
| FR-26-37 | 控制台 API `/ops/v1/*`（apps、promote、rollback、tenants、users、audit） | 高 | ⬜ | 路由仅有 `/api/ops/*`（`ops_api.rs:97-110`） |
| FR-26-38 | W/T/M 六张表 DDL 与 RLS | 高 | 🟡 | `db/migrations/2026-09-08-ops-cluster.sql:12`、`:55`；`2026-09-08-ops-metrics.sql:12`、`:40-41`；`2026-09-08-ops-log.sql:14`、`:91`、`:145`，RLS 见 `:79-80`、`:132-133`、`:185-186` |
| FR-26-39 | 运行时持久化接入 | 高 | ⬜ | `crates/star-ops/Cargo.toml` 依赖列表（`:18-64`）不含 star-pg-adapter；`crates/star-pg-adapter/src/repository/mod.rs:44-49` 声明了 ops 仓储但无调用方 |
| FR-26-40 | 健康检查与 6 字段错误模型 | 中 | ✅ | `ops_api.rs:108-110`、`:454-460`；`crates/star-ops/src/error.rs:36`、`:76-82` |
| FR-26-41 | 请求体大小限制 | 中 | 🟡 | 仅对日志 content 做 1 MiB 校验（`ops_api.rs:289-295`）；`ops_api.rs:155` 注释提到 RequestBodyLimitLayer，但路由层（`ops_api.rs:94-112`）未应用 |
| FR-26-42 | 界面文案三语（zh-CN、en、ja） | 中 | 🟡 | 页签与标题为中文硬编码（`page.tsx:26`、`:174-175`）；集群卡片为英文硬编码（`ClusterTab.tsx:149`、`:160`、`:171`、`:186`、`:196`、`:210`）；`userMenu.ops` 键存在（`frontend/src/lib/i18n/zh-CN.ts:106`） |

## 4. 设计

### 4.1 概念模型

| 概念 | 含义 | 代码落点 | 状态 |
|---|---|---|---|
| 运维控制台 | 仅管理员使用的单页控制台，路径 `/ops` | `frontend/src/app/ops/page.tsx:162` | 🟡 |
| 页签 | 五个视图，状态为本地 React state | `page.tsx:163`、`:184` | ✅ |
| 原子化 App | 独立构建、晋级、回滚的单位；当前前端只有常量列表 | `page.tsx:38-46`；CI 矩阵 `publish-star-canvas-services.yml:110-113` | 🟡 |
| Helm release | 集群内的一次部署记录，状态为 pending、healthy、degraded、failed、canary | `crates/star-ops/src/ops_domain/cluster.rs:13-26` | 🟡 |
| 灰度（canary） | 按权重切流，目前只是调用 mock 脚本 | `cluster.rs:152-175` | 🟡 |
| 兼容性门禁 | 晋级前的五项检查 | IRD §3.3 | ⬜ |
| 晋级（Freight/Stage） | Kargo 的版本推进对象；当前为单一 Warehouse | `deploy/gitops/kargo/kargo-dev-staging.yaml:24-26` | ⬜（按 App） |
| 日志分析 | 一次上传的摘要、异常、建议与置信度 | `crates/star-ops/src/ops_domain/log.rs` | 🟡 |
| 指标 | 名称、数值、单位、趋势、更新时间 | `frontend/src/lib/ops-api.ts:269-277` | 🟡 |
| 文档引用 | 路径、标题、类别、更新时间 | `crates/star-ops/src/ops_domain/docs.rs:111-137`；`DocsTab.tsx:174-184` | ✅ |
| 控制台审计 | 控制台操作与自动回滚记录 | IRD §4 | ⬜ |

### 4.2 数据模型

分类依据 SRS-STAR-OPS-001 §8.1：T 为业务事实与审计，W 为短 TTL，M 为慢变配置。

| 表 | 分类 | DDL 位置 | 运行时写入 | 状态 |
|---|---|---|---|---|
| ops_helm_release_state | T | `db/migrations/2026-09-08-ops-cluster.sql:12`，RLS `:55` | 无 | 🟡 |
| ops_cluster_action_log | T | `2026-09-08-ops-cluster.sql:62`，RLS `:123` | 无 | 🟡 |
| ops_log_query_log | T | `2026-09-08-ops-log.sql:14`，RLS `:79-80`（FORCE） | 无 | 🟡 |
| ops_log_entry | W | `2026-09-08-ops-log.sql:91`，RLS `:132-133` | 无；上传时 LogEntry 仅在内存中构造（`ops_api.rs:307-315`） | 🟡 |
| ops_log_analysis | W | `2026-09-08-ops-log.sql:145`，RLS `:185-186` | 无 | 🟡 |
| ops_metrics_config | M | `2026-09-08-ops-metrics.sql:12`，FORCE RLS `:40-41`，策略 `:44` | 无 | 🟡 |
| ops.platform_admin | M | IRD §4 | — | ⬜ |
| ops.app_release | T | IRD §4 | — | ⬜ |
| ops.app_compat_check | T | IRD §4 | — | ⬜ |
| ops.console_session | W | IRD §4 | — | ⬜ |
| deploy/apps/<app>/app.yaml | 清单 | IRD §3.1 | — | ⬜ |

说明：IRD §4 使用 `ops.` 前缀的表名，已落地的 DDL 使用 `ops_` 前缀表名。两者的分类一致，但表名尚未统一。

### 4.3 接口

REST 端点（`crates/star-ops/src/ops_api.rs:94-112`）：

| 方法 | 路径 | 处理函数 | 输入 | 输出 | 现状 |
|---|---|---|---|---|---|
| GET | /api/ops/cluster/releases | cluster_list `ops_api.rs:116-150` | 无 | data 为 HelmRelease 数组（`cluster.rs:29-39`） | 🟡 |
| POST | /api/ops/cluster/canary | cluster_canary `ops_api.rs:152-178` | CanaryRequest（`cluster.rs:42-49`） | HelmActionAck（`cluster.rs:60-65`） | 🟡 |
| POST | /api/ops/cluster/rollback | cluster_rollback `ops_api.rs:180-201` | RollbackRequest（`cluster.rs:52-57`） | HelmActionAck | 🟡 |
| GET | /api/ops/cluster/status | cluster_status `ops_api.rs:212-259` | 无 | ClusterStatus（`ops_api.rs:203-210`） | 🟡 |
| POST | /api/ops/log/upload | log_upload `ops_api.rs:284-341` | LogUploadBody（`ops_api.rs:275-282`） | UploadAck（`ops_api.rs:267-273`） | 🟡 |
| GET | /api/ops/log/analysis/{id} | log_analysis `ops_api.rs:369-387` | id | LogAnalysis（固定 stub） | 🟡 |
| GET | /api/ops/metrics/summary | metrics_summary `ops_api.rs:394-414` | 无 | OpsMetric 数组 | 🟡 |
| GET | /api/ops/docs | docs_list `ops_api.rs:421-450` | 无 | DocRef 数组 | ✅ |
| GET | /healthz | healthz `ops_api.rs:454-456` | 无 | "OK" | ✅ |
| GET | /readyz | readyz `ops_api.rs:458-460` | 无 | "READY" | ✅ |

目标接口（IRD §5）：`GET /ops/v1/apps`、`GET /ops/v1/apps/{app}/candidates`、`POST /ops/v1/apps/{app}/promote`、`POST /ops/v1/apps/{app}/rollback`、`GET|POST|PATCH /ops/v1/tenants[/{id}]`、`GET|PATCH /ops/v1/users/{id}/roles`、`GET /ops/v1/audit`。路由表中均不存在（`ops_api.rs:97-110`），状态 ⬜。

前端客户端 `frontend/src/lib/ops-api.ts`（相对基址 `/api/ops`，`ops-api.ts:16`）：

| 函数 | 路径 | 调用方 | 现状 |
|---|---|---|---|
| listReleases（`ops-api.ts:185`） | /cluster/releases | 无（ClusterTab 自行 fetch） | 🟡 已定义，未被调用 |
| canary（`ops-api.ts:200`）、rollback（`ops-api.ts:216`） | /cluster/canary、/cluster/rollback | 无 | 🟡 已定义，未被调用 |
| clusterStatus（`ops-api.ts:233`） | /cluster/status | 无 | 🟡 已定义，未被调用 |
| uploadLog（`ops-api.ts:240`）、getAnalysis（`ops-api.ts:252`） | /log/upload、/log/analysis/{id} | LogAITab `LogAITab.tsx:20-21` | 🟡 |
| metricsSummary（`ops-api.ts:279`） | /metrics/summary | MetricsTab `MetricsTab.tsx:43` | 🟡 |
| listDocs（`ops-api.ts:297`） | /docs | DocsTab `DocsTab.tsx:35` | 🟡 |

ClusterTab 不经过该客户端，而是直接 fetch `OPS_API_URL`（`ClusterTab.tsx:47`，默认 `http://localhost:8090`）。MetricsTab 与 DocsTab 只把 `OPS_API_URL` 用于调试文本（`MetricsTab.tsx:149-151`、`DocsTab.tsx:143-145`）。`ops-api.ts` 中的 HelmRelease（`ops-api.ts:175-183`）字段为 app_version、updated_at，与服务端结构（`cluster.rs:29-39`）及 ClusterTab 本地类型（`ClusterTab.tsx:23-31`）不一致，且未被调用。

### 4.4 状态机与关键流程

- Helm release 状态：`ReleaseStatus` 为 pending、healthy、degraded、failed、canary（`cluster.rs:13-26`），数据库 CHECK 约束一致（`ops-cluster.sql:19`）。`from_str` 对未知值返回 pending（`cluster.rs:216-227`）。代码中未编码状态迁移；SRS-STAR-OPS-001 §4 F-01 描述的 Pending → Deploying → Healthy/Degraded/Failed 迁移为 ⬜。
- 灰度流程：点击 Trigger Canary 后发出一次 POST，结果以 `Last action` 文本显示（`ClusterTab.tsx:105`、`:257-262`）。没有进度轮询；状态卡片只在挂载与手动刷新时读取（`ClusterTab.tsx:135-138`、`:245`）。整个流程没有确认步骤。
- 日志分析流程：上传成功后保存 log_id，分析查询每 5 秒轮询一次（`LogAITab.tsx:49-61`）。结果没有状态字段，查询始终返回固定 stub（见 FR-26-28）。
- 晋级流程（Kargo Freight 与 Stage）：⬜，无代码。
- 页签状态：`activeTab` 为本地 state，默认「App 集群」（`page.tsx:163`）。

### 4.5 权限与安全

| 项 | 现状 | 证据 |
|---|---|---|
| 路由鉴权 | 无。全部 /api/ops 路由与健康检查均无中间件 | `ops_api.rs:94-112` |
| 入口可见性 | 无角色条件；任何打开用户菜单的用户都能看到入口 | `UserMenu.tsx:142`、`:242-253`；导航注册无 role 字段（`registry.ts:583-592`） |
| 页面守卫 | 无。layout 与 page 都不检查角色 | `frontend/src/app/ops/layout.tsx:17-19`；`page.tsx:162` |
| 身份展示 | 页头写死了账号标识文本（此处不复述）；用户菜单写死名称与 tenant_admin 角色 | `page.tsx:201-202`；`UserMenu.tsx:123-126`；IRD §1.1 要求真实管理员身份不入库 |
| 绑定地址 | 绑定 0.0.0.0:8090，无认证 | `crates/star-ops/src/main.rs:22` |
| 跨源 | 无 CORS 层，OPTIONS 返回 405 | `ops_api.rs:820-823`（测试注释） |
| 子进程 | 以参数数组调用 bash 脚本，不经 shell 拼接；脚本路径由 crate 根目录推导 | `cluster.rs:86-133`；参数传递 `cluster.rs:157-166` |
| 脚本覆盖 | 环境变量 STAR_OPS_MOCK_SCRIPT 可替换 AI mock 脚本 | `ops_ai/mock.rs:144` |
| 环境变量 | 只读取 STAR_OPS_PORT 与 STAR_OPS_MOCK_SCRIPT；API key 没有读取来源 | `main.rs:15`；`mock.rs:144` |
| 请求体 | 仅日志 content 做 1 MiB 校验 | `ops_api.rs:289-295` |
| 审计 | 无写入 | FR-26-35 |
| 凭证 | star-credential 未被 star-ops 依赖 | `crates/star-ops/Cargo.toml:18-64` |

风险：集群灰度与回滚端点无认证且绑定所有网卡，任何能访问 8090 端口的主机都可触发。当前路径为 mock，真实路径接入前必须先补鉴权。

### 4.6 依赖关系

| 依赖 | 用途 | 状态 | 证据 |
|---|---|---|---|
| scripts/automation/helm_canary_mock.sh | F-01 的 list、canary、rollback、status | ✅ 存在且被调用 | `cluster.rs:94-97`、`:137-199` |
| scripts/automation/ai_log_mock.py | F-02 mock 分析 | ✅ 存在，由 mock 通道调用 | `ops_ai/mock.rs:33-37`、`:144` |
| star-telemetry（path 依赖） | F-03 KPI 来源 | ✅ | `crates/star-ops/Cargo.toml:57`；`metrics.rs:8-12` |
| walkdir | F-04 扫描 | ✅ | `crates/star-ops/Cargo.toml:64`；`docs.rs:28` |
| sqlx（dev-dependencies） | DDL 与 RLS 的集成测试 | 🟡 仅测试使用 | `Cargo.toml:66`、`:80`；`crates/star-ops/tests/it_db_integration.rs:215-221` |
| star-pg-adapter 的 ops 仓储 | 持久化 | 🟡 存在但未被依赖 | `crates/star-pg-adapter/src/repository/mod.rs:44-49`；star-ops 的 Cargo.toml 无该依赖 |
| star-context（is_platform_operator） | 平台管理员判断 | ⬜ 未引入 | `crates/star-context/src/actor.rs:175-176`；`Cargo.toml:45-46` |
| domain-tenant、domain-permission、domain-audit、star-quota | 租户、权限、审计 | ⬜ 未引入 | 对应 crate 目录存在；star-ops 的 Cargo.toml 无依赖 |
| Kargo 与 Argo CD（deploy/gitops） | App 发布 | 🟡 当前为单一 Warehouse 与按环境 Application | `kargo-dev-staging.yaml:24-26`；`argocd-applications.yaml:59-70`、`:100-111` |
| Argo Rollouts | 渐进发布 | ⬜ | 无匹配资源 |
| ADR-0054 | 交付栈选型 | 设计依据 | `docs/architecture/2026-08-26-upgrade/adr/0054-cd-delivery-stack-argocd-kargo-rollouts.md`（仅确认存在，正文未读） |

### 4.7 页面设计

本功能的页面路由只有 `/ops`，见 4.7.1。

### 4.7.1 /ops

文件：`frontend/src/app/ops/page.tsx`；布局 `frontend/src/app/ops/layout.tsx`。

布局：

| 区域 | 提供者 | 位置 |
|---|---|---|
| 顶栏 | AppHeader | `frontend/src/components/AppShell.tsx:48-50`，由 `layout.tsx:18` 挂载 |
| 侧栏 | 无 | `AppShell.tsx:51-54` 仅有注释占位（SubNav 未实现） |
| 主区 | 页面 main | `AppShell.tsx:61-73`（fullBleed 分支）；页面内 `page.tsx:206`（`overflow-y-auto p-4`） |
| 右侧栏 | RightChatRail | `AppShell.tsx:77` |
| 底栏 | 无 | AppShell 中无底栏 |
| 页面内头部 | 页面自身 | `page.tsx:168-203`，含标题、页签、环境按钮、身份文本 |

组件树：

- OpsLayout（`layout.tsx:17`）
  - AppShell（`AppShell.tsx:31`）
    - AppHeader（`AppShell.tsx:49`）
    - OpsPage（`page.tsx:162`）
      - AppClusterPanel（`page.tsx:56`，原子化 App 表、兼容性检查、晋级与渐进展示）
      - ClusterTab（`ClusterTab.tsx:49`），含 Card（`ClusterTab.tsx:267`）
      - MetricsTab（`MetricsTab.tsx:37`），含 KpiCard（`MetricsTab.tsx:156`）
      - LogAITab（`LogAITab.tsx:30`），含 LogAnalysisResultView（`LogAITab.tsx:213`）
      - DocsTab（`DocsTab.tsx:29`），含 CategoryCard（`DocsTab.tsx:150`）
      - StubPanel（`page.tsx:154`，租户与用户权限）
    - RightChatRail（`AppShell.tsx:77`）

状态矩阵：

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | 默认页签 App 集群 | 静态 App 表与检查清单（`page.tsx:64-117`） | 🟡 数据为常量，非真实 |
| 加载 | 集群卡片请求中 | Card 旁旋转图标（`ClusterTab.tsx:283`） | ✅ |
| 加载 | 指标查询中 | 标题旁旋转图标（`MetricsTab.tsx:63-65`） | ✅ |
| 加载 | 日志上传中 | 按钮文案（`LogAITab.tsx:147-149`） | ✅ |
| 空 | 无 release | 英文 No releases（`ClusterTab.tsx:148-149`） | 🟡 硬编码英文 |
| 空 | 指标为空且无错误 | 显示 metricsLoading 文案（`MetricsTab.tsx:75-77`） | 🟡 空态与加载文案相同 |
| 空 | 某类文档为空 | emptyHint（`DocsTab.tsx:170-171`） | ✅ |
| 空 | 未上传日志 | 不显示分析区（`LogAITab.tsx:166`） | ✅ |
| 错误 | 集群列表请求失败 | 红色提示（`ClusterTab.tsx:251-256`） | ✅ |
| 错误 | 集群状态请求失败 | 静默降级（`ClusterTab.tsx:83-85`） | 🟡 无提示 |
| 错误 | 指标查询失败 | 错误行（`MetricsTab.tsx:68-73`） | ✅ |
| 错误 | 文档查询失败 | 错误面板（`DocsTab.tsx:94-100`） | ✅ |
| 错误 | 上传或分析失败 | 错误文本（`LogAITab.tsx:151-155`、`:189-194`） | ✅ |
| 未授权 | 非管理员访问 | 无处理；后端不返回 403 | ⬜ |
| 未接入 | 租户与用户权限页签 | 占位文本（`page.tsx:154-160`） | 🟡 有占位，但 App 表显示静态数据，与 IRD §1.2 相悖 |
| 未接入 | 趋势图 | 占位文本（`MetricsTab.tsx:131-139`） | ✅ |
| 禁用 | 灰度按钮加载中 | `disabled`（`ClusterTab.tsx:183`） | ✅ |
| 禁用 | 上传按钮 | 内容为空或提交中（`LogAITab.tsx:144`） | ✅ |
| 禁用 | 发布按钮 | 无禁用逻辑（`page.tsx:139-141`） | ⬜ |

交互：

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 切换页签 | 无 | 切换内容 | 本地 state（`page.tsx:184`） | ✅ |
| 切换环境 | 无 | 应切换环境 | 无（`page.tsx:198-200`） | ⬜ |
| App 行「单独更新」 | 无 | 应发起按 App 更新 | 无（`page.tsx:92`） | ⬜ |
| App 行「回滚」 | 无 | 应发起按 App 回滚 | 无（`page.tsx:93`） | ⬜ |
| 「先发布扩展迁移，再更新」 | 无 | 应执行门禁与晋级 | 无（`page.tsx:139-141`） | ⬜ |
| 「暂停」「查看发布记录」 | 无 | 应暂停或展示记录 | 无（`page.tsx:142-147`） | ⬜ |
| 灰度滑块与 Trigger Canary | 权重 0-100 | POST canary，显示 Last action | `ClusterTab.tsx:94-111`；`ops_api.rs:152-178`；跨源至 8090 | 🟡 无确认，无服务端校验，跨源见 §6 差距 4 |
| 回滚 Rollback | revision 输入 | POST rollback | `ClusterTab.tsx:117-133`；`ops_api.rs:180-201` | 🟡 无确认 |
| Refresh 刷新 | 无 | 重新请求 | `ClusterTab.tsx:160`、`:245` | ✅ |
| 上传日志 | content 非空 | 返回 log_id，随后轮询分析 | `LogAITab.tsx:63-70`；`ops-api.ts:240-249`（相对路径） | 🟡 见 §6 差距 3 |
| 分析轮询 | log_id 存在 | 每 5 秒刷新 | `LogAITab.tsx:49-61`；`ops-api.ts:252-258` | 🟡 结果为 stub |
| 指标轮询 | 无 | 每 10 秒刷新 | `MetricsTab.tsx:41-51`；`ops-api.ts:279-281` | 🟡 |
| 文档轮询 | 无 | 每 60 秒刷新 | `DocsTab.tsx:33-42`；`ops-api.ts:297-299` | 🟡 |
| 点击文档链接 | 无 | 打开文档 | `DocsTab.tsx:175-177` | ❓ |

数据：

- 原子化 App 表与检查清单：页面内常量（`page.tsx:28-54`），字段为 app、kind、current、upgrade、contract、health。非真实数据。
- 集群列表：`ClusterTab.tsx:23-31`，字段为 name、namespace、chart、revision、status、last_deployed_at、canary_weight；状态卡片字段为 release_name、phase、revision、canary_weight、mock（`ClusterTab.tsx:33-39`）。
- 日志分析：`ops-api.ts` 中的 LogAnalysis，字段为 log_id、summary、anomalies、suggestions、confidence、generated_by。
- 指标：`ops-api.ts:269-277` 的 OpsMetric，字段为 name、value、unit、trend、last_updated。
- 文档：DocRef 的 path、title、category、updated_at（`DocsTab.tsx:174-184`）。

与文档设计的差距：

- FR-26-02（IRD §1.1）：页面与路由无平台管理员判定。
- FR-26-05（SRS-OPS-CONSOLE-001 §1；IRD §1.2）：租户与用户权限为占位；审计页签显示的是文档而非控制台操作记录。
- FR-26-11、FR-26-13、FR-26-15、FR-26-16（SRS-OPS-CONSOLE-001 FR-OP-002、FR-OP-003、FR-OP-004）：静态数据与无效按钮，与 IRD §1.2「未接入」规则相悖。
- FR-26-07、FR-26-26（SRS-OPS-CONSOLE-001 FR-OP-001 节点、FR-OP-005 告警）：页面无节点与告警区域。
- FR-26-04（SRS-OPS-CONSOLE-001 §1）：环境切换无能力。
- FR-26-25（IRD §1.2 运维数据）：只有 KPI 与日志区域。
- FR-26-42（UAT-PLAN-OPS-001 §1.1 AC-008）：三语不完整。

## 5. 当前实现

| 模块 | 路径 | 状态 | 证据 |
|---|---|---|---|
| /ops 页面 | frontend/src/app/ops/page.tsx | 🟡 | 五页签声明 `page.tsx:26`；两个占位 `page.tsx:223-224` |
| /ops 布局 | frontend/src/app/ops/layout.tsx | ✅ | `layout.tsx:17-19` |
| 集群页签 | frontend/src/app/ops/components/ClusterTab.tsx | 🟡 | `ClusterTab.tsx:49-264` |
| 日志 AI 页签 | frontend/src/app/ops/components/LogAITab.tsx | 🟡 | `LogAITab.tsx:30-210` |
| 指标页签 | frontend/src/app/ops/components/MetricsTab.tsx | 🟡 | `MetricsTab.tsx:37-154` |
| 文档页签 | frontend/src/app/ops/components/DocsTab.tsx | ✅ | `DocsTab.tsx:29-147`；页签名称为「审计」，见 FR-26-35 |
| 前端 API 客户端 | frontend/src/lib/ops-api.ts | 🟡 | 相对基址 `ops-api.ts:16`；集群函数未被调用 |
| 入口 | frontend/src/components/UserMenu.tsx | ✅ | `UserMenu.tsx:242-253` |
| 导航注册 | frontend/src/lib/nav/registry.ts | ✅ | `registry.ts:583-592`；admin-ops 分组 `:699` |
| 后端服务入口 | crates/star-ops/src/main.rs | 🟡 | 端口 `main.rs:15-18`；绑定 `:22`；无鉴权与 CORS |
| REST 路由 | crates/star-ops/src/ops_api.rs | 🟡 | `ops_api.rs:94-112` |
| 集群领域 | crates/star-ops/src/ops_domain/cluster.rs | 🟡 | mock 子进程 `cluster.rs:86-133` |
| 日志领域 | crates/star-ops/src/ops_domain/log.rs | 🟡 | stub `log.rs:83-95` |
| 指标领域 | crates/star-ops/src/ops_domain/metrics.rs | 🟡 | 常量 `metrics.rs:142-143` |
| 文档领域 | crates/star-ops/src/ops_domain/docs.rs | ✅ | `docs.rs:111-137` |
| AI 通道 | crates/star-ops/src/ops_ai/ | 🟡 | `ops_ai/mod.rs:43-50`；`ladder.rs:36-73`；`mock.rs:19-50` |
| 错误模型 | crates/star-ops/src/error.rs | ✅ | `error.rs:36`、`:76-82` |
| 数据表 DDL | db/migrations/2026-09-08-ops-*.sql | 🟡 | 见 §4.2 |
| 仓储 | crates/star-pg-adapter/src/repository/ops_*.rs | 🟡 | 已声明未被依赖（`mod.rs:44-49`） |
| 身份判断 | crates/star-context/src/actor.rs | 🟡 | `:175-176` 存在，star-ops 未使用 |
| CI 矩阵 | .github/workflows/publish-star-canvas-services.yml | 🟡 | `:110-113`，仅三个 canvas 镜像 |
| GitOps Kargo | deploy/gitops/kargo/kargo-dev-staging.yaml | 🟡 | 单一 Warehouse `:24-26` |
| GitOps Argo CD | deploy/gitops/argocd/argocd-applications.yaml | 🟡 | 按环境 Application `:59-70`、`:100-111` |
| 文档页面路由 | frontend/src/app 下的 docs 路由 | ❓ | 未找到，见 FR-26-32 |
| 测试 | crates/star-ops/tests/；frontend/e2e/ops-e2e-*.spec.ts | 🟡 | 见 §7 |

## 6. 差距与后续

| 差距 | 影响 | 闭合它的下一步 |
|---|---|---|
| 1. 原子化 App 表与检查清单为静态常量，按钮无处理（`page.tsx:28-54`、`:92-93`、`:139-147`） | 管理员会把示例版本当作真实发布状态；与 IRD §1.2「未接入」规则相悖 | 在接入 Kargo/Argo 只读数据前，改为「未接入」；无后端的按钮先禁用 |
| 2. 无鉴权：路由无中间件（`ops_api.rs:94-112`），入口与页面无角色判定（`UserMenu.tsx:242-253`、`registry.ts:583-592`），绑定 0.0.0.0（`main.rs:22`） | 任何可达主机都可触发 canary 与 rollback；非管理员可见入口 | 以 `is_platform_operator()`（`actor.rs:175`）做服务端中间件，未授权返回 403；入口仅对该角色渲染 |
| 3. 前端请求基址不一致：`ops-api.ts:16` 使用相对 `/api/ops`，而 `next.config.js:48-57` 只代理 `/api/v1`；MSW 对未处理请求 bypass（`frontend/src/instrumentation.ts:18`），且无 ops handler；ClusterTab 使用 `OPS_API_URL`（`ClusterTab.tsx:47`）；LogAITab、MetricsTab、DocsTab 经 `ops-api.ts` 调用 | LogAITab、MetricsTab、DocsTab 的数据请求没有目标，运行时结果为 ❓（需在浏览器确认） | 统一基址为 `NEXT_PUBLIC_OPS_URL`，或在 next.config 增加 `/api/ops/:path*` 到 8090 的 rewrite；为 ops 端点补充 MSW handler |
| 4. 无 CORS 层（`ops_api.rs:820-823`），ClusterTab 跨源 POST 会触发预检 | 浏览器可能阻断 ClusterTab 的请求，运行时为 ❓ | 增加仅允许 Next 源的 CorsLayer，或改为同源代理（与差距 3 一并解决） |
| 5. 日志分析不闭环：上传结果被丢弃（`ops_api.rs:318`），查询返回与 id 无关的固定 stub（`ops_api.rs:369-371`，`log.rs:83-95`） | F-02 的 AI 结果与上传内容无关，会误导使用者 | 存储 LogEntry 与 LogAnalysis（使用 ops_log_entry、ops_log_analysis DDL），按 log_id 查询 |
| 6. 真实 AI 通道无法启用：默认 `api_key: None`（如 `gemini.rs:200-202`），全仓无 key 读取来源；非重试错误直接返回（`ladder.rs:64-67`） | 配置真实通道后遇到 401 会阻断 mock 兜底，与 SRS-STAR-OPS-001 §5「mock 永远可用」不一致 | 设计 key 注入（经 star-credential）；对非重试错误仍回退 mock，或在文档中明确语义 |
| 7. 审计缺失：审计页签显示文档（`page.tsx:222`）；审计表 DDL 无写入（`ops-cluster.sql:62`） | 灰度与回滚无记录；IRD §4 与 SRS-STAR-OPS-001 §8 的 WORM 要求不满足 | 写入 ops_cluster_action_log 或经 domain-audit；审计页签接查询接口 |
| 8. 节点列表与告警缺失（FR-26-07、FR-26-26） | FR-OP-001 节点与 FR-OP-005 无法满足 | 节点需引入 K8s 客户端（当前 Cargo.toml 中 kube 仅为注释）；告警需确定数据源（SRS-STAR-OPS-001 §7.4 标为 TODO） |
| 9. 发布层为单一 Warehouse 与按环境 Application；无 app.yaml、ApplicationSet、Rollout、AnalysisTemplate（`kargo-dev-staging.yaml:24-26`，`argocd-applications.yaml:59-70`） | 单个 App 无法独立晋级，与 IRD §0 目标不符 | 按 IRD §6 步骤 1–4 逐层拆分 |
| 10. 数据库迁移无 owner_schema（`db/migrations/`） | 迁移归属不清，无法做 expand/contract 检查 | 按 IRD §6 步骤 5 标注并接入兼容性门禁 |
| 11. 持久化未接入：star-ops 未依赖 star-pg-adapter（`crates/star-ops/Cargo.toml:18-64`） | 所有状态仅在内存或 mock 中 | 引入仓储依赖并接入 ops 端点，同时补充 RLS 上下文 |
| 12. 服务端不校验灰度权重 0-100（`cluster.rs:152-175`） | 直接调用 API 可传入 0-100 之外的值（u8 上限 255） | 在 trigger_canary 前增加范围校验 |
| 13. 页面无确认步骤：灰度与回滚直接执行（`ClusterTab.tsx:90-133`） | 误操作风险 | 增加二次确认，并在后端要求确认令牌（IRD §5 的二次确认） |
| 14. 硬编码身份：页头账号文本（`page.tsx:201-202`）与用户菜单名称及角色（`UserMenu.tsx:123-126`）；IRD §1.1 要求真实管理员身份不入库 | 违反身份管理规则，且与真实登录身份可能不一致 | 从会话身份读取 |
| 15. i18n 不完整：页签与标题中文硬编码（`page.tsx:26`、`:174-175`），集群卡片英文硬编码（`ClusterTab.tsx:149` 等） | UAT-PLAN-OPS-001 §1.1 的 AC-008 不满足 | 将文案移入 i18n 字典（zh-CN、en、ja） |
| 16. 指标 cpu_avg、mem_avg 为常量（`metrics.rs:142-143`） | 运维数据失真 | 接入 star-telemetry 或主机指标的真实采样 |
| 17. 空态文案与加载文案相同（`MetricsTab.tsx:75-77`） | 无数据时误以为在加载 | 区分空态与加载态 |
| 18. e2e 选择器与页面不一致：spec 使用 `getByRole('tab')` 与英文页签名（`frontend/e2e/ops-e2e-4-tab.spec.ts:68-70`），页面为无 role 的按钮（`page.tsx:180-193`） | 4 tab 的 UI 用例无法定位元素 | 为页签加 role="tab"，并同步 spec 中的页签名称 |
| 19. 文档链接 `/${path}` 无对应路由（`DocsTab.tsx:177`） | 点击可能 404，运行时为 ❓ | 增加文档路由，或改为仓库内链接 |
| 20. 类型漂移：ops-api.ts 的 HelmRelease（`ops-api.ts:175-183`）与 `cluster.rs:29-39`、`ClusterTab.tsx:23-31` 字段不一致 | 维护成本与隐性错误 | 由后端生成类型，或共用同一类型定义 |

## 7. 验收与测试

现有测试（位置与计数；计数为对属性行的静态统计，未运行）：

- crates/star-ops/src 内 `#[test]` 与 `#[tokio::test]` 共 77 处（领域与 API 单元测试）。
- crates/star-ops/tests/：it_cluster_update.rs 11 处、it_cross_module.rs 10 处、it_db_integration.rs 4 处、it_docs_list.rs 6 处、it_log_ai.rs 11 处、it_metrics_summary.rs 6 处。it_db_integration 需要环境变量 STAR_OPS_TEST_PG_URL（`it_db_integration.rs:215-221`）。
- frontend/e2e/：ops-e2e-4-tab.spec.ts 12 处 test、ops-e2e-error-6field.spec.ts 5 处、ops-e2e-i18n.spec.ts 5 处。
- frontend/src/app/ops 下无单元测试；ops-api.ts 无单元测试。

已通过静态阅读核对的行为：路由集合（`ops_api.rs:94-112`）、响应结构（`ops_api.rs:32-49`）、日志 1 MiB 校验（`ops_api.rs:289-295`）、mock 降级（`mock.rs:46-50`）、各页面的加载与错误分支、文档分类（`docs.rs:111-137`）。

未核实（❓）：

- cargo test 与 cargo check 的通过情况（需在干净工作区运行 `cargo test -p star-ops -j 4`）。
- e2e 是否通过（需运行 Playwright，并同时启动 8090 与 Next）。
- 浏览器中 ops 请求的代理与 CORS 行为（差距 3、4）。
- Kargo 与 Argo CD 的实际运行状态（deploy 目录仅为声明）。
- TEST-DESIGN-OPS-001 §1.4 的 41 个 lib 测试与 15 个 IT 数字，以及 UAT-PLAN-OPS-001 §1.1 中 AC-001 至 AC-008 的「✅」声明：本文档未采纳这些声明为事实。

测试与代码不一致：

- e2e 页签选择器与页面不一致（差距 18）。
- TEST-DESIGN-OPS-001 §4.6 把 ops-log.sql 标为未落地，但该文件在基线中存在（`db/migrations/2026-09-08-ops-log.sql`），以代码为准。

缺失测试（对应行为未实现，无法测试）：

- 非管理员访问返回 403（FR-26-02）。
- 灰度权重范围校验（FR-26-08）。
- 审计写入（FR-26-35）。
- 告警与节点（FR-26-07、FR-26-26）。
- 按 App 的晋级与门禁（FR-26-12、FR-26-14）。
- 页签切换与按钮行为的前端单元测试。

## 8. 来源与裁决

| 源文档 | 吸收内容 | 与代码或其他源的差异 | 裁决 |
|---|---|---|---|
| docs/requirements/SRS-OPS-CONSOLE-001.md | 页面五页签、FR-OP-001 至 FR-OP-005、唯一权威声明 | FR-OP-002、003、004 标为 ✅，代码为静态展示与无效按钮；FR-OP-005 标为 ❌ | 页签结构与 FR 清单采用；状态以代码为准，相应标为 🟡 或 ⬜ |
| docs/requirements/SRS-STAR-OPS-001.md | F-01 至 F-04 的端点契约、W/T/M 六表、AI 通道、NFR | §5.2 称 mock 为 L1 首选，代码中真实通道排在前、mock 殿后（`ops_ai/mod.rs:43-50`）；§3.1 称 8 个 REST stub，代码已为真实处理函数；§1 边界与 IRD §1.3 不一致 | F-01 至 F-04 端点与表结构采用为当前后端契约；AI 通道顺序以代码为准；§1 边界被 IRD §1.3 取代 |
| docs/architecture/2026-11-14-ops-console/OPS-CONSOLE-INDEPENDENT-RELEASE-001.md（Draft v0.1，2026-11-14） | 页签、platform_operator 角色、app.yaml、Kargo/Argo 目标、兼容性门禁、/ops/v1 API、表与 DB 分类、重构步骤与缺口 G-1 至 G-5 | §2 称 star-dev 与 star-staging 都指向 deploy/k3s-local，代码中 star-staging 指向 deploy/helm/star（`argocd-applications.yaml:111`）；§4 表名使用 ops. 前缀，DDL 使用 ops_ 前缀 | 作为目标架构采用，较 SRS-STAR-OPS-001 更新；现状以代码为准；§1.3 的合并决定采用；表名与 Argo staging 路径差异列为待定，见 §4.2、§4.6 |
| docs/prototypes/7 · 运维控制台（仅管理员）-html/README.md 与 Ops.dc.html | 视觉与结构参考：页签（`Ops.dc.html:158`）、仅管理员标识（`:25`）、环境（`:32`）、平台管理员提示（`:129`） | 原型中 KPI 与数据为占位（如 [数值]），并包含告警阈值、租户、发布详情等 | 仅作视觉与结构参考；原型数值不作为事实 |
| docs/test-design/TEST-DESIGN-OPS-001.md（v0.2） | 测试层级与覆盖矩阵，引用 BAS、DDS 与 brief | 声称 ops-log.sql 未落地、41 lib 与 15 IT 计数；与基线不一致（本文档的 77 与 48 为属性计数，未运行） | 仅作测试规划参考；计数与状态不采用，以 §7 的静态计数为准 |
| docs/uat/UAT-PLAN-OPS-001.md（v0.1） | AC-001 至 AC-008 的验收映射 | 所有 AC 标为 ✅，但 AC-008 三语不完整（差距 15） | 仅作验收映射参考；状态不采用 |
| docs/basic-design/OPS-BASIC-DESIGN-001.md | 仅阅读标题结构（§3 REST 契约、§5 AI 通道） | 未逐条阅读正文 | 标题结构作为端点分组的参考；正文细节以代码为准 |
| docs/detailed-design/OPS-DETAILED-DESIGN-001.md | 仅阅读标题结构（§3 Hybrid AI、§5 状态机、§7 持久化） | 未逐条阅读正文 | 同上 |
| docs/architecture/2026-08-26-upgrade/spec/ops/01-ops-requirements-spec.md | 阅读前 30 行，及 §1 边界的部分内容（SRE Ops 后台，含跨租户查询与 Prometheus 运维） | 与 IRD §1.1 的角色定义不同；未通读全文 | 不作为事实来源，仅作背景；IRD §1.3 对其「租户 CRUD 不属于 Ops」的引述未逐条核对 |
| docs/architecture/2026-08-26-upgrade/spec/ops/02、03、04 | 仅确认存在 | 未阅读正文 | 不采用 |
| docs/architecture/2026-08-26-upgrade/adr/0054-cd-delivery-stack-argocd-kargo-rollouts.md | 仅确认存在 | 未阅读正文 | 不采用为事实；作为设计依据列出 |
| 代码与配置（crates/star-ops、frontend/src/app/ops、frontend/src/lib/ops-api.ts、UserMenu.tsx、registry.ts、AppShell.tsx、next.config.js、instrumentation.ts、star-context actor.rs、deploy/gitops、publish workflow、db/migrations 中的 ops 文件、star-pg-adapter 的 ops 仓储、测试） | 全部现状依据 | 注释与文档存在漂移，例如 `ops_api.rs:4-5` 与 `lib.rs:7-10` 称所有端点为 stub | 以代码为准 |
| docs/reports/* | 未阅读 | — | 排除：报告不作为现状事实来源 |

需求编号映射：

- FR-OP-001 集群与节点 → FR-26-06、FR-26-07。
- FR-OP-002 原子化 App 表 → FR-26-11、FR-26-12。
- FR-OP-003 兼容性检查 → FR-26-13、FR-26-14。
- FR-OP-004 晋级与渐进发布 → FR-26-15、FR-26-16。
- FR-OP-005 告警 → FR-26-26。
- SRS-STAR-OPS-001 F-01 → FR-26-06、FR-26-08、FR-26-09、FR-26-10；F-02 → FR-26-27 至 FR-26-30；F-03 → FR-26-23、FR-26-24；F-04 → FR-26-31、FR-26-32。
- IRD §1.1 → FR-26-02、FR-26-34、FR-26-36；IRD §1.2 → FR-26-05、FR-26-25、FR-26-33 至 FR-26-35；IRD §2 → FR-26-17 至 FR-26-19；IRD §3.1 → FR-26-18；IRD §3.2 → FR-26-19 至 FR-26-21；IRD §3.3 → FR-26-14；IRD §4 → FR-26-38、FR-26-39；IRD §5 → FR-26-37；IRD §6 → 差距 9 与 10。
