# G03 画布与图谱

> 状态摘要: 统一画布 `/canvas/[id]` 已挂载白板、Git 提交图、FlowBuilder 与 Agent 画布等子页签；FlowBuilder 尚未接入 Canvas 文档同一无限 viewport。`/workflow` 是 WorkItem 状态流转页面，不是低代码 Automation Flow 编辑器。IPA 层、游戏化层、分支导航与流程执行能力仍未实现。Worktree 关系图、架构图查看器与代码结构图谱仅有视图、库级或 mock 构件, 后端接口、持久化与用户入口多数缺失。

> 代码基线: 68ac4b8f; 核对方法: git reads at the baseline (paths and grep); 核对日期 2026-12-01.

> **2026-12-07 架构边界补充（定向源核对，不代表完整重审）**：用户明确要求低代码 Automation Flow 的图形设计/编排由 Canvas 无限画布实现，不作为独立模块。当前源 `frontend/src/app/canvas/[id]/page.tsx` 在 Canvas 内挂载 Flow tab，但 `WorkflowBuilder.tsx` 自有 `viewport` 状态与 SVG 平移/缩放视图，尚未证明与 Canvas 文档共享 viewport；所以仅有 Canvas 子页签不满足最终集成验收。`frontend/src/app/workflow/page.tsx` 内容是 WorkItem 状态流转配置，当前标题“低代码流程”与其语义不符，须修正文案。CodeGraph/coverage 查询在本次任务中返回 `Transport closed`，上述状态来自精确源码读取。

## 1. 目标与边界

### 1.1 目标

统一画布是 Branch 工作区内的协作画布入口, 承载页为 `/canvas/[id]`, 下设“画布”“Agent 画布”“关系图”“流程”“Git 画布”五个子页签 (`frontend/src/app/canvas/[id]/page.tsx:84`, `:158`)。画布数据分两种来源: group 模式读取 Group Canvas 授权真源, local 模式以本地 store 降级 (`frontend/src/app/canvas/[id]/page.tsx:728`, `:651`)。原型以“白板、关系图、IPA、代码、游戏化”五层描述同一画布; 当前设计采用代码中的五个子页签, 原型层与之的差异列于 §6。

画布需要呈现 Project→Lane→Worktree 的关系与风险 (Worktree 关系图, 五视图); 看板卡片需要打开架构图查看器, 展示任务在架构图中的位置; 代码结构图谱需要把任务卡绑定的 worktree 解析为符号图; 游戏化画布把任务卡转为弹幕关卡。上述各项的状态见 §3。

架构图查看器与代码结构图谱是两个概念。架构图描述 work_item 在架构图谱中的邻域 (节点与边的 25 类 / 24 类投影, `frontend/src/types/graph.ts:22`, `:63`); 代码结构图谱描述 worktree 源码的模块、类型与函数拓扑 (tree-sitter 解析, `crates/star-treesitter/src/lib.rs:38`)。两者不共用数据源。

### 1.2 范围内 / 范围外

| 类别 | 范围内 | 范围外 |
|---|---|---|
| 画布/Flow 页面 | `/canvas`、`/canvas/[id]`、`/canvas/worktree-graph`、`/relation`；Automation Flow 编辑入口在 `/canvas/[id]` 内 | `/workflow` 是 WorkItem 状态流转页面，不是低代码 Flow 编辑器；白板 17 列看板模板 (看板组); `/agent-relationships` (Agent 图组) |
| Worktree 图模型与风险 | 11 类 Node、13 类 Edge、风险引擎 V1–V3、冲突预测、N-hop、搜索 DSL | Git 底层执行细节、Agent 执行引擎、CRDT 算法、L5 符号 AST |
| 流程编辑 | Automation Flow 节点、端口与连线、控制节点、本地模拟；最终须使用 Canvas 文档同一无限 viewport | WorkItem 状态流转守卫与 review kind (状态流转域); 工作流模板的 Transition 模型 |
| 架构图查看器 | ArchGraphModal、`/api/graph/*` mock、图类型投影 | LLM 推断实现细节 (仅作需求引用) |
| 代码结构图谱 | tree-sitter 解析、图 JSON、diff 叠加、图视图 | IDE 跳转服务端实现 (仅列为需求) |
| 游戏化 | 弹幕 Roguelike 前端逻辑 (当前不可达) | 游戏服务端 (已退役) |

## 2. 用户与场景

| 角色 | 主要场景 | 当前可达性 |
|---|---|---|
| 项目经理 (PM) | 查看 Worktree 全景与状态计数; 从范围条选择 Project、Lane、Worktree | 画布入口与范围条可达 (`frontend/src/app/canvas/[id]/page.tsx:728-731`) |
| 开发者 | 在 Git 画布按分支与提交查看; 在流程页编辑并本地模拟; 从看板卡片打开架构图 | Git 画布与流程页可达; 架构图入口断开 (FR-03-131) |
| SRE | 查看高亮的冲突与陈旧 Worktree; 按健康度排查 | 风险视图为任务列表, 健康度为固定值 (`bff/src/worktree_canvas/controller.rs:306`) |
| 5 域 Lead (真人未到位) | 只看负责域的 Worktree | 未接入域过滤 (`frontend/src/app/canvas/worktree-graph/page.tsx:39-43` 未按域过滤) |
| 画布协作者 | 实时编辑白板; 遇到他人更新时选择版本 | 冲突对话框与断线横幅存在 (`frontend/src/app/canvas/[id]/page.tsx:54`, `:95`); 服务端实时通道仅注册 `/ws` (`crates/canvas-realtime/src/lib.rs:98`) |

## 3. 需求

优先级列: 需求标注的 P0/P1/P2 原样保留; 未标注优先级的需求以“—”表示。

### 3.A 统一画布 (画布、白板、Git 提交图、流程页签与原型)

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-03-01 | 画布入口 `/canvas` 解析到首个画布并跳转 `/canvas/[id]`; 加载、跳转与未接入三态 | P0 | ✅ | `frontend/src/app/canvas/page.tsx:57`, `:77`, `:84`, `:97`, `:114` |
| FR-03-02 | 五个子页签: 画布、Agent 画布、关系图、流程、Git 画布 (原型五层的代码对应, 见 §6) | P0 | ✅ | `frontend/src/app/canvas/[id]/page.tsx:84`, `:799` |
| FR-03-03 | 子页签深链 `?tab=` 切换到对应子页签 | P2 | ✅ | `frontend/src/app/canvas/[id]/page.tsx:163-171` |
| FR-03-04 | 画布范围条: Project→Lane→Worktree 三级范围选择器与 BI、Plugins、Workflow 权限复验入口 | P0 | ✅ | `frontend/src/app/canvas/[id]/page.tsx:728-731`, `:781`; `frontend/src/components/canvas/CanvasScopeSelector.tsx` |
| FR-03-05 | 数据源分层: group 模式读取授权真源; local 模式降级并显示本地徽标 | P0 | ✅ | `frontend/src/app/canvas/[id]/page.tsx:651`, `:728`, `:474` |
| FR-03-06 | 画布未接入: 找不到画布 id 时显示“画布未接入”与“新建画布”按钮, 不回退种子画布 | P1 | ✅ | `frontend/src/app/canvas/[id]/page.tsx:48`, `:662` |
| FR-03-07 | 白板工具: 便签、形状、文本、直线、注释、画笔、橡皮擦 | P0 | 🟡 | `frontend/src/components/CanvasView.tsx:1392`, `:1400`, `:1408`, `:1434`, `:1443`, `:1452`, `:1464`; 原型中的选择、抓手、图片工具未检出 (§6 原型差异) |
| FR-03-08 | 白板框架 (frame) 工具 | P1 | 🟡 | `frontend/src/components/CanvasView.tsx:1456` (标题为“选中 frame 后插入 (下一阶段)”, 占位) |
| FR-03-09 | 撤销与重做 (Ctrl+Z、Ctrl+Shift+Z) | P0 | ✅ | `frontend/src/components/CanvasView.tsx:1536`, `:1551` |
| FR-03-10 | 图层面板: 列表、上下移一层、显隐、锁定 | P1 | ✅ | `frontend/src/components/CanvasView.tsx:1518`, `:1709`, `:1739`, `:1742`, `:1745`, `:1748` |
| FR-03-11 | 小地图 | P1 | ✅ | `frontend/src/components/CanvasView.tsx:1762` |
| FR-03-12 | 缩放控件 (缩小、放大、适配) | P1 | ❓ | 缩放状态存在于 `frontend/src/components/CanvasView.tsx`; `frontend/src/components/CanvasView.tsx` 中 `git grep "适配"` 无命中; 缩放控件的代码位置未核实, 确认方式: `git grep -n "zoom" 68ac4b8f -- frontend/src/components/CanvasView.tsx` |
| FR-03-13 | 在线成员、演示、导出、分享操作 | P2 | ⬜ | `frontend/src/components/CanvasView.tsx` 与 `frontend/src/app/canvas/[id]/page.tsx` 中无对应控件 (git grep 68ac4b8f 无命中) |
| FR-03-14 | 实时协作: 断线横幅“连接中断, 重试中”、409 冲突的双方内容对话框、只读提示 | P0 | 🟡 | `frontend/src/app/canvas/[id]/page.tsx:54`, `:73-80`, `:95`; 服务端仅注册 `/ws` 路由 (`crates/canvas-realtime/src/lib.rs:98`), 持久化协作尚未接通 |
| FR-03-15 | 节点库: 分类面板、搜索、拖入画布 (原型代码层) | P1 | 🟡 | 白板仅形状面板 `frontend/src/components/CanvasView.tsx:1414`; 流程编辑器节点库 `frontend/src/components/agent-workflow/WorkflowBuilder.tsx:392`, `:454` |
| FR-03-16 | Git 提交图: “提交”“合并提交”“冲突”“待合并”四类节点与分支 lane 列表 | P0 | ✅ | `frontend/src/app/canvas/components/GitCanvas.tsx:21`, `:30-33`, `:73-79`, `:129-139` |
| FR-03-17 | Git 画布排序 (时间、分支) 与“只看我的 Worktree”筛选 | P1 | ✅ | `frontend/src/app/canvas/components/GitCanvas.tsx:46`, `:66`, `:103-109`, `:115` |
| FR-03-18 | Git 画布数据来自 store 的 worktrees 与 PR 列表 | P1 | 🟡 | `frontend/src/app/canvas/components/GitCanvas.tsx:51-57`, `:73-79`; 无远端仓库数据 |
| FR-03-19 | 关系图页签: 渲染 Agent 关系视图, 并深链到 Worktree 关系图 | P1 | ✅ | `frontend/src/app/canvas/[id]/page.tsx:691`, `:703` |
| FR-03-20 | Agent 画布页签 (AgentViewPage canvas-only 变体) | P1 | ✅ | `frontend/src/app/canvas/[id]/page.tsx:688` |
| FR-03-21 | Canvas 内低代码流程编辑入口与共享无限 viewport | P0 | 🟡 | `/canvas/[id]` 挂载 Flow tab (`:706-709`)，但 `WorkflowBuilder.tsx:154,507-523` 自有 SVG viewport 状态；尚未接入 Canvas 文档同一 viewport；执行能力见 FR-03-27 至 FR-03-80 |
| FR-03-22 | 原型 IPA 层: V 字模型按工程阶段分区排布流程, 颜色表示任务卡状态 | P1 | ⬜ | 画布子页签中无 IPA 层 (`frontend/src/app/canvas/[id]/page.tsx:84`); IPA 技能看板挂载于 `frontend/src/app/(app)/kanban/page.tsx:1059` 与 `frontend/src/app/(app)/projects/ProjectsClient.tsx:763` |
| FR-03-23 | 原型分支导航: 分支选择器与“任务、画布、协同、沙盒、原型”页签 | — | ❓ | 画布页顶部为范围条 (`frontend/src/app/canvas/[id]/page.tsx:728`), 未检出分支导航; `frontend/src/lib/nav/navStore.ts:127` 注释与 `frontend/src/components/__tests__/AppHeader.test.tsx:64` 记载顶栏含“任务、画布、协同、沙盒、原型”, 渲染未核实, 确认方式: `git grep -n "协同" 68ac4b8f -- frontend/src/components/AppHeader.tsx` |
| FR-03-24 | 右侧聊天栏与 Team 入口 (原型“聊”“T”折叠入口) | — | 🟡 | 全局右侧聊天栏 `frontend/src/components/AppShell.tsx:21`, `:55-59`, `:77`; Team 入口未核实 |
| FR-03-25 | 原型提交详情面板: 分支、Worktree、相对 dev、关联任务卡、“合并状态” | — | ❓ | 提交列表表格含“关联任务卡”“合并状态”列 (`frontend/src/app/canvas/components/GitCanvas.tsx:157`, `:166`); 详情面板未检出, 确认方式: `git grep -n "详情" 68ac4b8f -- frontend/src/app/canvas/components/GitCanvas.tsx` |
| FR-03-26 | 原型流程节点设置面板: 参数、输入、输出三页签, 表达式 fx, 凭据与失败策略 | — | ⬜ | `frontend/src/components/agent-workflow/WorkflowBuilder.tsx` 中无“参数”“输入”“输出”页签控件 (端口文字仅见 `:717`, `:746`) |

### 3.B 低代码流程 (W1–W15)

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-03-27 | W1.1 四类流程节点作为画布 element kind | — | 🟡 | 流程节点种类 9 类 `frontend/src/lib/agent-workflow/types.ts:17-26`; 画布元素仅含 `automation_node`, `frontend/src/types/ids.ts:798-809` |
| FR-03-28 | W1.2 节点间有向连线 (端口到端口) | — | ✅ | `frontend/src/components/agent-workflow/WorkflowBuilder.tsx:531`; `frontend/src/lib/agent-workflow/types.ts:57`; 连线校验 `frontend/src/lib/agent-workflow/workflowLib.ts:348` |
| FR-03-29 | W1.3 画布工具栏“自动化流程”创建入口 | — | ⬜ | 画布工具条只含白板工具 (`frontend/src/components/CanvasView.tsx:1377`) |
| FR-03-30 | W1.4 双击流程节点展开详情 | — | ⬜ | `frontend/src/components/agent-workflow/WorkflowBuilder.tsx` 无双击处理 (git grep 68ac4b8f 无命中) |
| FR-03-31 | W2.1 手动触发 (Manual Trigger) 节点 | — | 🟡 | 控制节点库中的 trigger 项 `frontend/src/lib/agent-workflow/workflowLib.ts:75`; 仅本地模拟 `frontend/src/lib/agent-workflow/workflowLib.ts:418` |
| FR-03-32 | W2.2 定时触发, 复用既有 schedule 能力 | — | 🟡 | 调度策略类型存在 `crates/domain-automation/src/schedule.rs:258`; 流程画布中无定时触发节点 |
| FR-03-33 | W2.3 Webhook 触发 | — | ⬜ | 流程节点种类中无 webhook (`frontend/src/lib/agent-workflow/types.ts:17-26`) |
| FR-03-34 | W2.4 画布事件触发 `canvas_event` | — | ⬜ | 自动化触发类型 `crates/domain-automation/src/lib.rs:132` 不含画布事件 |
| FR-03-35 | W3.1 复用既有动作类型 (需求列出 6 种 AutomationActionKind) | — | 🟡 | 动作类型 5 个 `crates/domain-automation/src/lib.rs:190-200`; 未接入流程节点 |
| FR-03-36 | W3.2 HTTP 请求与数据转换节点 | — | 🟡 | 节点种类含 http 与 code (`frontend/src/lib/agent-workflow/types.ts:17-26`); 仅本地模拟 (`workflowLib.ts:418`) |
| FR-03-37 | W3.3 动作节点顺序与并行编排 | — | 🟡 | 顺序模拟 `frontend/src/lib/agent-workflow/workflowLib.ts:418`; 并行未实现 |
| FR-03-38 | W4.1 IF 分支: 字段、操作符、值、多规则 | — | 🟡 | `frontend/src/components/agent-workflow/WorkflowBuilder.tsx:806`, `:837`, `:860`; 求值 `frontend/src/lib/agent-workflow/workflowLib.ts:321` |
| FR-03-39 | W4.2 Switch 多分支, 每条规则一个输出端口 | — | 🟡 | `frontend/src/components/agent-workflow/WorkflowBuilder.tsx:920`, `:983`; `frontend/src/lib/agent-workflow/workflowLib.ts:243` |
| FR-03-40 | W4.3 Merge 汇聚节点, 输入数可配 | — | 🟡 | `frontend/src/components/agent-workflow/WorkflowBuilder.tsx:1107`; `frontend/src/lib/agent-workflow/workflowLib.ts:248` |
| FR-03-41 | W5.1 Loop 节点 (数组批处理) | — | 🟡 | `frontend/src/components/agent-workflow/WorkflowBuilder.tsx:878`, `:890`, `:909` |
| FR-03-42 | W5.2 并发限制 | — | ⬜ | 流程编辑器无并发参数 (git grep 68ac4b8f 无命中) |
| FR-03-43 | W6.1 节点间数据映射 | — | 🟡 | 端口数据类型 `frontend/src/lib/agent-workflow/types.ts:28`; 端口派生 `frontend/src/lib/agent-workflow/workflowLib.ts:258`; 字段映射界面未检出 |
| FR-03-44 | W6.2 流程级全局变量 | — | ⬜ | 流程保存签名仅含节点与连线 (`frontend/src/lib/store.ts:193`) |
| FR-03-45 | W6.3 表达式统一走 CEL | — | ⬜ | 条件求值为固定操作符 (`frontend/src/lib/agent-workflow/workflowLib.ts:321`); CEL 命中仅为样式变量 (`frontend/src/components/AppShell.tsx:35`) |
| FR-03-46 | W7.1 子流程引用节点 | — | ⬜ | 节点种类中无子流程 (`frontend/src/lib/agent-workflow/types.ts:17-26`) |
| FR-03-47 | W7.2 流程模板库: 含四套内置模板与模板选择器 | — | ⬜ | 仅单个示例生成函数 `frontend/src/lib/agent-workflow/workflowLib.ts:229` |
| FR-03-48 | W8.1 节点级重试策略 | — | ⬜ | 节点类型无重试字段 (`frontend/src/lib/agent-workflow/types.ts:44-56`) |
| FR-03-49 | W8.2 错误分支 on_error | — | ⬜ | 节点种类中无错误分支 (`frontend/src/lib/agent-workflow/types.ts:17-26`) |
| FR-03-50 | W8.3 流程失败通知 | — | ⬜ | 未检出流程失败通知路径 |
| FR-03-51 | W9.1 执行历史表 (Transaction, append-only) | — | ⬜ | 未检出执行历史存储 |
| FR-03-52 | W9.2 从失败节点重跑 | — | ⬜ | 无执行引擎, 流程仅模拟 (`frontend/src/lib/agent-workflow/workflowLib.ts:418`) |
| FR-03-53 | W9.3 单节点调试面板 | — | 🟡 | 模拟结果面板 `frontend/src/components/agent-workflow/WorkflowBuilder.tsx:587`, `:613`; 无单节点执行 |
| FR-03-54 | W10.1 Active/Inactive 开关 | — | ⬜ | 流程编辑器无启用开关 (`frontend/src/components/agent-workflow/WorkflowBuilder.tsx` 无 switch 角色控件) |
| FR-03-55 | W10.2 版本历史 (SCD Type 2) | — | ⬜ | 仅有本地保存 (`frontend/src/lib/store.ts:464`) |
| FR-03-56 | W10.3 回滚 | — | ⬜ | 同 FR-03-55, 无版本数据 |
| FR-03-57 | W11.1 流程与标签绑定 | — | ⬜ | 保存签名不含标签 (`frontend/src/lib/store.ts:193`) |
| FR-03-58 | W11.2 派生任务卡生成规则 | — | ⬜ | 未检出派生逻辑 |
| FR-03-59 | W11.3 任务卡持久化身份判定 | — | ⬜ | 未检出 |
| FR-03-60 | W11.4 标签变更传播 (增、删任务卡) | — | ⬜ | 未检出 |
| FR-03-61 | W11.5 标签表达式 (AND、OR、NOT) | — | ⬜ | 未检出 |
| FR-03-62 | W12.1 派生任务卡默认落 Backlog | — | ⬜ | 画布与流程路径中无 Backlog 联动 (git grep 68ac4b8f 无命中) |
| FR-03-63 | W12.2 拖拽进 Sprint (沿用既有机制) | — | ⬜ | 同 FR-03-62 |
| FR-03-64 | W12.3 在制 Sprint 的标签变更规则 | — | ⬜ | 同 FR-03-62 |
| FR-03-65 | W12.4 标签绑定总览面板 | — | ⬜ | 同 FR-03-62 |
| FR-03-66 | W12.5 人工编辑覆盖保护 | — | ⬜ | 同 FR-03-62 |
| FR-03-67 | W13.1 执行状态与 WorkItem.status 的映射 | — | ⬜ | 未检出映射 |
| FR-03-68 | W13.2 “1 task 1 sprint” 规则适用于派生卡 | — | ⬜ | 同 FR-03-62 |
| FR-03-69 | W14.1 默认模板选择器 (3 套内置模板) | — | ⬜ | `frontend/src/components/agent-workflow/` 中无模板选择器 |
| FR-03-70 | W14.2 AAA 游戏资产管线模板 | — | ⬜ | 未检出 |
| FR-03-71 | W14.3 编程 spec 式工作流模板 | — | ⬜ | 未检出 |
| FR-03-72 | W14.4 superpowers 式工作流模板 | — | ⬜ | 未检出 |
| FR-03-73 | W14.5 模板套用后自动预置节点、边与数据流 | — | ⬜ | 未检出 |
| FR-03-74 | W14.6 调整后另存为自定义模板 | — | ⬜ | 仅有本地保存 (`frontend/src/lib/store.ts:464`) |
| FR-03-75 | W14.7 模板库管理 (内置只读, 自定义增删改) | — | ⬜ | 未检出 |
| FR-03-76 | W15.1 Group Shell 共享聊天栏 (需求位于底部) | — | 🟡 | 实现为全局右侧聊天栏 `frontend/src/components/AppShell.tsx:77` |
| FR-03-77 | W15.2 自然语言创建与编辑流程 | — | ⬜ | 未检出 |
| FR-03-78 | W15.3 LangGraph 式动态路由 | — | ⬜ | 未检出 |
| FR-03-79 | W15.4 聊天栏与 L0/TMO 会话集成 | — | ⬜ | 聊天栏挂载见 `frontend/src/components/AppShell.tsx:77`; `frontend/src/components/chat` 中 `git grep "TMO"` 无命中 |
| FR-03-80 | W15.5 聊天栏产物复用既有流程 schema | — | ⬜ | 未检出 |

### 3.C Worktree 关系图与风险

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-03-81 | Worktree 关系图页面入口为 `/canvas/worktree-graph` (需求中的路径为 `/worktree-canvas`) | P0 | 🟡 | `frontend/src/app/canvas/worktree-graph/page.tsx:36`; 404 页链接指向 `/worktree-canvas`, 基线中不存在该路由目录 (`frontend/src/app/canvas/worktree-graph/not-found.tsx:10`) |
| FR-03-82 | 无限画布: 平移、自动布局、节点拖动、框选 | P0 | ⬜ | 页面仅以 CSS scale 缩放普通滚动容器 (`frontend/src/app/canvas/worktree-graph/page.tsx:315-317`) |
| FR-03-83 | 缩放控制: ±0.2、范围 0.1–3、重置 100%; Fit 与自动居中 | P0 | 🟡 | `frontend/src/app/canvas/worktree-graph/page.tsx:308-310`, `:317`; 无 Fit 与自动居中 |
| FR-03-84 | 五视图切换 (树、依赖、风险、Agent、历史), 切换不重算 | P0 | 🟡 | `frontend/src/app/canvas/worktree-graph/page.tsx:32`, `:37`, `:293` |
| FR-03-85 | 树视图: Project→LANE→Worktree 层级, 截取前 6 个 Worktree | P0 | 🟡 | `frontend/src/app/canvas/worktree-graph/page.tsx:110`, `:123`; DERIVED_FROM 未读取 |
| FR-03-86 | 依赖视图: 以 Worktree 为 hub 列出任务, 依赖边粗线突出 | P1 | 🟡 | `frontend/src/app/canvas/worktree-graph/page.tsx:156`, `:164`; 无边绘制 |
| FR-03-87 | 风险视图: 列出 blocked 或 p0/p1 任务, 高风险节点 100% 与发光 | P1 | 🟡 | `frontend/src/app/canvas/worktree-graph/page.tsx:194`, `:201`; 风险对象为任务, 无透明度与发光样式 |
| FR-03-88 | Agent 视图: Agent 会话列表, 链接到 Worktree | P1 | 🟡 | `frontend/src/app/canvas/worktree-graph/page.tsx:221`, `:227`; 无 Task→Agent→Worktree 树 |
| FR-03-89 | 历史视图: 按 updated_at 倒序前 10 个任务 | P2 | 🟡 | `frontend/src/app/canvas/worktree-graph/page.tsx:250`, `:257`; 无 merged 过滤与 SUPERSEDES 展示 |
| FR-03-90 | 未接入、未授权、空数据三类空态 | P0 | ✅ | `frontend/src/app/canvas/worktree-graph/page.tsx:48`, `:60`; 空态 testid `wtg-disconnected-*`、`wtg-unauthorized-*`、`wtg-empty-*` |
| FR-03-91 | Focus Mode 1/2/3-hop 邻域, 中心突出 | P0 | 🟡 | `crates/canvas-renderer/src/focus.rs:20`; Store 字段 `frontend/src/stores/worktreeCanvasStore.ts:30`; 页面未调用 |
| FR-03-92 | Focus 透明度: 当前 100%、1-hop 80%、其他 20% | P0 | ⬜ | 页面无 Focus UI; `crates/canvas-renderer/src/focus.rs` 的透明度数值与需求不同 (§6) |
| FR-03-93 | Human State 与 Edge 类型过滤、图层控制 | P0 | ⬜ | `frontend/src/app/canvas/worktree-graph/page.tsx` 无过滤控件 |
| FR-03-94 | Minimap 显示视口并可点击跳转 | P1 | ⬜ | `frontend/src/components/worktree-canvas/Minimap.tsx` 存在, 页面未导入 (`frontend/src/app/canvas/worktree-graph/page.tsx:26-30`) |
| FR-03-95 | 右侧 Inspector, 11 个页签 | P0 | ⬜ | 页面无右侧面板 (`frontend/src/app/canvas/worktree-graph/page.tsx:315-321`); 页签类型存在于 `frontend/src/components/worktree-canvas/types.ts` |
| FR-03-96 | 键盘快捷键全操作 | P1 | ⬜ | 页面无键盘事件处理 |
| FR-03-97 | 节点折叠与远距离 Cluster 聚合 | P0 | ⬜ | `crates/canvas-renderer/src/viewport.rs:3` 仅注释可见范围渲染; Cluster 未实现 |
| FR-03-98 | 搜索 DSL (6 个关键字) 与自然语言模板 | P0 | 🟡 | `crates/query-engine/src/keywords.rs:39`, `:121`; `crates/query-engine/src/nl_translator.rs:30`; 执行 stub `crates/query-engine/src/engine.rs:70-79`; BFF 占位 `bff/src/worktree_canvas/controller.rs:321`, `:341` |
| FR-03-99 | 危险动作二次确认 (`confirm=true`) | P0 | 🟡 | `bff/src/worktree_canvas/controller.rs:249`; 前端 `ConfirmationModal` 存在于 `frontend/src/components/worktree-canvas/ConfirmationModal.tsx`, 未挂载 |
| FR-03-100 | 设置依赖 Set Dependency | P1 | ⬜ | `crates/action-engine/src/action.rs:18` 仅以注释提及 SetDependency; ActionType 枚举 (`crates/action-engine/src/action.rs:42`) 无对应变体 |
| FR-03-101 | 移除依赖 Remove Dependency (执行为 stub, 不删边) | P1 | 🟡 | `crates/action-engine/src/engine.rs:230` |
| FR-03-102 | GraphRepository: upsert、delete、n_hop、shortest_path 等核心方法 | P0 | 🟡 | `crates/graph-core/src/repository.rs:95`, `:99`, `:151`, `:160`; 内存实现 `crates/graph-core/src/memory_repo.rs:77`; Neo4j 占位 `crates/graph-core/src/neo4j_repo.rs:170` |
| FR-03-103 | 11 类 Node 与 13 类 Edge 枚举 | P0 | ✅ | `crates/graph-core/src/node.rs:64`; `crates/graph-core/src/edge.rs:64` |
| FR-03-104 | Worktree 与 AgentSession 节点字段 (缺人类态、健康度、风险计数、锁、归档等) | P0 | 🟡 | `crates/graph-core/src/node.rs:191`, `:270`; 人类态枚举 `crates/graph-core/src/state.rs:29` |
| FR-03-105 | CONFLICTS_WITH 边字段: risk_score、shared_files、shared_symbols、confidence 等 | P0 | ✅ | `crates/graph-core/src/edge.rs:231` |
| FR-03-106 | 图持久化 DDL: node、edge、fingerprint 三表与 RLS | P0 | 🟡 | `db/migrations/2026-09-16-worktree-canvas-graph-node.sql:17`, `db/migrations/2026-09-16-worktree-canvas-graph-edge.sql:12`, `:84`; 无 Rust 读写路径; fingerprint 表 DDL 字段未核实 (未核实) |
| FR-03-107 | Cypher 子集查询与 DSL 到 Cypher 生成, 适配 4 个备选图库 | P0 | 🟡 | `crates/query-engine/src/engine.rs:45-79`; Neo4j 全部为未实现 `crates/graph-core/src/neo4j_repo.rs:170` |
| FR-03-108 | 增量更新: Event Bus 事件与 100ms 防抖 | P0 | 🟡 | `crates/event-bus/src/events.rs:34`; `crates/event-bus/src/debouncer.rs:6`; 派生 Risk Edge 仅占位 `crates/event-bus/src/delta.rs:89` |
| FR-03-109 | N-hop 邻域查询, 1/2/3-hop | P0 | 🟡 | `crates/graph-core/src/memory_repo.rs:236`; BFF 图路由返回空结果 `bff/src/worktree_canvas/controller.rs:181` |
| FR-03-110 | 风险类型 11 种 | P0 | ✅ | `crates/risk-engine/src/risk.rs:15` |
| FR-03-111 | 风险引擎 V1: Git 冲突 (MergeConflict) 与文件重叠 (Ahead/Behind 未核实) | P0 | 🟡 | `crates/risk-engine/src/v1_git_status.rs:41` |
| FR-03-112 | 风险引擎 V2 (Diff overlap) 与 V3 (Symbol overlap) | P1 | 🟡 | `crates/risk-engine/src/v2_diff_overlap.rs:29`; `crates/risk-engine/src/v3_symbol_overlap.rs:25`; 由 `crates/risk-engine/src/engine.rs:112` 调用, 无 API 调用方 |
| FR-03-113 | 冲突预测并输出 CONFLICTS_WITH | P0 | 🟡 | `crates/risk-engine/src/engine.rs:153`; 未调用 Git 预检 |
| FR-03-114 | 风险评分 0–1 与可解释 reason | P0 | 🟡 | `crates/risk-engine/src/risk.rs:62`; BFF 风险接口返回空列表 `bff/src/worktree_canvas/controller.rs:298` |
| FR-03-115 | Git 变化后增量重算风险 | P0 | ⬜ | `crates/risk-engine/src/engine.rs:136` 仅返回已存风险; Git 事件流为空 `crates/git-observer/src/watcher.rs:161` |
| FR-03-116 | 风险解决跟踪与 Resolved 事件 | P1 | 🟡 | `crates/risk-engine/src/engine.rs:187`; 无对外 API |
| FR-03-117 | 基于 Risk 与 Health 的下一步推荐 | P1 | 🟡 | `crates/health-engine/src/score.rs:358`; 推荐不含 Risk 维度 |
| FR-03-118 | 风险检测与解决的审计写入 (SCD Type 2) | P1 | ⬜ | `crates/risk-engine/src/error.rs:20` 仅为注释; 无审计写入 |
| FR-03-119 | WorkItem 关系类型与聚合 (BLOCKS、DUPLICATES、CLOSES 等) | P1 | 🟡 | `crates/domain-relation/src/lib.rs:142`, `:205` |
| FR-03-120 | 关系不变量: 自关系禁止、重复禁止、循环检测 | P1 | 🟡 | `crates/domain-relation/src/lib.rs:1271` (自关系测试); 循环错误类型已定义, 构造点未核实 |
| FR-03-121 | 跨实体关系只读列表页 `/relation` | P1 | 🟡 | `frontend/src/app/relation/page.tsx:9`, `:36-39`, `:53-55`; 着色词表与 domain-relation 不一致 |
| FR-03-122 | BFF Worktree REST 路由: 9 个路径、12 个处理函数 | P0 | 🟡 | `bff/src/worktree_canvas/controller.rs:49-74` (路由表), `:82-341` (处理函数); 列表返回空, 单资源占位 (`:168`, `:181`) |
| FR-03-123 | BFF 实例健康检查 `GET /v1/worktree-canvas/bff-health` | P1 | ✅ | `bff/src/worktree_canvas/controller.rs:361`; `bff/src/worktree_canvas/mod.rs:152` |
| FR-03-124 | BFF SSE 16 路由与 WebSocket 1 路由 (阶段 1 为空流) | P1 | 🟡 | `bff/src/worktree_canvas/sse.rs:216`; `bff/src/worktree_canvas/ws.rs:30` |
| FR-03-125 | Worktree 图功能开关 (默认开启) | P1 | ✅ | `bff/Cargo.toml:42`; `bff/src/lib.rs:29` |
| FR-03-126 | 前端 MSW mock: `/api/worktree-canvas/*` 与 `/api/graph/*` | P2 | 🟡 | `frontend/src/mocks/handlers/worktree-canvas.ts:41`; `frontend/src/mocks/handlers/graph.ts:54`, `:77`; `/api` 前缀与 BFF 的 `/v1` 不一致 |
| FR-03-127 | 风险与 Worktree 图的 Zustand store | P1 | 🟡 | `frontend/src/stores/worktreeCanvasStore.ts:30`, `:79` |
| FR-03-128 | 健康度展示与推荐 | P1 | 🟡 | BFF 健康度返回固定 100 (`bff/src/worktree_canvas/controller.rs:306`) |

### 3.D 架构图查看器

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-03-129 | 看板卡片 “🕸 Arch” 按钮, 父组件传入 onArchClick 时渲染 | P0 | 🟡 | `frontend/src/components/board/KanbanCard.tsx:202`; 透传 `frontend/src/components/board/KanbanBoard.tsx:91-93`, `:528`, `:552`; 无调用方 |
| FR-03-130 | 点击 Arch 按钮不冒泡到卡片点击 | P0 | ✅ | `frontend/src/components/board/KanbanCard.tsx:104-108`; 测试 `frontend/src/components/board/KanbanCard.test.tsx:122-142` |
| FR-03-131 | 看板页挂载架构图弹窗, 向卡片传入打开回调 (用户可达) | P0 | 🗑 | 挂载于提交 bb6b860d 中删除 (该提交位于基线历史); `onArchClick` 未出现于 `frontend/src/app` (git grep 68ac4b8f 无命中) |
| FR-03-132 | 弹窗居中、Esc、背景与 X 关闭 | P1 | 🟡 | `frontend/src/components/board/ArchGraphModal.tsx:222`; 尺寸上限与交互细节未逐行核实 (未核实) |
| FR-03-133 | cytoscape 与 cose-bilkent 布局渲染 | P0 | 🟡 | `frontend/src/components/board/ArchGraphModal.tsx:82`, `:357`; `frontend/package.json:30-31` |
| FR-03-134 | 当前 work_item 节点以 cyan 高亮、64px | P0 | 🟡 | `frontend/src/types/graph.ts:187` |
| FR-03-135 | 1-hop 邻居按节点 kind 着色, 1-hop 边为 cyan 2px 实线 | P0 | 🟡 | `frontend/src/types/graph.ts:158`, `:192` |
| FR-03-136 | 2-hop 代码侧节点弱化, 2-hop 边灰色点线 30% | P1 | 🟡 | `frontend/src/types/graph.ts:193` |
| FR-03-137 | 当前 work_item 自身边 3px 全亮, 非当前 1-hop 边 dashed | P2 | ⬜ | `frontend/src/types/graph.ts:195` 定义的 current 边样式全仓未引用; 1-hop 边固定为实线 |
| FR-03-138 | 加载、错误与重试、手动刷新、footer (节点数、边数、fingerprint) | P1 | 🟡 | `frontend/src/components/board/ArchGraphModal.tsx:274`, `:297` (请求与状态效应) |
| FR-03-139 | ensure-fresh 与 cypher 调用契约 (MSW) | P0 | 🟡 | `frontend/src/mocks/handlers/graph.ts:54`, `:71`, `:77`; 测试 `frontend/src/mocks/__tests__/graph.handlers.hop.test.ts` |
| FR-03-140 | source 取值 local 或 git; 默认 local | P1 | 🟡 | `frontend/src/types/graph.ts:106`; `frontend/src/components/board/ArchGraphModal.tsx:222` |
| FR-03-141 | 后端 ensure-fresh 幂等、同一 work_item 排他、202 与 Retry-After | P0 | ⬜ | BFF 仅挂载 Worktree 路由 (`bff/src/worktree_canvas/controller.rs:49-74`); 无图路由 |
| FR-03-142 | 未接入状态: 无授权数据时不以示例数据冒充 | P0 | ⬜ | 弹窗只有加载与错误覆盖层; MSW 把固定邻居图挂到任意 work_item (`frontend/src/mocks/data/graph.ts:262`) |
| FR-03-143 | 后端 AST 提取、LLM 推断与 25 kind 投影 | P0 | ⬜ | `crates/star-graph-agent` 路径不存在 (ls-tree 68ac4b8f) |
| FR-03-144 | 图数据落 memgraph 与 graph.* 三表、13 类 RLS | P1 | ⬜ | `git grep -n "graph\.graph_" 68ac4b8f -- db` 无命中 |
| FR-03-145 | 图的 TypeScript 载荷与 25 类节点、24 类边投影 | P1 | ✅ | `frontend/src/types/graph.ts:22`, `:44`, `:63`, `:71`, `:85` |

### 3.E 代码结构图谱

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-03-146 | 任务卡与 worktree 绑定 (worktree_id 与 base_commit) | P0 | 🟡 | `crates/star-taskgraph/src/lib.rs:54` (`worktree_id: Option<String>`, 无 base_commit); `frontend/src/types/ids.ts:264` |
| FR-03-147 | 解析 `git worktree list --porcelain` 得到路径映射 | P0 | 🟡 | `crates/git-adapter/src/cli_provider.rs:114`; 生产调用 `crates/worktree-shared-dir/src/external_worktree_import.rs:718` |
| FR-03-148 | tree-sitter 多语言解析 (Rust、TypeScript、Python、Go 等) | P0 | 🟡 | `crates/star-treesitter/src/lib.rs:38` (注释称 5 语言)、`:40` (`Language` 枚举含 Rust、TypeScript、Python、Go)、`:156` |
| FR-03-149 | 遍历 worktree 源文件, 抽取 File、Function、Class、Const 节点 | P0 | ⬜ | 解析仅接收调用方传入的源码字符串 (`crates/star-treesitter/src/lib.rs:156`); 无文件遍历 |
| FR-03-150 | 符号解析: 跨文件 call、import、reference 边 | P0 | 🟡 | `crates/star-treesitter/src/symbol_resolver.rs:178`; 引用由调用方提供, 无源码引用提取 |
| FR-03-151 | Graph JSON 输出 (nodes、edges、metadata) | P0 | 🟡 | `crates/star-taskgraph/src/lib.rs:214`; 仅 task 与 worktree 节点与绑定边 |
| FR-03-152 | diff 叠加: added、modified、deleted 状态 | P0 | ⬜ | `crates/git-adapter/src/cli_provider.rs:206` 使用 numstat, 无 A/M/D 状态 |
| FR-03-153 | 图缓存: 按 worktree 路径与 HEAD 键控, LRU, TTL 1h | P0 | ⬜ | 未检出缓存代码 (`crates/star-taskgraph/`, `crates/star-treesitter/`) |
| FR-03-154 | 图视图路由 `/graph/<task-id>` 与 react-flow 渲染 | P0 | ⬜ | `frontend/src/app` 下无 graph 路由 (ls-tree 68ac4b8f) |
| FR-03-155 | 节点详情、代码预览、边悬停信息 | P0 | ⬜ | 无对应组件 |
| FR-03-156 | 搜索与过滤; 节点跳转 IDE | P1 | ⬜ | 无对应代码 |
| FR-03-157 | 增量 re-parse (file watcher) | P2 | ⬜ | `notify` 仅被 `crates/git-observer/Cargo.toml:30` 引用 |
| FR-03-158 | MCP 工具 `get_task_graph` | P1 | ⬜ | `crates/star-mcp/src/tools/` 中未检出 |
| FR-03-159 | 任务卡的 Graph 标签页与入口 | P0 | ⬜ | `frontend/src/components/board/WorkItemDetailDrawer.tsx` 中 `git grep -n -i "graph"` 无命中 |
| FR-03-160 | graph-service 独立服务 (端口 8090) | P0 | ⬜ | 8090 为 `crates/star-ops/src/main.rs:18` 的默认端口, 无 graph-service crate |
| FR-03-161 | 解析失败降级: 部分图与错误列表 | P0 | 🟡 | `crates/star-treesitter/src/lib.rs:156-167` (`has_errors` 布尔值); 无错误列表 |
| FR-03-162 | MODIFIES_SYMBOL 边与 SymbolNode | P2 | 🟡 | `crates/graph-core/src/edge.rs:77`; `crates/graph-core/src/node.rs:345`; 无生产者 |
| FR-03-163 | 图路径的安全与运维约束: 审计、路径白名单、5MB 大小限制、secret 扫描、schema_version、节点统计 | P0 | ⬜ | 图路径未实现, 无对应模块 |

### 3.F 游戏化画布 (弹幕 Roguelike)

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-03-164 | 玩家在画布页进入游戏模式 | P0 | 🗑 | 入口与覆盖层挂载由提交 633b4264 加入, 由提交 23d60e75 移除 (两提交位于基线历史); `CanvasGameOverlay` 在基线中无挂载 (git grep 68ac4b8f) |
| FR-03-165 | 机器人 5 状态机、WASD 移动、攻击、翻滚、大招 | P0 | ✅ | `frontend/src/lib/canvas-game/types.ts:21`; `frontend/src/lib/canvas-game/useCanvasGame.ts:55`; 测试 `frontend/src/lib/canvas-game/canvasGame.test.ts` |
| FR-03-166 | 子弹与敌人命中、敌方弹幕、HP 与翻滚无敌帧 | P0 | 🟡 | `frontend/src/lib/canvas-game/useCanvasGame.ts:55`; 测试 `frontend/src/lib/canvas-game/collision.math.test.ts`; 不可达 |
| FR-03-167 | 敌人由画布节点生成 (work_item 与 agent 两类) | P0 | 🟡 | 生成种子类型 `frontend/src/lib/canvas-game/types.ts:128`; 生产者缺失 (画布元素种类见 `frontend/src/types/ids.ts:798-809`) |
| FR-03-168 | 道具掉落与局内升级 | P0 | 🟡 | `frontend/src/lib/canvas-game/useCanvasGame.ts:55`; 无单测覆盖升级数值 |
| FR-03-169 | HUD、Game Over 界面与重开 | P0 | 🟡 | `frontend/src/components/canvas-game/CanvasGameOverlay.tsx:33`; 覆盖层未挂载 |
| FR-03-170 | 游戏文案国际化 (zh-CN、en、ja) | P1 | 🟡 | `canvasGame` 文案键存在于 `frontend/src/lib/i18n/dictionary.ts:660`、`frontend/src/lib/i18n/en.ts:748`、`frontend/src/lib/i18n/ja.ts:749`; zh-CN 文件中的对应键未核实, 确认方式: `git grep -n "canvasGame" 68ac4b8f -- frontend/src/lib/i18n/zh-CN.ts` |
| FR-03-171 | 角色多帧动画、3 渲 2 机器人、8 方向渲染 | P0 | ⬜ | 精灵仅为 idle 与 move 两组静态矩阵 (`frontend/src/lib/canvas-game/sprites.ts`); 无 three 渲染路径 |
| FR-03-172 | 程序化关卡、子弹池、1–4 人合作 | P0 | ⬜ | 无对应代码; 敌人仅来自外部种子 |
| FR-03-173 | 服务端游戏服务 canvas-game 与独立 star-game crate | P0 | 🗑 | 删除提交 1868a13c (canvas-game) 与 fb42a132 (star-game) 位于基线历史; `crates/canvas-game` 与 `crates/star-game` 路径不存在 (ls-tree 68ac4b8f) |
| FR-03-174 | 游戏实体表 (gamify_* 系列 DDL) | P1 | 🟡 | `db/migrations/2026-09-10-p3d6-13-tables.sql:1397`; 无代码路径引用 |
| FR-03-175 | G1–G12 游戏化能力: 节点类型、奖励、积分、排行、投票、表情、每日挑战、道具、V0.1 集成 | P1 | ⬜ | 画布元素种类中无游戏化节点 (`frontend/src/types/ids.ts:798-809`); V0.1 依赖组件的删除提交为 a3365edd (位于基线历史) |

## 4. 设计

### 4.1 概念模型

- **画布 (Canvas)**: 工作区内的协作容器。元素种类 11 个 (`frontend/src/types/ids.ts:798-809`); 子页签 5 个 (`frontend/src/app/canvas/[id]/page.tsx:84`)。
- **流程 (Flow)**: 流程编辑器中的节点与端口, 节点种类 9 个 (`frontend/src/lib/agent-workflow/types.ts:17-26`), 连线 `frontend/src/lib/agent-workflow/types.ts:57`。流程目前只在本地模拟。
- **Worktree 图**: 图谱节点 11 类 (`crates/graph-core/src/node.rs:64`)、边 13 类 (`crates/graph-core/src/edge.rs:64`), 风险 11 类 (`crates/risk-engine/src/risk.rs:15`)。视图模式 5 个 (`crates/canvas-renderer/src/view_mode.rs:17`); 页面的五页签与之同名, 但数据对象不同 (`frontend/src/app/canvas/worktree-graph/page.tsx:32`)。
- **架构图 (ArchGraph)**: 以 work_item 为中心的 1-hop 与 2-hop 邻域, 前端投影为 25 类节点与 24 类边 (`frontend/src/types/graph.ts:22`, `:63`)。
- **代码结构图 (Code Graph)**: worktree 源码的模块、类型与函数拓扑, 由 tree-sitter 解析 (`crates/star-treesitter/src/lib.rs:38`); 与架构图的数据源不同。
- **游戏化层**: 设计为把任务卡映射为关卡、Agent 映射为角色; 前端逻辑存在, 入口已断开 (FR-03-164)。

### 4.2 数据模型

| 实体 | 位置 | 状态 | 说明 |
|---|---|---|---|
| WorkflowNode / WorkflowWire | `frontend/src/lib/agent-workflow/types.ts:44`, `:57` | ✅ | 节点与连线结构; 不含 retry、标签、版本字段 |
| CanvasElementKind | `frontend/src/types/ids.ts:798-809` | 🟡 | 11 个元素种类, 不含流程节点与游戏化节点 |
| CanvasEntityRef | `frontend/src/types/ids.ts` (`CanvasEntityRef` 声明于同文件) | 🟡 | 跨域引用, 由 `ref_kind` 指向 work_item、worktree、project 或 free (`frontend/src/types/ids.ts:786`) |
| WorktreeNode | `crates/graph-core/src/node.rs:191` | 🟡 | 字段缺人类态、健康度、风险计数、锁与归档 (FR-03-104) |
| AgentSessionNode | `crates/graph-core/src/node.rs:270` | 🟡 | 字段缺 result_state |
| SymbolNode / FileNode | `crates/graph-core/src/node.rs:345`, `:328` | 🟡 | 无生产者 |
| DerivedFromEdge | `crates/graph-core/src/edge.rs:164` | ✅ | 派生关系边 |
| ConflictsWithEdge | `crates/graph-core/src/edge.rs:231` | ✅ | 冲突边字段齐备 |
| Risk | `crates/risk-engine/src/risk.rs:62` | ✅ | 风险对象 |
| worktree_canvas_graph_node | `db/migrations/2026-09-16-worktree-canvas-graph-node.sql:17` | 🟡 | 表定义存在, 无读写路径 |
| worktree_canvas_graph_edge | `db/migrations/2026-09-16-worktree-canvas-graph-edge.sql:12`, `:84` | 🟡 | 表与索引存在, 无读写路径 |
| worktree_canvas_graph_fingerprint | `db/migrations/2026-09-16-worktree-canvas-graph-fingerprint.sql` | ❓ | 字段与策略未核实 |
| 架构图 graph.* 三表 | 无 DDL (`git grep -n "graph\.graph_" 68ac4b8f -- db` 无命中, FR-03-144) | ⬜ | 仅设计文档 |
| GraphPayload | `frontend/src/types/graph.ts:85` | ✅ | 前端图载荷 |
| TaskCard (star-taskgraph) | `crates/star-taskgraph/src/lib.rs:54` | 🟡 | `worktree_id` 可选 |
| WorkItem.worktree_id | `frontend/src/types/ids.ts:264` | 🟡 | 可选 |
| EnemySpawnSeed | `frontend/src/lib/canvas-game/types.ts:128` | 🟡 | 生成种子结构, 无生产者 |

### 4.3 接口

| 接口 | 位置 | 状态 | 说明 |
|---|---|---|---|
| BFF Worktree REST | `bff/src/worktree_canvas/controller.rs:49-74` | 🟡 | 9 个路径; 列表返回空, 单资源占位 |
| BFF 健康检查 | `bff/src/worktree_canvas/controller.rs:361` | ✅ | 实例级健康检查 |
| BFF SSE | `bff/src/worktree_canvas/sse.rs:216` | 🟡 | 16 路由, 空流 |
| BFF WebSocket | `bff/src/worktree_canvas/ws.rs:30` | 🟡 | 1 路由, 心跳与消息结构 |
| 风险查询与搜索 | `bff/src/worktree_canvas/controller.rs:298`, `:321`, `:341` | 🟡 | 占位 |
| 图查询 | `bff/src/worktree_canvas/controller.rs:181` | 🟡 | 空结果 |
| 架构图端点 | 无后端 (`frontend/src/mocks/handlers/graph.ts:54`, `:77` 为 mock) | ⬜ | ensure-fresh 与 cypher 仅 mock |
| Group Canvas 客户端 | `frontend/src/app/canvas/[id]/page.tsx:73-80` | 🟡 | 授权读写与冲突错误类型 |
| 实时通道 | `crates/canvas-realtime/src/lib.rs:98` | 🟡 | 仅注册 `/ws` |
| GraphRepository | `crates/graph-core/src/repository.rs:95` | 🟡 | 内存实现可用, Neo4j 占位 |
| RiskEngine | `crates/risk-engine/src/engine.rs:39` | 🟡 | `detect_risks` 只返回已存风险 (`:136`) |
| RelationshipEngine | `crates/relationship-engine/src/engine.rs:21` | 🟡 | 内存实现 |
| QueryEngine | `crates/query-engine/src/engine.rs:45` | 🟡 | DSL 生成可用; 执行 stub `:70-79` |
| ActionEngine | `crates/action-engine/src/engine.rs:230` | 🟡 | 执行为 stub |
| EventKind | `crates/event-bus/src/events.rs:34` | 🟡 | 15 类事件定义, 订阅方未接通 |
| 流程模拟 | `frontend/src/lib/agent-workflow/workflowLib.ts:418` | 🟡 | 本地模拟, 不产生副作用 |

### 4.4 状态机与关键流程

1. **画布子页签切换**: `activeTab` 状态在 `frontend/src/app/canvas/[id]/page.tsx:158`, 渲染分支在 `:681` (`switch`)。深链 `?tab=` 在 `:163-171` 生效。
2. **画布数据加载**: `groupViewState` 初始为 loading (`frontend/src/app/canvas/[id]/page.tsx:259`), 加载失败显示 `loadError` 文案 (`:119`), 无服务端画布时显示创建入口 (`:100-101`)。
3. **风险生命周期**: 检测结果存入内存并广播 (`crates/risk-engine/src/engine.rs:118-125`); `resolve_risk` 设置 `resolved_at` (`crates/risk-engine/src/engine.rs:187`); 检测入口 `detect_with_v1`、`detect_with_v2` (`crates/risk-engine/src/engine.rs:112`) 无外部触发源。
4. **流程模拟**: `simulateWorkflow` 按连线顺序给出步骤结果 (`frontend/src/lib/agent-workflow/workflowLib.ts:418`), 未接入执行引擎。
5. **架构图打开**: 由 `KanbanCard` 的 `handleArchClick` 调用 `onArchClick` (`frontend/src/components/board/KanbanCard.tsx:104-108`), 父组件未传入, 流程断开。
6. **游戏模式**: 无挂载, 无状态机入口。

### 4.5 权限与安全

- 画布 group 模式: 只读提示与只读横幅 (`frontend/src/app/canvas/[id]/page.tsx:728`); 错误文案区分只读与断线 (同文件 `errorMessage` 函数)。
- Worktree 图: 401 或会话失效时进入未授权态 (`frontend/src/app/canvas/worktree-graph/page.tsx:60`)。
- BFF 对危险动作要求 `confirm=true` (`bff/src/worktree_canvas/controller.rs:249`)。
- 图表 RLS: `worktree_canvas_graph_node` 的 RLS 策略声明见 DDL (`db/migrations/2026-09-16-worktree-canvas-graph-node.sql:17`); 策略逐条核对为未核实。
- 架构图请求携带 tenant_id 的设计项未逐行核实 (未核实, 见 `frontend/src/components/board/ArchGraphModal.tsx:222`)。
- secret 扫描与路径白名单对代码图谱仅为需求, 未实现 (FR-03-163)。

### 4.6 依赖关系

- 画布页依赖 `store`、`groupProjection` 与子页签组件: `CanvasView`、`RelationshipView`、`AgentViewPage`、`WorkflowBuilder`、`GitCanvas` (`frontend/src/app/canvas/[id]/page.tsx:57-82`)。
- Worktree 图页依赖 `store` 与 `groupProjection` (`frontend/src/app/canvas/worktree-graph/page.tsx:29-30`), 不依赖 `frontend/src/components/worktree-canvas/` 组件 (页面无相关导入)。
- star-taskgraph 依赖 star-treesitter (`crates/star-taskgraph/Cargo.toml:17`)。
- 架构图依赖 cytoscape 与 cose-bilkent (`frontend/package.json:30-31`); mock 依赖 MSW。
- 风险引擎与关系引擎依赖图核心 (`crates/graph-core/src/repository.rs:95`); 动作引擎依赖动作类型 (`crates/action-engine/src/action.rs:42`)。
- 流程编辑器的动作能力若接入, 依赖 `crates/domain-automation/src/lib.rs:190`。

### 4.7 页面设计

### 4.7.1 /canvas/[id]

**文件**: `frontend/src/app/canvas/[id]/page.tsx` (页面入口 `:152`)

**布局**: 根布局侧栏 `frontend/src/app/layout.tsx:81`, 子内容 `:96`; 画布布局 `frontend/src/app/canvas/layout.tsx:17-18` (`AppShell fullBleed`); 右侧聊天栏 `frontend/src/components/AppShell.tsx:77`。页内: 范围条 `[id]/page.tsx:728`, 子页签栏 `:799`, 主区 `:817`。

**组件树**: `CanvasDetailPage` (`:152`) → `CanvasScopeSelector` (`:731`) → 子页签栏 (`:799`) → `renderCanvasContent` (`:681`) → `renderWhiteboard` (`:484`) → `CanvasView` (`frontend/src/components/CanvasView.tsx:1375`, 调用 `:543`、`:620`); `AgentViewPage` (`:688`); `RelationshipView` (`:703`); `WorkflowBuilder` (`:709`); `GitCanvas` (`frontend/src/app/canvas/components/GitCanvas.tsx:43`, 调用 `:715`)。

**状态矩阵**:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | 画布已加载 | 子页签内容 (`:543`) | ✅ |
| 加载 | group 数据未返回 | 加载文案 (`:105`, `:121`); 初始 `mode: "loading"` (`:259`) | ✅ |
| 空 | 无服务端画布 | “该 Worktree 尚无服务端画布”与创建按钮 (`:100-101`) | ✅ |
| 错误 | 加载失败 | `loadError` 文案 (`:119`) | ✅ |
| 冲突 | 409 | 双方内容对话框 (`:146-149`, 标题 `:96`) | ✅ |
| 断线 | 连接中断 | “连接中断, 重试中” (`:95`) | ✅ |
| 只读 | canWrite 为 false | 只读横幅 (`:728`) | ✅ |
| 未授权 | 授权失效 | 只读错误文案 (同文件 `errorMessage`) | 🟡 |
| 未接入 | 找不到画布 id | “画布未接入”与新建按钮 (`:662`) | ✅ |
| 禁用 | 未定义 | 无 | ❓ |

**交互**:

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 切换子页签 | 无 | `activeTab` 变更 (`:158`) | 本地 state | ✅ |
| 深链 `?tab=` | URL 含 tab | 切到对应子页签 (`:163-171`) | URL | ✅ |
| 新建画布 (未接入) | 找不到画布 | 本地创建 (`:662`) | `createCanvasLocal` (`frontend/src/lib/canvas-entry.ts`) | ✅ |
| 本地预览的 BI/Plugins/Workflow 入口 | local 模式 | 显示“本地预览未接入后端” (`:474`) | 无 | 🟡 |
| 撤销、重做 (白板) | 白板已挂载 | 历史回退 (`frontend/src/components/CanvasView.tsx:1536`, `:1551`) | 本地 | ✅ |
| 跳转 Worktree 图 | 关系图页签 | 链接 `/canvas/worktree-graph` (`:691`) | 路由 | ✅ |
| 创建服务端画布 | 无服务端画布 | 按钮文案 (`:101`) | group client | ❓ |

**数据**: group 模式的画布快照与权限 (`GroupCanvasSnapshot`, `frontend/src/app/canvas/[id]/page.tsx:73-80`); local 模式的 canvases、worktrees、lanes 来自 store (`frontend/src/lib/store.ts`); 关系图租户按项目动态取值 (`[id]/page.tsx:194`)。

**原型对照**: 原型文件为 `docs/prototypes/2 · Branch 工作区 · 统一画布-html/Canvas.dc.html`。

| 原型元素 | 原型文件 | 代码状态 | 证据 |
|---|---|---|---|
| 顶部品牌 S/Star | Canvas.dc.html (header) | 🟡 | 侧栏品牌 `frontend/src/app/layout.tsx:81` |
| 分支选择器 “⎇ feat/relation-bfs ▾” | Canvas.dc.html (header) | ❓ | 画布页未检出 (`[id]/page.tsx:728`) |
| 分支页签 任务、画布、协同、沙盒、原型 | Canvas.dc.html (nav) | ❓ | 同 FR-03-23 |
| 搜索 “⌘K” | Canvas.dc.html (header) | ❓ | 未核实 |
| 在线成员 | Canvas.dc.html (header) | ⬜ | 无对应控件 |
| 撤销、重做 | Canvas.dc.html (toolbar) | ✅ | `frontend/src/components/CanvasView.tsx:1536`, `:1551` |
| 演示、导出、分享 | Canvas.dc.html (toolbar) | ⬜ | 无对应控件 |
| 图层 白板、关系图、IPA、代码、游戏化 | Canvas.dc.html (tablist) | 🟡 | 五子页签 `frontend/src/app/canvas/[id]/page.tsx:84` (层名不同, 见 §6) |
| 白板工具条 | Canvas.dc.html (toolbar) | 🟡 | `frontend/src/components/CanvasView.tsx:1377` |
| 便签、形状、文本、框架、画笔、评论 | Canvas.dc.html (board) | 🟡 | `frontend/src/components/CanvasView.tsx:1392`, `:1400`, `:1408`, `:1443`, `:1464`; 框架为占位 `:1456` |
| 小地图 | Canvas.dc.html (minimap) | ✅ | `frontend/src/components/CanvasView.tsx:1762` |
| 缩放 “− 适配 +” | Canvas.dc.html (minimap) | ❓ | FR-03-12 |
| 提交图 四类节点、lane、时间筛选、只看我的 Worktree | Canvas.dc.html (graph) | ✅ | `frontend/src/app/canvas/components/GitCanvas.tsx:30-33`, `:103-115` |
| 提交详情面板 | Canvas.dc.html (graph) | ❓ | FR-03-25 |
| V 字模型 IPA 分区 | Canvas.dc.html (ipa) | ⬜ | FR-03-22 |
| 流程节点、端口、连线 | Canvas.dc.html (code) | 🟡 | `frontend/src/components/agent-workflow/WorkflowBuilder.tsx:508`, `:531` |
| 流程工具条 测试运行、启用、执行记录、版本 | Canvas.dc.html (code) | ⬜ | 无对应控件 (`WorkflowBuilder.tsx` 未检出) |
| 节点库搜索 | Canvas.dc.html (code) | 🟡 | `frontend/src/components/agent-workflow/WorkflowBuilder.tsx:454` |
| 节点设置 参数、输入、输出 | Canvas.dc.html (code) | ⬜ | FR-03-26 |
| 游戏化关卡、角色、每日挑战、排行 | Canvas.dc.html (game) | ⬜ | 不在画布页子页签中 |
| 智能动态 LangGraph 演示播放 | Canvas.dc.html (footer) | ⬜ | 无对应代码 |
| 右侧聊天折叠与 Team | Canvas.dc.html (aside) | 🟡 | `frontend/src/components/AppShell.tsx:77` (Team 未核实) |

**与文档设计的差距**: FR-03-02 (五层与五页签的对应需决定)、FR-03-14 (协作持久化)、FR-03-22 (IPA 层)、FR-03-26 (节点设置)、FR-03-29 (自动化流程入口)、FR-03-13 (在线与分享)。

### 4.7.2 /canvas/worktree-graph

**文件**: `frontend/src/app/canvas/worktree-graph/page.tsx` (页面 `:36`)

**布局**: 画布布局 `frontend/src/app/canvas/layout.tsx:17-18` (`AppShell fullBleed`); 本页布局 `frontend/src/app/canvas/worktree-graph/layout.tsx:7-9` (`flex h-screen`); 页内顶部视图切换栏 `page.tsx:279-311` (返回链接 `:281`, 页签 `:293`, 缩放 `:308-310`), 主区 `:315`。

**组件树**: `WorktreeGraphPage` (`:36`) → 顶部栏 (`:279`) → 五视图 `renderView` (`:110` 树, `:156` 依赖, `:194` 风险, `:221` Agent, `:250` 历史) → 主区 `wtg-canvas` (`:315`)。

**状态矩阵**:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | 宿主已接入且有数据 | 视图 testid `wtg-view-*` (`:123`, `:164`, `:201`, `:227`, `:257`) | 🟡 |
| 加载 | 路由加载 | `worktree-canvas-loading` (`frontend/src/app/canvas/worktree-graph/loading.tsx:6`) | ✅ |
| 空 | 无 Worktree 或无任务 | `wtg-empty-*` 文案 | ✅ |
| 错误 | 渲染异常 | `worktree-canvas-error` (`frontend/src/app/canvas/worktree-graph/error.tsx:16`) | ✅ |
| 未授权 | 会话 invalidated | `wtg-unauthorized-*` (`:60`) | ✅ |
| 未接入 | 无 Group API 会话 | `wtg-disconnected-*` (`:48`) | ✅ |
| 禁用 | 未定义 | 无 | ❓ |

**交互**:

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 切换视图 | 无 | 本地 state 切换 (`:37`, `:293`) | 本地 state | 🟡 |
| 缩放 − / + / 100% | 无 | scale 0.1–3 (`:308-310`) | 本地 state | ✅ |
| 返回画布 | 无 | 链接固定为 `/canvas/canvas-001` (`:281`) | 路由 | 🟡 (硬编码 id) |
| 依赖视图中打开任务 | 有任务 | 链接 `/work-item/{id}` (`:164` 区块) | 路由 | 🟡 |
| Agent 视图中打开 Worktree | 有关联 Worktree | 链接 `/worktree/{id}/group` (`:227` 区块) | 路由 | 🟡 |
| 查看 Worktree 图数据 (BFF) | 无 | 无调用; 数据来自 store | 无 | ⬜ |

**数据**: store 中的 worktrees、workItems、agentSessions、projects、lanes (`frontend/src/app/canvas/worktree-graph/page.tsx:39-43`); Group API 会话状态 (`:48`, `:59-60`)。页面不调用 BFF 端点。

**原型对照**: 无对应原型元素 (原型 2 的关系图层为提交图, 见 §6)。

**与文档设计的差距**: FR-03-82 (无限画布)、FR-03-92 (Focus 透明度)、FR-03-93 (过滤)、FR-03-95 (Inspector)、FR-03-98 (搜索)、FR-03-84 与 FR-03-87 (视图语义与需求不一致)。

### 4.7.3 /canvas

**文件**: `frontend/src/app/canvas/page.tsx` (`:33`)

**布局**: 画布布局 `frontend/src/app/canvas/layout.tsx:17-18`; 页面只渲染占位与跳转, 无独立区域。

**组件树**: `CanvasPage` (`:33`) → 加载占位 (`:84`)、跳转占位 (`:97`)、未接入占位 (`:114`)。

**状态矩阵**:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | 找到画布 | 跳转到 `/canvas/[id]` (`:57`, `:77`) | ✅ |
| 加载 | 解析中 | `canvas-entry-loading` (`:84`) | ✅ |
| 空 | 无画布 | `canvas-entry-unbound` (`:114`) | ✅ |
| 错误 | 解析失败 | 未核实 | ❓ |
| 未授权 | 无权访问 | 未核实 | ❓ |
| 未接入 | 无数据源 | `canvas-entry-unbound` (`:114`) | ✅ |
| 禁用 | 未定义 | 无 | ❓ |

**交互**:

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 自动解析并跳转 | 画布可解析 | `router.replace` (`:57`, `:77`) | store | ✅ |

**数据**: store 中的 worktrees、lanes、canvases (`frontend/src/app/canvas/page.tsx:37-39`)。

**原型对照**: 无对应原型元素。

**与文档设计的差距**: 无。

### 4.7.4 /relation

**文件**: `frontend/src/app/relation/page.tsx` (`:9`)

**布局**: 根布局侧栏 `frontend/src/app/layout.tsx:81`, 子内容 `:96`; 页面自身不导入 AppShell (`frontend/src/app/relation/page.tsx:3` 仅导入 store), 顶栏与右侧栏不在本页提供。

**组件树**: `RelationPage` (`:9`) → 页头 (`:29` subtitle) → 关系表格 (`:36-39`)。

**状态矩阵**:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | 有关系数据 | 表格 From、Kind、To、Created (`:39`) | ✅ |
| 加载 | 数据未到 | 未核实 | ❓ |
| 空 | 无关系 | 未核实 | ❓ |
| 错误 | 数据错误 | 未核实 | ❓ |
| 未授权 | 无权 | 未核实 | ❓ |
| 未接入 | 无数据源 | 未核实 | ❓ |
| 禁用 | 未定义 | 无 | ❓ |

**交互**: 无 (只读表格)。

**数据**: store 中的 relations、worktrees、workItems、agentSessions、changeSets (`frontend/src/app/relation/page.tsx:11-15`)。

**原型对照**: 无对应原型元素。

**与文档设计的差距**: FR-03-121 的着色与 domain-relation 词表不一致 (`frontend/src/app/relation/page.tsx:53-55`)。

### 4.7.5 /workflow（WorkItem 状态流转设置）

**文件**: `frontend/src/app/workflow/page.tsx` (页面 `:1-30` 所在)

**布局**: 根布局侧栏 `frontend/src/app/layout.tsx:81`, 子内容 `:96`; 页面不导入 AppShell。

**组件树**: `WorkflowPage` → 当前页头“低代码流程” → WorkItem 状态流转规则列表 (`data-testid="workflow-page"`)。代码语义是 project 状态机（状态、transition/guard 与 Schedule rules），并非 Automation Flow 图形编辑器；“低代码流程”标题是误导文案，待 UI lane 修正为“WorkItem 状态流转”。

**状态矩阵**:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | 有 workflows | 列表 | ✅ |
| 空 | 无 workflows | 未核实 | ❓ |
| 加载、错误、未授权、未接入、禁用 | — | 未核实 | ❓ |

**交互**: 无。

**数据**: store 中的 `workflows` (`frontend/src/app/workflow/page.tsx:1-30` 区域)。

**原型对照**: 无对应原型元素 (原型 2 的流程层在 `/canvas/[id]` 内)。

**与文档设计的差距**: `/workflow` 不是 W1–W15 的 Automation Flow 编辑器，只是 WorkItem 状态流转页；其标题“低代码流程”需改名。Canvas 内现有 FlowBuilder 页签仍拥有独立 SVG viewport（见 2026-12-07 定向源核对），尚不满足同一 Canvas 文档无限 viewport 需求，FR-03-21 保持 PARTIAL / OPEN，直到统一 viewport 与范围授权验收通过。

## 5. 当前实现

| 模块 | 路径 | 状态 | 证据 |
|---|---|---|---|
| 统一画布页 | `frontend/src/app/canvas/[id]/page.tsx` | 🟡 | `:84`, `:681` |
| 画布入口 | `frontend/src/app/canvas/page.tsx` | ✅ | `:57`, `:114` |
| 白板 | `frontend/src/components/CanvasView.tsx` | 🟡 | `:1375`, `:1377` |
| Git 画布 | `frontend/src/app/canvas/components/GitCanvas.tsx` | ✅ | `:43`, `:30-33` |
| 流程编辑器 | `frontend/src/components/agent-workflow/WorkflowBuilder.tsx` | 🟡 | `:149`, `:508` |
| 流程库 | `frontend/src/lib/agent-workflow/workflowLib.ts` | 🟡 | `:75`, `:418` |
| 流程类型 | `frontend/src/lib/agent-workflow/types.ts` | ✅ | `:17-26` |
| 流程页 (状态机视图) | `frontend/src/app/workflow/page.tsx` | 🟡 | `:1-30` |
| Agent 关系视图 (他组实现, 本页引用) | `frontend/src/app/(app)/agent-relationships/view/RelationshipView.tsx` | 🟡 | `frontend/src/app/canvas/[id]/page.tsx:61` |
| Worktree 图页 | `frontend/src/app/canvas/worktree-graph/page.tsx` | 🟡 | `:36`, `:110` |
| Worktree 图组件 (未挂载) | `frontend/src/components/worktree-canvas/` | 🟡 | `frontend/src/app/canvas/worktree-graph/page.tsx:26-30` (无导入) |
| 关系页 | `frontend/src/app/relation/page.tsx` | 🟡 | `:9`, `:36` |
| 架构图弹窗 | `frontend/src/components/board/ArchGraphModal.tsx` | 🟡 | `:222`, `:82` |
| 看板卡片按钮 | `frontend/src/components/board/KanbanCard.tsx` | 🟡 | `:202`, `:104-108` |
| 图类型投影 | `frontend/src/types/graph.ts` | ✅ | `:22`, `:85` |
| 图 mock | `frontend/src/mocks/handlers/graph.ts` | 🟡 | `:54`, `:77` |
| Worktree 图 mock | `frontend/src/mocks/handlers/worktree-canvas.ts` | 🟡 | `:41` |
| Worktree 图 store | `frontend/src/stores/worktreeCanvasStore.ts` | 🟡 | `:30`, `:79` |
| 游戏化前端逻辑 | `frontend/src/lib/canvas-game/` | 🟡 | `types.ts:21`, `useCanvasGame.ts:55` (不可达) |
| 游戏化覆盖层 | `frontend/src/components/canvas-game/CanvasGameOverlay.tsx` | 🟡 | `:33` (未挂载) |
| 图核心 | `crates/graph-core/` | ✅ | `src/node.rs:64`, `src/edge.rs:64` |
| 风险引擎 | `crates/risk-engine/` | 🟡 | `src/engine.rs:39`, `src/risk.rs:15` |
| 关系引擎 | `crates/relationship-engine/` | 🟡 | `src/engine.rs:21` |
| 查询引擎 | `crates/query-engine/` | 🟡 | `src/engine.rs:45`, `src/keywords.rs:39` |
| 动作引擎 | `crates/action-engine/` | 🟡 | `src/action.rs:42`, `src/engine.rs:230` |
| 布局引擎 | `crates/layout-engine/` | 🟡 | `src/engine.rs:210` |
| 画布渲染 | `crates/canvas-renderer/` | 🟡 | `src/view_mode.rs:17`, `src/focus.rs:20` |
| 事件总线 | `crates/event-bus/` | 🟡 | `src/events.rs:34`, `src/debouncer.rs:6` |
| Git 观察器 | `crates/git-observer/` | 🟡 | `src/watcher.rs:161` (空流) |
| 健康引擎 | `crates/health-engine/` | 🟡 | `src/score.rs:358` |
| 关系域 | `crates/domain-relation/` | 🟡 | `src/lib.rs:142`, `:1271` |
| 自动化域 (调度与动作类型) | `crates/domain-automation/` | 🟡 | `src/lib.rs:132`, `:190`; `src/schedule.rs:258` |
| 代码解析 | `crates/star-treesitter/` | 🟡 | `src/lib.rs:38`, `:156` |
| 任务图 | `crates/star-taskgraph/` | 🟡 | `src/lib.rs:54`, `:214` |
| Realtime 通道 | `crates/canvas-realtime/` | 🟡 | `src/lib.rs:98` |
| BFF Worktree 图 | `bff/src/worktree_canvas/` | 🟡 | `controller.rs:49`, `:361` |
| 图 DDL | `db/migrations/2026-09-16-worktree-canvas-graph-*.sql` | 🟡 | `…-node.sql:17`, `…-edge.sql:12` |
| 游戏 DDL | `db/migrations/2026-09-10-p3d6-13-tables.sql` | 🟡 | `:1397` |
| 架构图后端与 worker | `crates/star-graph-agent` | ⬜ | 路径不存在 (ls-tree 68ac4b8f) |
| 游戏服务端 | `crates/canvas-game`、`crates/star-game` | 🗑 | 删除提交 1868a13c、fb42a132 (位于基线历史) |

## 6. 差距与后续

| 差距 | 影响 | 闭合它的下一步 |
|---|---|---|
| 看板架构图入口断开 (FR-03-131) | 用户无法打开架构图 | 在看板页挂载 `ArchGraphModal`, 向 `KanbanBoard` 传入 `onArchClick` |
| Worktree 图页面为 store 占位, 不调用 BFF (FR-03-122, FR-03-109) | 五视图为本地数据与空态 | 接入 BFF 端点, 替换 `bff/src/worktree_canvas/controller.rs` 占位实现 |
| 风险引擎无 API 与事件触发 (FR-03-115, FR-03-114) | 风险视图为空 | 接入 Git 观察器事件与风险 API |
| 图持久化 DDL 无读写路径 (FR-03-106) | 图不能持久化 | 实现 Postgres 仓储读写 `worktree_canvas_graph_*`, 并验证 RLS |
| Neo4j 仓储为占位 (FR-03-107) | 4 备选图库不可用 | 实现 Neo4j 仓储, 或冻结为内存实现并更新需求 |
| 流程仅本地模拟, 无执行、历史、版本 (FR-03-52, FR-03-54 至 FR-03-56) | 流程不可执行 | 设计执行引擎、执行历史表与版本 |
| 标签、Backlog、Sprint 绑定整体缺失 (FR-03-57 至 FR-03-68) | 任务卡不能由流程派生 | 按 W11–W13 实现绑定服务 |
| 架构图后端与图表缺失 (FR-03-141 至 FR-03-144) | mock 数据冒充真实图 | 实现 `star-graph-agent` 与端点; mock 增加未接入态 (FR-03-142) |
| 代码图谱后端全部缺失 (FR-03-149 至 FR-03-163) | 无代码结构视图 | 实现遍历、缓存、路由与节点界面 |
| 游戏化不可达且服务端退役 (FR-03-164, FR-03-173) | 无用户入口 | 决定是否恢复挂载; 本组不计为已实现 |
| 流程节点与画布元素模型分离 (FR-03-27) | 画布与流程无法共享节点 | 统一节点模型 |
| Worktree 图 404 死链 (FR-03-81) | 指向不存在的 `/worktree-canvas` | 修正 `not-found.tsx` 链接或增加重定向 |
| Worktree 图“返回画布”固定 id (§4.7.2) | 始终返回 `canvas-001` | 改为当前画布 id |
| 风险视图列出任务而非 Worktree (FR-03-87) | 偏离需求的 Worktree 风险视图 | 改为 Worktree 风险视图 |
| 原型差异: 画布五层与代码五子页签不一致; 原型关系图层为提交图, 代码关系图页签为 Agent 关系视图 (`frontend/src/app/canvas/[id]/page.tsx:703`) | 用户对关系图语义理解不同 | 决定页签语义并同步原型或代码 |
| 原型差异: IPA V 字模型在原型画布中, 代码中 IPA 看板在看板与项目页 (`frontend/src/app/(app)/kanban/page.tsx:1059`) | 画布内无 IPA 视图 | 决定迁移或保留 IPA 看板位置 |
| 原型差异: 分支导航与分支选择器未在画布页检出 (FR-03-23) | 画布与分支层级无法对照 | 核实全局导航后决定 |
| 原型差异: 在线成员、演示、导出、分享缺失 (FR-03-13) | 协作与分享能力缺失 | 按优先级补充控件 |
| 原型差异: 白板的选择、抓手、图片工具缺失; 框架为占位 (FR-03-07, FR-03-08) | 工具集不完整 | 补充工具或更新原型 |
| 原型差异: 流程编辑器的节点设置三页签与工具条缺失 (FR-03-26) | 节点无法配置参数与查看输出 | 实现节点设置面板 |
| 原型差异: 游戏化层不在画布页子页签中 (FR-03-175) | 原型游戏化不可达 | 决定是否纳入画布页 |
| 原型差异: 聊天栏为全局右侧栏, 原型为右侧折叠与 Team (FR-03-24, FR-03-76) | 与原型入口形态不同 | 核实 Team 入口后决定 |

## 7. 验收与测试

| 测试 | 位置 | 验证内容 |
|---|---|---|
| 画布详情页 | `frontend/src/app/canvas/[id]/page.test.tsx` | 断线横幅、409 冲突对话框 |
| 白板 | `frontend/src/components/CanvasView.test.tsx` | 白板组件渲染 |
| 范围选择器 | `frontend/src/components/canvas/CanvasScopeSelector.test.tsx` | 范围选择 |
| 画布入口解析 | `frontend/src/lib/canvas-entry.test.ts` | 入口解析与降级 |
| Group Canvas 客户端 | `frontend/src/lib/group-api/canvasClient.test.ts` | 授权读写客户端 |
| 画布坐标 | `frontend/src/lib/canvas/coords.test.ts`, `frontend/src/lib/canvas/coords.math.test.ts` | 坐标换算 |
| Agent 画布 | `frontend/src/components/agent-view/AgentCanvasView.test.tsx` | Agent 画布视图 |
| 流程库与持久化 | `frontend/src/lib/agent-workflow/workflowLib.test.ts`, `frontend/src/lib/workflowPersistence.test.ts` | 校验、模拟、本地保存 |
| IPA 技能看板 | `frontend/src/components/ipa-skills/IpaSkillWorkflowBoard.test.tsx` | 看板渲染 |
| Worktree 图组件 | `frontend/src/components/worktree-canvas/__tests__/` (8 个文件) | 徽标、树视图、搜索、确认框、store |
| 看板卡片架构按钮 | `frontend/src/components/board/KanbanCard.test.tsx:102-142` | 按钮显示与冒泡 |
| 图 mock | `frontend/src/mocks/__tests__/graph.test.ts`, `frontend/src/mocks/__tests__/graph.handlers.hop.test.ts` | 1-hop 与 2-hop 数据 |
| 游戏化逻辑 | `frontend/src/lib/canvas-game/canvasGame.test.ts`, `frontend/src/lib/canvas-game/collision.math.test.ts`, `frontend/src/components/canvas-game/CanvasGameOverlay.test.tsx` | 机器人、碰撞、覆盖层 (覆盖层不可达) |
| 图仓储 | `crates/graph-core/tests/repository_behavior.rs`, `crates/graph-core/src/memory_repo.rs:606` | 删除、n_hop、shortest_path |
| 查询关键字 | `crates/query-engine/src/keywords.rs:121` | 关键字数量 |
| 视图模式 | `crates/canvas-renderer/src/view_mode.rs:120` | 视图布局 |
| 关系不变量 | `crates/domain-relation/src/lib.rs:1271` | 自关系拒绝 |
| 边操作 | `crates/relationship-engine/src/edge_ops.rs:159` | 高风险边类型映射 |
| 代码解析 | `crates/star-treesitter/src/tests.rs:8`, `crates/star-treesitter/src/symbol_resolver_tests.rs:8` | 符号提取与引用解析 |
| 任务图 | `crates/star-taskgraph/src/tests.rs:8` | 任务图测试 |

**基线确认范围**: 上表测试文件位于基线; 页面与组件的挂载关系、路由存在性、死链与断开入口均可由基线代码确认 (见各行证据)。

**未核实**: 测试执行结果、端到端流程、ArchGraphModal 的 cytoscape 渲染、BFF 运行时行为、Neo4j 与其他图库、fingerprint 表字段、游戏化覆盖层的运行时表现; 统一画布原型在权威需求文档中的映射未确定; 上表与 §3 中状态为未核实的项, 按各行的确认方式逐项核实。

## 8. 来源与裁决

| 源文档 | 吸收内容 | 与代码或其他源的差异 | 裁决 |
|---|---|---|---|
| F07-worktree-canvas-relations.md | Worktree 图页面、五视图、风险、N-hop、关系页、图模型 | 路由名 `/worktree-canvas` 与实现 `/canvas/worktree-graph` 不同; BFF 路径为 9 个而非 11 个; 视图数据对象与需求不同 | 状态以基线代码为准; 需求条目按 FR-03-81 至 FR-03-128 编号 |
| F10-gamified-canvas.md | 游戏化需求、退役记录 | 入口与服务端删除提交均位于基线历史; 多处引用行号与基线不符 | 状态按基线代码; 退役项标 🗑 |
| F46-arch-graph-viewer.md | 架构图查看器需求与后端设计项 | 挂载于 bb6b860d 删除; 后端全部缺失 | 代码为准; 后端设计项保留为 ⬜ |
| F47-code-graph.md | 代码结构图谱需求与模块拆分 | 仅库级构件存在; 图服务与路由缺失 | 代码为准 |
| SRS-CANVAS-WORKFLOW-001.md | W1–W15, 54 项 FR 与用户故事 | 流程节点集合与需求不同; 动作类型 5 个而非 6 个; 聊天栏为右侧而非底部 | 需求逐项保留并标注状态; 未标注优先级的以 “—” 表示 |
| workflow-templates-spec.md | 模板选择器与四套内置模板 (画布相关部分) | §4–§5 的 Transition 守卫与 review kind、§7.2 review 面板归属工作流域 | 模板库并入 FR-03-47; 守卫与 review 模型设为范围外 |
| SRS-WORKFLOW-TEMPLATE-001.md | 无对应内容 | 面向 17 列看板模板, 属看板组 | 设为范围外 |
| 原型 `2 · Branch 工作区 · 统一画布-html/Canvas.dc.html` | 五层、工具条、提交图、IPA、流程编辑器、游戏化、智能动态 | 与代码五子页签不一致; 代码无 IPA 层与游戏化层 | 作为设计参考; 差异入 §6 |
| 原型 `2 · Branch 工作区 · 统一画布-html/README.md` | 说明为参考稿件 | 无 | 参考 |
| 原型 `2 · Branch 工作区 · 统一画布-html/support.js`、`vendor/react.js`、`vendor/react-dom.js` | 未采用 | 运行时库, 非设计 | 设为范围外 |
| INDEX.md (原型目录索引) | 原型与权威文档映射 | 映射表未列“2 · Branch 工作区 · 统一画布”, 无权威 SRS | 无权威映射, 需另行确认 |
| SRS-CANVAS-001.md、F06-unified-canvas.md、F09-workflow-canvas-templates.md | 未采用 | 不属于本功能范围 | 设为范围外 |
