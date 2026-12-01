# 功能文档索引（代码基线 637ed19d）

本索引列出 F01–F52 功能文档及其核对状态。所有事实取自提交 637ed19d 的 git 读取，不取工作区。

## 状态定义

| 状态 | 含义 |
|---|---|
| 已核对 | 机械核对通过：一级标题、状态摘要、代码基线、第 1–8 节、第 4.7 节齐全；文中全部 `path:line` 引用在基线中存在且行号在范围内。验证代理复读了 ✅ 与 🟡 行的抽样；未逐行复读的部分列在备注中。 |
| 未核对 | 文件已写入，但机械核对或验证代理未通过，或尚未运行验证。其中的状态标记不应视为已验证结论。 |
| 缺失 | 文件尚未写入。 |
| 排除 | 不再生成或核对。F06 的种子文档读取被用户拒绝，磁盘上保留了更早的草稿，待用户决定是否删除。 |

## 文档列表

| 编号 | 标题 | 文件 | 状态 | 备注 |
|---|---|---|---|---|
| F01 | 项目·Lane·Worktree 导航与层级 | F01-nav-project-lane.md | 已核对 | FR-01-07/08 的 DirectoryRow 调用点未读；Sidebar.tsx:401-413 未在基线读取 |
| F02 | Worktree 分支工作区与功能标签页 | F02-branch-workspace.md | 已核对 | group 页 2977–2979 与 3389 的处理体只看了开头；FR-02-24/25 的 Lane 写路径为 grep 结论 |
| F03 | Worktree 领域模型与状态机 | F03-worktree-domain.md | 未核对 | 上次核对的 7 处修正已应用；basic-design §7.1 行号与部分 ✅ 行未复核 |
| F04 | 任务卡与 IPA 看板 | F04-task-board.md | 未核对 | 机械核对误报两处原型路径（含空格与中点），文件实际存在；仅抽样复核 ✅ 与 🟡 行 |
| F05 | 计划视图：Sprint、Backlog、甘特与日历 | F05-planning-views.md | 已核对 | 全文 490 行，超过 200–450 行的常规长度；domain-planning 的 14 个测试未运行 |
| F06 | 统一画布 | F06-unified-canvas.md | 排除 | 更早的草稿；种子文档读取被拒绝；待用户决定 |
| F07 | Worktree 画布、关系与风险视图 | F07-worktree-canvas-relations.md | 已核对 | 约 15 条 ✅/🟡 引用抽样复核；133 条引用路径与行号机械核对通过 |
| F08 | Agent 关系图、Agent 视图与 Agent 画布 | F08-agent-graph-canvas.md | 未核对 | 第 7.1 节的测试计数部分未重新统计；canvas-realtime、canvas-engine 未读取 |
| F09 | 低代码流程与工作流模板 | F09-workflow-canvas-templates.md | 未核对 | 验证被安全策略中止（见待用户决定第 4 项） |
| F10 | 游戏化画布（状态待核实） | F10-gamified-canvas.md | 未核对 | |
| F11 | 协同空间 | F11-collaboration-space.md | 未核对 | |
| F12 | 文件会话管理（File Session） | F12-file-session.md | 已核对 | |
| F13 | 沙盒 | F13-sandbox.md | 未核对 | |
| F14 | 原型 | F14-prototype.md | 未核对 | |
| F15 | 收件箱、通知与即时通信 | F15-inbox-notification-im.md | 未核对 | |
| F16 | 分析 | F16-analytics.md | 未核对 | 上次核对的 6 处修正已应用，仍需修正引用路径并重跑机械核对 |
| F17 | 设置总览与能力配置 | F17-settings-capabilities.md | 未核对 | |
| F18 | MCP、Skills、Hooks 与 PreToolUse 守卫 | F18-mcp-skills-hooks-guard.md | 未核对 | |
| F19 | 凭证、API Key 与 CLI 配置档案 | F19-credentials-api-keys.md | 未核对 | |
| F20 | 开发者 API 与出站 Webhook | F20-developer-api-webhook.md | 已核对 | 设置页与 UserMenu 的部分行号未逐行复读；上游 spec 文件在基线中不存在，已记为 FR-20-35 |
| F21 | Star Agent 运行时 | F21-agent-runtime.md | 未核对 | |
| F22 | 任务执行：Multica 任务、自动驾驶与毒性任务 | F22-task-execution.md | 已核对 | 测试通过/失败未运行；schedule 生产创建路径未定位（FR-22-25 为 🟡） |
| F23 | 任务编排：LangGraph TMO 与子任务绑定 | F23-task-orchestration.md | 未核对 | |
| F24 | star 命令行与 Star Cursor | F24-cli.md | 未核对 | |
| F25 | 自动化与调度 API | F25-automation-schedule.md | 未核对 | |
| F26 | Ops 控制台与原子化 App 发布 | F26-ops-console.md | 未核对 | |
| F27 | NEMA 文件格式与解释器 | F27-nema-format.md | 未核对 | |
| F28 | Physis 物理引擎 | F28-physis-engine.md | 未核对 | |
| F29 | 主题与视觉系统 | F29-theme-visual.md | 未核对 | |
| F30 | 身份、租户与权限 | F30-identity-tenant-permission.md | 已核对 | domain 层多处行号为 ❓；SEC-007 映射与 `/.well-known/jwks.json` 挂载未确认 |
| F31 | 审计与合规 | F31-audit-compliance.md | 未核对 | |
| F32 | SCM 与 Git 同步 | F32-scm-git.md | 已核对 | `lib.rs:517` 与 nav 注册表行号未复读；合并路由的运行时重叠未验证 |
| F33 | 外部集成（GitHub、GemArc、MAGOS） | F33-integrations.md | 未核对 | |
| F34 | 验证与评审 | F34-validation-review.md | 未核对 | |
| F35 | 反馈、评论与标注 | F35-feedback-comment.md | 已核对 | 测试计数未重新统计；`/api/v1/comments` 的鉴权覆盖与 DiffAnnotator 调用方仍为 ❓ |
| F36 | 搜索 | F36-search.md | 未核对 | |
| F37 | 远程桌面、文件与终端 | F37-remote-terminal.md | 未核对 | |
| F38 | 本地运行时与隔离 | F38-local-runtime-isolation.md | 未核对 | |
| F39 | Tauri 桌面端 | F39-desktop-tauri.md | 未核对 | |
| F40 | WASM 计算引擎 | F40-wasm-engines.md | 未核对 | |
| F41 | 首次启动与 Onboarding | F41-onboarding.md | 未核对 | |
| F42 | 设备授权与可靠投递 | F42-device-delivery.md | 未核对 | |
| F43 | 后端 API 门面与 MCP 服务 | F43-backend-api-mcp.md | 已核对 | 主路由重复注册未运行验证；前端 POST 处理器主体未逐个读取 |
| F44 | 部署与发布 | F44-deploy-release.md | 未核对 | |
| F45 | Agent 对话与聊天栏 | F45-chat-rail.md | 未核对 | 上次核对的 3 处修正已应用；多组行号未逐行复读 |
| F46 | 架构图谱查看器 | F46-arch-graph-viewer.md | 未核对 | |
| F47 | 代码结构图谱 | F47-code-graph.md | 未核对 | |
| F48 | ARG 关系 | F48-arg-relations.md | 已核对 | FR-48-03/04/05/20 等 ❓ 行未再确认；部分行号误差 1–2 行 |
| F49 | 移动端与 PWA | F49-mobile-pwa.md | 未核对 | |
| F50 | 插件与 Mod | F50-plugins-mods.md | 已核对 | `page.tsx:848` 的“本地预览”分支不可达，文中未说明 |
| F51 | 仪表盘与 Wallboard（新增模块） | F51-dashboard-wallboard.md | 已核对 | 文件本体不在基线中（新增模块）；§4.5 数值未逐条复核；Next.js 路由组冲突为 ❓ |
| F52 | 表单（公开表单与提交，新增模块） | F52-forms.md | 已核对 | 部分 frontend/e2e 与 nav 引用为 ❓；文件本体不在基线中（新增模块） |

## 核对进度

- 已核对：15 / 52（F01、F02、F05、F07、F12、F20、F22、F30、F32、F35、F43、F48、F50、F51、F52）
- 未核对：36
- 缺失：0
- 排除：1（F06）

## 待用户决定

1. F06（统一画布）：种子文档 `docs/requirements/SRS-CANVAS-001.md` 的读取被拒绝。磁盘上的草稿是否删除，或由你解除限制后重新生成。
2. F51：仪表盘是独立页，还是按 `docs/frontend/design/ui-3pane-arch.md` §0.1 折入“概览”。
3. F52：表单无 UI 规格，需确认页面结构。
4. F09（低代码流程与工作流模板）：验证代理被安全策略中止，返回信息为“Haiku 5.5 can't help with this”（`[reasoning_extraction]`）。文档已写入但未核对。需要你决定：是否重开会话后再核对，或保留为未核对。
