# F28 Physis 物理引擎

> 状态摘要: GVPE 刚体内核与 WASM 门面（`crates/physis-wasm`，146 个 `#[test]`）、Physis 3D 主题的节点-边背景与 HUD 已在代码中存在；但浏览器端没有调用 WASM 初始化，按静态核对物理步进路径不会运行，碰撞、约束求解与描述符桥接均未实现，agent 角色物理与 GameBackend 集成点已随 `star-game` 退役。
> 代码基线: 637ed19d; 核对方法: git reads at the pin (paths and grep); 核对日期 2026-11-19.

## 1. 目标与边界

### 1.1 目标

- 为 Physis 3D 主题提供浏览器内的刚体物理，使 worktree、task、agent 三类实体节点的背景图随物理步进运动，并响应指针吸引与点击冲击（`frontend/src/components/effects/PhysisBackdrop.tsx:13-23` 头部说明）。
- 维护一个可在 Rust 侧独立单测的 GVPE 内核 `crates/physis-wasm`，由 WASM 门面 `PhysisWorld`（`crates/physis-wasm/src/lib.rs:21-22`）导出给前端。
- 为 physis 主题提供游戏化 HUD，并让发送聊天消息触发背景冲击（`frontend/src/components/effects/PhysisHud.tsx:23-53`、`frontend/src/components/chat/SideChatPanel.tsx:131-133`）。

### 1.2 范围

范围内:

- `crates/physis-wasm`：GVPE 数学、核心类型、内存、动力学与 WASM 门面。
- `frontend/src/components/effects/PhysisBackdrop.tsx`、`PhysisHud.tsx`，由全局布局挂载（`frontend/src/components/AppShell.tsx:22-23,38-39`）。
- physis 主题的注册与样式（`frontend/src/lib/theme/types.ts:272-277`、`frontend/src/app/globals.css:637-660,1678-1740`）。
- WASM 产物的构建与前端引用路径（`scripts/build-wasm.sh`、`frontend/src/lib/physis/`、`frontend/public/physis/`）。

范围外:

- 画布小游戏的碰撞。画布游戏使用自身的碰撞模块（`docs/features/F10-gamified-canvas.md` §5），`docs/requirements/SRS-STAR-CANVAS-GAME-001.md:226,323` 明确物理引擎不在该需求内。
- 跨仓 `Physis` 任务派发 RPC。`crates/star-dispatcher/src/cross_repo.rs:3,95` 是同名的进程内 PoC，表示远程任务运行时，与物理引擎无关（见 §8 第 26 项）。
- 源仓 Physis 与 GVPE 的双向同步。`docs/plans/plan-031-post-v0994-reassessment.md:30` 明确禁止。

## 2. 用户与场景

| 角色 | 关注点 |
|---|---|
| 终端用户（已选择 physis 主题） | 背景图的运动、指针反馈、发送消息的视觉反馈、减少动效偏好 |
| 前端维护者 | PhysisBackdrop、PhysisHud、WASM 绑定与主题令牌 |
| 内核维护者 | physis-wasm 的数学、动力学与单测 |
| 构建维护者 | WASM 产物重建与前端引用路径 |

主要场景:

1. 切换到 physis 主题后，背景显示 worktree、task、agent 三类节点与它们之间的边（`PhysisBackdrop.tsx:82-151`）。
2. 指针移动时部分节点被吸引；指针按下或发送消息时产生冲击波（`PhysisBackdrop.tsx:513-535`、`SideChatPanel.tsx:133`）。
3. 系统开启 `prefers-reduced-motion` 时，背景只静态渲染一帧（`PhysisBackdrop.tsx:69,376`）。
4. WASM 加载或构造失败时，背景退化为静态一帧并输出告警（`PhysisBackdrop.tsx:497-501`）。
5. 维护者重建 WASM 产物并替换前端绑定（`scripts/build-wasm.sh:87-101`）。

## 3. 需求

优先级约定: P0 = 主题背景与 WASM 门面的必需能力；P1 = 设计文档中的物理与交互能力；P2 = 远期或已退役的设计意图。

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-28-01 | 刚体动力学内核提供世界创建、重力设置与步进 | P0 | ✅ | `crates/physis-wasm/src/gvpe_dynamics/world.rs:51,67,89,253` |
| FR-28-02 | 动态刚体生成并返回句柄；惯性由半径与质量推导 | P0 | ✅ | `world.rs:139`；`gvpe_core/handle.rs:17-21`；`src/lib.rs:42-73` |
| FR-28-03 | 刚体位置读取，供渲染同步 | P0 | ✅ | `src/lib.rs:82-93`；`gvpe_dynamics/world.rs:200` |
| FR-28-04 | 外力注入（吸引子），步末清零 | P0 | ✅ | `src/lib.rs:96-115`；`gvpe_dynamics/state.rs:167`；`step.rs:160` |
| FR-28-05 | 积分器：半隐式欧拉为默认，显式与 RK4 可选 | P1 | ✅ | `state.rs:52-58`；`step.rs:75,110,143,150`；`world.rs:102` |
| FR-28-06 | 重力与线性、角阻尼 | P0 | ✅ | `gvpe_dynamics/force.rs:43,61`；`step.rs:53` |
| FR-28-07 | 步长合法性与状态有限性校验 | P1 | ✅ | `step.rs:31`；`world.rs:253`；`state.rs:202` |
| FR-28-08 | WASM 门面导出 `PhysisWorld`（构造、spawn、step、position、attract、len、is_empty） | P0 | ✅ | `src/lib.rs:21-124`；`frontend/src/lib/physis/physis_wasm.js:48-54` |
| FR-28-09 | 浏览器侧先初始化 WASM 模块，再构造 `PhysisWorld` | P0 | 🟡 | `physis_wasm.js:163-166,243,267`（只导出 `initSync` 与 `default`）；`PhysisBackdrop.tsx:365-367`（无初始化调用） |
| FR-28-10 | 节点-边背景：worktree、task、agent 三类实体，边为 worktree→task 与 agent→worktree | P0 | ✅ | `PhysisBackdrop.tsx:82-151` |
| FR-28-11 | 物理驱动节点运动：每帧两次半步进并同步节点位置 | P0 | 🟡 | 实现在 `PhysisBackdrop.tsx:377-395`；依赖 FR-28-09 |
| FR-28-12 | 指针吸引、指针按下冲击波、`physis-burst` 冲击 | P1 | 🟡 | `PhysisBackdrop.tsx:513-539`；`world` 为空时直接返回（`:514,522`），依赖 FR-28-09 |
| FR-28-13 | 游戏化 HUD：NODES、COMBO、BURST 仪表与指针按下连击 | P1 | ✅ | `PhysisHud.tsx:23-53,59-60` |
| FR-28-14 | 减少动效偏好：背景静态渲染，HUD 关闭扫描与脉冲 | P1 | ✅ | `PhysisBackdrop.tsx:69,376`；`PhysisHud.tsx:149-151` |
| FR-28-15 | physis 主题注册与设计令牌 | P0 | ✅ | `lib/theme/types.ts:10,272-277`；`components/theme/ThemeProvider.tsx:31`；`ThemeSwitcher.tsx:54`；`app/globals.css:637-660,1678-1684` |
| FR-28-16 | 非 physis 主题时背景与 HUD 不渲染；两者由全局布局挂载 | P0 | ✅ | `PhysisBackdrop.tsx:61,576`；`PhysisHud.tsx:34,51`；`AppShell.tsx:38-39` |
| FR-28-17 | WASM 加载失败时静态渲染并输出告警 | P1 | ✅ | `PhysisBackdrop.tsx:497-501` |
| FR-28-18 | 节点数据来自全局 store；无数据时呈现空状态或未接入状态 | P0 | 🟡 | 数据源 `PhysisBackdrop.tsx:56-58`；store 初始为空数组（`store.ts:405,411,412`，注释 `:393-395`）；两个组件均无空状态文案 |
| FR-28-19 | 发送聊天消息触发 `physis-burst`（与当前主题无关） | P2 | ✅ | `SideChatPanel.tsx:131-133` |
| FR-28-20 | 刚体间碰撞与接触响应（设计文档称"球体碰撞"） | P1 | ⬜ | `world.rs:16-19` 明确列为范围外；`gvpe_dynamics` 中无接触代码；声称处见 `src/lib.rs:20`、`frontend/public/physis/physis_wasm.d.ts:5` |
| FR-28-21 | 约束求解（Sequential Impulse）、island 合并与睡眠 | P2 | ⬜ | `gvpe_core/profile.rs:17-19`（仅枚举值）；`world.rs:12,20-21` |
| FR-28-22 | 形状描述（Sphere、Box3、Plane）与 `BodySpec`、`RuntimeDescriptor` 构建器 | P1 | 🟡 | `gvpe_core/descriptor.rs:16-33,52,94,184,228`（构建器存在，步进路径不读取） |
| FR-28-23 | 描述符桥接到 `DynamicsWorld`；profile 的摩擦、恢复系数、刚度参与步进 | P1 | ⬜ | `world.rs:22`；`src/lib.rs:43-60`（参数字面量硬编码）；步进路径仅 `force.rs:61` 读取 profile 的阻尼 |
| FR-28-24 | 静态刚体与刚体删除；导出到前端 | P1 | 🟡 | 核心 `world.rs:168,185` 已实现；门面 `src/lib.rs` 未导出 |
| FR-28-25 | 确定性模式（`DeterminismMode`）与 `deterministic` 特性 | P2 | 🟡 | `descriptor.rs:243` 仅枚举；`gvpe_dynamics/mod.rs:59` 标为占位；步进无对应分支 |
| FR-28-26 | 世代句柄与 Slab 存储，检测失效句柄 | P0 | ✅ | `gvpe_core/handle.rs:17-21`；`gvpe_dynamics/world.rs:52`；`gvpe_memory/slab.rs:54` |
| FR-28-27 | 竞技场与对象池内存（Arena、Pool） | P2 | 🟡 | 类型存在（`gvpe_memory/arena.rs:33`、`pool.rs:26`），动力学与门面路径未引用 |
| FR-28-28 | WASM 产物构建并写入前端引用路径 | P0 | 🟡 | 构建写入 `frontend/public/wasm/`（`scripts/build-wasm.sh:87,101`）；前端引用 `src/lib/physis/`（`PhysisBackdrop.tsx:365`） |
| FR-28-29 | physis-wasm 单测在 CI 中执行 | P1 | ❓ | 配置见 `.github/workflows/ci.yml:180-210`，触发见 `scripts/ci/detect_changes.py:65`；最近一次运行结果未核实 |
| FR-28-30 | agent 角色物理与 `GameBackend` 集成点 | P2 | 🗑 | 随 `star-game` 移除，移除提交 `fb42a132`；`docs/features/F10-gamified-canvas.md:129`；设计来源 `docs/adr/0027-rust-pivot-agent-game.md:145-150` |
| FR-28-31 | 移植来源声明与 NOTICE 登记 | P1 | 🟡 | 头部声明 MIT OR Apache-2.0 与来源（`src/lib.rs:2-4`）；`NOTICE.md:77` 只登记 RustGameServer 一行 |
| FR-28-32 | 移植代码与上游版本可追溯，WASM 产物与源码一致 | P1 | ❓ | 三处来源互不一致（见 §8 第 19、20 项）；`physis_wasm_bg.wasm` 为 29,817 字节 |
| FR-28-33 | 前端背景与 HUD 的自动化测试 | P1 | ⬜ | 见 §7，前端无对应测试文件 |
| FR-28-34 | unsafe 与 lint 约束与仓库口径一致 | P1 | 🟡 | 有 `SAFETY` 标记（`gvpe_memory/arena.rs` 9 处）；但 crate 无 `[lints]` 继承（`crates/physis-wasm/Cargo.toml` 无该段），且含 `unsafe impl`（`gvpe_core/handle.rs:25-26`）；仓库口径见 `Cargo.toml:203-204` 与 `AGENTS.md:149` |

## 4. 设计

### 4.1 概念模型

三层结构:

- 内核层（Rust）：`gvpe_math`（向量、四元数、矩阵、变换、AABB）、`gvpe_core`（句柄、物理 profile、描述符）、`gvpe_memory`（Slab、Arena、Pool）、`gvpe_dynamics`（`DynamicsWorld`、`RigidBodyState`、积分器）。
- 门面层：`PhysisWorld` 持有一个 `DynamicsWorld` 与一个按创建顺序排列的 `Vec<BodyHandle>`（`src/lib.rs:21-25`），是唯一对外的 WASM 类型。
- 场景层：React 组件持有 Three.js 场景与一个 JS 侧的世界引用（`PhysisBackdrop.tsx:70`）。

对象映射: 一个图节点对应一个动态刚体，两者按节点顺序一一对应。`PhysisBackdrop.tsx:369` 按节点顺序 `spawn`，`:387` 以同一索引读取位置。边不参与物理，端点跟随两侧节点位置（`PhysisBackdrop.tsx:446-461`）。节点初始位置来自 worktree 环形布局与任务簇（`PhysisBackdrop.tsx:88-134`）。

设计意图（已退役）: `docs/adr/0027-rust-pivot-agent-game.md:145-150` 把 Physis 定义为 agent 角色物理（移动、碰撞、受击、物理查询），把 GVPE 定义为游戏运行时，并计划经 `star-game` 的 `GameBackend` trait 注入。`star-game` 已由 `fb42a132` 移除，该集成点不在当前设计内。当前代码中的 GVPE 指 physis-wasm 的物理内核命名（`crates/physis-wasm/Cargo.toml:8`："Physis GVPE physics engine WASM facade for Star 3D theme backdrop"）。

### 4.2 数据模型

Rust 内核:

| 类型 | 位置 | 字段或变体 | 说明 |
|---|---|---|---|
| `BodyHandle` | `gvpe_core/handle.rs:17-21` | `index: u32`、`generation: u32` | 世代句柄，POD 布局 |
| `RigidBodyState` | `gvpe_dynamics/state.rs:84-100` | `position`、`rotation`、`lin_vel`、`ang_vel`、`force`、`torque`、`inv_mass`、`inv_inertia_diag[3]` | 刚体状态；静态判断见 `state.rs:159` |
| `PhysicsProfile` | `gvpe_core/profile.rs:47-75` | `mass`、`friction`、`restitution`、`damping_linear`、`stiffness`、`solver_type`、`solver_iterations`、`approximation_level` 等 | 物理参数；步进路径只读取阻尼（`force.rs:61`） |
| `BodyEntry` | `gvpe_dynamics/world.rs:34-38` | `state`、`profile`、`island` | 世界内部条目，非公开类型 |
| `DynamicsWorld` | `gvpe_dynamics/world.rs:51-53` | `bodies: Slab<BodyEntry>`、`islands`、`gravity`、`stepper` | 动力学主控制器 |
| `TimeStepper` | `gvpe_dynamics/state.rs:52-58` | `SemiImplicitEuler`（默认）、`ExplicitEuler`、`Rk4` | 积分器选择 |
| `ShapeDesc` | `gvpe_core/descriptor.rs:21-33` | `Sphere`、`Box3`、`Plane` | 形状描述，未被世界读取 |
| `BodySpec`、`RuntimeDescriptor` | `gvpe_core/descriptor.rs:52,228` | 构建器产物与运行时描述符 | 未桥接到 `DynamicsWorld` |
| `DeterminismMode` | `gvpe_core/descriptor.rs:243` | 枚举 | 无行为 |
| `Vec3`、`Quat`、`Mat3`、`Transform`、`Aabb` | `gvpe_math/vec3.rs:19`、`quat.rs:19`、`mat3.rs:21`、`transform.rs:16`、`aabb.rs:16` | 数学类型 | 以 POD 形式实现 |
| `Slab<T>`、`Arena`、`Pool<T>` | `gvpe_memory/slab.rs:54`、`arena.rs:33`、`pool.rs:26` | 内存容器 | `Slab` 被世界使用；`Arena`、`Pool` 未被引用 |

前端:

| 类型 | 位置 | 说明 |
|---|---|---|
| `PhysisWorldWasm` | `PhysisBackdrop.tsx:29-37` | 对 WASM 类的本地接口，只声明所用方法 |
| `Node` | `PhysisBackdrop.tsx:75-81` | `id`、`role`（`worktree` / `task` / `agent`）、`label`、`seed`、`cluster` |
| 边 | `PhysisBackdrop.tsx:83` | `source`、`target`、`type`（`tree-task` / `agent-tree`） |
| 角色颜色令牌 | `PhysisBackdrop.tsx:41-50` | `ROLE_TOKEN` 从 CSS 变量取色，缺省为 `ROLE_FALLBACK` |
| store 切片 | `PhysisBackdrop.tsx:56-58`；`store.ts:405,411,412` | `workItems`、`worktrees`、`agentSessions` |

持久化: 两个组件不读写任何存储，物理状态只存在于内存中（`PhysisBackdrop.tsx` 与 `PhysisHud.tsx` 全文核对）。

### 4.3 接口

WASM 门面（`crates/physis-wasm/src/lib.rs`，JS 侧由 `frontend/src/lib/physis/physis_wasm.js` 绑定）:

| 导出 | Rust 位置 | 行为 | 异常路径 |
|---|---|---|---|
| `new PhysisWorld(gravity)` | `lib.rs:30-38` | 创建 `DynamicsWorld`，设置重力与 `SemiImplicitEuler` | `gravity` 长度小于 3 时直接索引越界 |
| `spawn(x, y, z, radius, mass)` | `lib.rs:42-73` | 生成动态刚体并返回索引；惯性为 `radius * radius * 0.4 * mass` | 失败返回 `usize::MAX`（`lib.rs:72`），调用方不检查（`PhysisBackdrop.tsx:369`） |
| `step(dt)` | `lib.rs:77-79` | 步进一次 | 错误被 `let _ =` 忽略（`lib.rs:78`） |
| `position(idx)` | `lib.rs:82-93` | 返回 `[x, y, z]` | 索引无效或错误时返回 `[0, 0, 0]` |
| `attract(idx, tx, ty, tz, k)` | `lib.rs:96-115` | 累加一个指向目标的力，大小受 `min(距离, 8)` 限制 | 索引无效或距离小于 0.001 时无操作 |
| `len()`、`is_empty()` | `lib.rs:117-124` | 刚体数量 | — |

未导出到 JS 的核心能力: `spawn_fixed`（`world.rs:168`）、`remove_body`（`world.rs:185`）、`set_gravity`（`world.rs:89`）、`set_stepper`（`world.rs:102`）、`body_mut`（`world.rs:208`）。`inner()`（`lib.rs:126-131`）只供 Rust 侧使用。

JS 模块: `physis_wasm.js` 导出 `PhysisWorld` 类，并以 `export { initSync, __wbg_init as default }` 暴露初始化函数（`physis_wasm.js:267`）。前端通过动态导入使用（`PhysisBackdrop.tsx:365`）。

窗口事件:

| 事件 | 派发 | 监听 | 负载 |
|---|---|---|---|
| `physis-burst` | `SideChatPanel.tsx:133` | `PhysisBackdrop.tsx:539`；`PhysisHud.tsx:44` | 可选 `detail: {x, y, z}`（`PhysisBackdrop.tsx:527-531`） |
| `pointermove`、`pointerdown` | 浏览器 | `PhysisBackdrop.tsx:537-538`；`PhysisHud.tsx:43` | 指针坐标经 `screenToWorld`（`PhysisBackdrop.tsx:504-511`）换算 |
| `resize` | 浏览器 | `PhysisBackdrop.tsx:547` | 画布尺寸 |

REST 与路由: 无。`frontend/src/proxy.ts:39` 的匹配规则排除了 `physis` 路径段；`frontend/src` 中没有对 `/physis/` 路径的引用。

Rust 内核公开 API（`gvpe_dynamics/world.rs`）: `new`（:67）、`set_gravity`（:89）、`set_stepper`（:102）、`spawn_dynamic`（:139）、`spawn_fixed`（:168）、`remove_body`（:185）、`body`（:200）、`body_mut`（:208）、`step`（:253）。

### 4.4 状态机与关键流程

背景层生命周期:

| 状态 | 进入条件 | 行为 | 出口 |
|---|---|---|---|
| 未挂载 | `resolvedTheme !== "physis"` | 组件返回 `null`（`PhysisBackdrop.tsx:576`） | 主题切换为 physis |
| 构建场景 | 效果函数执行（依赖 `[resolvedTheme, worktrees, workItems, agentSessions]`，`:574`） | 按 store 数据构图（`:82-151`），创建 Three.js 场景与渲染器（`:156-160`） | 动态导入 WASM |
| WASM 加载 | `await import(...)`（`:365`） | 构造 `PhysisWorld`（`:367`），按节点 `spawn`（`:369`） | 运行或静态 |
| 运行 | `requestAnimationFrame(tick)`（`:377`） | 两次 `step(dt / 2)`（`:382-383`），同步节点位置（`:387`），更新边与粒子、光晕、光源（`:446-492`），渲染（`:495`） | 卸载或数据变化 |
| 静态 | 减少动效（`:376`）或加载失败（`:497-501`） | 仅渲染一帧 | 卸载或数据变化 |
| 卸载 | 效果清理函数（`:549-572`） | 取消动画帧，移除监听，释放几何体、材质、渲染器 | — |

每帧步骤（运行状态）:

1. `dt = min(真实间隔, 0.05)`（`PhysisBackdrop.tsx:379`）。
2. 对世界执行两次 `step(dt / 2)`（`:382-383`）。
3. 逐节点读取位置并同步到场景组（`:387`）。
4. 节点低于 `y = -8` 时朝 `(x, 8, z)` 施加吸引（`:429`）。
5. 冲击波在 0.8 秒内对节点施加径向吸引（`:437-438`），过期后移除（`:443`）。
6. 边端点跟随节点，流动粒子沿边移动（`:446-461`）。

背景层状态矩阵:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | physis 主题且 WASM 初始化成功 | 节点按物理步进运动，指针与冲击可作用 | 🟡 初始化缺失（FR-28-09），当前代码路径不会进入此状态 |
| 加载 | 动态导入进行中 | 场景已创建，尚无运动；没有加载指示 | 🟡 无加载指示 |
| 空 | store 中无 worktree、task、agent | 只有背景；HUD 计数为 0；无文案 | 🟡 无空状态文案（FR-28-18） |
| 错误 | WASM 加载或构造失败 | 静态一帧，控制台告警（`:499`） | ✅ 退化路径存在；按静态核对它即为默认路径（见 FR-28-09） |
| 未授权 | 不适用（纯视觉层，无授权数据） | — | — |
| 未接入 | 数据未接通 | 应显示未接入状态（`AGENTS.md:22`） | ⬜ 未定义未接入态 |
| 禁用 | 减少动效或非 physis 主题 | 静态一帧（`:376`）或不渲染（`:576`） | ✅ |

交互:

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 指针移动 | 世界已创建（`:514`） | 每 3 个节点朝指针世界坐标吸引，力系数 0.12（`:515-518`） | `attract` | 🟡 依赖 FR-28-09 |
| 指针按下 | 世界已创建（`:522`） | 在指针位置加入冲击波，最多 6 个（`:524-525`） | JS 数组 `shocks` | 🟡 依赖 FR-28-09 |
| 指针按下（窗口内任意位置） | physis 主题 | 连击 +1，300 毫秒脉冲，200 毫秒闪烁（`PhysisHud.tsx:35-41`，监听见 `:43`） | React state | ✅ |
| 发送消息 | 任意主题 | 派发 `physis-burst`（`SideChatPanel.tsx:133`） | window 事件 | ✅ |
| 接收 `physis-burst` | physis 主题 | 背景冲击（无负载时随机位置，`:527-535`）；HUD BURST +1（`PhysisHud.tsx:44`） | window 事件 | 🟡 背景部分依赖 FR-28-09；HUD ✅ |
| 切换到 physis | 主题系统 | 挂载背景与 HUD | next-themes | ✅ |
| 切换到其他主题 | — | 清理函数释放资源，组件返回 `null` | — | ✅（`:549-572,576`） |

数据变化会使效果函数重新执行，并重建场景、渲染器与 WASM 世界（`PhysisBackdrop.tsx:574`）。

### 4.5 权限与安全

- 无鉴权面。背景与 HUD 是纯前端视觉层，不发起网络请求；WASM 通过同源 `new URL('physis_wasm_bg.wasm', import.meta.url)` 加载（`physis_wasm.js:254`）。
- 不携带租户标识或凭据。节点标签取自 `wt.name`、`wi.key`、`ag-` 前缀的会话标识（`PhysisBackdrop.tsx:101,117,141`），仅用于绘制。
- 指针事件与 `physis-burst` 的数值负载未做有限性校验（`PhysisBackdrop.tsx:527-531`）；非有限值可能进入吸引计算，且 `step` 的错误被忽略（`lib.rs:78`）。
- 可访问性: 背景 `aria-hidden="true"` 且 `pointer-events-none`（`PhysisBackdrop.tsx:582-583`），不拦截页面交互；HUD 同样 `pointer-events-none`（`PhysisHud.tsx:60`）。减少动效偏好见 FR-28-14。
- 内核安全: `crates/physis-wasm` 含 `unsafe`（`gvpe_memory/arena.rs:42-43,69` 等，以及 `gvpe_core/handle.rs:25-26`、`gvpe_math/*.rs` 的 `unsafe impl Pod`）。workspace 规则 `unsafe_code = "forbid"` 位于 `Cargo.toml:203-204`，但该 crate 没有 `[lints]` 继承，且仓库守门口径为 0 unsafe（`AGENTS.md:149`）。该冲突记入 §6。
- 许可: 头部声明移植自 MIT OR Apache-2.0 的源仓（`src/lib.rs:1-4`）；`NOTICE.md:77` 没有对应登记行。

### 4.6 依赖关系

| 依赖 | 用途 | 状态 | 证据 |
|---|---|---|---|
| `wasm-bindgen` 0.2 | 门面导出与 JS 绑定 | ✅ | `crates/physis-wasm/Cargo.toml:15` |
| `thiserror`（workspace） | 错误类型 | ✅ | `Cargo.toml:16` |
| `bytemuck` 1 | 手写 `unsafe impl Pod` 所依赖的 trait | 🟡 | `Cargo.toml:17`；`gvpe_core/handle.rs:25-26` |
| `proptest` 1（dev） | 数学属性测试 | ✅ | `Cargo.toml:20`；`gvpe_math/tests.rs:27` |
| `three` ^0.187.0 | 背景渲染 | ✅ | `frontend/package.json:47`；`PhysisBackdrop.tsx` 直接使用 Three.js API |
| `next-themes` | 主题门控 | ✅ | `PhysisBackdrop.tsx:61`；`PhysisHud.tsx:34` |
| zustand store | 节点数据 | ✅ | `PhysisBackdrop.tsx:56-58`；`store.ts:405,411,412` |
| 主题令牌 `readThemeRgb` | 角色颜色 | ✅ | `frontend/src/lib/theme/themeTokens.ts:37` |
| `wasm-pack`、`scripts/build-wasm.sh` | 产物构建 | 🟡 | `scripts/build-wasm.sh:87-101`（输出目录与前端引用不一致） |
| `.github/workflows/wasm-build.yml` | 编译与测试检查 | ❓ | 运行状态未核实（见 §7） |
| `.github/workflows/ci.yml` `rust-test-workspace` | workspace 单测 | ✅ | `ci.yml:180-210`，触发见 `scripts/ci/detect_changes.py:65` |

4.7 页面设计: 本功能无独立页面，入口见 physis 主题切换器（`frontend/src/components/AppHeader.tsx:142` 的 `ThemeSwitcher`）。

## 5. 当前实现

| 模块 | 路径 | 状态 | 证据 |
|---|---|---|---|
| GVPE 数学 | `crates/physis-wasm/src/gvpe_math/` | ✅ | `vec3.rs:19`、`quat.rs:19`、`mat3.rs:21`、`transform.rs:16`、`aabb.rs:16`；60 个测试 |
| GVPE 核心类型与句柄 | `crates/physis-wasm/src/gvpe_core/` | ✅ | `profile.rs:47-75`、`handle.rs:17-21`；43 个测试 |
| GVPE 描述符 | `crates/physis-wasm/src/gvpe_core/descriptor.rs` | 🟡 | 构建器与校验存在（`:94,184`）；未被世界读取（`world.rs:22`） |
| GVPE 内存 | `crates/physis-wasm/src/gvpe_memory/` | 🟡 | `slab.rs:54` 被世界使用（`world.rs:52`）；`arena.rs:33`、`pool.rs:26` 未接入；22 个测试 |
| GVPE 动力学主控制器 | `crates/physis-wasm/src/gvpe_dynamics/world.rs` | ✅ | `:51,67,89,139,168,185,200,208,253` |
| 积分器与阻尼 | `crates/physis-wasm/src/gvpe_dynamics/step.rs`、`force.rs` | ✅ | `step.rs:31,53,75,110,143,150,160`；`force.rs:43,61`；15 + 4 个测试 |
| 接触、约束求解、island 合并与睡眠 | — | ⬜ | `world.rs:12,16-22`；`profile.rs:17-19`（仅枚举） |
| WASM 门面 | `crates/physis-wasm/src/lib.rs` | ✅ | `:21-131`；2 个测试（`:139,153`） |
| JS 绑定（运行时引用副本） | `frontend/src/lib/physis/` | 🟡 | `physis_wasm.js:48-54,163-166,243,267`；`physis_wasm_bg.wasm` 29,817 字节 |
| JS 绑定（冗余副本） | `frontend/public/physis/` | 🟡 | 与运行时副本内容相同（blob 一致），无代码引用 |
| 构建脚本 | `scripts/build-wasm.sh` | 🟡 | 输出到 `frontend/public/wasm/`（`:87,101`） |
| CI 配置 | `.github/workflows/wasm-build.yml`、`.github/workflows/ci.yml` | ❓ | `wasm-build.yml:68-70,96-98`；`ci.yml:199-210` |
| 节点-边背景 | `frontend/src/components/effects/PhysisBackdrop.tsx` | 🟡 | 图构建 ✅（`:82-151`）；WASM 运动 🟡（`:365-367`） |
| 游戏化 HUD | `frontend/src/components/effects/PhysisHud.tsx` | ✅ | `:23-60`；计数与背景不一致（见 §6） |
| 全局挂载 | `frontend/src/components/AppShell.tsx` | ✅ | `:22-23,38-39` |
| 主题注册与切换 | `frontend/src/lib/theme/types.ts`、`components/theme/ThemeProvider.tsx`、`ThemeSwitcher.tsx`、`components/AppHeader.tsx` | ✅ | `types.ts:10,272-277`；`ThemeProvider.tsx:31`；`ThemeSwitcher.tsx:54`；`AppHeader.tsx:142` |
| 主题样式 | `frontend/src/app/globals.css` | ✅ | `:637-660,1678-1740` |
| 聊天事件桥 | `frontend/src/components/chat/SideChatPanel.tsx` | ✅ | `:131-133` |
| 动效偏好 | `PhysisBackdrop.tsx`、`PhysisHud.tsx` | ✅ | `:69,376`；`PhysisHud.tsx:149-151` |
| 画布游戏碰撞（范围外） | `docs/features/F10-gamified-canvas.md` §5 | — | 独立实现，不属于本功能 |
| 同名跨仓 RPC PoC（范围外） | `crates/star-dispatcher/src/cross_repo.rs` | 🟡 | 进程内桩，`:95,203` |
| 项目清单条目 | `crates/star-cli/src/commands/project.rs:48-50` | 🟡 | 静态列表；描述与 crate 不符（见 §6） |
| `star-game` 与 `GameBackend` | 已移除 | 🗑 | `fb42a132`；`docs/features/F10-gamified-canvas.md:129`；`Cargo.toml:144` 为残留注释 |

## 6. 差距与后续

| 差距 | 影响 | 闭合它的下一步 |
|---|---|---|
| WASM 未初始化（FR-28-09） | 物理步进不运行；背景为静态图；HUD 仍显示 NODES、COMBO、BURST | 在 `PhysisBackdrop.tsx:365` 与 `:367` 之间调用 `await mod.default()` 或 `initSync`；补组件测试断言构造成功 |
| 文档声称"球体碰撞"，代码无碰撞（FR-28-20） | 使用者误判物理能力 | 修正 `src/lib.rs:20` 与 `physis_wasm.d.ts:5` 的说明；若需要碰撞，按 `world.rs:19` 的约束求解设计实现接触响应 |
| 描述符未桥接，profile 的摩擦、恢复系数未参与步进（FR-28-22、FR-28-23） | 形状与物性参数对结果无影响 | 实现 `BodySpec` 到 `DynamicsWorld` 的桥接，或删除未使用的描述符 API |
| 构建输出与前端引用路径不一致（FR-28-28） | 重建后前端不更新；产物没有可靠的再生成路径 | 把构建脚本输出改到 `frontend/src/lib/physis/`，或修改前端导入路径；CI 比对已提交产物与构建产物的哈希 |
| 来源与产物版本不可追溯（FR-28-32） | 无法证明移植代码与上游一致 | 在 `NOTICE.md` 与 crate 头部记录上游提交；重建 WASM 并记录哈希；统一来源记录（见 §8 第 19、20 项） |
| `NOTICE.md` 没有 physis 登记行（FR-28-31） | 归属义务没有清单可查 | 在 `NOTICE.md` 的适配归属表增加 physis-wasm 行；确认许可证文件与头部声明满足 MIT OR Apache-2.0 的保留义务 |
| unsafe 与 lint 口径不一致（FR-28-34） | 与仓库 0 unsafe 守门口径冲突 | 决定：继承 workspace lint 并替换 `unsafe impl Pod` 为派生实现；或在 `AGENTS.md` 中登记例外并逐处核对 `SAFETY` 注释 |
| 存在未接入的内存容器（FR-28-27） | 死代码面增大 | 删除 `Arena`、`Pool`，或在世界中接入并补测试 |
| 前端没有测试（FR-28-33） | 主题回归无法被发现 | 新增组件测试（模拟 WASM 模块），并增加 physis 主题的截图检查 |
| 数据变化重建整个 WebGL 场景与 WASM 世界（`PhysisBackdrop.tsx:574`） | 性能抖动，上下文反复创建 | 把场景生命周期与数据更新分离，数据变化时更新位置而非重建 |
| 空数据无空状态（FR-28-18） | 首次加载只见空背景，HUD 显示 0，未体现未接入态 | 增加空状态文案，并遵循 `AGENTS.md:22` 对未接入功能的显示要求 |
| HUD 计数与背景截取不一致（`PhysisHud.tsx:53` 对比 `PhysisBackdrop.tsx:88,108,134`） | HUD 数字与图中节点数不符 | 把节点选择提取为共享函数，HUD 与背景使用同一结果 |
| 指针与 `physis-burst` 的负载未校验（`PhysisBackdrop.tsx:527-531`） | 非有限值进入吸引计算 | 对 `x`、`y`、`z` 做有限性检查，非法值丢弃 |
| `spawn` 失败返回值未检查（`PhysisBackdrop.tsx:369`，`lib.rs:72`） | 索引错位时静默出错 | 检查返回值，遇到 `usize::MAX` 时跳过该节点并记录 |
| `step`、`position` 的错误被忽略（`lib.rs:78-93`） | 错误不可见 | 让门面返回 `Result`，在前端记录告警 |
| 确定性模式、约束求解、island、睡眠未实现（FR-28-21、FR-28-25） | 无法做可复现的模拟 | 按需求决定是否实现；未实现前保持 ⬜ |
| agent 角色物理与 `GameBackend` 已退役（FR-28-30） | 设计意图没有承载 | 若要恢复，需新的 ADR 与新集成点；否则在 `docs/adr/0027-rust-pivot-agent-game.md` 标注退役 |
| 项目清单描述 "C ABI" 与 crate 不符（`star-cli/.../project.rs:50`） | 误导使用者 | 修正描述为 wasm-bindgen 门面，或说明其静态列表性质 |
| 同名跨仓 RPC PoC（`cross_repo.rs:95`） | 与物理引擎命名冲突 | 重命名或在文档中标注为远程任务运行时 PoC |
| REVIEW 与 INTEGRATION-MAP 文档滞后（`REVIEW-2026-11-14-IMPLEMENTATION.md:31,74`；`INTEGRATION-MAP-GITHUB-REPOS-001.md:29`） | 文档状态与代码不一致 | 回写 Physis 状态与产物大小（当前代码为 29,817 字节） |
| CI 最近一次运行结果未核实（FR-28-29） | 不知道 physis 单测是否通过 | 查看 `rust-test-workspace` 最近一次运行的 physis-wasm 结果 |

## 7. 验收与测试

### 7.1 现有测试

| 位置 | `#[test]` 数量 | 覆盖 |
|---|---|---|
| `crates/physis-wasm/src/gvpe_core/tests.rs` | 43 | 核心类型、描述符构建与 profile 校验 |
| `crates/physis-wasm/src/gvpe_math/tests.rs` | 60 | 数学不变量，含 proptest（`:27`、`:576`） |
| `crates/physis-wasm/src/gvpe_memory/tests.rs` | 22 | Slab、Arena、Pool |
| `crates/physis-wasm/src/gvpe_dynamics/tests.rs` | 15 | 动力学步进 |
| `crates/physis-wasm/src/gvpe_dynamics/force.rs` | 4 | 重力与阻尼 |
| `crates/physis-wasm/src/lib.rs` | 2 | 门面：自由落体（`:139`）、吸引子（`:153`） |
| 合计 | 146 | — |

CI 覆盖: `.github/workflows/ci.yml:199-210` 的 `rust-test-workspace` 运行 `cargo test --workspace --exclude star-desktop --lib`，physis-wasm 是 workspace 成员（`Cargo.toml:75`）。该作业在 `crates/*` 有改动时运行（`ci.yml:180-186`；`scripts/ci/detect_changes.py:65`）。`ci.yml:200-205` 的注释记录了一次 2026-11-13 的运行结果，本基线未复核。`.github/workflows/wasm-build.yml:96-98` 也会运行 `cargo test --lib`，但该工作流在 `:68-70` 的 wasm32 编译检查失败时不会执行到测试步骤，其头部记录了自 2026-10-11 起的失败（`wasm-build.yml:1-12`）。

前端测试: 对 `frontend` 下全部测试与 e2e 文件检索 `PhysisBackdrop`、`PhysisHud`、`physis-backdrop`、`physis-hud`、`physis-burst` 与主题标识 `physis`，没有任何测试引用；只有组件与样式文件本身出现。

### 7.2 已核对的内容

- 内核公开 API 与测试覆盖的对应关系（§5 与 §7.1）。
- 前端 WASM 初始化缺口（FR-28-09），依据是 `physis_wasm.js:48-51` 的构造函数直接访问模块级变量 `wasm`（`:163-166` 仅在 `__wbg_finalize_init` 中赋值），而 `PhysisBackdrop.tsx:364-367` 没有调用 `default` 或 `initSync`。按静态核对，构造会抛出异常，被 `:364` 的 `try` 捕获，进入静态分支（`:497-501`）。

### 7.3 未验证的内容

- 未运行 `cargo test`，未在浏览器中打开 physis 主题；WASM 运行时行为、视觉效果与帧率均未核实。
- 未核对已提交的 WASM 二进制与 `crates/physis-wasm` 源码的一致性（FR-28-32）。
- 未核对 CI 最近一次运行的结果（FR-28-29）。
- `docs/reports/benchmarks/rust-pivot-v0.1.md:70` 的"10K 实体 60fps"目标属于已退役的 `star-game`，不适用于当前 physis-wasm。

验证方式（供维护者确认）: 运行 `cargo test -p physis-wasm --lib`；运行 `bash scripts/build-wasm.sh physis-wasm` 后比对产物哈希；在浏览器中打开 physis 主题，检查控制台是否出现 `PhysisBackdrop: wasm load failed, static render`。

## 8. 来源与裁决

| 源文档 | 吸收内容 | 与代码或其他源的差异 | 裁决 |
|---|---|---|---|
| 1. `crates/physis-wasm/**`（`Cargo.toml`、`src/lib.rs`、`gvpe_*/*.rs`） | 全部实现清单、API、测试计数 | — | 代码为准，是当前状态的唯一依据 |
| 2. `frontend/src/lib/physis/*`、`frontend/public/physis/*` | JS 绑定、类型声明、WASM 二进制 | 两副本内容相同（`physis_wasm.js` 哈希 `23f47474…`，WASM 哈希 `6af8c51b…`）；`public` 副本无代码引用 | 以 `src` 副本为运行时引用；`public` 副本记为冗余 |
| 3. `frontend/src/components/effects/PhysisBackdrop.tsx`、`PhysisHud.tsx` | 背景与 HUD 的设计说明（`PhysisBackdrop.tsx:13-23`；`PhysisHud.tsx:11-19`） | 说明写"物理驱动运动"，但 WASM 未初始化；HUD 计数与背景截取不一致 | 代码为准；差距入 §6 |
| 4. `frontend/src/components/AppShell.tsx`、`chat/SideChatPanel.tsx`、`theme/*`、`lib/theme/types.ts`、`lib/theme/themeTokens.ts`、`app/globals.css`、`components/AppHeader.tsx`、`proxy.ts` | 挂载、事件、主题注册与样式 | — | 采纳 |
| 5. `frontend/src/components/effects/AnimeCelShaderCanvas.tsx`、`TacticalCore3D.tsx` | physis 作为调色板分支（`AnimeCelShaderCanvas.tsx:1009-1011`；`TacticalCore3D.tsx:142,705`） | 不含物理 | 不属于本功能，记为调色板消费者 |
| 6. `frontend/src/lib/store.ts` | 空初始状态与"诚实空状态"注释（`:393-412`） | 背景层与 HUD 无对应空状态呈现 | 采纳为数据来源；差距入 §6 |
| 7. `frontend/src/lib/seed.ts` | 演示项目"Physis / GVPE"（`:47`）、`physis-3d` lane（`:200`）、仓库与集成示例（`:286,343`） | store 已不再喂 seed（`store.ts:393-395`） | 演示数据，不作为事实来源 |
| 8. `.github/workflows/wasm-build.yml` | 构建与测试步骤（`:20-30,68-74,79,96-105`） | 头部称提交二进制的步骤已移除（`:14`）；输出目录为 `frontend/public/wasm/` | 采纳为构建事实；路径不一致入 §6 |
| 9. `scripts/build-wasm.sh` | 输出到 `frontend/public/wasm/`（`:14-17,87,99-101`） | 前端引用 `src/lib/physis/`（`PhysisBackdrop.tsx:365`） | 代码为准 |
| 10. `.github/workflows/ci.yml`、`scripts/ci/detect_changes.py` | workspace 单测与触发规则（`ci.yml:27-32,180-210`；`detect_changes.py:49-65`） | 2026-11-13 运行记录为注释，未复核 | 采纳触发规则；运行结果记为 ❓ |
| 11. `Cargo.toml`（workspace） | 成员（`:75`）、lint 规则（`:203-204`）；`:144` 为 star-game 残留注释 | — | 代码为准 |
| 12. `NOTICE.md` | 本机项目适配归属表（`:77`） | 无 physis 行 | 差距入 §6 |
| 13. `AGENTS.md` | 未接入状态规则（`:22`）、商业开源依赖约束（`:34`）、0 unsafe 守门（`:149`） | 与 physis-wasm 的 unsafe 与 lint 口径不一致 | 作为约束来源；差距入 §6 |
| 14. `docs/adr/0027-rust-pivot-agent-game.md` | Physis 与 GVPE 的定义、GameBackend 集成点（`:15,145-150,242,251,291`） | GVPE 定义为游戏运行时，与 crate 的物理内核命名冲突；`star-game` 已移除 | 当前以代码为准；GameBackend 标 🗑；GVPE 含义记为历史设计意图 |
| 15. `docs/plans/plan-032-rust-pivot-agent-game.md` | star-game PoC 与 Physis mock backend 计划（`:91,95,196,216,311,356`） | 引用的 `ce38e8a` 与 `star-game` 同随 `fb42a132` 退役 | 标 🗑 |
| 16. `docs/features/F10-gamified-canvas.md` | `star-game` 与 GameBackend 退役记录（`:129`） | — | 采纳 🗑 判断 |
| 17. `docs/features/F14-prototype.md` | Physis 3D 物理为范围外后续集成项（`:17`） | — | 采纳为范围外 |
| 18. `docs/architecture/2026-11-15-lane-workspace/REVIEW-2026-11-14-IMPLEMENTATION.md` | physis-wasm 146 个测试（`:31`，与代码一致）；"51KB"与"已闭环"（`:31`）；文档滞后（`:74`） | "51KB" 与代码产物 29,817 字节不符 | 测试数采纳；大小与闭环状态以代码为准 |
| 19. `crates/physis-wasm/src/lib.rs:2-4`（头部） | 移植来源 `E:\Physis @ dev 3e2cf93` | 与第 20、21 项的来源路径互不一致 | 作为移植来源的唯一声明；版本可追溯入 FR-28-32 |
| 20. `docs/design/DD-RUST-SERVER-REUSE-001.md:23` | `D:/Physis` @ `72ac7a8e`，MIT OR Apache-2.0，物理引擎而非服务端 | 与第 19 项 `3e2cf93` 不同 | 来源冲突，入 FR-28-32 |
| 21. `docs/reviews/WBS-RUST-SERVER-REUSE-INVENTORY-20261026.md:79` | `D:\Physis` HEAD `bf5e3fd`，Rust 1.75 | 与第 19、20 项均不同 | 来源冲突，入 FR-28-32 |
| 22. `docs/architecture/2026-11-14-github-integration/INTEGRATION-MAP-GITHUB-REPOS-001.md:29,42` | Physis 为 GemArc 3D 物理原型，本地未检出 | 与第 19 项的源仓路径不同 | 作为来源线索，不作为版本依据 |
| 23. `docs/plans/plan-031-post-v0994-reassessment.md:30` | 禁止 Physis、GVPE 双向同步 | — | 采纳为范围外 |
| 24. `docs/requirements/SRS-STAR-CANVAS-GAME-001.md:226,323`、`docs/design/BD-STAR-CANVAS-GAME-001.md:68`、`docs/design/DD-STAR-CANVAS-GAME-001.md:71` | 画布游戏不含物理引擎，使用简化碰撞 | — | 采纳为范围外 |
| 25. `docs/reports/PHASE-DELIVERY-SYNC-20261118.md:39,96`（组件清单与测试计数） | 3D 特效组件清单，含 PhysisBackdrop 与 PhysisHud | 报告的测试计数在前端无对应测试文件；未采纳 | 清单采纳；测试计数不采纳 |
| 26. `docs/reports/PHASE-P4-H2-IMPL-REPORT.md:19,46,105`、`crates/star-dispatcher/src/cross_repo.rs:3,95,203`、`crates/star-dispatcher/proto/langgraph_cross_repo.proto` | 同名 Physis 远程任务 RPC 的进程内 PoC | 与物理引擎无关 | 范围外，记为命名冲突 |
| 27. `crates/star-cli/src/commands/project.rs:48-50` | 项目清单"Physis Rust physics engine (C ABI)" | crate 无 `extern "C"`，实际为 wasm-bindgen | 代码为准；入 §6 |
| 28. `docs/architecture/2026-09-03-langgraph/01-requirements.md:356,432,595`（及同目录 02、03） | 跨仓 Physis/RGS RPC 的 v0.3 计划 | 同第 26 项 | 范围外 |
| 29. `docs/reports/benchmarks/rust-pivot-v0.1.md:70,195` | 10K 实体 60fps 目标，mock backend 记录 | 目标属于已退役的 `star-game` | 标 🗑 |
| 30. `frontend/package.json:24,47` | 依赖版本 | — | 采纳 |
| 31. `docs/adr/0028-mavis-takeover-agent.md:11,56,68`、`docs/requirements.md:2199`、`.env.example:72` | 跨项目列表与租户标识 | 与物理实现无关 | 不采纳 |
| 32. `docs/features/F17-settings-capabilities.md` | 检索主题相关条目 | 无条目 | 不采纳，无入口 |
| 33. `scripts/automation/patch_h2.py`、`docs/automation-design.md`、`frontend/README.md:32`、`frontend/e2e/canvas-view.spec.ts` | 同名 PoC 的生成脚本；项目键 `PHYSIS-`；演示文本 | 与物理实现无关 | 不采纳 |
| 34. 其余关键词命中（`docs/` 中的 `PHYSIS-` 项目键、`tenant-physis-corp`、`prj-physis`、`acme/physis`、`Physis Sprint` 文本） | 项目键与测试夹具 | 与物理实现无关 | 不采纳 |
