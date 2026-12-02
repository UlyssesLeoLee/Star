# F27 NEMA 文件格式与解释器

> 状态摘要: strict v1/v2 语法、精确解释器 profile 派发、wasm 桥与 CI 工件门禁已在代码中实现，文件即任务的条目创建、打开与共同编辑可用但只保存在浏览器本地。实时协作、REV 递增、代码生成、文件租约、服务端授权与持久化、第三方解释器隔离运行未实现；`/nema` 页面中多个区块为静态示例。
>
> 代码基线: 637ed19d; 核对方法: git reads at the pin (paths and grep); 核对日期 2026-11-19.

图例: ✅ 已实现; 🟡 部分实现; ⬜ 未实现; 🗑 已退役; ❓ 未核实。优先级: P0 = 格式与一致性必需; P1 = 主要功能; P2 = 增强或后续。

## 1. 目标与边界

### 1.1 目标

NEMA 是本项目自有的结构化文本格式，扩展名 `.nema`（侧车文件）与 `.nemat`（传输形式）。本功能的目标有三点:

- 语法唯一: 同一个 `.nema` 文本在任何时间、任何平台的解释结果相同。语法由 Rust 解释器定义，每个文档固定到一个精确的解释器 profile，升级不重解释既有文档。
- 无损往返: 解析得到的 AST 保留 Value、Null、Empty、Missing 四种单元状态，格式化后用同一 profile 重解析必须得到相同 AST。
- 文件即任务: 被多人共同编辑的文件自动生成 `.nema` 侧车条目，条目可打开为 Star 工作项，编辑者变更与编辑痕迹写入侧车文件本身。

### 1.2 范围内 / 范围外

范围内:

- Rust 语法与解释器: `crates/nema-codec` 的 strict 语法、解释器 profile 注册表、adapter 接口。
- 浏览器桥: `crates/nema-codec-wasm` 与 `frontend/src/lib/nema/`（TypeScript 封装、store、watcher、协作辅助）。
- 页面 `/nema` 及其与看板 `/kanban` 的"按文件开卡"入口的数据关系。
- 本地文件关联所用的 `/api/v1/workspace-files` 只读桥。
- CI 中的 `nema-ci` 门禁与 `scripts/ci/nema_codec_gate.py`。

范围外:

- 任务卡本身的状态机与看板（见 F04）。
- Agent 会话与 FileSession（见 F12）。
- IDE 编辑内核的通用编辑语义（`crates/ide-kernel` 仅在本功能的依赖关系中列出）。
- 旧版 IDE1.0 的多 Agent 流水线、沙盒与 Argo 相关模块。

## 2. 用户与场景

| 角色 | 主要场景 |
|---|---|
| 共同编辑者 | 把一个由多人修改的共享文件登记为共同编辑（编辑者 ≥ 2），系统生成 `.nema` 侧车条目，编辑者列表与编辑痕迹随之维护。 |
| 任务负责人 | 把 `.nema` 条目"开卡"为 Star 工作项，从工作项页面跳转回条目来源。 |
| 本地开发者 | 在本机模式下通过只读桥浏览工作区文件，选择文件登记为共享文件。 |
| 格式与发布维护者 | 维护 strict 语法快照、解释器 profile、wasm 工件与 lock 文件，通过 CI 门禁证明工件与源码一致。 |

## 3. 需求

下表编号 FR-27-NN。"SRS FR-NM-00x" 在需求列中标出对应关系。

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-27-01 | strict v1（缩进续行）与 v2（索引续行）作为两个独立语法快照，各自固定并可按 profile 选择 | P0 | ✅ | `crates/nema-codec/src/strict.rs:269-276`; `strict.rs:374-418`（v2 续行）; `strict.rs:406-417`（v1 续行）; `crates/nema-codec/src/interpreter_plugin.rs:111-116`, `:293-296`; `interpreter_plugin.rs:666-702` |
| FR-27-02 | 域头形如 ` \<id> <rev>`，无前缀为 Table，`\?` 为 5W1H，`\>` 为 Graph；id 与 revision 为正十进制整数 | P0 | ✅ | `strict.rs:121-134`, `strict.rs:296-314` |
| FR-27-03 | Table 域支持 `\#` 表头（非空、唯一列名）与 `\%` 固定宽度，并校验记录宽度 | P1 | ✅ | `strict.rs:328-371`; `strict.rs:476-497` |
| FR-27-04 | 5W1H 域固定 6 字段，超过 6 字段报错 | P1 | ✅ | `strict.rs:422-424`; `strict.rs:498-504` |
| FR-27-05 | Graph 域边表达式 `A>E>B`、`A<E<B`、`A=E=B`；节点与边 ID 不重复、不重叠，端点必须存在 | P1 | ✅ | `strict.rs:208-266`; `strict.rs:505-515`; `strict.rs:531-535` |
| FR-27-06 | 四态单元 Value、Null（`~`）、Empty（`\e`）、Missing（`\_`）无损解析与格式化 | P0 | ✅ | `strict.rs:66-73`; `strict.rs:155-158`; `strict.rs:539-543`; `interpreter_plugin.rs:645-664`; `tests/profile_conformance.rs:107` |
| FR-27-07 | 原始 TAB、CR、全角空格被拒绝；源文本上限 16 MiB | P0 | ✅ | `strict.rs:60`; `strict.rs:279-284`; `interpreter_plugin.rs:307-309` |
| FR-27-08 | 结构预算（域数 4096、列数 4096、记录数 100000、总单元数 262144、文本字节 16 MiB）在解析与格式化两侧检查 | P0 | ✅ | `strict.rs:60-64`; `strict.rs:297-299`; `strict.rs:350-351`; `strict.rs:518-520`; `interpreter_plugin.rs:315`, `:326`, `:386-432` |
| FR-27-09 | 格式化输出必须用同一 profile 重解析且 AST 相等，否则拒绝输出 | P0 | ✅ | `interpreter_plugin.rs:320-341`; `strict.rs:645-647`; `strict.rs:654-656` |
| FR-27-10 | `InterpreterProfile` 固定 8 个身份字段，并校验 format_id、字段格式、摘要格式、ABI 与 AST schema 版本 | P0 | ✅ | `interpreter_plugin.rs:139-187`; `interpreter_plugin.rs:189-194` |
| FR-27-11 | 精确 profile 派发：不存在 latest 或静默回退，未安装 profile 返回 UnregisteredProfile | P0 | ✅ | `interpreter_plugin.rs:301-317`; 测试 `interpreter_plugin.rs:594-609` |
| FR-27-12 | 重复 profile、不支持的 ABI 或 AST schema 版本 fail closed | P0 | ✅ | `interpreter_plugin.rs:271-282`; `interpreter_plugin.rs:177-184`; 测试 `interpreter_plugin.rs:611-643` |
| FR-27-13 | 工件一致性门禁: registry 的 `artifact_sha256` 等于 LF 规范化的 sha256(strict.rs)；wasm lock 文件与 wasm 内嵌 profile 一致；wasm 字节与 lock 摘要一致 | P0 | ✅ | `interpreter_plugin.rs:120-132`; `scripts/ci/nema_codec_gate.py:98-107`, `:110-140`, `:188-231`; `frontend/src/lib/nema/wasm/nema_codec_wasm.lock.json:4-14`; `.github/workflows/ci.yml:154-178` |
| FR-27-14 | `NemaInterpreterAdapter` 接口与注册表；内置 v1、v2 注册；可信宿主 adapter 可注册 | P1 | ✅ | `interpreter_plugin.rs:252-261`; `interpreter_plugin.rs:271-298` |
| FR-27-15 | 第三方解释器独立安装，并在隔离 worker 或沙箱 WASM 中执行（含输入、输出、内存、时间、能力预算） | P2 | ⬜ | `crates/nema-codec/NEMA_INTERPRETER_PLUGIN_CONTRACT.md:42-49`, `:55-58`; `interpreter_plugin.rs:248-251` |
| FR-27-16 | profile 列表与选择：列出已安装 profile，新建文档默认使用 `matrix-2026-11-15`，不解析 latest | P1 | ✅ | `frontend/src/lib/nema/nema.ts:108`, `:926-938`; `frontend/src/app/(app)/nema/page.tsx:136-153`, `:412-425` |
| FR-27-17 | 浏览器桥中 u64 domain id 与 revision 以十进制字符串传输，避免 JavaScript 精度丢失 | P0 | ✅ | `crates/nema-codec-wasm/src/lib.rs:83-87`, `:104-111`; 测试 `lib.rs:154-174`; `frontend/src/lib/nema/nema.ts:165-170` |
| FR-27-18 | Rust 解释器不可用时 fail closed：新建、导入、打开、更新条目均抛错，不回退到其他解释器 | P0 | ✅ | `frontend/src/lib/nema/nemaStore.ts:112-114`, `:139`; `nema.ts:947-948`; `page.tsx:136-153` |
| FR-27-19 | 共同编辑者 ≥ 2 时为共享文件生成 `.nema` 条目；同一 filePath 只保留一条（SRS FR-NM-001） | P1 | ✅ | `nemaStore.ts:255-260`, `:281-293`; 测试 `frontend/src/lib/nema/nema.test.ts:109-115`, `:139-149` |
| FR-27-20 | 同一 filePath 重复登记时保留既有 source 与编辑痕迹，只更新允许更新的字段 | P1 | 🟡 | 条目复用见 `nemaStore.ts:260-263`；但 source 被整体重生成，见 `nemaStore.ts:263-273`、`nema.ts:613-638`；测试只断言条目数与 editors（`nema.test.ts:139-149`） |
| FR-27-21 | 打开为 Star 工作项：创建 WorkItem 并回填绑定；同一条目重复打开幂等（SRS FR-NM-005） | P1 | ✅ | `nemaStore.ts:297-342`, `:300`; `nemaStore.ts:231-248`; 测试 `nema.test.ts:151`; `page.tsx:363-375` |
| FR-27-22 | 文件监听轮询磁盘 `.nema`（默认 20 秒），已 pin 条目复用原 profile（SRS FR-NM-004） | P1 | ✅ | `frontend/src/lib/nema/nemaWatcher.ts:137`, `:159`, `:161-168`; `nemaStore.ts:370-384`; 测试 `nemaWatcher.test.ts:68-95` |
| FR-27-23 | 新导入文件必须显式选择 profile（SRS FR-NM-004） | P1 | 🟡 | store 拒绝未 pin 的新导入（`nemaStore.ts:372-374`）；监听 hook 在未显式传入时回退到默认 revision（`nemaWatcher.ts:57-68`） |
| FR-27-24 | 解析、回写、开卡均按条目 pin 的 profile 执行；升级解释器不重解释旧条目（SRS FR-NM-006） | P0 | ✅ | `nemaStore.ts:133-147`, `:380-384`, `:428-447`; `nemaStore.ts:162` |
| FR-27-25 | 条目持久化完整 profile（8 字段）与 legacy 标记 | P1 | ✅ | `nemaStore.ts:151-173`, `:273`, `:289`, `:361-362`; `nemaStore.ts:470` |
| FR-27-26 | 未 pin 的既有条目（无 profile）不被静默升级 | P0 | 🟡 | 编辑者变更路径已保护（`nemaStore.ts:415-421`）；登记路径未保护，`registerSharedFile` 对既有条目写入 `interpreterProfile` 并重写 source（`nemaStore.ts:255-280`）；测试只覆盖编辑路径（`nemaCollaboration.test.ts:184-211`） |
| FR-27-27 | 导入的 strict 解析失败时作为 legacy 投影保留并标记，不静默升级（SRS §1 要求新导入不回退到 legacy parser） | P1 | 🟡 | 代码允许首次导入回退（`nemaStore.ts:127-131`, `:348-352`, `:144-145`）；与 SRS §1 "新建和新导入不允许回退" 不一致 |
| FR-27-28 | 编辑者变更仅作用于 strict 条目；经 Rust format 与同 profile 重解析校验后才写入；失败时条目不变 | P1 | ✅ | `nemaStore.ts:412-468`, `:428-447`, `:449-452`; 测试 `nemaCollaboration.test.ts:65-124` |
| FR-27-29 | 编辑痕迹（domain id 3，Field/Value 表）追加与读取；无 profile 的条目返回 null，不伪造痕迹 | P1 | ✅ | `frontend/src/lib/nema/nema.ts:713-717`, `:757-840`, `:843-882` |
| FR-27-30 | 编辑者在线状态诚实降级：无真实 presence 源时仅显示"未开始"或"未接入" | P1 | ✅ | `nemaCollaboration.ts:70-87`; 测试 `nemaCollaboration.test.ts:214-237`; `page.tsx:595-627` |
| FR-27-31 | 实时协作通道与真实 presence 源（正在编辑、离线） | P1 | ⬜ | `nemaCollaboration.ts:54-55`, `:61`（常量为 false）; `page.tsx:564-566` |
| FR-27-32 | `.nema` 修订号 REV 随权威规约变更递增（SRS §1） | P1 | ⬜ | 生成与编辑痕迹域的 revision 写死为 `1`（`nema.ts:617`, `:628`, `:826`）；全部 frontend nema 源中无递增逻辑 |
| FR-27-33 | 5 步流水线（路由拆分、并行编辑、语义合并、生成代码、验证）可执行（SRS FR-NM-002） | P1 | 🟡 | 仅为静态标签行与固定高亮（`page.tsx:89`, `:456-470`）；无状态、无推进逻辑；"推进到 ③" 无处理函数（`page.tsx:689-692`） |
| FR-27-34 | `.nema` 到源代码的生成、SourceMap 对齐与漂移检测 | P2 | ⬜ | 生成代码区为字面量数组与文字 "与 .nema 有 1 处漂移"（`page.tsx:103-116`, `:499`, `:503-511`）；仓内无生成器 |
| FR-27-35 | 文件租约（带递增 fencing token）控制写入 | P1 | ⬜ | 仅为说明文字（`page.tsx:514-517`）；`NemaLeaseArbitrator`（`crates/nema-codec/src/lib.rs:3417-3530`）无产品引用（wasm 导入列表 `nema-codec-wasm/src/lib.rs:33-35` 不含） |
| FR-27-36 | 多 Agent 分组（同文件协作组、独立组）与分支归属 | P2 | ⬜ | 页面为示意数据，标注"示意, 实时协作未接入"（`page.tsx:520-558`） |
| FR-27-37 | 工作集显示当前 Worktree · Branch 隶属条；支持导入表格、导入文本、从 Branch 选择 | P2 | 🟡 | 隶属条为写死文字（`page.tsx:290-292`）；导入表格与导入文本无实现；"从 Branch 选择" 仅出现在看板页（`frontend/src/app/(app)/kanban/page.tsx:329`） |
| FR-27-38 | 页面动作："推进到 ③ 语义合并"、"邀请 Agent 加入"、"在 CLI 中打开" | P2 | ⬜ | 三个按钮无 onClick（`page.tsx:689-698`） |
| FR-27-39 | 读取无 profile 的既有条目（legacy 投影） | P2 | ✅ | `nema.ts:436-566`（`parseNema`）; `nemaStore.ts:81-90`, `:133-147`; 测试 `nemaCollaboration.test.ts:184-211` |
| FR-27-40 | 遗留 adaptive probe 不参与 profile 派发，且默认关闭 | P1 | ✅ | 派发模块不导入 interpreter 模块（`interpreter_plugin.rs:103-109`）；`interpreter.rs:47-51`, `:122-133`（`enabled` 默认 false）；`nema.ts:919` 无产品调用方 |
| FR-27-41 | 本地文件关联：只读、白名单根目录、单文件 4 MiB 上限、目录深度与条目数上限、路径规范化防越界 | P1 | ✅ | `crates/star-api-rest/src/workspace_files.rs:34-36`, `:43-57`, `:82-107`, `:125-135`, `:241-245`; `frontend/src/lib/localFiles.ts:67-78` |
| FR-27-42 | 非本地模式下文件关联与监听的降级提示 | P2 | 🟡 | 文件关联组件直接返回 null（`frontend/src/components/nema/LocalFolderBrowser.tsx:56-58`）；监听未启动时页面文案为"正在加载"（`page.tsx:438-442`） |
| FR-27-43 | 授权边界：NEMA 条目与操作受 Project 成员资格与权限约束，未授权状态可见（SRS §1 "宿主接入后切换授权投影"） | P0 | ⬜ | `page.tsx` 无鉴权分支；`nemaStore.ts:327-334` 写死 tenant、project、reporter |
| FR-27-44 | 条目持久化到服务端 owner，多人可见 | P0 | ⬜ | 唯一持久化为浏览器 localStorage（`nemaStore.ts:470`）；`crates/star-api-rest/src` 无 nema 引用 |
| FR-27-45 | 协作写入以资源 owner 的 revision 与 CAS 判定冲突，不以客户端快照为准（AGENTS.md:42） | P0 | ⬜ | `updateNemaEditors` 基于本地 store 快照（`nemaStore.ts:412-449`）；无 owner revision 字段 |

## 4. 设计

### 4.1 概念模型

- NEMA 文档（Rust `Document`）由若干域（Domain）组成。域有模式（Table、5W1H、Graph）、u64 类型的 id 与 revision、可选列名、可选固定宽度与记录（`crates/nema-codec/src/strict.rs:83-97`）。单元（Cell）为四态之一（`strict.rs:66-73`）。
- 解释器 profile（`InterpreterProfile`）是一个不可变的身份：语法修订、插件 id 与版本、ABI 版本、AST schema 版本、语法源摘要、工件摘要（`interpreter_plugin.rs:139-149`）。注册表以 profile 为键精确派发（`interpreter_plugin.rs:264-267`）。
- 解释器 adapter 是 `NemaInterpreterAdapter` trait 的实现，提供 parse 与 format（`interpreter_plugin.rs:252-261`）。当前两个实现都是内置 Rust 代码。
- 任务条目（`NemaTaskEntry`）记录共享文件路径、侧车路径、标题、编辑者列表、`.nema` 源文本、固定的 profile、legacy 标记与绑定的工作项 id（`frontend/src/lib/nema/nemaStore.ts:151-173`）。
- 任务视图（`NemaTaskView`）是从 5W1H 域与 Field/Value 域投影出的 UI 模型：title、what、why、how、who、when、where、filePath（`frontend/src/lib/nema/nema.ts:640-650`, `:674-699`）。
- 编辑痕迹（`NemaEditTraceEntry`）是 domain id 3 中的 editor、edited_at、change 三行一组（`nema.ts:722-726`, `:843-865`）。
- 名称区分: `TokenProfile`（`crates/nema-codec/src/lib.rs:341`）是遗留传输编码的 token 计量类型，与 `InterpreterProfile` 无关。

### 4.2 数据模型

Rust strict AST（`crates/nema-codec/src/strict.rs`）:

| 类型 | 字段 | 位置 |
|---|---|---|
| `Cell` | 枚举 `Value(String)` / `Null` / `Empty` / `Missing`，serde 标签为 `kind`、内容为 `value` | `strict.rs:66-73` |
| `Mode` | `Table` / `FiveWOneH` / `Graph` | `strict.rs:75-81` |
| `Domain` | `mode`、`id: u64`、`revision: u64`、`columns: Option<Vec<String>>`、`explicit_header`、`declared_width: Option<usize>`、`records: Vec<Vec<Cell>>` | `strict.rs:83-92` |
| `Document` | `domains: Vec<Domain>` | `strict.rs:94-97` |
| `InterpreterProfile` | `format_id`、`plugin_id`、`grammar_revision`、`plugin_version`、`abi_version: u16`、`ast_schema_version: u16`、`grammar_source_sha256`、`artifact_sha256` | `interpreter_plugin.rs:139-149` |

TypeScript 镜像（`frontend/src/lib/nema/nema.ts`）: `NemaInterpreterProfile`（`:146-155`）、`NemaStrictDomain` 的 id 与 revision 为十进制字符串（`:165-175`）、`NemaStrictDocument`（`:177-179`）。

约定的域编号（`nema.ts:713-717`）:

| domain id | 内容 | 生成位置 |
|---|---|---|
| 1 | 5W1H 任务头（what、why、how、who、when、where） | `nemaDocumentForSharedFile`（`nema.ts:613-624`） |
| 2 | Field/Value 元数据表（file、editors、editor_count、created_at、updated_at） | `nema.ts:625-636`；编辑时重写 `nema.ts:775-813` |
| 3 | 编辑痕迹表（editor、edited_at、change，每次变更追加三行） | `nema.ts:815-838` |

持久化: 条目列表由 zustand `persist` 写入浏览器 localStorage，键为 `star-nema-files`（`nemaStore.ts:250-251`, `:470`）。服务端没有 NEMA 表或 NEMA 路由。

上限（strict 语法）: 源 16 MiB、域 4096、列 4096、记录 100000、总单元 262144（`strict.rs:60-64`）。

### 4.3 接口 routes, APIs, ports

Rust 公共接口（`crates/nema-codec`）:

| 接口 | 位置 | 用途 |
|---|---|---|
| `parse_strict_v1`、`parse_strict_v2` | `strict.rs:269`, `:274` | 按语法快照解析 |
| `format_strict_v1`、`format_strict_v2` | `strict.rs:565`, `:652` | 规范化输出并校验往返 |
| `NemaInterpreterRegistry::{register, profiles, bundled, parse, format}` | `interpreter_plugin.rs:271`, `:285`, `:291`, `:301`, `:320` | 精确 profile 注册与派发 |
| `bundled_profile_for_revision` | `interpreter_plugin.rs:345` | 返回内置语法快照的 profile |
| `NemaCodec` trait 与 `StandardNemaCodec` | `crates/nema-codec/src/lib.rs:56-78` | 遗留 codec（非 profile 路径） |
| `adaptive_render_view` | `crates/nema-codec/src/interpreter.rs:727-756` | 遗留 adaptive 渲染（外部解释器可选，默认关闭） |

wasm 导出（`crates/nema-codec-wasm/src/lib.rs`）:

| 导出 | 位置 | 产品调用方 |
|---|---|---|
| `parseNema` | `:40-47`（遗留 `StandardNemaCodec`） | `nemaStore.ts:84`（结果被丢弃，只做校验） |
| `renderView` | `:51-61`（遗留 adaptive） | 无（`nema.ts:919` 仅定义） |
| `listNemaInterpreterProfiles` | `:117-121` | `page.tsx:140`, `nemaStore.ts:114`, `nemaWatcher.ts:62` |
| `parseNemaWithProfile` | `:124-132` | `nema.ts:943-952` |
| `formatNemaWithProfile` | `:135-146` | `nema.ts:955-962` |

TypeScript 封装（`frontend/src/lib/nema/nema.ts`）: `loadNemaWasm`（`:892-909`）、`parseNemaWasm`（`:912`）、`renderViewWasm`（`:919`）、`listNemaInterpreterProfilesWasm`（`:926`）、`getNemaInterpreterProfileWasm`（`:933`）、`parseNemaWithProfileWasm`（`:943`）、`formatNemaWithProfileWasm`（`:955`）、`serializeNemaWithProfileWasm`（`:965`）。

Store 动作（`frontend/src/lib/nema/nemaStore.ts:190-221`）: `registerSharedFile`、`openNemaAsStarTask`、`removeNemaTask`、`importNemaSource`、`syncNemaSource`、`updateNemaEditors`。

监听: `scanNemaFiles`（`nemaWatcher.ts:71-125`）与 `useNemaWatcher`（`:143-171`）。

HTTP（本地桥，`crates/star-api-rest/src/workspace_files.rs:125-135`）:

- `GET /api/v1/workspace-files?path=` 列目录（`list_handler`，`:137`）。
- `GET /api/v1/workspace-files/read?path=` 读取文本文件（`read_handler`，`:218`）。
- 前端调用: `frontend/src/lib/localFiles.ts:67-78`。

NEMA 没有服务端持久化接口。

### 4.4 状态机与关键流程

条目的状态（由 `nemaStore.ts` 的读写路径决定）:

| 状态 | 进入 | 离开或变化 | 依据 |
|---|---|---|---|
| S1 已 pin、strict | 登记成功（`registerSharedFile`）；或导入且 strict 解析通过 | 编辑者变更、同步更新保持 pin；开卡后得到 workItemId | `nemaStore.ts:255-295`, `:348-368`, `:412-468` |
| S2 已 pin、legacy 投影 | 导入时 strict 解析失败，`legacyFormat = true` 仍保存 profile | 编辑者变更被拒绝；同步更新仍走 legacy 投影 | `nemaStore.ts:348-352`, `:144-145`, `:415-421` |
| S3 未 pin、legacy | 既有持久化条目，无 `interpreterProfile` | 同步更新走 legacy 投影且不写入 profile；编辑者变更被拒绝；登记路径可把它转为 S1（缺口，见 FR-27-26） | `nemaStore.ts:380-384`, `:415-421`, `:263-273` |
| S4 已开卡 | `openNemaAsStarTask` 成功，写入 workItemId | 再次打开返回同一 workItemId | `nemaStore.ts:297-342`, `:300` |

关键流程:

1. 登记（页面 → store）: 页面等待 wasm 与 profile 列表（`page.tsx:136-153`），用户选择 profile 并填写路径、标题、编辑者（`page.tsx:217-230`）。store 检查编辑者数 ≥ 2，否则返回 null（`nemaStore.ts:256-259`）。随后按 pin 的 profile 生成 source 并写入（`:263-293`）。
2. 导入或监听（watcher → store）: `scanNemaFiles` 列出 `.nema` 文件，解析导入 profile，逐个调用 `syncNemaSource`（`nemaWatcher.ts:71-125`）。新文件必须带 profile（`nemaStore.ts:372-374`）；既有条目按自身 pin 解析，解析失败则记入 errors 且条目不变（`:380-395`）。
3. 开卡: 调用 `openNemaAsStarTask`，在 per-task 锁内解析条目、创建 WorkItem（`nemaStore.ts:297-342`）。WorkItem 的 tenant、project、reporter 为写死值（`:327-334`）。
4. 编辑者变更: 在 per-task 锁内，解析 pinned source → 写入编辑者与痕迹 → Rust 格式化 → 同 profile 重解析校验 → 更新条目（`nemaStore.ts:412-452`）。失败时条目不变。

### 4.5 权限与安全

- 授权: `/nema` 页面没有权限判断（`frontend/src/app/(app)/nema/page.tsx` 全文）。NEMA 条目与 WorkItem 的归属写死在 `nemaStore.ts:327-334`。FR-27-43 未实现。
- 身份: 当前编辑者由 `getSession()` 与本地 identities 解析（`frontend/src/lib/nema/nemaCollaboration.ts:98-109`），未经服务端校验。
- 语法层: strict 语法 crate 声明 `#![forbid(unsafe_code)]`（`crates/nema-codec/src/strict.rs:55`）；解释器模块禁止 dlopen 与任意 shell（`interpreter_plugin.rs:99-101`；`NEMA_INTERPRETER_PLUGIN_CONTRACT.md:42-49`）。
- 资源预算: 解析与格式化两侧均检查（见 FR-27-07、FR-27-08）。
- 本地桥: 默认绑定 `127.0.0.1:8081`（`crates/star-api-rest/src/main.rs:86-90`），`axum::serve` 使用该监听（`main.rs:170`）；路由只读、根目录白名单、`canonicalize` 后校验前缀（`workspace_files.rs:82-107`）、单文件 4 MiB（`:34`, `:241-245`）。根目录默认值为 `D:/IPA-Atomic-Skills;D:/Star`（`:46-47`）。
- 浏览器存储: 条目的完整 `.nema` 源以明文保存在 localStorage（`nemaStore.ts:470`）。
- 遗留 adaptive probe: 可调用 `python` 与外部二进制（`interpreter.rs:377`, `:449`, `:494-501`, `:692`），默认关闭（`:47-51`）；该代码与派发路径不共享，但与 `renderView` 一样编译进 wasm（`crates/nema-codec-wasm/src/lib.rs:51-61`）。

### 4.6 依赖关系

- `nema-codec`（Rust，`crates/nema-codec`）→ `nema-codec-wasm`（wasm-bindgen，`crates/nema-codec-wasm`）→ 已提交的 wasm 工件（`frontend/src/lib/nema/wasm/`）→ `frontend/src/lib/nema/nema.ts` → `nemaStore.ts`、`nemaWatcher.ts`、`nemaCollaboration.ts` → `/nema` 页面（`frontend/src/app/(app)/nema/page.tsx`）。
- 看板 `/kanban` 的"按文件开卡"读取 `useNemaStore`（`frontend/src/app/(app)/kanban/page.tsx:193-195`, `:454-480`）。
- 工作项：`useMainStore` 的 `addWorkItem`（`frontend/src/lib/store.ts:257`）与 identities。
- 本地文件桥：`frontend/src/lib/localFiles.ts` 与 `crates/star-api-rest/src/workspace_files.rs`，合并进服务器路由于 `crates/star-api-rest/src/main.rs:159-161`。
- 导航: `frontend/src/lib/nav/registry.ts:573-582`（`nema` 入口，`href: "/nema"`）；布局全高前缀 `frontend/src/app/(app)/layout.tsx:28-38`（含 `/nema`，`:30`）。
- CI: `.github/workflows/ci.yml:154-178`（`nema-ci` 作业）；变更检测 `scripts/ci/detect_changes.py:49`, `:96-99`。
- 邻接 crate: `crates/ide-kernel` 含 NEMA 类型配置与大纲（`crates/ide-kernel/src/types.rs:990-1046`），`star-api-rest` 依赖它（`crates/star-api-rest/Cargo.toml:122-124`）。NEMA 大纲在产品中的使用未核实（❓）。
- 上游来源: IDE1.0 的 `nema-codec`（`docs/architecture/2026-11-14-ops-console/REUSE-MAP-COLLAB-SANDBOX-001.md:27`）。

### 4.7 页面设计

本功能的页面路由只有 `/nema`。

#### 4.7.1 /nema

- 文件: `frontend/src/app/(app)/nema/page.tsx`（`"use client"`，`:50`）。
- 布局: 顶栏与主框架由 `AppShell` 提供（`frontend/src/components/AppShell.tsx:49` AppHeader；`:61` main；`:77` RightChatRail）；`(app)/layout.tsx:43-50` 挂载 `AppShell`，`/nema` 位于全高前缀列表（`:30`）。页面自身的左栏为 `<aside data-testid="nema-workset">`（`page.tsx:288-451`），主区为 `<main>`（`:454-700`）。
- 组件树:
  - `NemaPage`（`page.tsx:118`）
    - 工作集 aside（`:288`）: 隶属条（`:290-293`）、范围切换（`:297-311`）、任务卡列表（`:315-345`）、代码与文档文件列表（`:348-399`）、关联表单（`:401-436`，内含 `LocalFolderBrowser`，`:428`）、监听状态（`:438-445`）。
    - 主区 main（`:454-700`）: 五步流水线（`:456-470`）、当前文件规约与生成代码（`:473-512`）、租约说明（`:514-517`）、协作组（`:520-558`）、共同编辑区（`:561-686`，含 `StatusNotice`，`:565`）、动作按钮（`:689-699`）。
  - `LocalFolderBrowser`（`frontend/src/components/nema/LocalFolderBrowser.tsx:30`）。
  - `StatusNotice`（`page.tsx:86`，`frontend/src/components/status/StatusNotice.tsx`）。

状态矩阵:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | profile 就绪，存在条目 | 任务列表、编辑者与痕迹（`:593-683`） | ✅ 条目区块由 store 驱动；规约面板为固定示例（见差距） |
| 加载 | wasm 或 profile 未就绪 | 文案 "○ 正在加载 Rust NEMA interpreter profile"（`:441`）；规约标签 "loading"（`:480`）；痕迹 "解析中…"（`:670-671`） | ✅ 存在；但解析失败时痕迹也停在"解析中…" |
| 空 | 无任务 | "暂无已开卡的 .nema 文件"（`:318`）；"暂无文档/表格"（`:385`）；"暂无共同编辑文件"（`:569-571`） | ✅ |
| 错误 | wasm 加载失败、预览或解析失败、登记失败、扫描错误、编辑者变更被拒绝 | profile 区域与监听行显示 `profileError`（`:426`, `:441`）；扫描错误（`:443-445`）；协作错误（`:659-663`）；本地桥错误（`LocalFolderBrowser.tsx:82-86`） | ✅ |
| 未授权 | 无成员资格 | 无分支 | ⬜ 未接入（见 FR-27-43） |
| 未接入 | 实时协作未接入；非本地模式；presence 源缺失 | 共同编辑区 "实时协作未接入" 标签（`:564-566`）；编辑者状态 "未接入 (实时协作未接入)"（`nemaCollaboration.ts:86`）；协作组标注 "示意"（`page.tsx:522`, `:540`） | ✅ 部分；非本地模式下文件关联直接不渲染（`LocalFolderBrowser.tsx:56-58`），监听行显示 "正在加载"（`page.tsx:441`），与真实状态不符 |
| 禁用 | 无 profile；编辑者为空 | 登记按钮 disabled（`:432`）；添加编辑者按钮 disabled（`:653`） | ✅；动作按钮无禁用态也无处理函数（`:690-698`） |

交互:

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 切换 "按任务卡 / 其他" | 无 | 切换列表（`:298-310`） | 本地状态 | ✅ |
| 点击 "关联共享文件" | 无 | 展开或收起表单（`:401-403`） | 本地状态 | ✅ |
| 选择 profile | 已安装 profile | 重新生成规约预览（`:155-179`） | `serializeNemaWithProfileWasm` | ✅ 预览为固定示例 |
| 浏览本地文件并选择 | 本地模式 | 展示预览并填入路径（`LocalFolderBrowser.tsx:60-68`, `:127-143`） | `/api/v1/workspace-files` 与 `/read` | ✅ |
| 注册并生成 .nema | profile 已选；路径与编辑者非空 | 登记条目；无论是否生效都关闭表单并清空（`page.tsx:217-226`） | `registerSharedFile` → localStorage | 🟡 编辑者 < 2 时静默无效（`nemaStore.ts:256-259`） |
| 开卡 | 条目未绑定工作项 | 创建 WorkItem 并跳转 `/work-item/{id}`（`page.tsx:363-375`） | `openNemaAsStarTask`；路由 `frontend/src/app/(app)/work-item/[id]/page.tsx` 存在 | ✅ |
| 打开已开卡任务 | 条目已绑定 | 跳转 `/work-item/{id}`（`:333-337`） | 路由 | ✅ |
| 选择协作文件 | 有条目 | 切换共同编辑区（`:576-591`） | 本地状态 | ✅ |
| 添加编辑者 | 名称非空 | 写入编辑者并追加痕迹；被拒绝时显示原因（`:255-269`） | `updateNemaEditors` | ✅ |
| 移除编辑者 | 有选中条目 | 同上（`:271-283`） | `updateNemaEditors` | ✅ |
| 推进到 ③ 语义合并 | 无 | 无 | 无 | ⬜（`:689-692`） |
| 邀请 Agent 加入 | 无 | 无 | 无 | ⬜（`:693-695`） |
| 在 CLI 中打开 | 无 | 无 | 无 | ⬜（`:696-698`） |

数据:

- profile 列表与默认 revision: wasm `listNemaInterpreterProfiles`（`page.tsx:140`）。
- 条目列表、编辑者、痕迹、开卡状态: `useNemaStore`（`page.tsx:182-185`）。
- 编辑痕迹: 从条目 source 经 pinned profile 解析（`page.tsx:236-253`；`nema.ts:871-882`）。
- 监听状态: `useNemaWatcher([""], undefined, selectedProfile)`（`page.tsx:186`）。
- 当前编辑者名: `resolveNemaActor(identities)`（`page.tsx:188-189`）。
- 规约面板: 固定示例文档 `src/graph/bfs.rs`（`page.tsx:162-173`），经 `previewSource` 渲染（`:190-194`, `:476-491`）。
- 生成代码面板: 字面量 `CODE_LINES`（`page.tsx:103-116`, `:503-511`）。
- 代码与文档文件列表: 来自 `nemaTasks`（`:208-215`）；`CODE_FILES` 与 `DOC_FILES` 常量（`:91-101`）无引用。

与文档设计的差距:

- 规约面板应显示选中条目的 source，而非示例（FR-27-02、FR-27-24）。
- 五步流水线为静态展示（FR-27-33）。
- 生成代码、漂移、SourceMap 为字面量（FR-27-34）。
- 工作集隶属条与导入方式为写死或缺失（FR-27-37）。
- 租约说明为文字（FR-27-35）；协作组为示意数据（FR-27-36）。
- 三个动作按钮无处理（FR-27-38）。
- 非本地模式的文案误导（FR-27-42）。
- 未授权状态缺失（FR-27-43）。

## 5. 当前实现

| 模块 | 路径 | 状态 | 证据 |
|---|---|---|---|
| strict v1/v2 语法与格式化 | `crates/nema-codec/src/strict.rs` | ✅ | `strict.rs:269-658` |
| 解释器 profile 注册与派发 | `crates/nema-codec/src/interpreter_plugin.rs` | ✅ 内置 v1、v2；第三方未接通 | `interpreter_plugin.rs:139-432` |
| 遗留 codec（lossy 树、渲染、传输） | `crates/nema-codec/src/lib.rs` | 🟡 仅 wasm `parseNema` 与 `renderView` 使用；传输与渲染无产品调用 | `lib.rs:56-78`, `:1151`, `:1742`, `:2346`, `:2605` |
| 遗留 adaptive probe | `crates/nema-codec/src/interpreter.rs` | 🟡 不参与派发；默认关闭；编译进 wasm | `interpreter.rs:47-51`, `:727-756` |
| 租约仲裁器 | `crates/nema-codec/src/lib.rs:3417-3530` | 🟡 存在，无调用方 | 全仓 grep 无引用 |
| wasm 桥 | `crates/nema-codec-wasm/src/lib.rs` | ✅ profile 接口；🟡 遗留 `renderView` 导出 | `:33-146` |
| 已提交的 wasm 工件与 lock | `frontend/src/lib/nema/wasm/` | ✅ lock 摘要与工件字节一致 | `nema_codec_wasm.lock.json:4`；`nema_codec_wasm_bg.wasm` 的 sha256 为 `6665366f…1799618` |
| TypeScript 封装 | `frontend/src/lib/nema/nema.ts` | ✅ profile API；🟡 遗留 `parseNema` 与 `serializeNema` | `nema.ts:892-970`；`serializeNema` 仅测试使用 |
| 条目 store | `frontend/src/lib/nema/nemaStore.ts` | ✅ 含 S2、S3 缺口 | `nemaStore.ts:250-472` |
| 监听 | `frontend/src/lib/nema/nemaWatcher.ts` | ✅ 轮询 | `nemaWatcher.ts:71-171` |
| 协作辅助 | `frontend/src/lib/nema/nemaCollaboration.ts` | 🟡 诚实降级 ✅；实时源 ⬜ | `:61`, `:70-87` |
| 页面 | `frontend/src/app/(app)/nema/page.tsx` | 🟡 条目驱动 ✅；多个区块静态 | `page.tsx:118-703` |
| 本地文件浏览 | `frontend/src/components/nema/LocalFolderBrowser.tsx` | ✅ 仅本地模式 | `:30-146` |
| 本地文件桥（服务端） | `crates/star-api-rest/src/workspace_files.rs` | ✅ | `:125-135` |
| 导航与布局 | `frontend/src/lib/nav/registry.ts`，`frontend/src/app/(app)/layout.tsx` | ✅ | `registry.ts:573-582`；`layout.tsx:28-50` |
| 看板集成 | `frontend/src/app/(app)/kanban/page.tsx` | ✅ 按文件开卡 | `:193-195`, `:454-480` |
| CI 门禁 | `.github/workflows/ci.yml`，`scripts/ci/nema_codec_gate.py` | ✅ | `ci.yml:154-178`；`gate.py:339-366` |
| 语法一致性测试 | `crates/nema-codec/tests/` | ✅ | `profile_conformance.rs`；`matrix_64_combinations_tests.rs` |

## 6. 差距与后续

| 差距 | 影响 | 闭合它的下一步 |
|---|---|---|
| 条目只存于浏览器 localStorage（FR-27-44） | 多人与多设备不可见；数据不可审计 | 在 Project owner 下建立 NEMA 条目的服务端存储与 API，前端改为投影 |
| 无授权与 owner 边界（FR-27-43） | 任何访问者可操作条目 | 接入 Project 成员资格与权限投影，页面增加未授权状态 |
| 协作写入不基于 owner revision 与 CAS（FR-27-45） | 并发编辑的冲突以客户端快照为准，违反 AGENTS.md:42 | 为条目增加 owner revision，编辑与登记走 CAS，冲突保留双方草稿 |
| 重复登记重写 source 与编辑痕迹（FR-27-20） | 既有编辑痕迹域 3 被覆盖，`created_at` 被重置 | 已存在条目的登记只允许更新标题与编辑者，并经编辑路径写入 |
| 登记路径可把无 profile 条目静默转为 pinned（FR-27-26；`nemaStore.ts:255-280`） | 违反"旧条目不静默升级"的契约；状态不一致（legacyFormat 仍为 true） | 登记路径对 S3 条目拒绝或走显式迁移，并补测试 |
| 导入 strict 失败回退 legacy 且保留 pin（FR-27-27；`nemaStore.ts:348-352`） | 与 SRS §1 冲突；解释器归属与实际解析不一致 | 决定 legacy 导入是拒绝还是显式迁移；修订 SRS 或代码 |
| 单人登记静默无效（`page.tsx:217-226` 与 `nemaStore.ts:256-259`） | 用户看不到失败原因 | 页面先校验编辑者数，失败时显示提示 |
| 页面示例与写死数据冒充当前条目（`page.tsx:162-175`, `:190-194`, `:103-116`, `:292`, `:343`, `:350`, `:383`, `:473`, `:478`, `:499`, `:522-553`） | 规约与生成代码看起来与当前条目一致，实为示例 | 规约面板绑定选中条目 source；生成代码与协作组改为未接入的空状态 |
| 三个动作按钮无处理（`page.tsx:689-698`） | 可点击但无效果 | 绑定到真实动作，或标注未接入并禁用 |
| 痕迹解析失败时显示"解析中…"（`page.tsx:670-671` 与 `:247-248`） | 失败与加载不可区分 | 区分 loading、error 与空三种状态 |
| 非本地模式文案误导（`page.tsx:438-442`；`LocalFolderBrowser.tsx:56-58`） | 显示"正在加载"但实际不会加载 | 显示"未接入（本地桥不可用）" |
| 实时协作与 presence 未接入（FR-27-31） | 正在编辑、离线状态不可达 | 接入 Outbox 推送与 presence 源（AGENTS.md:42） |
| REV 递增未实现（FR-27-32） | SRS §1 的修订语义不可验证 | 设计 REV 递增规则并在编辑路径实现 |
| 5 步流水线、代码生成、SourceMap、租约、协作组缺失（FR-27-33 至 FR-27-36） | 页面的主要区块不可用 | 按 SRS 拆分为独立切片，依赖 owner 与 CAS 基础 |
| 第三方解释器隔离运行未接通（FR-27-15） | 无法在不发版的情况下安装新语法 | 复用 `sandboxd` 与 `PluginLifecycleManager`，定义 NEMA 解释器请求与响应协议并做摘要校验（`NEMA_INTERPRETER_PLUGIN_CONTRACT.md:51-58`） |
| 遗留 `renderView` 与 adaptive probe 仍编译进 wasm 并导出（`crates/nema-codec-wasm/src/lib.rs:51-61`；`interpreter.rs:727-756`） | 浏览器工件含可调用外部进程的代码路径（默认关闭） | 从 wasm 导出中移除，或移出 wasm 构建 |
| 合同文档的解释器工件摘要与代码不一致（`NEMA_INTERPRETER_PLUGIN_CONTRACT.md:74-75` 为 `4ae855e1…7311707`；代码、lock 与门禁为 `26d01317…fa7e5a3`） | 文档误导发布核对 | 修正合同文档；代码与 lock 为准 |
| 门禁文件头声称逐字节重建（`scripts/ci/nema_codec_gate.py:53-54`），实际不做（`:147-152`） | 文档与实现不一致 | 修正文件头，或新增可选的重建检查 |
| 本地桥默认根目录含开发机路径（`workspace_files.rs:46-47`）；本地模式判定含局域网地址（`localFiles.ts:36-45`） | 非开发环境的默认行为不明确 | 生产环境配置化，默认根为空 |
| IDE 大纲只识别 tab 前缀的旧语法（`crates/ide-kernel/src/types.rs:1009-1027`），strict 域头以空格开头（`strict.rs:121-122`） | strict v2 文件的大纲不可用；产品中是否调用未核实（❓） | 为 strict 语法增加大纲规则，或标注不支持 |
| 遗留 `NemaLeaseArbitrator`、`.nemat` 传输无产品调用（`lib.rs:2346`, `:3417-3530`） | 死代码增加维护面 | 决定保留或删除，并在文档中标注 |
| 许可证依据只记录于设计文档（`docs/architecture/2026-11-14-ops-console/REUSE-MAP-COLLAB-SANDBOX-001.md:61-69`） | 仓内无独立授权文件（❓） | 保存权利人书面授权，并在依赖清单中登记来源（AGENTS.md:34） |
| 在线语法页与本地快照的一致性未核实（`docs/requirements/SRS-NEMA-001.md:3`；合同 `:84-87`） | 无法证明文档与线上一致（❓） | 获取线上页面并固定其摘要 |
| 导入与同步无互斥（`nemaStore.ts:348`, `:370`，对比 `:412` 的 `withNemaOperationLock`） | 重叠扫描可能重复导入同一路径（低影响） | 为 import 与 sync 加入与 register 相同的 per-path 锁 |
| 死常量 `CODE_FILES`、`DOC_FILES`（`page.tsx:91-101`） | 无 | 删除 |

## 7. 验收与测试

已有测试与位置:

- Rust 语法一致性: `crates/nema-codec/tests/profile_conformance.rs` 包含 `website_matrix`（`:49`）、`website_matrix_current_snapshot`（`:78`）、`prior_snapshot_semantic_values_match_reference`（`:142`）、`current_snapshot_semantic_values_match_reference`（`:188`）、`four_distinct_values_round_trip`（`:107`）、`canonical_output_rejects_invalid_input_and_is_idempotent`（`:126`）、`oversized_columns_are_rejected_before_expansion`（`:135`）、`local_reference_oracle_has_not_drifted`（`:235`）。两份 fixture（`matrix.json` 与 `matrix-current.json`）各含 126 个用例。
- Rust 矩阵测试: `crates/nema-codec/tests/matrix_64_combinations_tests.rs` 的 `test_table_64_state_combinations_exhaustion`（`:9`）、`test_syntax_matrix_boundary_and_error_injection`（`:72`）、`test_candidates_and_adaptive_probe_flow`（`:103`）、`test_adversarial_space_headers_and_continuation_invariants`（`:118`）。
- profile 单元测试: `crates/nema-codec/src/interpreter_plugin.rs:496-758`（bundled、精确 profile、未知 profile、重复与版本、四态、v1/v2 路由、v2 缺失值、无损格式化）。
- wasm 桥: `crates/nema-codec-wasm/src/lib.rs:154` `profile_bridge_preserves_u64_ids_as_decimal_strings`。
- 遗留 codec 与 adaptive 测试: `crates/nema-codec/src/lib.rs:3540-3852`；`crates/nema-codec/src/interpreter.rs:763`, `:770`, `:778`。
- 前端: `frontend/src/lib/nema/nema.test.ts`（`:41`, `:75`, `:93`, `:109`, `:117`, `:139`, `:151`）；`nemaCollaboration.test.ts`（`:65`, `:125`, `:147`, `:163`, `:184`, `:215`, `:224`, `:230`）；`nemaWatcher.test.ts`（`:68`, `:76`, `:85`, `:95`, `:111`, `:118`）；`frontend/src/app/(app)/nema/__tests__/nemaPage.collaboration.test.tsx`（`:42`, `:50`）。
- 测试环境: `frontend/vitest.setup.ts:117-150` 注册 wasm 处理器。
- CI: `nema-ci` 作业运行 `cargo test -p nema-codec --tests -j 4`（`.github/workflows/ci.yml:175`）与 `python3 scripts/ci/nema_codec_gate.py --all`（`:178`）。

已验证（基线字节核对）:

- 基线中 `crates/nema-codec/src/strict.rs` 的 LF 规范化 sha256 为 `26d01317…fa7e5a3`，与 `interpreter_plugin.rs:131-132`、`nema_codec_wasm.lock.json:4`、`:8`、`:12` 一致。
- 基线中 `frontend/src/lib/nema/wasm/nema_codec_wasm_bg.wasm` 的 sha256 为 `6665366f…1799618`，与 lock 的 `artifact_sha256`（`nema_codec_wasm.lock.json:4`）一致。
- 两份 fixture 各含 126 个用例（与 `ci.yml:139-146` 注释一致）。

未验证:

- 运行结果: 未执行测试或 CI；测试通过情况以 CI 实际结果为准（❓）。
- 线上语法页与本地快照的一致性（❓）。
- wasm 从源码的逐字节重建（门禁未实现，见差距）。
- 第三方解释器与隔离运行（未实现，FR-27-15）。
- 页面的实时协作、租约、流水线与代码生成（未实现）。
- 授权与服务端持久化（未实现）。
- 遗留 adaptive probe 在浏览器运行时的行为（未执行）。

## 8. 来源与裁决

裁决原则: 代码与 lock 文件在当前状态上优先；SRS 与合同文档用于目标设计与规则；冲突处记录差异并以代码为准。

| 源文档 | 吸收内容 | 与代码或其他源的差异 | 裁决 |
|---|---|---|---|
| `docs/requirements/SRS-NEMA-001.md`（种子） | FR-NM-001 至 FR-NM-007 编号与目标；§1 设计要点（流水线、REV、SourceMap、租约、profile 固定、legacy 不回退）；§3 文件映射 | FR-NM-002 标 ✅ 但仅为静态展示；"REV 递增"无实现；§1 "新建和新导入不允许回退到 legacy parser" 与导入回退不符；§1 工作集的导入方式未实现；v1.2 条目的 commit 列不是可定位的哈希 | 目标设计与 FR 编号来源；当前状态以代码为准 |
| `crates/nema-codec/NEMA_INTERPRETER_PLUGIN_CONTRACT.md`（合同） | profile 兼容规则、fail closed、第三方执行边界、grammar 快照更新流程 | 第 74-75 行的解释器工件摘要 `4ae855e1…` 在全仓仅此一处，与代码、lock、门禁的 `26d01317…` 不一致；第 84-87 行对线上页面的核对未完成 | 规则采用合同文档；摘要以代码与 lock 为准 |
| `docs/briefs/NEMA-SPEC-AUDIT.md`（种子） | 无 | 仅含元数据与一句任务描述，无发现正文 | 搁置，不作证据 |
| `docs/briefs/NEMA-STRICT-PREVIEW.md`（种子） | 无 | 仅含元数据与一句任务描述，无发现正文 | 搁置，不作证据 |
| `docs/briefs/NEMA-OUTPUT-AUDIT.md` | 无 | 同上，任务卡式桩 | 搁置，不作证据 |
| `docs/architecture/2026-11-14-ops-console/REUSE-MAP-COLLAB-SANDBOX-001.md` | IDE1.0 来源、`nema-codec` 复用方式、§4 权利人授权按 MIT 复用 | §1 与 §4 记录 IDE1.0 为 AGPL-3.0，§4 记录权利人授权为 MIT；`docs/01_基本设计/BD-002…` 在基线中不存在（❓）；仓内无独立授权文件 | 授权依据以 §4 的权利人决定为准；BD-002 搁置 |
| `AGENTS.md`（基线，第 34、42 行） | 商业开源依赖约束；实时协作须以 owner revision 与 Outbox 推送 | 与 FR-27-43、FR-27-44、FR-27-45 的当前状态有差距 | 作为约束来源 |
| `docs/prototypes/INDEX.md:17` 与 `docs/prototypes/2b · 协同…/Docs.dc.html` | 2b 原型与 `/nema` 的对应 | 原型未逐行核对（仅作设计意图参照） | 搁置，不作证据 |
| `docs/architecture/2026-11-15-lane-workspace/REVIEW-2026-11-14-IMPLEMENTATION.md:29-30`, `:40` | 记录 nema_pipeline 未移植 | 与 FR-27-33 一致 | 与代码一致，采用 |
| `docs/architecture/2026-11-15-lane-workspace/WBS-LANE-WORKSPACE-001.md:19` | 协同作为 Branch 中央应用的 tab | 属 Lane 工作区的导航设计，非 F27 范围 | 搁置 |
| `docs/WBS.md:143-144` | 8.4.3 与 8.4.4 标记为已完成 | 与 FR-27-21、FR-27-22 的实现一致；未覆盖 FR-27-33 至 FR-27-36 | 进度记录，不作证据 |
| `docs/reports/PHASE-DELIVERY-SYNC-20261118.md:84-87`, `:107` | 记录两个相关提交 | 提交哈希未逐一验证（❓） | 搁置 |
| `docs/reviews/TASK-MODULE-DEDUP-20261117.md:12` | `/kanban` 按文件开卡的归属 | 与代码一致 | 采用 |
| `docs/features/F04-task-board.md:22`, `:51` | 本页不含 nema 侧车内部实现；按文件开卡为 🟡 | 边界一致 | 边界依据 |
| `docs/features/F12-file-session.md:227-228`, `:259` | `.nema` 为文件即任务，不创建 Agent 会话 | 边界一致 | 边界依据 |
| `docs/frontend/design/ui-3pane-arch.md`，`docs/implementation-plans/WORKTREE-GROUP-NEXT-WBS-2026-10-18.md`，`docs/refactor/ui-audit-20261113.md`，`docs/architecture/2026-11-14-github-integration/INTEGRATION-MAP-GITHUB-REPOS-001.md` | 仅 grep 命中 nema 字样 | 未逐段读取，与 F27 的现行实现无关 | 搁置 |
| `crates/nema-codec/src/interpreter_plugin.rs`，`strict.rs`，`lib.rs`，`interpreter.rs`，`Cargo.toml` | 语法、profile、遗留 codec、adaptive probe、crate 元数据与 IDE1.0 来源头 | `Cargo.toml:15` 为 `MIT OR Apache-2.0`，与 REUSE-MAP §4 的授权记录一致 | 代码为当前状态 |
| `crates/nema-codec-wasm/src/lib.rs` | wasm 导出接口 | `renderView` 导出无产品调用方 | 代码为当前状态 |
| `frontend/src/lib/nema/nema.ts`，`nemaStore.ts`，`nemaWatcher.ts`，`nemaCollaboration.ts`，`frontend/src/components/nema/LocalFolderBrowser.tsx`，`frontend/src/app/(app)/nema/page.tsx` | 前端封装、store、监听、协作、页面 | 页面多处写死数据（见 4.7 与 §6） | 代码为当前状态 |
| `frontend/src/lib/nema/wasm/nema_codec_wasm.lock.json`，`nema_codec_wasm_bg.wasm` | 工件摘要与 profile 列表 | 与代码一致 | 代码为当前状态 |
| `scripts/ci/nema_codec_gate.py`，`.github/workflows/ci.yml`，`scripts/ci/detect_changes.py` | 门禁行为与触发 | 文件头所述逐字节重建未实现 | 以 `main()`（`:339-366`）为准 |
| `crates/nema-codec/tests/profile_conformance.rs`，`matrix_64_combinations_tests.rs`，两份 fixture | 测试名与用例数 | 测试通过情况未执行核对 | 结构证据 |
| `crates/star-api-rest/src/workspace_files.rs`，`main.rs`，`frontend/src/lib/localFiles.ts` | 本地文件桥 | 文件头称绑定 127.0.0.1，与 `main.rs:86-90` 默认值一致 | 代码为当前状态 |
| `crates/ide-kernel/src/types.rs:990-1046`，`crates/star-api-rest/src/routes/ide.rs:28`，`crates/star-api-rest/Cargo.toml:122-124` | NEMA 类型配置与大纲，IDE 路由依赖 | 大纲只识别旧语法；产品中是否使用未核实（❓） | 邻接模块，列入 §4.6 与 §6 |
| `frontend/src/app/(app)/kanban/page.tsx`，`frontend/src/lib/nav/registry.ts`，`frontend/src/lib/nav/navStore.ts`，`frontend/src/app/(app)/layout.tsx`，`frontend/src/components/AppShell.tsx`，`frontend/src/lib/store.ts:257` | 集成入口、导航、布局区域、addWorkItem | 与代码一致 | 代码为当前状态 |
| `frontend/vitest.setup.ts` | 测试 wasm 注册 | 与 `nema.ts:892-909` 的加载方式一致 | 测试环境证据 |
