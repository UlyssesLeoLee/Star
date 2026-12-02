# G14 主题与视觉

> 状态摘要: 前端提供 6 套内置主题（dark、light、charisma、shanghai、cel、physis）的切换、CSS 令牌、顶栏切换器与用户菜单双档切换，主题状态由 next-themes 维护并写入 `<html>` class；christmas 已退役，已存储的该值迁移为 light。其中 `physis`（Physis 3D 图论）在 2026-12-02 升级为参考 `E:\GOSKernel` 的立体图论构造壳层（`frontend/src/lib/graph3d/graphTheory.ts`、`PhysisBackdrop` PBR 球体与悬链线渲染、`PhysisHud` 三轴 Gizmo + 4 种拓扑构造透镜 + 底栏命令条，以及 `stage`/`split`/`universe` 三态空间工作台）。后端 `domain-theme` 具备聚合、服务、端口与错误映射，但无生产仓储适配器、REST 路由或前端 API 客户端，三层解析为占位实现，个人与租户主题未持久化。

> 代码基线: 68ac4b8f; 核对方法: git reads at the baseline (paths and grep); 核对日期 2026-12-01.

## 1. 目标与边界

### 1.1 目标

- 为 Star 前端提供可切换的多套视觉主题，切换不刷新页面，切换状态跨刷新保留。
- 以 CSS 自定义属性（设计令牌）作为颜色、阴影、圆角、间距的运行时来源；Tailwind 工具类与 Three.js 效果读取同一套令牌。
- 以 `domain-theme` 提供三层作用域（Personal > Tenant > Global）的领域模型、不变量与端口，为个人与租户主题的保存与解析提供后端契约。

### 1.2 范围内 / 范围外

| 范围 | 内容 |
|---|---|
| 范围内 | 主题枚举与调色板（`frontend/src/lib/theme/types.ts`）；next-themes 包装（`frontend/src/components/theme/ThemeProvider.tsx`）；顶栏主题切换器（`frontend/src/components/theme/ThemeSwitcher.tsx`）；用户菜单主题块（`frontend/src/components/UserMenu.tsx`）；全局 CSS 令牌与主题覆盖（`frontend/src/styles/theme.css`、`frontend/src/app/globals.css`）；Tailwind 令牌映射（`frontend/tailwind.config.ts`）；Three.js 取色工具（`frontend/src/lib/theme/themeTokens.ts`）；`domain-theme` 领域模型、不变量、端口与错误映射 |
| 范围外 | 用户身份与租户隔离（读取自 `domain-identity` / `domain-tenant`）；字体文件的授权与分发；页面级布局（见各页面功能）；图表配色（见数据可视化相关功能）；Mod 目录的安装与运行时（见设置功能） |

## 2. 用户与场景

| 角色 | 场景 |
|---|---|
| 登录用户 | 在顶栏图标下拉中选择主题；按 `Cmd/Ctrl+Shift+T` 按 `THEMES` 顺序循环切换 |
| 登录用户（用户菜单） | 在用户菜单的主题引擎块中切换暗色 / 亮色两档 |
| 产品与设计 | 维护 `THEMES` 调色板与 CSS 令牌；按主题校验对比度与风格特征 |
| 后端与平台 | 在 `domain-theme` 中维护主题定义、三层解析与写入权限（接口尚未对外暴露） |

## 3. 需求

优先级说明: P0 = 当前前端已依赖的核心能力；P1 = 设计要求且应在近期闭合；P2 = 设计意图或后续扩展。

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-14-01 | 内置 6 套主题（dark、light、charisma、shanghai、cel、physis）各有完整颜色、间距、圆角令牌 | P0 | ✅ 已实现 | `frontend/src/lib/theme/types.ts:212-267`（`THEMES`）；调色板 `frontend/src/lib/theme/types.ts:52-169`；间距 `frontend/src/lib/theme/types.ts:172-181`；圆角数组 `frontend/src/lib/theme/types.ts:183-210`；完整性断言 `frontend/src/lib/theme/__tests__/types.test.ts:37-43` |
| FR-14-02 | christmas 作为内置主题退役 | P1 | 🗑 已退役 | `frontend/src/lib/theme/types.ts:212-267` 的 `THEMES` 不含 christmas；`frontend/src/lib/theme/__tests__/types.test.ts:28-30`（断言列表不含 christmas 且 `getTheme("christmas")` 为 undefined）；`christmas` 字符串的最近一次前端改动为提交 `1dc7588b`（`git log -S '"christmas"' -- frontend/src/lib/theme/types.ts`） |
| FR-14-03 | 已存储的退役主题值迁移为默认主题 `light` | P1 | ✅ 已实现 | `frontend/src/components/theme/ThemeProvider.tsx:40-51`（`RetiredThemeMigration`）；`frontend/src/components/theme/ThemeProvider.test.tsx:31-42` |
| FR-14-04 | 主题在 `<html>` 上以 class 生效，不跟随系统配色 | P0 | ✅ 已实现 | `frontend/src/components/theme/ThemeProvider.tsx:59-61`（`attribute: "class"`、`enableSystem: false`） |
| FR-14-05 | 主题持久化到 `localStorage`，键名 `star-theme` | P0 | ✅ 已实现 | `frontend/src/components/theme/ThemeProvider.tsx:62`（`storageKey: "star-theme"`）；`frontend/src/components/UserMenu.tsx:62,83,87` |
| FR-14-06 | 切换主题不刷新页面 | P0 | ✅ 已实现 | `frontend/src/components/theme/ThemeSwitcher.tsx:93-96`（`setTheme`）；`frontend/src/components/UserMenu.tsx:78-89`（直接改 class，代码中无 reload 调用） |
| FR-14-07 | 顶栏主题切换器：图标按钮 + 下拉列出全部主题，当前项高亮 | P0 | ✅ 已实现 | `frontend/src/components/theme/ThemeSwitcher.tsx:72-110`；挂载于 `frontend/src/components/AppHeader.tsx:144`；`AppHeader` 由 `frontend/src/components/AppShell.tsx:48-50` 挂载 |
| FR-14-08 | 键盘 `Cmd/Ctrl+Shift+T` 按 `THEMES` 顺序循环切换 | P1 | ✅ 已实现 | `frontend/src/components/theme/ThemeSwitcher.tsx:36-47` |
| FR-14-09 | 首屏避免主题闪烁：HTML 抑制水合告警，切换器未挂载前显示占位 | P0 | ✅ 已实现 | `frontend/src/app/layout.tsx:75`（`suppressHydrationWarning`）；`frontend/src/components/theme/ThemeSwitcher.tsx:49-57`（skeleton） |
| FR-14-10 | 用户菜单提供暗色 / 亮色双档切换 | P1 | 🟡 部分实现 | `frontend/src/components/UserMenu.tsx:160-199`（仅两档）；选择逻辑 `frontend/src/components/UserMenu.tsx:78-89` 绕过 next-themes，见 GAP-14-01 |
| FR-14-11 | 全部内置主题的基础颜色在 `:root`、`.dark` 与各主题选择器上覆盖（含 physis） | P0 | ✅ 已实现 | `frontend/src/styles/theme.css:22`（`:root`）；`frontend/src/styles/theme.css:146`（`.dark`）；`frontend/src/styles/theme.css:380`（charisma）；`frontend/src/styles/theme.css:507`（shanghai）；`frontend/src/styles/theme.css:630`（cel）；physis 颜色覆盖 `frontend/src/app/globals.css:2271-2297`、`frontend/src/app/globals.css:2375-2393` |
| FR-14-12 | `--cel-*` 令牌按主题覆盖，驱动卡片、按钮、阴影 | P0 | 🟡 部分实现 | 按主题定义 `frontend/src/app/globals.css:1097-1246`；局部覆盖 `frontend/src/app/globals.css:2334-2374`；`:root` 默认值冲突见 GAP-14-02（`frontend/src/app/globals.css:1098-1119` 与 `frontend/src/styles/theme.css:120-137`） |
| FR-14-13 | 颜色令牌映射为 Tailwind 工具类（`bg-bg-*`、`text-ink-*`、`border-*`、`accent`、`ok/warn/err/info`） | P0 | ✅ 已实现 | `frontend/tailwind.config.ts:34-65`；`frontend/src/app/globals.css:4`（`@config`） |
| FR-14-14 | 字号阶梯 micro 11px 至 display-lg 48px | P1 | ✅ 已实现 | `frontend/tailwind.config.ts:66-75`（8 档：11、12、13、15、16、20、32、48px）；与设计稿字号档位的差异见 GAP-14-18 |
| FR-14-15 | 字体栈：sans 以 Inter 为首，mono 以 JetBrains Mono 为首 | P1 | ✅ 已实现 | `frontend/tailwind.config.ts:76-96` |
| FR-14-16 | 圆角按主题切换（以 `--radius-*` 令牌表达） | P1 | 🟡 部分实现 | 逐主题令牌 `frontend/src/styles/theme.css:115-118`（light）、`frontend/src/styles/theme.css:213-216`（dark 为 0px）、`frontend/src/styles/theme.css:343-346`（christmas 块内残留）、`frontend/src/styles/theme.css:458-463`（charisma 0px）、`frontend/src/styles/theme.css:586-591`（shanghai）、`frontend/src/styles/theme.css:709-714`（cel）；`frontend/src` 中 `var(--radius-` 出现 5 处，而 `rounded-` 类出现 577 处，后者取固定值 `frontend/tailwind.config.ts:103-109`（3/5/6/8），不随主题变化；`frontend/src/lib/theme/types.ts:183-210` 的圆角数组与 CSS 不一致且无运行时消费（见 GAP-14-03） |
| FR-14-17 | 间距令牌以 4px 基础栅格为准（设计依据 `docs/frontend/design/ui-3pane-arch.md` §2.3） | P2 | 🟡 部分实现 | 运行时间距使用 Tailwind 默认刻度，`frontend/tailwind.config.ts:31-102` 未扩展 spacing 键；`--space-*` 斐波那契令牌 `frontend/src/styles/theme.css:102-112` 在 `frontend/src` 中仅 `var(--space-` 4 处引用；`frontend/src/lib/theme/types.ts:172-181` 的 4px 数组无运行时消费（见 GAP-14-04） |
| FR-14-18 | Three.js 与动画效果从主题令牌取色，切换主题无需改 3D 代码 | P1 | ✅ 已实现 | 取色函数 `frontend/src/lib/theme/themeTokens.ts:37-46`（`readThemeRgb`）；调用方 `frontend/src/app/automation-debug/components/AnimeCore3D.tsx:35,68-70,309`、`frontend/src/components/effects/AnimeCelShaderCanvas.tsx:364-373`、`frontend/src/components/effects/Cel3DUI.tsx:21,177-193`、`frontend/src/components/effects/GasParticlesField.tsx:24,41`、`frontend/src/components/effects/PhysisBackdrop.tsx:27,172-351`、`frontend/src/components/effects/TacticalCore3D.tsx:13,351-354` |
| FR-14-19 | 3D 与动效随主题类变化重渲染 | P1 | ✅ 已实现 | `frontend/src/components/effects/AnimeCelShaderCanvas.tsx:384-392`（`useThemeRevision`，MutationObserver 监听 `<html>` 的 class 属性）；`frontend/src/components/effects/PhysisBackdrop.tsx:53`、`frontend/src/components/effects/PhysisHud.tsx:24`（`resolvedTheme`） |
| FR-14-20 | cel 调色四组（base / shadow / highlight / rim）由令牌派生，shadow 为 base × 0.16 | P2 | ✅ 已实现 | `frontend/src/lib/theme/themeTokens.ts:78-92`（`resolveCelTokenPalette`，`mixRgb(base, [0,0,0], 0.84)` 位于 `frontend/src/lib/theme/themeTokens.ts:90`）；测试 `frontend/src/lib/theme/__tests__/themeTokens.test.ts:75-94` |
| FR-14-21 | 弹层使用主题色（`--popover-bg` 按主题定义） | P1 | ✅ 已实现 | 定义 `frontend/src/styles/theme.css:27`（light）、`frontend/src/styles/theme.css:150`（dark）、`frontend/src/app/globals.css:2377`（physis）；消费 `frontend/src/app/globals.css:185,190`（`popover-solid` / `popover-panel`） |
| FR-14-22 | Toast 颜色随主题变化 | P1 | 🟡 部分实现 | 变量驱动的 Toaster `frontend/src/app/layout.tsx:117-130`（图标色硬编码于 `frontend/src/app/layout.tsx:127-128`）；另一处硬编码颜色的 Toaster `frontend/src/app/providers.tsx:64-78`；见 GAP-14-05 |
| FR-14-23 | 个人主题偏好按用户保存，并跨设备同步 | P1 | ⬜ 未实现 | 前端仅 `localStorage`（`frontend/src/components/UserMenu.tsx:62`、`frontend/src/components/theme/ThemeProvider.tsx:62`）；无后端接口（见 FR-14-29）；`crates/domain-theme` 无 Personal 持久化适配器（见 FR-14-27） |
| FR-14-24 | 三层解析：Personal > Tenant > Global，返回生效主题 | P1 | 🟡 部分实现 | 优先级常量 `frontend/src/lib/theme/types.ts:290-294`（前端无生产调用方）；后端 `crates/domain-theme/src/value_object.rs:90-98`（`priority`，`crates/domain-theme/src/value_object.rs:234-235` 为测试引用）；`ThemeService::resolve` 为占位 `crates/domain-theme/src/service.rs:26-44`，`crates/domain-theme/src/service.rs:31-32` 固定查询 `ThemeId::Light`（见 GAP-14-07） |
| FR-14-25 | 后端领域模型：`Theme` 聚合、`ThemeDefinition`、`ThemeId`、`ThemeScope`、`ThemeError` 8 变体 | P1 | 🟡 部分实现 | 聚合 `crates/domain-theme/src/entity.rs:9-32`；作用域 `crates/domain-theme/src/entity.rs:34-49`；值对象 `crates/domain-theme/src/value_object.rs:13-158`；错误 `crates/domain-theme/src/error.rs:7-62`（8 变体）；`ThemeId` 不含 physis（`crates/domain-theme/src/value_object.rs:15-34`），仍含 `Christmas`（`crates/domain-theme/src/value_object.rs:21`）（见 GAP-14-06） |
| FR-14-26 | 主题不变量：ID 合法、同作用域唯一、定义完整、版本单调；Personal > Tenant > Global 严格生效 | P1 | 🟡 部分实现 | `crates/domain-theme/src/invariant.rs:3-7`（`inv_01_id_valid` 仅校验 ID 字符串非空，`crates/domain-theme/src/invariant.rs:6`）；`crates/domain-theme/src/invariant.rs:9-30`（`inv_02_id_unique`，无生产调用，仅测试 `crates/domain-theme/src/invariant.rs:67-88`）；`crates/domain-theme/src/invariant.rs:32-48`（`inv_03`，被 `crates/domain-theme/src/service.rs:78` 调用）；`crates/domain-theme/src/invariant.rs:50-53`（`inv_04`，被 `crates/domain-theme/src/service.rs:125` 调用）；优先级不变量无实现（`crates/domain-theme/src/service.rs:26-44`）（见 GAP-14-11） |
| FR-14-27 | 仓储端口 `ThemeRepository` 与事件总线端口 `ThemeEventBus` | P1 | 🟡 部分实现 | 端口 `crates/domain-theme/src/port.rs:11-41`（`ThemeRepository`）、`crates/domain-theme/src/port.rs:44-48`（`ThemeEventBus`）；生产实现缺失；内存实现仅在测试模块 `crates/domain-theme/src/lib.rs:42-140`（`#[cfg(test)]`）；crate 外无 `ThemeService` 或 `ThemeRepository` 调用方（`git grep` 无命中）（见 GAP-14-08） |
| FR-14-28 | 主题变更发布领域事件 `Changed`；`Registered`、`Deprecated` 事件 | P2 | 🟡 部分实现 | `Changed` 在 `ThemeService::set` 中发布，`crates/domain-theme/src/service.rs:138-147`（发布调用位于 `crates/domain-theme/src/service.rs:140`）；`ThemeEvent` 三个变体 `crates/domain-theme/src/event.rs:11-42`，`Registered` 与 `Deprecated` 无发布点（见 GAP-14-11） |
| FR-14-29 | 主题相关 REST 接口（列表、设置、解析） | P1 | ⬜ 未实现 | `crates/star-api-rest/src` 无主题路由，仅有错误映射 `crates/star-api-rest/src/error.rs:484-512` 与错误码表项 `crates/star-api-rest/src/error.rs:913`；依赖声明 `crates/star-api-rest/Cargo.toml:81` |
| FR-14-30 | 主题切换的前端 API 客户端 | P1 | ⬜ 未实现 | `frontend/src/components/theme/ThemeProvider.tsx:38` 注释引用 `api/theme.ts` hook；`frontend/src` 中无 `api/theme` 路径（`git ls-tree -r --name-only 68ac4b8f -- frontend/src` 无命中） |
| FR-14-31 | 写权限：Personal 匿名拒绝；Tenant 与 Global 写入需角色校验 | P1 | 🟡 部分实现 | 匿名 Personal 拒绝 `crates/domain-theme/src/service.rs:87-96`；`PermissionDenied` 变体 `crates/domain-theme/src/error.rs:31-38`；Tenant、Global 写入无角色检查（`crates/domain-theme/src/service.rs:98-114`）（见 GAP-14-10） |
| FR-14-32 | 对比度与色盲检测（WCAG 2.1 AA，RISK-THEME-01） | P1 | ⬜ 未实现 | 仅注释记录对比度数值：`frontend/src/styles/theme.css:41-42`、`frontend/src/styles/theme.css:64`；`frontend/src/lib/theme/types.ts:90,114`；无自动化检测与测试（`frontend/src` 与 `frontend/e2e` 无对比度计算） |
| FR-14-33 | 高对比与 Solarized 主题 | P2 | ⬜ 未实现 | `frontend/src/lib/theme/types.ts:15`（`ThemeId` 联合类型含 `high-contrast`、`solarized`）；`THEMES`（`frontend/src/lib/theme/types.ts:212-267`）无对应条目；后端 `crates/domain-theme/src/value_object.rs:28-33`（`#[serde(skip)]` 扩展位） |
| FR-14-34 | 默认主题为亮色 | P1 | ✅ 已实现 | `frontend/src/app/providers.tsx:51`（`defaultTheme="light"`）；`frontend/src/components/theme/ThemeProvider.tsx:55`（参数默认值） |
| FR-14-35 | 暗色优先的默认基线（设计稿 §1 与 §10） | P2 | ⬜ 未实现 | 代码默认亮色（`frontend/src/app/providers.tsx:51`）；设计稿依据 `docs/frontend/design/ui-redesign-multica-style.md` §1（第 35 行）、§10（第 193 行）；差异见 GAP-14-14 |
| FR-14-36 | 设计稿调色板（背景 `#0a0d12`、accent `#2f81f7`；`ui-3pane-arch.md` §2.1 Star Indigo `#5B5BD6`）作为基线 | P2 | ⬜ 未实现 | 设计依据 `docs/frontend/design/ui-redesign-multica-style.md` §7（第 142、145 行）与 `docs/frontend/design/ui-3pane-arch.md` §2.1（第 239-240 行）；代码中这些取值仅作为 `frontend/tailwind.config.ts:100-101` 的阴影 rgba 与 `frontend/src/components/StateMachineDiagram.tsx:61` 的字面量出现，未进入调色板；见 GAP-14-15 |
| FR-14-37 | 主题定义落库（若落库，按 Master 类，SCD Type 2） | P2 | ⬜ 未实现 | `git grep -l -i theme -- "*.sql" "*migrations*"` 无命中；W/T/M 分类为设计意图，未在 DDL 中找到对应定义（❓ 未核实：需在数据设计文档中确认落库决策） |
| FR-14-38 | 设置页 Mod 目录提供主题类条目（原型以 "暗色高对比主题" 表示） | P2 | 🟡 部分实现 | 主题类条目 `frontend/src/components/settings/ModDirectory.tsx:40`（`midnight-theme`，类型 "主题"，能力 `theme.apply`）；挂载 `frontend/src/app/(app)/settings/page.tsx:223`；"浏览 Mod 目录" 按钮禁用 `frontend/src/app/(app)/settings/page.tsx:292`（目录后端未接入）；见 GAP-14-22 |
| FR-14-39 | 设置页个人资料区提供主题选择 | P2 | ⬜ 未实现 | 原型 `docs/prototypes/6 · 设置-html/Settings.dc.html:206`（账户 > 个人资料，"头像、语言、主题"）；`frontend/src/app/(app)/settings/page.tsx` 无主题选项（`git grep -n -i "主题\|theme"` 无命中）；见 GAP-14-21 |

## 4. 设计

### 4.1 概念模型

```
ThemeId（前端联合类型 9 项；内置 THEMES 6 项）      frontend/src/lib/theme/types.ts:15, 212-267
  └─ ThemeDefinition { id, displayName, isDark, colors[], spacings[], radii[], version }   frontend/src/lib/theme/types.ts:42-50
        ├─ ColorToken { name, hex, alpha? }          frontend/src/lib/theme/types.ts:23-27
        ├─ SpacingToken { name, px }                 frontend/src/lib/theme/types.ts:30-33
        └─ RadiusToken { name, px }                  frontend/src/lib/theme/types.ts:36-39

CSS 令牌层（运行时生效的一层）
  ├─ 颜色与语义色：--color-*、--ok/--warn/--err/--info-DEFAULT       frontend/src/styles/theme.css:22-138（light）、146（dark）
  ├─ Tailwind 映射：--bg-*、--ink-*、--line-DEFAULT、--border-*      frontend/src/styles/theme.css:58-82
  ├─ 阴影、间距、圆角：--shadow-*、--glow-*、--space-*、--radius-*    frontend/src/styles/theme.css:95-118
  └─ 主题引擎令牌：--cel-*（按主题选择器覆盖）                         frontend/src/app/globals.css:1097-1246、2334-2374

后端领域（crates/domain-theme，未接入适配器）
  ThemeScope = personal | tenant | global                   crates/domain-theme/src/value_object.rs:79-88
  Theme 聚合 { id, theme_id, display_name, definition, scope, scope_owner, version, created_at, updated_at, deprecated }   crates/domain-theme/src/entity.rs:11-31
  ScopeOwner = Personal { actor_id } | Tenant { tenant_id } | Global     crates/domain-theme/src/entity.rs:34-49
  解析优先级（常量）Personal(3) > Tenant(2) > Global(1)       crates/domain-theme/src/value_object.rs:90-98；frontend/src/lib/theme/types.ts:290-294
```

- 每套主题在前端共享 `STAR_SPACING`（`frontend/src/lib/theme/types.ts:172-181`）；圆角数组按主题各自定义（`frontend/src/lib/theme/types.ts:183-210`）；颜色数组按主题独立（`frontend/src/lib/theme/types.ts:52-169`）。
- physis 的调色板为独立数组（`frontend/src/lib/theme/types.ts:157-169`），其 3D 深紫蓝由 `frontend/src/app/globals.css:2271-2297` 与 `frontend/src/app/globals.css:1227-1246` 覆盖。

### 4.2 数据模型

前端不持久化主题数据，仅使用 `localStorage` 键 `star-theme`（`frontend/src/components/theme/ThemeProvider.tsx:62`、`frontend/src/components/UserMenu.tsx:62,83,87`）。

后端 `domain-theme`（代码存在，未接入数据库）:

| 对象 | 字段（代码可见） | 位置 |
|---|---|---|
| `Theme`（聚合根） | `id: Uuid`、`theme_id: ThemeId`、`display_name`、`definition: ThemeDefinition`、`scope: ThemeScope`、`scope_owner: ScopeOwner`、`version: u32`、`created_at`、`updated_at`、`deprecated` | `crates/domain-theme/src/entity.rs:11-31`；构造 `crates/domain-theme/src/entity.rs:53-73`；`bump_version` `crates/domain-theme/src/entity.rs:76-79`；`deprecate` `crates/domain-theme/src/entity.rs:82-85` |
| `ScopeOwner` | `Personal { actor_id }`、`Tenant { tenant_id }`、`Global` | `crates/domain-theme/src/entity.rs:34-49`；`scope_enum` `crates/domain-theme/src/service.rs:153-161` |
| `ThemeDefinition` | `id`、`display_name`、`is_dark`、`colors`、`spacings`、`radii`、`version` | `crates/domain-theme/src/value_object.rs:142-158` |
| `ThemeId` | `Light`、`Dark`、`Christmas`、`Charisma`、`Shanghai`、`Cel`、`HighContrast`、`Solarized`（后两项 `#[serde(skip)]`） | `crates/domain-theme/src/value_object.rs:15-34` |
| `ThemeEvent` | `Changed { theme_id, scope, actor_id, tenant_id, at }`、`Registered { theme_id, actor_id, at }`、`Deprecated { theme_id, actor_id, at }` | `crates/domain-theme/src/event.rs:11-42` |
| `ThemeContext` | `actor_id: Option<Uuid>`、`tenant_id`、`requested_at`、`resolution_chain: Vec<ThemeScope>`；默认链 Personal > Tenant > Global | `crates/domain-theme/src/context.rs:8-17`；`crates/domain-theme/src/context.rs:21-33` |
| `ThemeError` | `NotFound`、`DuplicateId { id }`、`IncompleteDefinition`、`InvalidHex`、`InvalidSpacing(u32)`、`PermissionDenied { actor, scope }`、`Storage`、`Serialization`；错误码 `THEME_*` | `crates/domain-theme/src/error.rs:7-62` |

数据库: `*.sql` 与 `migrations` 路径中无主题相关 DDL（`git grep -l -i theme` 无命中）。主题定义若落库，按 Master（参考与设定，慢变，SCD Type 2）处理，属于设计意图（FR-14-37）。

### 4.3 接口（routes, APIs, ports）

前端导出（无 HTTP 接口）:

| 导出 | 签名或用途 | 位置 |
|---|---|---|
| `ThemeProvider` | props：`children`、`defaultTheme?`（类型联合不含 christmas）、`themes?`（默认 6 个 id） | `frontend/src/components/theme/ThemeProvider.tsx:25-31`、`frontend/src/components/theme/ThemeProvider.tsx:53-71` |
| `ThemeSwitcher` | 无 props，内部用 `useTheme()` | `frontend/src/components/theme/ThemeSwitcher.tsx:27` |
| `THEMES` | `ThemeDefinition[]`（6 项） | `frontend/src/lib/theme/types.ts:212-267` |
| `getTheme(id)` | 按 id 查找，未知返回 `undefined`（仅测试调用） | `frontend/src/lib/theme/types.ts:270-272` |
| `themeToCss(theme)` | 生成 CSS 变量文本（仅测试调用） | `frontend/src/lib/theme/types.ts:275-287` |
| `SCOPE_PRIORITY` | `Record<ThemeScope, number>`（无生产调用方） | `frontend/src/lib/theme/types.ts:290-294` |
| `readThemeRgb(token, fallback)` | 读取 `documentElement` 上的 hex 令牌 | `frontend/src/lib/theme/themeTokens.ts:37-46` |
| `parseHexColor` / `hexToRgb` / `mixRgb` | 颜色解析与线性混合 | `frontend/src/lib/theme/themeTokens.ts:18-31`、`frontend/src/lib/theme/themeTokens.ts:49-54`、`frontend/src/lib/theme/themeTokens.ts:57-64` |
| `resolveCelTokenPalette(opts)` | base / shadow / highlight / rim 四组 | `frontend/src/lib/theme/themeTokens.ts:78-92` |

后端端口与服务（`crates/domain-theme`，无外部适配器）:

| 端口或服务 | 方法（代码可见） | 位置 |
|---|---|---|
| `ThemeRepository`（出站端口） | `find_by_id`、`find_by_scope(theme_id, scope, actor_id, tenant_id)`、`list_by_scope`、`list_builtin`、`save`、`delete` | `crates/domain-theme/src/port.rs:11-41` |
| `ThemeEventBus`（出站端口） | `publish(event)` | `crates/domain-theme/src/port.rs:44-48` |
| `ThemeService` | `new(repo, bus)`；`resolve(ctx)` 占位；`list_available(ctx)`；`set(ctx, theme_id, definition)` | `crates/domain-theme/src/service.rs:13-150` |
| 内存仓储（仅测试） | `InMemoryThemeRepo` | `crates/domain-theme/src/lib.rs:42-131`（`#[cfg(test)]`） |

REST 路由: 无。`crates/star-api-rest/src` 中仅有 `From<domain_theme::ThemeError>` 映射（`crates/star-api-rest/src/error.rs:484-512`），主题路由未实现（FR-14-29）。应用层映射位于 `crates/application/src/lib.rs:756-781`。

### 4.4 状态机与关键流程

主题状态由 next-themes 持有（`useTheme().theme`）。关键流程:

1. 首次挂载: `ThemeProvider` 以 `defaultTheme="light"` 初始化（`frontend/src/app/providers.tsx:51`）；`ThemeSwitcher` 在 `mounted` 前渲染 skeleton（`frontend/src/components/theme/ThemeSwitcher.tsx:49-57`）。
2. 顶栏切换: 点击按钮展开列表（`frontend/src/components/theme/ThemeSwitcher.tsx:72-74`）→ 点击选项调用 `setTheme(t.id)` 并关闭列表（`frontend/src/components/theme/ThemeSwitcher.tsx:93-96`）→ next-themes 在 `<html>` 上替换主题 class → `frontend/src/app/globals.css` 与 `frontend/src/styles/theme.css` 中对应选择器生效。
3. 快捷键循环: `Cmd/Ctrl+Shift+T` 取 `THEMES` 的下一项（`frontend/src/components/theme/ThemeSwitcher.tsx:36-47`）。
4. 用户菜单挂载（`frontend/src/components/UserMenu.tsx:59-73`，随 `AppHeader` 挂载）: 读取 `localStorage["star-theme"]`；值为 `"light"` 时移除 `dark` 并加 `light`；其他情况（包括无值与 charisma 等其他主题）移除 `light` 并加 `dark`，不移除其他主题 class（见 GAP-14-01）。
5. 用户菜单切换（`frontend/src/components/UserMenu.tsx:78-89`）: 直接修改 `document.documentElement.classList` 与 `localStorage`，不调用 `setTheme`，next-themes 的 `theme` 状态不更新。
6. 退役主题迁移（`frontend/src/components/theme/ThemeProvider.tsx:40-51`）: 每次挂载时无条件移除 `<html>` 上的 `christmas` class；若 next-themes 的 `theme` 为 `christmas`，则调用 `setTheme("light")`。
7. 后端 `ThemeService::set`（`crates/domain-theme/src/service.rs:70-150`）: 校验定义完整性（INV-03，`crates/domain-theme/src/service.rs:78`）与 ID（INV-01，`crates/domain-theme/src/service.rs:84`）→ 匿名 Personal 拒绝（`crates/domain-theme/src/service.rs:87-96`）→ 解析 scope owner（`crates/domain-theme/src/service.rs:98-114`）→ 查询已有记录 → 存在则校验版本单调（INV-04，`crates/domain-theme/src/service.rs:125`）并 `bump_version`，否则新建 → `save` → 发布 `ThemeEvent::Changed`（`crates/domain-theme/src/service.rs:138-147`）。
8. 后端 `ThemeService::resolve`（`crates/domain-theme/src/service.rs:26-44`）: 按 `resolution_chain` 查找，但查询参数固定为 `ThemeId::Light`（`crates/domain-theme/src/service.rs:31-32`），因此返回值不取决于用户设置；三层都无记录时返回 `ThemeId::Light`（`crates/domain-theme/src/service.rs:43`）。

状态矩阵（主题切换器）:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 未挂载 | 首屏 | 占位方块 `aria-label="loading theme"`（`frontend/src/components/theme/ThemeSwitcher.tsx:52-55`） | ✅ 已实现 |
| 正常 | 挂载完成 | 当前主题图标按钮（`frontend/src/components/theme/ThemeSwitcher.tsx:72-81`，图标见 `frontend/src/components/theme/ThemeSwitcher.tsx:59-66`） | ✅ 已实现 |
| 展开 | 点击按钮 | 列表，当前项 `aria-selected` 与 ✓（`frontend/src/components/theme/ThemeSwitcher.tsx:83-110`） | ✅ 已实现 |
| 未知主题 | `theme` 不在 `THEMES` | 回退 `THEMES[0]`（dark，`frontend/src/lib/theme/types.ts:214`；`frontend/src/components/theme/ThemeSwitcher.tsx:68`） | ✅ 已实现 |
| 存储值为退役主题 | `localStorage` 或 next-themes 中为 christmas | 迁移为 light（`frontend/src/components/theme/ThemeProvider.tsx:40-51`） | ✅ 已实现 |
| 存储值为其他未知 id | next-themes 不识别 | class 不生效，无提示；其他未知值的处理 ❓ 未核实（需浏览器验证） | ❓ 未核实 |
| 不同来源的状态不一致 | 用户菜单切换后 next-themes 状态未更新 | 图标与实际 class 可能不一致（按代码推断，需浏览器验证） | 🟡 部分实现 |

### 4.5 权限与安全

- 前端主题切换无鉴权门槛；`localStorage` 中仅存放主题字符串（`frontend/src/components/theme/ThemeProvider.tsx:62`、`frontend/src/components/UserMenu.tsx:83,87`）。
- 后端 `ThemeError::PermissionDenied`（`crates/domain-theme/src/error.rs:31-38`）在 `ThemeService::set` 中用于匿名 Personal 写入（`crates/domain-theme/src/service.rs:87-96`）。
- Tenant 与 Global 写入无角色校验（`crates/domain-theme/src/service.rs:98-114`）。路由接入后，任意已认证用户可能写入全局主题；这是接入 REST 之前必须闭合的差距（FR-14-31，GAP-14-10）。
- 错误码 `THEME_PERMISSION_DENIED` 的映射位于 `crates/star-api-rest/src/error.rs:499-500` 与 `crates/application/src/lib.rs:771-773`。

### 4.6 依赖关系

| 依赖 | 用途 | 位置 |
|---|---|---|
| `next-themes` ^0.4.6 | 主题 class 与状态 | `frontend/package.json:40`；消费者 `frontend/src/components/theme/ThemeProvider.tsx:18`、`frontend/src/components/theme/ThemeSwitcher.tsx:15`、`frontend/src/components/effects/PhysisBackdrop.tsx:25`、`frontend/src/components/effects/PhysisHud.tsx:20` |
| Tailwind ^4.3.5 + `@config` | 令牌到工具类映射（`darkMode: "class"`） | `frontend/package.json:65`；`frontend/src/app/globals.css:4-5`；`frontend/tailwind.config.ts:29` |
| `react-hot-toast` 2.6.1 | Toast 容器（两处挂载） | `frontend/package.json:43`；`frontend/src/app/providers.tsx:27`、`frontend/src/app/layout.tsx:15` |
| `lucide-react` ^1.72.0 | 用户菜单主题图标（Sun、Moon、Cpu） | `frontend/package.json:36`；`frontend/src/components/UserMenu.tsx:33-37` |
| `three` ^0.187.0 | 3D 效果，读取主题令牌 | `frontend/package.json:47` |
| `domain-theme` | 后端领域模型 | 工作区成员 `Cargo.toml:31`；`crates/application/Cargo.toml:38`；`crates/star-api-rest/Cargo.toml:81`；crate 名称清单 `crates/star-dispatcher/src/sa_real_impls.rs:238-268`（第 267 行为 `domain-theme` 条目，列表用途 ❓ 未核实） |

### 4.7 页面设计

4.7 页面设计: 本功能无独立页面，入口见顶栏主题切换器（`frontend/src/components/AppHeader.tsx:144`）与用户菜单主题块（`frontend/src/components/UserMenu.tsx:160-199`）。

## 5. 当前实现

| 模块 | 路径 | 状态 | 证据 |
|---|---|---|---|
| 主题 Provider（next-themes 包装） | `frontend/src/components/theme/ThemeProvider.tsx` | ✅ 已实现 | `frontend/src/components/theme/ThemeProvider.tsx:53-71`；挂载于 `frontend/src/app/providers.tsx:51` |
| 退役主题迁移 | `frontend/src/components/theme/ThemeProvider.tsx` | ✅ 已实现 | `frontend/src/components/theme/ThemeProvider.tsx:40-51` |
| 主题切换器 | `frontend/src/components/theme/ThemeSwitcher.tsx` | ✅ 已实现 | `frontend/src/components/theme/ThemeSwitcher.tsx:27-113`；挂载于 `frontend/src/components/AppHeader.tsx:144` |
| 主题类型与调色板 | `frontend/src/lib/theme/types.ts` | ✅ 已实现 | `frontend/src/lib/theme/types.ts:15`、`frontend/src/lib/theme/types.ts:52-169`、`frontend/src/lib/theme/types.ts:212-267` |
| 3D 与动效取色工具 | `frontend/src/lib/theme/themeTokens.ts` | ✅ 已实现 | `frontend/src/lib/theme/themeTokens.ts:37-92`；调用方见 FR-14-18 |
| 基础主题样式表 | `frontend/src/styles/theme.css` | 🟡 部分实现 | `frontend/src/styles/theme.css:22-138`（light）、`frontend/src/styles/theme.css:146`（dark）、`frontend/src/styles/theme.css:262-379`（christmas 残留）、`frontend/src/styles/theme.css:380`（charisma）、`frontend/src/styles/theme.css:507`（shanghai）、`frontend/src/styles/theme.css:630`（cel）；`--space-*` 与 `--radius-*` 冲突见 GAP-14-03、GAP-14-04 |
| 全局样式与主题覆盖 | `frontend/src/app/globals.css` | 🟡 部分实现 | `frontend/src/app/globals.css:1`（引入 `frontend/src/styles/theme.css`）、`frontend/src/app/globals.css:4`（`@config`）、`frontend/src/app/globals.css:91`（`:not(.christmas)` 选择器）、`frontend/src/app/globals.css:1097-1246`（`--cel-*` 按主题）、`frontend/src/app/globals.css:2271-2297`（physis）、`frontend/src/app/globals.css:2334-2393`（局部覆盖） |
| Tailwind 映射 | `frontend/tailwind.config.ts` | ✅ 已实现 | `frontend/tailwind.config.ts:29-109` |
| 用户菜单主题块 | `frontend/src/components/UserMenu.tsx` | ✅ 已修复 | 通过 `useTheme().setTheme` 同步 next-themes；挂载时不再覆写 `physis`/`cel`/`charisma`/`shanghai` 等已激活自定义主题类（原 GAP-14-01） |
| 3D 图论引擎与空间状态 | `frontend/src/lib/graph3d/graphTheory.ts`、`frontend/src/lib/theme/physisSpatialStore.ts` | ✅ 已实现 | k-core 剥壳、Tarjan 割点与桥、BFS 跳距、`strata`/`kcore`/`tarjan`/`bipartite` 3D 布局及 `stage`/`split`/`universe` 状态管理；0 实体时不伪造数据 |
| 3D 图宇宙视口与空间 HUD | `frontend/src/components/effects/PhysisBackdrop.tsx`、`frontend/src/components/effects/PhysisHud.tsx`、`frontend/src/components/AppShell.tsx` | ✅ 已实现 | 3 层星域 + PBR 分域球体 + 悬链线边 + +X/+Y/+Z Gizmo + 底栏命令终端（Tab 回填向量坐标）+ 选中节点雾面检视卡与功能页跳转（jsdom 下带 WebGL 不可用降级） |
| 外壳挂载 | `frontend/src/components/AppShell.tsx` | ✅ 已实现 | `frontend/src/components/AppShell.tsx:48-50`（`AppHeader`） |
| 根布局 | `frontend/src/app/layout.tsx` | ✅ 已实现 | `frontend/src/app/layout.tsx:10`（引入 globals.css）、`frontend/src/app/layout.tsx:75`（`suppressHydrationWarning`）、`frontend/src/app/layout.tsx:60`（`themeColor` 固定）、`frontend/src/app/layout.tsx:117-130`（Toaster） |
| 效果组件（主题消费） | `frontend/src/components/effects/`、`frontend/src/app/automation-debug/components/AnimeCore3D.tsx` | ✅ 已实现 | 见 FR-14-18、FR-14-19 |
| 设置页 Mod 目录（主题类条目） | `frontend/src/components/settings/ModDirectory.tsx` | 🟡 部分实现 | `frontend/src/components/settings/ModDirectory.tsx:40`（本地目录条目 `midnight-theme`）；挂载 `frontend/src/app/(app)/settings/page.tsx:223`；见 GAP-14-22 |
| 领域实体与聚合 | `crates/domain-theme/src/entity.rs`、`crates/domain-theme/src/value_object.rs`、`crates/domain-theme/src/context.rs` | 🟡 部分实现 | `crates/domain-theme/src/entity.rs:9-86`；`crates/domain-theme/src/value_object.rs:13-158`；`crates/domain-theme/src/context.rs:8-38`；`ThemeId` 缺 physis（GAP-14-06） |
| 服务与三层解析 | `crates/domain-theme/src/service.rs` | 🟡 部分实现 | `crates/domain-theme/src/service.rs:26-44`（resolve 占位）、`crates/domain-theme/src/service.rs:70-150`（set） |
| 不变量 | `crates/domain-theme/src/invariant.rs` | 🟡 部分实现 | `crates/domain-theme/src/invariant.rs:3-53`；`inv_02` 无生产调用（`crates/domain-theme/src/invariant.rs:9-30`） |
| 端口与事件 | `crates/domain-theme/src/port.rs`、`crates/domain-theme/src/event.rs` | 🟡 部分实现 | `crates/domain-theme/src/port.rs:11-48`；`crates/domain-theme/src/event.rs:11-42`（`Registered`、`Deprecated` 无发布点） |
| 错误类型与映射 | `crates/domain-theme/src/error.rs`；`crates/application/src/lib.rs:756-781`；`crates/star-api-rest/src/error.rs:484-512` | ✅ 已实现 | `crates/domain-theme/src/error.rs:7-62`（8 变体与 `THEME_*` 码） |
| 内存仓储（测试） | `crates/domain-theme/src/lib.rs` | 🟡 部分实现 | `crates/domain-theme/src/lib.rs:42-131`（`#[cfg(test)]`，无生产实现） |
| 主题 REST 接口 | `crates/star-api-rest/src` | ⬜ 未实现 | 仅错误映射，无主题路由（FR-14-29） |
| 主题持久化适配器 | — | ⬜ 未实现 | `crates/domain-theme` 外无 `impl ThemeRepository`（`git grep` 无命中） |
| 前端 API 客户端 | — | ⬜ 未实现 | `frontend/src` 无 `api/theme` 路径（FR-14-30） |

## 6. 差距与后续

| 差距 | 影响 | 闭合它的下一步 |
|---|---|---|
| GAP-14-01 用户菜单绕过 next-themes（已闭合）：原 `UserMenu.tsx` 挂载时会按 `star-theme !== "light"` 强制注入 `.dark` | ✅ 2026-12-02 已修复：改为结合 `useTheme()` 仅在无已激活主题类时回退，点击双档时调用 `setTheme` 并清理其他主题类 | `PhysisSpatial.test.tsx` 已验证挂载及切换保持 `.physis` 完整 |
| GAP-14-02 `--cel-*` 默认值冲突：`frontend/src/styles/theme.css:120-137` 的亮色 `:root` 默认与 `frontend/src/app/globals.css:1098-1119` 的 `:root, html.dark` 暗色默认同时存在，`frontend/src/app/globals.css` 后加载并覆盖前者 | 无主题 class 时 `--cel-*` 为暗色默认，而 `--color-*` 为亮色默认，色系错配；有主题 class 时由类覆盖，影响面较小 | 收敛为单一默认定义，`frontend/src/styles/theme.css` 与 `frontend/src/app/globals.css` 之间只保留一处 |
| GAP-14-03 圆角三处定义且数值不同：`frontend/src/styles/theme.css:115-118`（light 4/8/13/21）、`frontend/src/styles/theme.css:213-216`（dark 为 0）、`frontend/tailwind.config.ts:103-109`（3/5/6/8，`rounded-*` 实际消费源）、`frontend/src/lib/theme/types.ts:183-210`（dark 与 light 为 4/6/10，charisma 为 0，shanghai 为 2/4/8，cel 与 physis 为 2/3/6；physis 在 CSS 中无圆角块）；设计稿 `docs/frontend/design/ui-3pane-arch.md` §2.4 为 4/8/12 | 同一语义（如 `rounded-md`）得到不同值；dark 的 CSS 为 0px 而 `types.ts` 为 4/6/10；`types.ts` 数组无运行时消费 | 选定单一来源（运行时实际消费的是 Tailwind 工具类，若保留 CSS 变量则由构建生成）；删除无消费的数组；按设计稿 §2.4 确认档位 |
| GAP-14-04 间距：`frontend/src/styles/theme.css:102-112` 为斐波那契（4/8/13/21/26/34/42/55/89），`frontend/src/lib/theme/types.ts:172-181` 与 `docs/frontend/design/ui-3pane-arch.md` §2.3 为 4px 栅格（4/8/12/16/24/32/48/64）；运行时间距使用 Tailwind 默认刻度 | `--space-*` 令牌几乎不被消费；设计原则与实际不一致 | 决定间距基线；若采用 4px 栅格，更新或删除 `frontend/src/styles/theme.css:102-112` 中的斐波那契令牌 |
| GAP-14-05 两处 Toaster：`frontend/src/app/providers.tsx:64-78` 为硬编码颜色（如 `#161b22`），`frontend/src/app/layout.tsx:117-130` 为变量驱动（图标色硬编码于 `frontend/src/app/layout.tsx:127-128`）；`layout.tsx` 的 Toaster 位于 `Providers` 子树内（`frontend/src/app/layout.tsx:78-133`） | 两个 Toaster 订阅同一全局 toast 存储，是否重复渲染 ❓ 未核实（需浏览器验证）；providers 的 toast 不随主题变化 | 保留单一 Toaster，颜色改读 `--color-*` 令牌 |
| GAP-14-06 后端 `ThemeId` 与前端 `THEMES` 不一致：`crates/domain-theme/src/value_object.rs:15-34` 无 physis，仍含 `Christmas`（`crates/domain-theme/src/value_object.rs:21`）；`all_builtin` 返回 6 项含 Christmas（`crates/domain-theme/src/value_object.rs:64-73`），测试 `crates/domain-theme/src/value_object.rs:238-241` 断言该数量 | 后端无法表示当前内置主题 physis；领域内仍把已退役的 christmas 视为内置 | 将 `ThemeId` 与 `THEMES` 对齐（加入 Physis，移除 Christmas），同步 `all_builtin` 与测试 |
| GAP-14-07 `ThemeService::resolve` 占位：`crates/domain-theme/src/service.rs:31-32` 固定查询 `ThemeId::Light`，不读取用户已存设置；测试 `crates/domain-theme/src/lib.rs:184-207` 名为 personal overrides global，但只调用 `set` 与 `list_available`，不调用 `resolve` | 三层解析不可用，FR-14-24 未实现；测试名与断言范围不一致 | 增加"当前激活"查询（按 scope 的激活记录），`resolve` 返回真实 `ThemeId`；补 `resolve` 的单元测试 |
| GAP-14-08 无生产仓储与事件总线实现：内存实现仅在 `crates/domain-theme/src/lib.rs:42-131`（`#[cfg(test)]`），`NoopBus` 同样仅在测试中（`crates/domain-theme/src/lib.rs:133-139`） | 个人与租户主题不可保存（FR-14-23、FR-14-27） | 在基础设施层实现 `ThemeRepository` 与 `ThemeEventBus` 适配器并注入 `ThemeService` |
| GAP-14-09 无 REST 路由与前端 API 客户端：`crates/star-api-rest/src` 无主题路由；`frontend/src/components/theme/ThemeProvider.tsx:38` 注释引用的 `api/theme.ts` 不存在 | 个人与租户主题、跨设备同步不可用（FR-14-23、FR-14-29、FR-14-30） | 暴露 list、set、resolve 路由；在前端新增对应客户端 hook（路径待设计确认） |
| GAP-14-10 写权限校验缺失：`crates/domain-theme/src/service.rs:98-114` 仅对 Personal 匿名写入拒绝，Tenant 与 Global 无角色检查 | 路由接入后，任意已认证用户可能修改全局或租户主题（FR-14-31） | 在 `set` 中按 scope 校验角色（租户管理员、平台管理员），失败返回 `ThemeError::PermissionDenied`（`crates/domain-theme/src/error.rs:31-38`） |
| GAP-14-11 不变量与事件契约不完整：`inv_02_id_unique` 无生产调用（`crates/domain-theme/src/invariant.rs:9-30`），因此 `DuplicateId` 不可达（`crates/domain-theme/src/error.rs:12-17`）；`Registered`、`Deprecated` 无发布点（`crates/domain-theme/src/event.rs:25-42`）；不变量编号与 spec 不一致（见第 8 节） | 同作用域唯一性不被强制；事件契约在代码中只有一半 | 在 `set` 路径调用 `inv_02` 并映射为 `DuplicateId`；为 `Registered`、`Deprecated` 补发布路径，或从枚举移除；统一不变量编号与 spec |
| GAP-14-12 christmas 残留：后端变体（`crates/domain-theme/src/value_object.rs:21`）、前端联合类型（`frontend/src/lib/theme/types.ts:15`）、CSS 块（`frontend/src/styles/theme.css:262-379`；`frontend/src/app/globals.css:124-129`、`frontend/src/app/globals.css:1143-1162`、`frontend/src/app/globals.css:1617-1679`）、`:not(.christmas)` 选择器（`frontend/src/app/globals.css:91`） | 死代码与选择器造成误导；无运行时激活路径（`frontend/src/components/theme/ThemeProvider.tsx:56` 默认列表不含） | 移除 CSS 块、类型成员与后端变体；`RetiredThemeMigration`（`frontend/src/components/theme/ThemeProvider.tsx:40-51`）保留，直至存量 `localStorage` 的退役值处理方式确定（❓ 未核实） |
| GAP-14-13 三层作用域主体未接入：前端 `localStorage` 只保存单一值，无作用域概念；后端 Personal、Tenant、Global 的读写路径均无调用方 | 作用域模型只存在于领域层 | 随 GAP-14-08、GAP-14-09 一并闭合 |
| GAP-14-14 默认主题：代码默认亮色（`frontend/src/app/providers.tsx:51`、`frontend/src/components/theme/ThemeProvider.tsx:55`），设计稿 `docs/frontend/design/ui-redesign-multica-style.md` §1（第 35 行）与 §10（第 193 行）要求暗色优先 | 默认外观与设计稿不一致 | 由设计确认默认主题；若改为暗色，同步 `frontend/src/app/providers.tsx:51` 与 `frontend/src/components/theme/ThemeProvider.tsx:55` |
| GAP-14-15 设计稿调色板未实现：`docs/frontend/design/ui-redesign-multica-style.md` §7（第 142、145 行）与 `docs/frontend/design/ui-3pane-arch.md` §2.1（Star Indigo `#5B5BD6`、Moss Green `#3D8B5F` 等）的取值不在 `frontend/src/lib/theme/types.ts` 与 `frontend/src/styles/theme.css` 调色板中 | 设计基线与代码不一致 | 设计确认后更新 `frontend/src/lib/theme/types.ts` 调色板与 `frontend/src/styles/theme.css` 令牌，或在设计稿中标注以当前调色板为准 |
| GAP-14-16 对比度检测缺失：`frontend/src/styles/theme.css:41-42`、`frontend/src/styles/theme.css:64` 仅注释记录对比度，无计算与测试（RISK-THEME-01） | 无自动化 WCAG 证据；色盲与高对比风险未闭合 | 对 `THEMES` 的文字与背景组合计算对比度并加单元测试 |
| GAP-14-17 高对比与 Solarized 未落地：`frontend/src/lib/theme/types.ts:15` 联合类型含两者，`THEMES`（`frontend/src/lib/theme/types.ts:212-267`）无对应条目 | 类型与实现不一致 | 补主题条目与对比度测试，或从联合类型移除 |
| GAP-14-18 字号档位与设计稿不一致：`frontend/tailwind.config.ts:66-75` 为 8 档（11/12/13/15/16/20/32/48px），`docs/frontend/design/ui-3pane-arch.md` §2.2（第 257-262 行）列出 12/14/16/20/24/32px 六个值，标题称"5 档" | 排版密度与设计稿不一致；设计稿自身档位数与列表不一致 | 确定字号阶梯，以单一配置为准并同步设计稿 |
| GAP-14-19 测试缺口：`ThemeSwitcher` 无组件测试；用户菜单主题块无测试（`frontend/src/components/UserMenu.test.tsx` 仅覆盖导航守卫，`frontend/src/components/UserMenu.test.tsx:74-85`）；`frontend/e2e` 无主题切换用例（`frontend/e2e/editor-sakura-parity.spec.ts:122-127` 仅为 Monaco 编辑器主题） | 切换回归无法被 CI 捕获 | 为切换器与用户菜单补 React 测试（切换、持久化、未挂载态）；补 e2e 用例 |
| GAP-14-20 PWA `theme-color` 固定为 `#0b0d10`（`frontend/src/app/layout.tsx:60`），不随主题变化 | 移动端状态栏颜色与主题不一致 | 设计确认后按主题切换（需浏览器与 PWA 验证，❓ 未核实） |
| GAP-14-21 原型差异：`docs/prototypes/6 · 设置-html/Settings.dc.html:206` 的账户 > 个人资料项含"主题"，代码中设置页无主题选项（`frontend/src/app/(app)/settings/page.tsx` 无主题相关命中）；当前用户菜单双档切换（FR-14-10）是唯一的用户侧主题入口 | 原型的个人资料主题设置缺失，个人偏好无设置页入口 | 在设置页个人资料区增加主题选择，并接入 `setTheme`；与 FR-14-23 的持久化一并设计 |
| GAP-14-22 原型差异：`docs/prototypes/6 · 设置-html/Settings.dc.html:220-223` 的 Mod 目录含类型过滤"主题"与条目"暗色高对比主题"（1.2.0），代码的本地目录条目为 `frontend/src/components/settings/ModDirectory.tsx:40`（`midnight-theme`，名称 "Midnight 主题"，版本 1.2.0）；原型的高对比主题在代码中缺失（FR-14-33） | Mod 目录的主题条目类别存在但名称与内容不同；高对比主题无落地 | 目录数据确定后以原型条目为准更新名称；补齐高对比主题（GAP-14-17） |
| 原型对照 | 原型 `docs/prototypes/INDEX.md` 第 7 行将设置页映射到 `/settings`（含 Mod 目录）；主题相关元素见 GAP-14-21、GAP-14-22；顶栏主题切换器与原型无主题相关冲突 | 差异见 GAP-14-21、GAP-14-22 | 见上 |

## 7. 验收与测试

已存在的测试:

| 文件 | 覆盖内容 |
|---|---|
| `frontend/src/lib/theme/__tests__/types.test.ts` | `THEMES` 至少 5 项且不含 christmas、含 physis（`:22-30`）；physis 背景色 `#0B0E1C`（`:32`）；每套有完整 color、spacing、radius（`:37-43`）；`isDark` 与 id 语义一致（`:45-53`）；dark、charisma、shanghai 的特征断言（`:54-95`）；`getTheme` 查找与未知 id（`:96-107`）；`themeToCss` 输出（`:109-118`）；`SCOPE_PRIORITY` 顺序（`:120-128`） |
| `frontend/src/lib/theme/__tests__/themeTokens.test.ts` | `parseHexColor`（`:17-37`）、`readThemeRgb`（`:38-55`）、`hexToRgb`（`:56-62`）、`mixRgb`（`:63-74`）、`resolveCelTokenPalette`（`:75-94`） |
| `frontend/src/components/theme/ThemeProvider.test.tsx` | 退役 christmas 迁移为 light（`:31-42`）；physis 可恢复（`:44-51`） |
| `frontend/src/app/providers.test.tsx` | 以 mock 替代 `ThemeProvider`（`:40-41`），不验证主题行为 |
| `crates/domain-theme/src/lib.rs` | 四个测试：默认解析（`:174-182`）、personal 设置与列表（`:184-207`）、匿名 personal 拒绝（`:209-220`）、定义不完整拒绝（`:222-232`） |
| `crates/domain-theme/src/invariant.rs` | `inv_01` 至 `inv_04` 的单元测试（`:60-127`） |
| `crates/domain-theme/src/value_object.rs` | `ThemeId::as_str`、`is_dark`、`ThemeScope::priority`、`all_builtin` 数量、`hex_to_rgba`、`to_css_variables`（`:213-251`） |
| `frontend/src/lib/graph3d/__tests__/graphTheory.test.ts` | 0-live-entity 诚实空态、实体 `VectorAddress` 层级、k-core 剥壳、Tarjan 割点与桥、BFS 跳距、`strata`/`kcore`/`tarjan`/`bipartite` 3D 坐标与命令解析（7 项） |
| `frontend/src/components/effects/__tests__/PhysisSpatial.test.tsx` | 非 physis 零渲染、WebGL 不可用降级、`UserMenu` 自定义主题保护、拓扑与 `stage`/`split`/`universe` 模式切换、Axis Gizmo、GOS 命令与节点检视跳转（4 项） |
| `crates/application/tests/p03_app_error_mapping.rs` | `domain_theme::ThemeError` 到 `ApplicationError` 的映射（`:111-123`） |
| `crates/star-api-rest/tests/p02_error_mapping_stage2.rs` | `ThemeError` 到 `RestError` 的映射（`:185-253`、`:399-400`） |
| `crates/star-api-rest/tests/p02_error_mapping_stage3.rs` | `ThemeError` 映射的补充断言（`:280-281`、`:312`） |

已验证（2026-12-02 `vitest` 全量实测 `180/180` 文件、`1658/1658` 测试通过 + `tsc --noEmit` 全仓 `0` 报错）：

- 调色板完整性、`getTheme`、`themeToCss` 输出格式、`SCOPE_PRIORITY` 顺序、3D 取色纯函数与 cel 派生（`types.test.ts` 10/10、`themeTokens.test.ts` 11/11、`Cel3DUI.test.tsx` 7/7）。
- 退役主题迁移与 physis 恢复（`ThemeProvider.test.tsx` 2/2）。
- 3D 图论算法、布局、命令解析与空间壳层/HUD 集成、`UserMenu` 不覆盖 `physis`（`graphTheory.test.ts` 7/7、`PhysisSpatial.test.tsx` 4/4、`AppShell.test.tsx` 4/4、`Sidebar.test.tsx` 8/8）。

未验证:

- 真实浏览器 WebGL 帧率、鼠标射线拾取、悬链线着色与 `Stage`/`Split`/`Universe` 视觉观感需浏览器实看确认（jsdom 无 WebGL 上下文，测试走降级分支）。
- 后端 `cargo test -p domain-theme` 与领域三层解析、WCAG 自动化对比度检查（GAP-14-16）、`frontend/e2e` 主题用例仍未在本轮执行或补齐。

## 8. 来源与裁决

| 源文档 | 吸收内容 | 与代码或其他源的差异 | 裁决 |
|---|---|---|---|
| F29-theme-visual.md | 需求条目与状态口径、概念模型、数据模型、接口、状态矩阵、依赖、差距与测试清单的结构 | 源称 7 套主题（含 christmas），代码 `THEMES` 为 6 套（`frontend/src/lib/theme/types.ts:212-267`）；源称 `ThemeProvider` 默认列表缺少 physis，代码默认列表含 physis（`frontend/src/components/theme/ThemeProvider.tsx:56`）；源称 Sidebar 引用 next-themes，代码中无此引用（见 4.6）；源称 3D 调用方待核实，代码中已逐项可见（FR-14-18）；源的文件行号与代码现行行号不一致 | 以代码为现状；需求编号采用 FR-14-nn，差距编号采用 GAP-14-nn；源中所述且代码已不存在的差距不列出 |
| domain-theme-spec.md（`docs/specs/domain-theme-spec.md`，状态 Draft v0.1，2026-09-01） | 职责（next-themes、三元组、三层优先级）；实体 `ThemePreference` / `ThemeRegistry`（第 29-30 行）；不变量 INV-THEME-01（优先级）、02（不刷新）、03（跨设备同步）（第 36-38 行）；端口 `ThemePreferencePort` / `ThemeRegistryPort`（第 42-43 行）；风险 RISK-THEME-01（WCAG）与 RISK-THEME-02（同步冲突）（第 64-65 行） | 代码命名为 `Theme`、`ThemeDefinition`、`ThemeRepository`、`ThemeEventBus`（`crates/domain-theme/src/entity.rs`、`crates/domain-theme/src/port.rs`）；代码 `crates/domain-theme/src/invariant.rs` 的 INV-THEME-01 至 04 为 ID 合法、同作用域唯一、定义完整、版本单调，与 spec 的编号和语义不同；spec 的 WCAG 检测在代码中未实现 | 代码命名与 `invariant.rs` 编号为现状；spec 的三项不变量语义保留为 FR-14-24、FR-14-23、FR-14-26 的设计意图（不沿用 spec 编号）；RISK-THEME-01 对应 FR-14-32；RISK-THEME-02 随 FR-14-23 处理 |
| ui-redesign-multica-style.md（`docs/frontend/design/ui-redesign-multica-style.md`，日期 2026-08-28，v0.2 追加 2026-08-31 实装注记） | §1 暗色优先（第 35 行）；§7 颜色 token（第 142、145 行）；§10 暗色模式优先、亮色待后（第 193 行） | 代码默认亮色（`frontend/src/app/providers.tsx:51`）；§7 颜色取值未在代码调色板中出现 | 以代码为现状；暗色优先与 §7 颜色保留为 FR-14-35、FR-14-36 的设计意图（⬜ 未实现）。依据：主题相关的代码改动（`1dc7588b`，2026-11-22）晚于设计稿日期，默认值以代码为准 |
| ui-3pane-arch.md（`docs/frontend/design/ui-3pane-arch.md`，仅读取 §2 视觉语言） | §2.1 色彩（Star Indigo `#5B5BD6` 第 239 行、Moss Green `#3D8B5F` 第 240 行）；§2.2 字号（第 257-262 行，标题称 5 档、列出 6 个值）；§2.3 间距 4px 栅格（第 267-268 行）；§2.4 圆角 4/8/12（第 274-278 行） | 代码 `frontend/tailwind.config.ts` 与 `frontend/src/styles/theme.css` 的色值、字号、圆角与设计稿不同；§2.3 与 `frontend/src/lib/theme/types.ts:172-181` 一致 | 运行时值以代码为现状；§2.1、§2.2、§2.4 差异记为 GAP-14-03、GAP-14-15、GAP-14-18；§2.3 作为 FR-14-17 的设计依据 |
| dynamic-interaction-design.md（`docs/frontend/design/dynamic-interaction-design.md`，仅读取动效相关行与第 10.3 节） | 第 45 行"软动效用 CSS + Tailwind transition"；第 236 行 accessibility 缺口 | 全文以拖拽、协同、性能为主，与主题无直接对应条款 | 仅作为动效原则的引用；动效取值与交互细节不在本功能范围 |
| basic-design.md（`docs/basic-design.md`，仅读取第 410 行 domain-theme 索引行） | `domain-theme` 为第 3 号 supporting 行，指向 `domain-theme-spec.md` | 索引行称主题系统为 "Mecha Light / Neo-Tokyo Dark"，代码主题名为 light、dark、charisma、shanghai、cel、physis | 仅作索引，不作为证据；主题名以代码为准 |
| 01-crate-map.html（`docs/arch-live/01-crate-map.html`，仅读取第 133 行） | `domain-theme` 索引图示，标注 11 个 Rust 文件 | `crates/domain-theme/src` 中 `.rs` 文件数为 11，一致 | 仅作索引，不作为证据 |
| `docs/prototypes/6 · 设置-html/Settings.dc.html`（设置原型，读取第 206、220-223 行） | 账户 > 个人资料含"主题"（第 206 行）；Mod 目录类型过滤"主题"与条目"暗色高对比主题"（第 220-223 行） | 代码设置页无主题选项；代码 Mod 目录条目名称为 "Midnight 主题"；高对比主题未实现 | 原型差异记为 GAP-14-21、GAP-14-22；原型作为设计意图，状态以代码为准 |
| `docs/prototypes/INDEX.md`（原型索引，读取第 7 行） | 设置页映射到 `/settings`（含 Mod 目录） | 无 | 仅作映射索引 |
| PHASE-W16-THEME-IMPL-REPORT.md、PHASE-AGENT-THEME-IMPL-REPORT.md（`docs/reports/`） | 未读取 | 为历史实施报告，不描述当前代码 | 搁置；现状以代码为准，历史决策不作为现状证据 |
| 基线代码（第 5 节列出的路径） | 全部现状证据 | — | 代码为现状 |
