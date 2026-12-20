# Star

面向 AI 协作开发（Vibe Coding）的项目与工作区管理平台。

本 README 以 **Web / Vercel 版**（[`frontend/`](frontend/)）的实际产品功能为准。

---

## 核心功能

### 1. 项目导航与工作台框架

- **四级目录结构**：按 `Project → Lane → Worktree → Branch` 组织工作区，不依赖远端仓库分支即可创建与管理 Lane。
- **自定义导航与快捷检索**：支持通过 **App Matrix** 自由增删顶部标签与侧边栏快捷入口；按 `⌘K` / `Ctrl+K` 唤起全局命令面板，按 `Ctrl/Cmd + B` 折叠左侧目录栏。
- **全局聊天栏**：所有界面右侧均可展开或折叠聊天面板，支持上下文视图与对话主题切换。

### 2. 任务管理与项目视图

- **任务看板（`/kanban`）**：统一集成任务看板拖拽、Sprint、IPA 工程流程看板、按文件开卡、甘特图时间线、日历与燃尽图；任务卡支持优先级、故事点、子任务及关联文档。
- **项目工作区（`/projects`、`/worktree`）**：集中查看 Timeline、Backlog、Agents、Worktrees 与 Lane 配置。
- **缺陷管理（`/defect`）**：支持缺陷列表、统一任务详情抽屉与验证状态追踪。

### 3. 画布与 `.nema` 文件协作

- **统一画布（`/canvas`）**：按当前 Worktree / Lane 上下文进入，聚合白板画布、Agent 拓扑画布、关系图、可视化流程编排（含输入/输出端口与条件、循环、分支等控制流节点）以及 Git 画布。
- **文件即任务（`/nema`）**：多人或多 Agent 共同编辑的文件可自动生成 `.nema` 侧车规约，并可直接作为 Star 任务卡打开与追踪。

### 4. 团队、Agent 与收件箱

- **团队与 Agent（`/team`、`/agents`）**：统一管理人类成员与 Agent 身份、人机小队、模型供应商与 API Key 配置，并查看 Agent 会话与运行状态。
- **收件箱（`/inbox`）**：汇总通知、评审、评论与系统反馈。

### 5. 分析、工作流与设置

- **工程分析（`/analytics`）**：提供燃起图、速度、累计流图、控制图、周期时间、吞吐量与预测等多维统计图表。
- **工作流（`/workflow`）**：查看项目绑定的状态机流程、状态分类与迁移守卫规则。
- **设置与扩展（`/settings`、`/settings/advanced/hooks`）**：统一配置账户、角色权限、CLI Profiles、Webhooks，以及 **Skills / Hooks / MCP / Plugins** 扩展。
- **代码托管与远控（`/scm`、`/remote`）**：查看仓库与变更请求追踪，以及面向移动端的远程桌面 / 终端 / 文件控制入口。

### 6. 主题、语言与跨端体验

- **6 套内置主题**：支持暗夜神格（Dark）、少年原画（Light）、极魅像素（Charisma）、老上海月份牌（Shanghai）、日式赛璐璐（Cel）与 Physis 3D（快捷键 `Cmd/Ctrl + Shift + T` 切换）。
- **三语界面**：支持简体中文（默认）、English、日本語即时切换。
- **PWA 与移动端适配**：支持作为 PWA 安装到桌面或移动端使用，界面自适应窄屏底部导航；配置 `STAR_FLUTTER_WEB_URL` 时支持移动端自动跳转（可通过 `?web=1` 保留 Web 版）。

---

## 快速开始

### 本地运行 Web 版

```bash
cd frontend
npm ci
npm run dev
```

启动后访问 `http://localhost:3000`（根路径 `/` 默认跳转至 `/inbox`）。

### Vercel 部署

- 将 Vercel 项目的 **Root Directory** 设置为 `frontend`
- 框架预设为 `Next.js`，构建配置见 [`frontend/vercel.json`](frontend/vercel.json)（`npm ci` / `npm run build`）

### 使用说明

- Web 版可独立启动体验完整界面与本地工作流；在未连接服务端或本地运行时时，依赖后端持久化的能力（如目录树演示模式、收件箱、实时协作、Agent/沙盒执行与部分分析指标）会以演示数据或显式的「未接入」状态提示，不会伪造实时生产结果。
- 本地开发如需联动自托管后端 API，可通过环境变量 `STAR_API_BACKEND_ORIGIN`（默认 `http://127.0.0.1:8081`）由 `/api/v1/*` 同源代理转发。

---

## 许可证

本项目采用 No License（保留所有权利 / All Rights Reserved），详情见 [LICENSE](LICENSE)。
