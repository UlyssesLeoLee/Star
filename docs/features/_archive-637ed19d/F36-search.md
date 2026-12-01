# F36 搜索

> 状态摘要: 域层 `domain-search` 的全文、符号、保存搜索端口在内存实现中完整且有单测，但生产路径没有投影写入方，REST 与 MCP 入口以 nil 租户调用，前端 ⌘K 面板的索引取自 seed 示例数据，独立 `/search` 页面被路由重定向而不可达；持久化与 RLS、事件驱动投影、`/v1/search` 族接口尚未实现。

> 代码基线: 637ed19d; 核对方法: git reads at the pin (paths and grep); 核对日期 2026-11-19.

## 1. 目标与边界

### 1.1 目标

- 提供租户内的全文检索与代码符号检索（REQ-SEARCH-001），结果来自派生的 Projection，不作为业务事实源（spec INV-S-01；`docs/requirements.md:385`）。
- 支持自动补全、保存搜索（仅本人可见）、符号定义查询、引用查询与代码上下文查询。
- 为 REST、MCP 与前端全局搜索面板提供统一的检索入口。

### 1.2 范围

| 范围内 | 范围外 |
|---|---|
| `crates/domain-search` 的端口、实体、内存服务与仓库（`crates/domain-search/src/lib.rs`） | `/work-items` 列表的文本过滤，归属 `domain-work-item`（`crates/star-api-rest/src/routes/work_items.rs:97`，路由 `lib.rs:208`） |
| REST 代码搜索、符号、上下文路由（`crates/star-api-rest/src/routes/code.rs`、`routes/context.rs`） | Canvas 内的 `SearchBar` 过滤（`frontend/src/components/worktree-canvas/SearchBar.tsx`，状态 `frontend/src/stores/worktreeCanvasStore.ts:63`） |
| MCP 搜索类工具（`crates/star-mcp/src/tools/`） | Sprint 页面的本地过滤，标注为 mock（`frontend/src/app/(app)/sprint/page.tsx:98-112`） |
| 前端 ⌘K 全局搜索面板（`frontend/src/components/CommandBar.tsx`、`frontend/src/lib/search/globalSearch.ts`） | IPA 技能模糊查询（`frontend/src/lib/ipa-skills/search.ts`，调用方 `frontend/src/components/board/WorkItemDetailDrawer.tsx:68,850`） |
| 独立 `/search` 页面（`frontend/src/app/search/page.tsx`） | 桌面 AI Vault 的本地搜索索引与 `SearchPolicy`（`crates/ai-vault/src/lib.rs:3`） |
| 检索相关的错误映射（`star-api-rest/src/error.rs`、`api/src/lib.rs`、`application/src/lib.rs`） | JQL 高级查询的 MVP 实装（需求排除，见 FR-36-30） |

## 2. 用户与场景

- **开发者与 Agent**：通过 MCP 工具或 REST `/api/v1/code/*` 按名称查询符号、引用与代码上下文，检索代码型 Projection。
- **项目成员**（developer、viewer、project_admin、tenant_admin，角色清单见 spec §7）：在任意页面用 ⌘K 按模块、任务、Worktree 等名称跳转。
- **用户本人**：保存常用检索条件，仅本人可读、改、删。
- **投影 Worker**（`system:search-projector` 角色）：把 WorkItem、Comment、Project、Symbol、Feedback 的变化异步写入索引。

## 3. 需求

优先级依据上游强度：P0 为 INV 或 REQ 强约束与安全边界；P1 为 spec §4 端口与 `api-design.md` §3.11 主路径；P2 为增强、分面、性能或 V1 候选。

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-36-01 | 租户内全文检索：按 `query_text` 返回按得分排序的命中、`total` 与分页结果 | P0 | 🟡 | 端口实现 `crates/domain-search/src/lib.rs:919-947`，仓库检索 `:1268-1321`；REST 仅有 `GET /api/v1/code/search`（`routes/code.rs:45-93`，路由 `lib.rs:249`）；无 `POST /v1/search`；生产环境无投影数据（FR-36-02） |
| FR-36-02 | 投影写入：`upsert_index`、`delete_index`、`bulk_reindex`，仅 projector 角色或 local runtime 可调用 | P0 | 🟡 | 实现 `lib.rs:648-740`（upsert `:648`，delete `:705`，bulk `:742`），门禁 `lib.rs:660`、`:716`、`:753`；生产代码中无调用方，仅 crate 内测试与 `star-mcp` 工具测试调用 |
| FR-36-03 | 投影幂等：版本不高于已存版本的写入被跳过 | P1 | ✅ | `lib.rs:670-673`；测试 `lib.rs:1569` |
| FR-36-04 | 跨租户拒绝：每个查询与写入比较 actor 租户与请求租户 | P0 | 🟡 | 比较位于 `lib.rs:653-657`、`:711-715`、`:748-752`、`:791-795`、`:821-831`、`:925-929`；测试 `lib.rs:1477`；数据库 RLS 未实现（FR-36-23）；REST 与 MCP 入口以 nil 租户调用，比较恒成立（FR-36-28） |
| FR-36-05 | 只读 Projection：查询路径不写业务实体或索引 | P0 | ✅ | 查询实现 `lib.rs:919-947`、`:948-966`、`:967-988`、`:989-1036`、`:1037-1110`、`:1111-1185` 仅读取；REST 路由仅 GET（`lib.rs:249-256`） |
| FR-36-06 | SavedSearch 仅本人保存与删除 | P0 | ✅ | 保存时要求 `actor.user_id == cmd.user_id`（`lib.rs:796-798`）；删除时比较 owner（`lib.rs:834-836`）；测试 `lib.rs:1708` |
| FR-36-07 | SavedSearch 仅本人列出 | P1 | ✅ | `list_saved` 以 `actor.user_id` 过滤（`lib.rs:967-988`），仓库 `list_saved_by_user`（`lib.rs:1348-1360`） |
| FR-36-08 | 保存搜索的对外接口：`POST /v1/search/saved` 等 | P1 | ⬜ | 设计见 `docs/api-design.md:715-724`；`star-api-rest/src/lib.rs` 路由表中无 `/search` 前缀 |
| FR-36-09 | 保存搜索界面：列表、选用、删除 | P2 | 🟡 | 只读列表 `frontend/src/app/search/page.tsx:19`、`:74-82`；store 初始值为空数组（`frontend/src/lib/store.ts:422`），无写入动作；页面不可达（FR-36-34） |
| FR-36-10 | 自动补全：按前缀返回建议 | P1 | 🟡 | 端口 `lib.rs:948-966`，仓库 `lib.rs:1322-1343`（对 `fulltext` 子串匹配，返回整段文本）；无 REST 或 MCP 入口，`GET /v1/search/suggest` 未实现 |
| FR-36-11 | 最近搜索 `recent` | P2 | ⬜ | spec §4 与 `docs/api-design.md:715-724` 定义；`SearchQueryPort` 中无 `recent` 方法（`lib.rs:493-550`） |
| FR-36-12 | 符号检索 `get_symbol`：按名称与可选文件过滤，返回 `SymbolRef` | P1 | 🟡 | 域实现 `lib.rs:989-1036`（测试 `:1843`、`:1881`、`:1923`、`:1932`）；MCP 入口被租户守卫拒绝（`star-mcp/src/tools/get_symbol.rs:51-52`，守卫 `tools/mod.rs:102`）；REST `GET /api/v1/code/symbols/{id}` 为占位，字段返回 null（`routes/code.rs:100-118`） |
| FR-36-13 | 引用查询 `find_references`：匹配 Symbol 与 fulltext | P1 | 🟡 | 域实现 `lib.rs:1037-1110`（测试 `:1944`、`:1982`、`:2027`）；MCP 被拒绝（`tools/find_references.rs:54-55`）；REST references 为占位，返回空数组（`routes/code.rs:121-137`） |
| FR-36-14 | 代码上下文 `get_code_context`：按文件与行号返回窗口 | P2 | 🟡 | 域实现 `lib.rs:1111-1185`（测试 `:2038`、`:2065`、`:2080`）；行号为 80 字符估算（`lib.rs:856-858`）；MCP 被拒绝（`tools/get_code_context.rs:68-69`）；REST `GET /api/v1/code/context` 不调用该端口，改走 `search`（`routes/code.rs:146`） |
| FR-36-15 | 过滤：按 `resource_type` 与 `project_id` | P1 | 🟡 | 仓库过滤 `lib.rs:1282-1292`；REST 只映射 `project_id`（`routes/code.rs:50-61`）；spec §10 的 `resource_types` 参数未实现，代码键为字符串 `filters["resource_type"]` |
| FR-36-16 | 排序 `sort` | P2 | 🟡 | 字段存在（`lib.rs:179`），查询链路不读取（`lib.rs:935-946` 只传 `query_text`、`filters`、`limit`、`offset`）；仓库只按得分降序（`lib.rs:1296-1297`） |
| FR-36-17 | 分面统计 `facets` | P2 | 🟡 | 类型 `lib.rs:190-196`、`:218-223`；仓库恒返回空映射（`lib.rs:1319`） |
| FR-36-18 | 命中高亮 `highlights` | P2 | 🟡 | `lib.rs:1305` 仅放入整段 `fulltext`，键为 `"fulltext"`；无片段截取与标记 |
| FR-36-19 | 分页与上限：`limit` 上限 1000，`offset` 切片 | P1 | ✅ | `lib.rs:930-932`、`:1299-1300`；REST 缺省 10、上限 1000（`routes/code.rs:49`） |
| FR-36-20 | 参数校验：空查询、空前缀、空名称、空符号名、空文件 | P1 | ✅ | `lib.rs:933-935`（空查询）、`:799-801`（空名称）、`:1002-1003`（空符号名）；测试 `lib.rs:1794`、`:1923`、`:2027`、`:2080` |
| FR-36-21 | 权限 `search:query` 与角色判定 | P0 | ⬜ | 全仓库无 `search:query` 字符串；`search` 只做租户比较，不检查角色（`lib.rs:919-947`）；REST 与 MCP 入口固定 `with_role("developer")`（`routes/code.rs:55`，`routes/context.rs:51`，`star-mcp/src/tools/search_code.rs:71`） |
| FR-36-22 | 投影滞后不超过 7 天，定时同步（INV-S-04；spec §10） | P2 | ⬜ | 仓库内无调度、滞后度量或刷新代码；`docs/basic-design.md:2424` 的任务名 `star.worker.projection.refresh_search_index` 无对应实现 |
| FR-36-23 | 持久化：`search_index` 与 `saved_search` 表、GIN 全文索引、RLS | P1 | ⬜ | 设计见 `docs/data-design/ipa-detail/tables/search_search_index.md` §2-§4 与 spec §6；仓库内无 search 模式的 SQL；实现为内存 `HashMap`（`lib.rs:1186-1190`） |
| FR-36-24 | 错误映射到统一 REST 错误模型（6 字段） | P1 | ✅ | `star-api-rest/src/error.rs:166-190`；`api/src/lib.rs:329-337`；`application/src/lib.rs:469-487` |
| FR-36-25 | 错误码 S-001 至 S-004（spec §8） | P2 | ⬜ | 代码中无 `S-00x` 错误码；现映射为 `RESOURCE_NOT_FOUND`、`POLICY_DENIED`、`VALIDATION_FAILED` 等（`error.rs:170-182`） |
| FR-36-26 | 事件订阅投影：WorkItem、Comment、Feedback、Symbol 相关事件（spec §5） | P0 | ⬜ | 无订阅代码；`SearchCommandPort` 无生产调用方 |
| FR-36-27 | 发布 `search.index.refreshed` 事件（spec §5） | P2 | ⬜ | 仓库内无发布代码 |
| FR-36-28 | MCP 搜索工具注册：`search_code`、`get_symbol`、`find_references`、`get_code_context`、`get_context` | P1 | 🟡 | 注册于 `star-mcp/src/tools/mod.rs:13-24`；前四个工具以 `ActorContext::default()` 调用，被 `check_actor_tenant` 拒绝（`tools/mod.rs:102`，`search_code.rs:71-72`）；`get_context` 不做该检查，以 nil 租户执行（`tools/get_context.rs:72-104`），在无投影数据时返回空结果（由代码路径推断，未运行） |
| FR-36-29 | MCP 资源 `search://{id}` | P2 | ⬜ | `star-mcp/src/handlers/search.rs:28-36` 返回固定 mock 数据，注释标注待接入 `crates/domain-search` |
| FR-36-30 | JQL 高级查询 | P2 | ⬜ | `docs/requirements.md:386` 明确 MVP 不做；`crates/domain-search/src/jql.rs` 存在（11 个单测），但 crate 外无调用方，未经任何路由或端口暴露 |
| FR-36-31 | ⌘K 全局搜索：任意页面检索模块、任务、Worktree、画布、Agent、反馈、项目、Sprint、里程碑、ChangeSet、PR、通知、评论、文档 | P1 | 🟡 | 面板挂载于 `frontend/src/app/layout.tsx:128`；索引 `globalSearch.ts:413-487` 读取 seed 数组（`globalSearch.ts:31`、`:45`）；seed 含示例实体（`frontend/src/lib/seed.ts:97`、`:204`），与 `AGENTS.md:22` 的"未接通数据不得以示例数据冒充"冲突 |
| FR-36-32 | 面板交互：键盘导航、类型过滤、最近记录、脏态离开确认 | P2 | ✅ | `CommandBar.tsx:62-68`（⌘K、Esc）、`:121-141`（方向键、Enter、Tab）、`:101-107`（`confirmNavigation` 与 `router.push`）；最近记录持久化 `frontend/src/lib/commandBarStore.ts:91-94`；测试 `CommandBar.test.tsx:61-192` |
| FR-36-33 | 面板检索后端化：经 REST 或 domain-search 取得命中 | P1 | ⬜ | 面板只调用本地 `searchAll`（`CommandBar.tsx:87-90`，`globalSearch.ts:485-487`）；前端代码中无调用 `/api/v1/code/search` 的路径 |
| FR-36-34 | 独立 `/search` 页：结果列表与保存搜索列表 | P2 | 🟡 | 页面文件存在（`frontend/src/app/search/page.tsx:18-19`、`:51`、`:76`）；访问 `/search` 被重定向（`frontend/next.config.js:39-44`，`frontend/src/lib/redirects.shim.cjs:58`）；目标 `/inbox` 不读取 URL 查询参数（`frontend/src/app/(app)/inbox/page.tsx` 无 `searchParams` 引用，分类类型 `:47` 无 search） |
| FR-36-35 | 搜索页结果来自后端 `SearchHit` | P1 | ⬜ | `store.searchHits` 无写入动作（`store.ts:165`、`:421`）；页面输入 `q` 不参与过滤（`page.tsx:20`、`:37`） |

## 4. 设计

### 4.1 概念模型

- **SearchIndex**：资源的投影行，以 `tenant_id`、`resource_type`、`resource_id` 定位，承载 `fulltext`、可选的 `symbol_metadata`、`tags`、`version`（`crates/domain-search/src/lib.rs:129-150`）。一个资源对应一行。
- **SymbolMetadata**：符号名、种类、签名与文件路径，仅 Symbol 类型资源有值（`lib.rs:156-166`）。
- **ResourceType**：WorkItem、Comment、Project、Symbol、Feedback、Decision、Adr（`lib.rs:51-66`）。spec §2 列出前五类，Decision 与 Adr 由代码增补（见第 8 节）。
- **检索对象**：`SearchQuery`（`lib.rs:173-187`）经 `SearchQueryDto` 携带租户，返回 `SearchResult`（`lib.rs:190-196`），其中的 `SearchHit` 包含 `resource_type`、`resource_id`、`score`、`highlights`、`tenant_id`、`project_id`（`lib.rs:201-215`）。
- **代码查询 DTO**：`SymbolRef`（`lib.rs:231-245`）、`ReferenceRef`（`lib.rs:247-260`）、`CodeContext`（`lib.rs:262-273`）。
- **补全**：`SuggestQuery`、`Suggestion`（`lib.rs:275-298`）。
- **SavedSearch**：owner 为 `user_id`，携带名称与 `SearchQuery`（`lib.rs:301-313`）。

### 4.2 数据模型

**内存存储形态（现状）**

`InMemorySearchService` 持有三部分状态：`repo: Arc<dyn SearchRepository>`、`index` 缓存、`saved` 缓存（`lib.rs:610-614`）。写入同时更新仓库与缓存（`lib.rs:695-701`）。检索经仓库完成（`lib.rs:937-946`），符号、引用与上下文查询读取 `index` 缓存（`lib.rs:989-1036`、`:1037-1110`、`:1111-1185`）。使用自定义仓库时两者可能分叉（`lib.rs:618-631`）。REST 的 `code.rs:28-31`、`context.rs:23-26` 与各 MCP 工具各自用 `OnceLock` 持有独立实例，互不共享。

**目标 schema 与代码的对照**

| 项 | spec §6（`docs/specs/domain-search-spec.md`） | 数据设计 T29（`docs/data-design/ipa-detail/tables/search_search_index.md`） | 代码（`lib.rs`） |
|---|---|---|---|
| 全文列 | `fulltext` 为 tsvector | `title`、`body`，`search_tsv` 由触发器生成 | `fulltext: String`（`:129-150`） |
| 唯一键 | `(resource_type, resource_id)` | `(resource_type, resource_id, indexed_version)` | 每资源一行，写入时比较 `version`（`:670`）；`get_index_by_resource`（`:1235-1252`） |
| 资源类型 | 5 类（spec §2） | 4 类（work_item、comment、project、symbol） | 7 类（`:51-66`） |
| 版本字段 | `version` | `indexed_version INT` | `version: u32`（`:150`） |
| 删除语义 | 未说明 | 无 `deleted_at` | 物理删除（`delete_index_by_resource`，`:1253-1266`） |
| SavedSearch | `search.saved_search` 表（spec §6） | 未列出 | 实体 `:301-313` |

按照第 8 节的裁决，唯一键取每资源一行，与 spec §6 与代码一致；T29 的唯一键与之冲突，列为待对齐项。

### 4.3 接口

**端口（Rust）**

| 端口 | 方法 | 代码位置 | 现状 |
|---|---|---|---|
| `SearchCommandPort` | `upsert_index`、`delete_index`、`bulk_reindex`、`save_search`、`delete_saved` | `lib.rs:454-490`，实现 `:647-835` | 🟡 实现完整，无生产调用方 |
| `SearchQueryPort` | `search`、`suggest`、`list_saved`、`get_symbol`、`find_references`、`get_code_context` | `lib.rs:493-550`，实现 `:918-1185` | 🟡 实现完整，入口受限（见 REST、MCP） |
| `SearchRepository` | 索引与保存搜索的读写 | `lib.rs:553-603`，内存实现 `:1186-1377` | 🟡 仅内存实现，持久化适配未实现 |

spec §4 的三组端口（`SearchQueryPort` / `SavedSearchCommandPort` / `SearchProjectionPort`）在代码中合并为两组（见第 8 节）。spec 的 `recent` 方法未实现。

**REST（`crates/star-api-rest`，挂载于 `/api/v1`）**

| 方法 | 路径 | 处理函数 | 现状 |
|---|---|---|---|
| GET | `/api/v1/code/search` | `routes/code.rs:45-93`，路由 `lib.rs:249` | 🟡 路由可用，固定 nil 租户，生产无投影数据，结果为空 |
| GET | `/api/v1/code/symbols/{id}` | `routes/code.rs:100-118`，路由 `lib.rs:250` | 🟡 占位，返回 null 字段 |
| GET | `/api/v1/code/symbols/{id}/references` | `routes/code.rs:121-137`，路由 `lib.rs:252` | 🟡 占位，返回空数组 |
| GET | `/api/v1/code/context` | `routes/code.rs:146-`，路由 `lib.rs:255` | 🟡 基于 `search` 兜底 |
| GET | `/api/v1/context` | `routes/context.rs:38-`，路由 `lib.rs:256` | 🟡 以 nil 租户执行 |
| POST | `/v1/search`、GET `/v1/search/suggest`、GET `/v1/search/recent`、POST `/v1/search/saved` | `docs/api-design.md:715-724` | ⬜ 无路由 |

REST 错误映射见 `error.rs:166-190`，把 `SearchError` 转为 6 字段的 `RestError`。

**MCP（`crates/star-mcp`）**

| 工具 | 入口 | 现状 |
|---|---|---|
| `search_code` | `tools/search_code.rs:52` | 🟡 nil actor 被拒绝（`:71-72`） |
| `get_symbol` | `tools/get_symbol.rs:46` | 🟡 同上（`:51-52`） |
| `find_references` | `tools/find_references.rs:47` | 🟡 同上（`:54-55`） |
| `get_code_context` | `tools/get_code_context.rs:47` | 🟡 同上（`:68-69`） |
| `get_context` | `tools/get_context.rs:66` | 🟡 以 nil 租户执行，不做租户守卫（`:72-104`） |
| `search://{id}` 资源 | `handlers/search.rs:28-36` | ⬜ 固定 mock 数据 |

### 4.4 状态机与关键流程

SearchIndex 与 SavedSearch 均无状态字段，不存在状态机。关键流程如下。

**投影写入（upsert_index）**

1. 比较 actor 租户与 `cmd.tenant_id`（`lib.rs:653-657`）。
2. 检查门禁：非 local runtime 且无 `system:search-projector` 角色则拒绝（`:660-662`）。
3. 按 `(tenant_id, resource_type, resource_id)` 查找已存行。
4. 若已存行的 `version` 不低于 `projection_version`，直接返回已存行，不写入（`:670-673`）。
5. 否则更新已存行，或新建 `SearchIndex`（`:676-694`）。
6. 写仓库（insert 或 update），再写缓存（`:695-702`）。

**检索（search）**

1. 比较 actor 租户与 `q.tenant_id`（`:925-929`）。
2. `limit` 超过 1000 时拒绝（`:930-932`）；`query_text` 为空时拒绝（`:933-935`）。
3. 仓库按租户过滤，再按 `resource_type`、`project_id` 过滤（`:1277-1292`）。
4. 得分由 `compute_score` 计算：文本包含查询串时为 `1 - |len(text) - len(query)| / 1000`，否则为 0（`:1207-1215`），0 分项被丢弃。
5. 按得分降序，按 `offset` 与 `limit` 切片（`:1296-1300`）。
6. 每条命中的 `highlights` 为整段 `fulltext`（`:1305`）；`facets` 恒为空（`:1319`）。

**保存搜索**

- 保存：比较租户（`:791-795`），要求 `cmd.user_id` 等于 actor（`:796-798`），名称非空（`:799-801`），写仓库并写缓存。
- 删除：比较租户（`:821-831`），比较 owner（`:834-836`），通过后删除仓库记录与缓存。
- 列出：以 `actor.user_id` 过滤（`:967-988`）。

**⌘K 面板（前端）**

1. 根布局挂载 `CommandBar`（`frontend/src/app/layout.tsx:128`）；监听 ⌘K 或 Ctrl+K 切换、Esc 关闭（`CommandBar.tsx:62-68`）。
2. 每次 query 或 filter 变化，`useMemo` 调用 `searchAll`（`CommandBar.tsx:87-90`）。
3. `searchIndexEntries` 对索引做子串匹配并打分，按类型分组，类型顺序固定（`globalSearch.ts:432-483`）。
4. 回车或点击命中项调用 `commit`（`CommandBar.tsx:110-115`）。
5. `navigateTo` 先经 `confirmNavigation`，通过后记录最近项、关闭面板并 `router.push`（`CommandBar.tsx:101-107`）。

### 4.5 权限与安全

| 控制点 | 现状 | 证据 | 状态 |
|---|---|---|---|
| 租户隔离（应用层） | 所有入口比较 actor 与请求租户 | `lib.rs:653-657`、`:925-929` | 🟡 比较存在，但 REST 与 MCP 入口以 nil 租户调用 |
| 投影写入门禁 | 需 `system:search-projector` 或 local runtime | `lib.rs:660`、`:716`、`:753` | ✅ 门禁存在，无生产调用方 |
| SavedSearch owner | 保存与删除均比较 `user_id` | `lib.rs:796`、`:834` | ✅ |
| 查询角色 | 无 `search:query` 检查 | `lib.rs:919-947` | ⬜ |
| REST 身份注入 | 固定 nil 租户与 `developer` 角色，不取调用者身份 | `routes/code.rs:55`、`routes/context.rs:51` | ⬜ 身份注入未接入 |
| 鉴权中间件 | `auth_layer_stub` 为直通，已挂载到 REST 路由 | `star-api-rest/src/middleware/auth.rs:23-35`，挂载 `lib.rs:138`、`:370`、`:418` | 🟡 |
| MCP 租户守卫 | nil 租户被拒绝 | `star-mcp/src/tools/mod.rs:96-102` | ✅ 守卫存在；前四个工具因此不可用 |
| 默认 actor | `ActorContext::default()` 的文档警告其不满足 INV-ACT-01，业务代码应使用 `new` | `crates/star-context/src/actor.rs:259-264` | ⬜ 搜索入口仍使用 `default()` |
| RLS | 无数据库层隔离 | 第 4.2 节 | ⬜ |

### 4.6 依赖关系

- **本 crate 依赖**：`star-context`（`ActorContext`，`lib.rs:30`），以及 `async-trait`、`serde`、`thiserror`、`uuid`、`chrono`、`regex`（`crates/domain-search/Cargo.toml:14-24`）。
- **代码中的依赖方**：`api`（`crates/api/Cargo.toml:30`，`lib.rs:329`）、`application`（`crates/application/Cargo.toml:29`，`lib.rs:469`）、`star-api-rest`（`Cargo.toml:89`，`src/error.rs:166`，`src/routes/code.rs`，`src/routes/context.rs`）、`star-mcp`（`src/tools/` 与 `src/error.rs`）。`star-dispatcher` 仅在 crate 名称列表中出现（`crates/star-dispatcher/src/sa_real_impls.rs:265`），不调用本 crate。
- **设计上的上游**：spec §1 与附录 B 称 SymbolIndex 归 `domain-development`，本 crate 只消费（spec §1）；代码中无对应依赖，也无订阅代码。
- **设计上的事件依赖**：spec §5 列出 WorkItem、Comment、Feedback、Symbol、AI retention 等事件，未接入（FR-36-26）。

### 4.7 页面设计

#### 4.7.1 /search

- **文件**：`frontend/src/app/search/page.tsx`（88 行）。
- **布局**：该页位于 `app/search/`，不在 `(app)` 路由组内，不经过 `frontend/src/app/(app)/layout.tsx`。`(app)/layout.tsx:36` 列出的 `"/search"` 对该路由无效。根布局 `frontend/src/app/layout.tsx` 提供侧栏 `<Sidebar />`（`:78`）、移动端顶栏（`:90-92` 注释说明桌面 AppHeader 由页内 AppShell 提供，而本页未使用 AppShell）、全局 `Toaster`（`:113`）与 `CommandBar`（`:128`）。主区是页面自身的 `div.max-w-7xl`（`page.tsx:23`）与 `PageHeader`（`page.tsx:24`）。无右侧栏，无底栏。
- **组件树**：`SearchPage`（`page.tsx:16`）→ `PageHeader`（`@/components/PageHeader`，`:4`）→ 检索输入（`:33-41`）→ 语法提示（`:42-44`）→ `SectionTitle` "Results" 与结果卡片列表（`:50-70`）→ `SectionTitle` "Saved searches" 与保存搜索列表（`:74-82`）。

**状态矩阵**

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | `searchHits` 非空 | 结果卡片与计数（`page.tsx:24-29`、`:51-70`） | 🟡 页面代码存在，但路由被重定向，且 `searchHits` 无写入动作 |
| 加载 | 无异步数据请求 | 无加载指示 | ⬜ |
| 空 | `searchHits` 为初始空数组（`store.ts:421`） | 计数为 0，列表为空，无空态文案 | 🟡 |
| 错误 | 无数据请求，无错误分支 | 无 | ⬜ |
| 未授权 | 页面无权限判断 | 无 | ⬜ |
| 未接入 | 无后端数据源 | 无未接入标识，以空数组呈现（`store.ts:394` 注释说明不喂 seed） | ⬜ 不满足 `AGENTS.md:22` |
| 禁用 | 无禁用态 | 无 | ⬜ |
| 不可达 | 访问 `/search` | 307 重定向到 `/inbox?type=search`（`next.config.js:39-44`，`redirects.shim.cjs:58`），本页不渲染 | 🟡 文件存在但不可达；目标页不处理 `type` 参数 |

**交互**

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 输入检索词 | 页面可渲染 | 更新本地 `q`（`page.tsx:37`），不发起检索，不过滤结果 | 无 | ⬜ |
| 点击结果卡片 | 结果非空 | 无 `onClick`，仅有 `cursor-pointer` 样式（`page.tsx:54`） | 无 | ⬜ |
| 点击保存搜索 | 保存搜索非空 | 无 `onClick`（`page.tsx:76-80`） | 无 | ⬜ |
| 查看语法提示 | 页面可渲染 | 仅展示 `status:in_progress` 等示例文本（`page.tsx:43`），无解析 | 无 | ⬜ 与 REQ-SEARCH-002 的 Filter 替代方案相关 |

**数据**

- 来源：`useStore` 的 `searchHits`（`page.tsx:18`，类型 `store.ts:165`）与 `savedSearches`（`page.tsx:19`，类型 `store.ts:166`）。
- 字段：`SearchHit` 使用 `kind`、`id`、`score`、`title`、`snippet`（`page.tsx:51-70`）；`SavedSearch` 使用 `id`、`name`、`query`、`created_by`（`page.tsx:76-80`）。
- 初始值为空数组（`store.ts:421-422`），无 setter；`frontend/src/lib/seed.ts:325-331` 的示例值不进入 store 初始值。持久化恢复时仅过滤 `searchHits`（`store.ts:1714`）。

**与文档设计的差距**

- 结果应来自后端 `SearchHit`（FR-36-35），当前无数据路径。
- 高亮未渲染（FR-36-18），分面与排序均无 UI（FR-36-16、FR-36-17）。
- 保存搜索无选用与删除操作（FR-36-09）。
- 未接通数据时须显示未接入状态（`AGENTS.md:22`），当前以空数组代替（不满足 FR-36-34 与 FR-36-35）。
- 语法提示与 REQ-SEARCH-002 的"Filter 替代 JQL"之间无解析实现（FR-36-30）。
- 页面被重定向，目标页不读取 `type` 参数（FR-36-34）。

#### 4.7.2 全局 ⌘K 面板（无独立路由，挂载于根布局）

- **文件**：`frontend/src/components/CommandBar.tsx`；状态 `frontend/src/lib/commandBarStore.ts`；索引 `frontend/src/lib/search/globalSearch.ts`；入口按钮 `frontend/src/components/AppHeader.tsx:146-152`。
- **布局**：浮层覆盖于页面之上（`CommandBar.tsx:153` 的 overlay，`:163` 的面板）。挂载于根布局（`frontend/src/app/layout.tsx:128`），因此在所有页面生效，包括不带 AppShell 的 `/search`。按钮 `AppHeader.tsx:146` 仅在带 AppHeader 的页面出现。
- **组件树**：`CommandBar`（`CommandBar.tsx:40`）→ overlay（`:153`）→ panel（`:163`）→ 输入框（`:175-177`）→ 类型过滤 chips（`:200-209`）→ 结果列表（`:226`）→ 分组（`:319`）→ 命中行（`:360`）→ 空态提示（`:233`）→ 最近记录（`:264-266`、`:430-440`）。

**状态矩阵**

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常（有命中） | query 非空且有结果 | 按类型分组的命中列表（`CommandBar.tsx:319-360`） | ✅ 数据来自 seed（FR-36-31） |
| 加载 | — | 检索同步执行（`CommandBar.tsx:87-90`），无加载态 | ⬜ |
| 空（0 命中） | 无命中 | 空态文案（`CommandBar.tsx:233`；`zh-CN.ts:196` "0 命中 — 按 Esc 退出"） | ✅ |
| 空（无最近记录） | `recent` 为空 | 最近记录区的空态分支（`CommandBar.tsx:430`） | ✅ |
| 错误 | 检索同步，无错误分支 | 无 | ⬜ |
| 未授权 | — | 面板不按权限过滤数据 | ⬜ |
| 未接入 | — | 无未接入标识，数据源为 seed 而非后端 | ⬜ 不满足 `AGENTS.md:22` |
| 禁用 | — | 无禁用态 | ⬜ |

**交互**

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| ⌘K / Ctrl+K | 任意页面 | 切换面板开关（`CommandBar.tsx:62-66`） | 本地状态 | ✅ |
| Esc | 面板打开 | 关闭（`:67-69`） | 本地状态 | ✅ |
| 输入 query | 面板打开 | 更新 `query`，重算 `searchAll`（`:87-90`） | `globalSearch.ts:485-487` | 🟡 交互已实现，数据为 seed |
| ↑ / ↓ | 面板打开 | 移动激活项（`:122-127`） | 本地状态 | ✅ |
| Enter | 有命中 | 对激活项 `commit`（`:128-131`、`:110-115`） | `router.push` | ✅ |
| Tab / Shift+Tab | 面板打开 | 循环切换类型 chip（`:132-141`） | 本地状态 | ✅ |
| 点击命中行 | 有命中 | `commit`（`CommandBar.tsx:360` 起的行） | `router.push` | ✅ |
| 点击最近记录项 | 最近记录非空 | `navigateTo`（`:435-440`） | `router.push` | ✅ |
| 离开脏表单页 | 目标页有未保存改动 | `confirmNavigation` 取消则面板保持打开（`:101-103`；测试 `CommandBar.test.tsx:61`） | `UnsavedNavigationGuard` | ✅ |

**数据**

- 来源：本地 `searchAll`（`globalSearch.ts:485-487`），索引由 `getSearchIndex`（`:413-420`）与 `buildIndex`（`:151`）构建。
- 数据源：`ALL_MODULES`（`globalSearch.ts:31`，取自 `frontend/src/lib/nav/registry.ts`）与 seed 数组（`globalSearch.ts:45`）：`workItems`、`worktrees`、`agentSessions`、`canvases`、`feedbacks`、`projects`、`changeSets`、`notifications`、`pullRequests`、`sprints`、`milestones`、`comments`（`frontend/src/lib/seed.ts:97`、`:204` 等）。
- 类型：`SearchType`（`globalSearch.ts:51-66`），类型顺序在 `searchIndexEntries` 中固定（`:432-483`）。
- 不调用 REST，不调用 domain-search。

**与文档设计的差距**

- 索引来源应为后端 Projection，不应是前端 seed（FR-36-31，FR-36-33；REQ-SEARCH-001 的 Projection 原则）。
- 示例实体被当作真实命中呈现，违反 `AGENTS.md:22`（FR-36-31）。
- 面板不显示未接入状态（FR-36-31）。
- 面板交互与键盘行为与设计一致（FR-36-32，已实现）。

## 5. 当前实现

| 模块 | 路径 | 状态 | 证据 |
|---|---|---|---|
| domain-search 端口、实体、内存服务 | `crates/domain-search/src/lib.rs` | 🟡 完整于内存，无持久化与投影 | `:454-603`、`:610-1377` |
| JQL 解析与执行 | `crates/domain-search/src/jql.rs` | 🟡 存在且有单测，未接入 | `:143-158`、`:459-461`，11 个 `#[test]` |
| 错误映射（REST） | `crates/star-api-rest/src/error.rs` | ✅ | `:166-190` |
| 错误映射（api、application） | `crates/api/src/lib.rs`、`crates/application/src/lib.rs` | ✅ | `api/src/lib.rs:329-337`、`application/src/lib.rs:469-487` |
| REST 代码搜索路由 | `crates/star-api-rest/src/routes/code.rs` | 🟡 | `:45-93` |
| REST 符号与引用占位 | `crates/star-api-rest/src/routes/code.rs` | 🟡 占位 | `:100-118`、`:121-137` |
| REST 上下文路由 | `crates/star-api-rest/src/routes/context.rs` | 🟡 nil 租户 | `:23-26`、`:38-51` |
| REST 鉴权层 | `crates/star-api-rest/src/middleware/auth.rs` | 🟡 直通 stub | `:23-35` |
| MCP 搜索工具（五个） | `crates/star-mcp/src/tools/{search_code,get_symbol,find_references,get_code_context,get_context}.rs` | 🟡 四个被租户守卫拒绝，一个以 nil 租户执行 | 第 4.3 节 |
| MCP 租户守卫 | `crates/star-mcp/src/tools/mod.rs` | ✅ | `:96-102` |
| MCP 搜索资源 | `crates/star-mcp/src/handlers/search.rs` | ⬜ 固定 mock | `:28-36` |
| 前端 ⌘K 面板 | `frontend/src/components/CommandBar.tsx` | ✅ 交互；🟡 数据源为 seed | 第 4.7.2 节 |
| 前端面板状态 | `frontend/src/lib/commandBarStore.ts` | ✅ | `:70-94` |
| 前端搜索索引 | `frontend/src/lib/search/globalSearch.ts` | 🟡 基于 seed | `:31`、`:45`、`:413-487` |
| 面板入口按钮 | `frontend/src/components/AppHeader.tsx` | ✅ | `:146-152` |
| 独立 /search 页面 | `frontend/src/app/search/page.tsx` | 🟡 不可达 | 第 4.7.1 节 |
| /search 重定向 | `frontend/next.config.js`、`frontend/src/lib/redirects.shim.cjs`、`frontend/src/lib/redirects.ts` | ✅ 现行行为 | `next.config.js:39-44`、`redirects.shim.cjs:58`、`redirects.ts:117` |
| 导航注册 | `frontend/src/lib/nav/registry.ts` | ✅ 注册存在，指向被重定向的路由 | `:469-476` |
| 前端搜索字段 | `frontend/src/lib/store.ts` | 🟡 无写入动作 | `:165-166`、`:421-422`、`:1714` |
| 示例数据 | `frontend/src/lib/seed.ts` | 🟡 被面板索引直接读取 | `:97`、`:204`、`:325-331` |
| PostgreSQL search schema、RLS、GIN | — | ⬜ 仓库内无 SQL | 第 4.2 节 |
| 投影 worker 与事件订阅 | — | ⬜ | 第 4.4 节 |

## 6. 差距与后续

| 差距 | 影响 | 闭合它的下一步 |
|---|---|---|
| 生产路径无投影写入方，`SearchCommandPort` 无调用者（FR-36-02、FR-36-26） | 全部检索入口在运行时返回空结果，检索功能对用户不可用 | 实现订阅 WorkItem、Comment、Feedback、Symbol 事件的投影 worker，并调用 `SearchCommandPort`；让投影与检索共享同一仓库实例 |
| REST 与 MCP 入口以 nil 租户调用（FR-36-04、FR-36-28） | 租户守卫要么恒拒绝（四个 MCP 工具），要么静默放行（REST 与 `get_context`），租户隔离实际不生效 | 由认证层注入真实 `ActorContext`；统一以同一入口调用 `check_actor_tenant`；移除 `ActorContext::default()` 的业务使用 |
| 无 `search:query` 权限与角色检查（FR-36-21） | 任何调用者均可查询（在有数据的情况下） | 实现 AuthLayer 与 Policy 检查，并在 `search` 入口校验 `search:query` |
| 鉴权中间件为直通 stub（`middleware/auth.rs:23-35`） | REST 无身份认证 | 按 `middleware/auth.rs` 文档注释实现 API Key 校验与身份注入 |
| 无持久化、无 RLS、无 GIN 索引（FR-36-23） | 数据仅存于进程内存，重启即丢失，无数据库层隔离 | 实现 `SearchRepository` 的 PostgreSQL 适配、RLS 与全文索引；先按第 4.2 节对齐唯一键 |
| 无 `/v1/search` 族路由（FR-36-08、FR-36-10） | 设计中的接口与现有 `/api/v1/code/*` 不一致 | 按 `docs/api-design.md:715-724` 增加路由，或将设计更新为现有路径 |
| 符号与引用端点为占位（FR-36-12、FR-36-13） | 符号与引用查询对 REST 客户端无真实结果 | 将占位路由改为调用 `SearchQueryPort::get_symbol` 与 `find_references` |
| 行号为估算（`lib.rs:856-858`），`SymbolRef.line` 恒为 0 | 代码位置不精确，影响代码上下文与引用定位 | 接入真实源位置数据；在未接入前在界面与接口中标注估算 |
| 排序、分面、高亮、suggest 与 recent 对外不可用（FR-36-10 至 FR-36-18） | 设计的检索体验缺失 | 按 spec §4 与 `api-design.md` §3.11 补全参数到端口的映射与 UI |
| ⌘K 索引来自 seed（FR-36-31） | 示例数据被当作真实结果呈现，违反 `AGENTS.md:22` | 面板改为调用后端检索接口；未接入时显示未接入状态 |
| /search 页面被重定向，目标页不处理 `type`（FR-36-34） | 独立搜索页不可达；导航注册指向被重定向的路由 | 由 owner 决定恢复独立页并接入数据，或移除页面与导航注册并更新重定向 |
| 前端搜索字段无写入动作（FR-36-35） | 搜索页数据永远为空 | 在后端接入后提供 setter，或由搜索接口直接驱动页面 |
| S-001 至 S-004 错误码未实现（FR-36-25） | 错误无法按设计码返回 | 定义错误码映射，并在 REST 映射中使用 |
| 事件驱动的投影与刷新事件未实现（FR-36-22、FR-36-26、FR-36-27） | 索引无法随业务变化更新 | 与投影 worker 一并实现 |
| JQL 模块存在但未接入（FR-36-30） | 代码与 MVP 排除范围不一致，增加维护面 | 由 owner 决定移出 crate，或保留为未接入模块并标注 |
| SymbolIndex 归属 `domain-development` 的依赖未建立（第 4.6 节） | Symbol 投影的数据来源不明确 | 与 domain-development 对齐 SymbolIndex 的所有权与同步方式 |

## 7. 验收与测试

**现有测试及位置**

| 范围 | 位置 | 数量 | 覆盖 |
|---|---|---|---|
| 域层单测 | `crates/domain-search/src/lib.rs:1379-2091` | 22 | 投影门禁（`:1416`）、投影后检索（`:1431`）、跨租户隔离（`:1477`）、资源类型过滤（`:1520`）、旧版本跳过（`:1569`）、按资源删除（`:1584`）、批量重建（`:1632`）、保存与列出（`:1676`）、他人不可删（`:1708`）、补全（`:1751`）、空查询拒绝（`:1794`）、符号查询（`:1843`、`:1881`、`:1923`、`:1932`）、引用查询（`:1944`、`:1982`、`:2027`）、上下文（`:2038`、`:2065`、`:2080`） |
| JQL 单测 | `crates/domain-search/src/jql.rs` | 11 | 解析与执行，不经过路由 |
| MCP 工具单测 | `crates/star-mcp/src/tools/search_code.rs:122-200` | 5 | 参数校验；两个用例断言 nil actor 被拒绝（`:154`、`:192`） |
| REST 路由测试 | `crates/star-api-rest/src/lib.rs:596-620` | 1 | `GET /api/v1/code/search` 返回 200 与 `query`、`total`、`results` 字段，未验证结果内容 |
| 错误映射测试 | `crates/star-api-rest/tests/p02_error_mapping_stage0.rs`、`p02_error_mapping_stage3.rs` | 存在 | 未逐条核对 |
| 应用层映射测试 | `crates/application/src/lib.rs:1103-1110` | 1 | `NotFound` 映射 |
| 前端全局搜索 | `frontend/src/lib/search/globalSearch.test.ts` | 20 | 子串匹配、类型过滤、排序、分组、limit（A 至 T） |
| 前端 ⌘K 面板 | `frontend/src/components/CommandBar.test.tsx` | 9 | 开关、过滤、键盘、点击、最近记录、脏态离开确认 |
| E2E 夹具 | `frontend/e2e/mcp-16-tool-coverage.spec.ts:52` | 1 | 以夹具列出 `search` 工具，不访问真实路由 |

**已验证**

- 域层在内存下的端口语义：投影门禁、版本幂等、租户隔离、SavedSearch 私有、参数校验、符号与引用的基本匹配（第 7 节表中的单测）。
- ⌘K 面板的开关、键盘导航、点击与最近记录（`CommandBar.test.tsx`）。
- 前端全局搜索的匹配与分组（`globalSearch.test.ts`）。

**未验证**

- PostgreSQL 表、GIN 索引与 RLS：仓库内无对应代码，无法验证。
- 投影管线：无事件订阅与调度，无法从业务变化到索引更新的端到端验证。
- REST 与 MCP 的真实租户与身份：入口使用 nil 租户，未覆盖认证路径。
- `/search` 页面：路由被重定向，无端到端测试覆盖页面内容。
- 排序、分面、高亮、suggest、recent 的 REST 与 MCP 行为：无对外入口。
- 错误码 S-001 至 S-004：代码中不存在。
- 性能与上限：未测试 1000 条上限的时间与内存表现。

## 8. 来源与裁决

| 源文档 | 吸收内容 | 与代码或其他源的差异 | 裁决 |
|---|---|---|---|
| `docs/specs/domain-search-spec.md`（种子） | 职责与边界（§1）、实体（§2）、不变量 INV-S-01 至 06（§3）、端口形态（§4）、事件订阅（§5）、数据所有权与索引（§6）、权限（§7）、错误码（§8）、任务分解（§9）、验收（§10）、风险（§11）、协作（§15） | 端口分组不同（spec 三组，代码两组加仓库）；`recent` 未实现；S-001 至 S-004 未实现；INV-S-04 的 7 天滞后未实现；ResourceType 5 类 vs 代码 7 类；`resource_types` 参数 vs `filters["resource_type"]`；§6 唯一键与 T29 冲突；§1 称 SymbolIndex 归 domain-development，代码无依赖 | 不变量与边界以 spec 为设计目标；现状以代码为准；未实现项保留为 ⬜；ResourceType 采用代码的 7 类（Symbol 为 spec 与 `api-design.md` 共同包含的类型，Decision 与 Adr 由 MCP 上下文工具使用）；唯一键采用 spec §6 与代码的每资源一行 |
| `docs/requirements.md` §12（约 380-386 行） | REQ-SEARCH-001：Projection 原则与初期范围（WorkItem、Comment、Project）；REQ-SEARCH-002：MVP 不做 JQL，以 Filter 替代 | REQ-SEARCH-001 将 Symbol 列为未来扩展，spec 与代码已纳入；REQ-SEARCH-002 排除 JQL，而 `jql.rs` 已存在；该排除条目的提交早于 `jql.rs` 的首个提交 | Projection 原则与 REQ-SEARCH-002 的 MVP 排除为准，JQL 作为 MVP 外的未接入模块保留（FR-36-30）；Symbol 作为已纳入的能力保留，需求文字的差异列为待对齐项 |
| `docs/api-design.md` §3.11（约 715-724 行）、`:102`、`:438-439` | 只读 Projection 原则、Policy 形态（`search:query`）、四个端点的形态 | 路径为 `POST /v1/search` 等，代码为 `GET /api/v1/code/search`；`crates/domain-search/src/lib.rs:6` 注释引用 §3.18，实际章节为 §3.11 | §3.11 为目标接口（⬜）；现有 `/code/*` 为现状（🟡）；crate 头注释的章节号视为误引 |
| `docs/basic-design.md` 表 14（约 366 行）、`:459`、`:2424`、`:3866` | 表 14 的只读订阅定位；`:2424` 的任务名；矩阵 `:3866` | `:459` 写"domain-search 被所有 domain 写，读侧仅 api 可见"，与表 14 的"只读订阅"及 spec INV-S-02（仅 Worker 投影）冲突 | 以 INV-S-02 与表 14 为准，`:459` 视为不一致，列入第 6 节 |
| `docs/data-design/ipa-detail/tables/search_search_index.md`（T29，§2-§4） | 列定义、GIN 索引、RLS 必须、Projection 非 SoR、无 `deleted_at` | 全文列为 `title`、`body`、`search_tsv`（spec 为 `fulltext`）；唯一键含 `indexed_version`（spec §6 不含）；资源类型 4 类；无 saved_search 表 | 唯一键以 spec §6 与代码为准；T29 与之冲突，标 ❓ 待数据设计 owner 对齐；物理落地不在代码内（FR-36-23） |
| `docs/frontend-internal-04-interaction.md:563` | SearchPanel 与 REQ-SEARCH-001 的映射 | 只有映射，无面板细节 | 不作为页面规格；面板规格以代码为现状 |
| `docs/WBS.md:121` | 标记"⌘K 命令面板"已完成 | 组件存在，但索引来自 seed | 完成度以代码为准，数据源缺口记入 FR-36-31 |
| `AGENTS.md:22`（于基线） | "未接通授权数据的功能须显示未接入状态，不得以示例数据冒充" | 面板与搜索页均以示例数据或空数组呈现 | 作为约束，用于判定 FR-36-31 为 🟡、FR-36-35 为 ⬜，并在状态矩阵中标注 |
| `docs/briefs/STAR-STABLE-W5-FRONTEND-MISC-20261101.md:13` | 记录 globalSearch 测试曾依赖一个已移除的示例任务 | seed 中仍保留示例工作项（`seed.ts:97`） | 仅作为背景，不作为规格；以当前 seed 为准 |
| `docs/briefs/next-session/OPT-NEXT-06-code-stub.md`（约 19、32、61、94 行） | 计划在后续阶段实装 JQL 解析器 | 计划与 REQ-SEARCH-002 的 MVP 排除不同 | 计划不改变 MVP 排除；`jql.rs` 作为未接入模块保留 |
| `docs/architecture/2026-08-26-upgrade/spec/agents/02-data-sources-spec.md:35` 与 `crates/star-mcp/src/handlers/search.rs` 头注释 | `search://{id}` 资源的定义 | 代码为固定 mock 数据 | 资源为 ⬜（FR-36-29） |
| `docs/architecture/2026-08-26-upgrade/spec/integration/01-22-domain-integration-spec.md:82`、`:180` | 将 search 列为集成对象（待定） | 集成规划，不定义检索行为 | 不采用；仅作范围参考 |
| `docs/external-design.md:1421` | 外部设计草图中的 "Search ⌘K" 布局 | 示意图，非规格 | 不采用 |
| `docs/wiki/**`、`docs/arch-live/**` | 生成的知识图谱与页面 | 生成文档，非规格 | 不采用 |
| `tools/star-flash-mock/mock_data/mcp/v1--mcp--search--GET.json`、`tools/star-flash-mock/mock_data/db-wtm/work/v1--db-wtm--work--search-index--GET.json` | 夹具数据 | mock，不作为生产证据 | 不采用 |
| `frontend/src/lib/ipa-skills/search.ts`、`WorkItemDetailDrawer.tsx:68,850` | IPA 技能模糊查询 | 另一套检索，不属于 F36 | 列入范围外 |
| `crates/star-dispatcher/src/sa_real_impls.rs:265` | crate 名称列表中出现 `domain-search` | 非调用 | 不采用 |
| `crates/star-context/src/actor.rs:259-264` | `Default` 不满足 INV-ACT-01 的警告 | 搜索入口仍使用 `default()` | 作为第 4.5 节的约束依据 |
