/*
@cypher schema=1 source_sha256=03931a93299dbd7e6882b855f8e1b48668dccd216ed6c72ea571ffb22bad608a
MERGE (self:File {path:"frontend/src/lib/nav/registry.ts"})
MERGE (allModules:Symbol {id:"frontend/src/lib/nav/registry.ts::ALL_MODULES",kind:"constant"})
MERGE (matrixGroups:Symbol {id:"frontend/src/lib/nav/registry.ts::MODULE_GROUPS",kind:"constant"})
MERGE (matrixIds:Symbol {id:"frontend/src/lib/nav/registry.ts::matrixModuleIds",kind:"constant"})
MERGE (matrixModules:Symbol {id:"frontend/src/lib/nav/registry.ts::MATRIX_MODULES",kind:"constant"})
MERGE (matrixAliases:Symbol {id:"frontend/src/lib/nav/registry.ts::MATRIX_SEARCH_ALIASES",kind:"constant"})
MERGE (self)-[:DEFINES]->(allModules)
MERGE (self)-[:DEFINES]->(matrixGroups)
MERGE (self)-[:DEFINES]->(matrixIds)
MERGE (self)-[:DEFINES]->(matrixModules)
MERGE (self)-[:DEFINES]->(matrixAliases)
MERGE (matrixModules)-[:READS]->(allModules)
MERGE (matrixIds)-[:READS]->(matrixGroups)
MERGE (matrixModules)-[:READS]->(matrixIds)
@endcypher
*/
import {
  Inbox,
  CheckSquare,
  FolderKanban,
  Bot,
  BarChart3,
  Settings,
  SquareKanban,
  SquareChartGantt,
  LayoutDashboard,
  Users,
  Building2,
  FileText,
  MessageSquare,
  Workflow,
  ShieldCheck,
  Hammer,
  Calendar,
  GitBranch,
  MessageCircleWarning,
  ListTodo,
  GitFork,
  Plug,
  Search,
  Server,
  Boxes,
  History,
  Zap,
  Network,
  Briefcase,
  Key,
  Terminal,
  Sparkles,
  Monitor,
  FolderOpen,
  Smartphone,
  RefreshCw,
  Webhook,
  Code2,
  Bell,
  ShieldAlert,
  Palette,
  SlidersHorizontal,
  GitMerge,
} from "lucide-react";

export type ModuleCategory =
  | "core"
  | "work"
  | "agent"
  | "integration"
  | "system";

export interface ModuleDefinition {
  id: string;
  label: string;
  code: string;
  href: string;
  category: ModuleCategory;
  categoryLabel: string;
  description: string;
  // React 19 兼容: ElementType 默认变窄, 给 icon 一个明确的 component type.
  icon: React.ComponentType<{ size?: number; strokeWidth?: number; className?: string }>;
  isCore?: boolean;
  count?: number;
}

// =====================================================================
// CATEGORY_STYLES — 5 域分色
//
// Rationale (per 2026-09-02 15:42 JST 拍板):
//   - 侧栏使用 "彩色 icon tile + 域语义分色"
//   - Lucide 没有 filled 变体, 但可以用 圆角色块 + line icon + 域染色
//     形成统一的"色块底 + 图标"卡片风格
//   - 5 域色: cyan (core) / sky (work) / emerald (agent) / violet
//     (integration) / amber (system), 与现有界面主色保持协调
//     (#0052CC / #36B37E / #6554C0 / #FF8B00) 视觉接近
//   - 同时支持 light/dark mode (light 用 -700 / dark 用 -300/400)
//   - bg + text + border 三组 class, 配 hover / active / glow variant
// =====================================================================
export interface CategoryStyle {
  /** 色块底 (低透明) */
  bg: string;
  /** 色块底 (active 状态, 强透明) */
  bgActive: string;
  /** 前景色 (icon 主色) */
  text: string;
  /** 边框色 */
  border: string;
  /** 边框色 (active 状态, 更亮) */
  borderActive: string;
  /** hover glow shadow (rgba 已硬编码, 跟 Tailwind 默认色匹配) */
  glow: string;
  /** 小圆点 / 徽章色 (1px-4px 元素) */
  dot: string;
  /** 域名称 (i18n key 引用) */
  name: string;
}

export const CATEGORY_STYLES: Record<ModuleCategory, CategoryStyle> = {
  // Core — cyan (保留现有 accent 色系, 主品牌)
  // Per 2026-09-02 16:13 JST 视觉走查 v2: bg /15→/20, text 800→900
  // 解决 low-alpha 大色块下 amber/cyan 视觉撞色, 强化全 5 域 hue 排开
  core: {
    bg: "bg-cyan-500/20 dark:bg-cyan-400/20",
    bgActive: "bg-cyan-500/30 dark:bg-cyan-400/30",
    text: "text-cyan-900 dark:text-cyan-200",
    border: "border-cyan-500/50 dark:border-cyan-400/50",
    borderActive: "border-cyan-500/80 dark:border-cyan-400/80",
    glow: "shadow-[0_0_12px_rgba(34,211,238,0.45)]",
    dot: "bg-cyan-500 dark:bg-cyan-400",
    name: "Core",
  },
  // Work — blue (用 blue-500 跟 core cyan-500 区分明显)
  work: {
    bg: "bg-blue-500/20 dark:bg-blue-400/20",
    bgActive: "bg-blue-500/30 dark:bg-blue-400/30",
    text: "text-blue-900 dark:text-blue-200",
    border: "border-blue-500/50 dark:border-blue-400/50",
    borderActive: "border-blue-500/80 dark:border-blue-400/80",
    glow: "shadow-[0_0_12px_rgba(59,130,246,0.45)]",
    dot: "bg-blue-500 dark:bg-blue-400",
    name: "Work",
  },
  // Agent — emerald (#36B37E)
  agent: {
    bg: "bg-emerald-500/20 dark:bg-emerald-400/20",
    bgActive: "bg-emerald-500/30 dark:bg-emerald-400/30",
    text: "text-emerald-900 dark:text-emerald-200",
    border: "border-emerald-500/50 dark:border-emerald-400/50",
    borderActive: "border-emerald-500/80 dark:border-emerald-400/80",
    glow: "shadow-[0_0_12px_rgba(52,211,153,0.45)]",
    dot: "bg-emerald-500 dark:bg-emerald-400",
    name: "Agent",
  },
  // Integration — violet (#6554C0)
  integration: {
    bg: "bg-violet-500/20 dark:bg-violet-400/20",
    bgActive: "bg-violet-500/30 dark:bg-violet-400/30",
    text: "text-violet-900 dark:text-violet-200",
    border: "border-violet-500/50 dark:border-violet-400/50",
    borderActive: "border-violet-500/80 dark:border-violet-400/80",
    glow: "shadow-[0_0_12px_rgba(167,139,250,0.45)]",
    dot: "bg-violet-500 dark:bg-violet-400",
    name: "Integration",
  },
  // System — amber (#FF8B00, 提到 /20 避免跟 cyan 撞色)
  system: {
    bg: "bg-amber-500/20 dark:bg-amber-400/20",
    bgActive: "bg-amber-500/30 dark:bg-amber-400/30",
    text: "text-amber-900 dark:text-amber-200",
    border: "border-amber-500/50 dark:border-amber-400/50",
    borderActive: "border-amber-500/80 dark:border-amber-400/80",
    glow: "shadow-[0_0_12px_rgba(251,191,36,0.45)]",
    dot: "bg-amber-500 dark:bg-amber-400",
    name: "System",
  },
};

/** 取域色卡 (缺省回退 core, 避免 undefined 错误) */
export function getCategoryStyles(category: ModuleCategory): CategoryStyle {
  return CATEGORY_STYLES[category] ?? CATEGORY_STYLES.core;
}

export const ALL_MODULES: ModuleDefinition[] = [
  // ── Core Workspaces ──────────────────────────────────────────────
  {
    id: "inbox",
    label: "Inbox",
    code: "01",
    href: "/inbox",
    category: "core",
    categoryLabel: "Core Workspace",
    description: "通知中心、@提及与审计流聚合工作台",
    icon: Inbox,
    isCore: true,
    count: 5,
  },
  {
    id: "issues",
    label: "Sprint",
    code: "02",
    href: "/sprint",
    // Per 2026-09-05 19:13 JST 拍板: /issues 重命名 /sprint, 内部 id 保留向后兼容 (MODULE_MAP.has("issues") 测试)
    // Per 2026-09-02 16:13 JST 域分色: Issues 是工作项主面板, 归 work 域
    category: "work",
    categoryLabel: "Core Workspace",
    description: "Sprint 视图 + 列表 + 树形全景视图, 默认打开 Sprint",
    icon: CheckSquare,
    isCore: true,
  },
  {
    id: "projects",
    label: "Projects",
    code: "03",
    href: "/projects",
    // Per 2026-09-02 16:13 JST 域分色: Projects 是项目工作区, 归 work 域
    category: "work",
    categoryLabel: "Core Workspace",
    description: "多面板项目工作区 (Timeline / Backlog / Agents / Worktrees / IPA 技能; per 2026-11-17 去重 Kanban 并入 /kanban)",
    icon: FolderKanban,
    isCore: true,
  },
  {
      id: "team",
      label: "团队",
      code: "TM",
      href: "/team",
      // 统一团队模块: 身份与成员 + agent中心 合并 (per 用户指令)
      //   - 人类与 Agent 身份统一列表 (store.identities, 按 type 分区)
      //   - 给 Agent 选供应商 (LLM provider / model / baseUrl / apiKey)
      //   - 给人类与 Agent 创建小队 (TeamPanel 小队区)
      //   - Agent 会话中心 (store.agentSessions + 14 状态机)
      category: "core",
      categoryLabel: "Organization",
      description: "统一团队管理: 人类与 Agent 身份、Agent 供应商、人机小队",
      icon: Users,
      isCore: true,
    },
  {
    id: "agents",
    label: "Agents",
    code: "04",
    href: "/agents",
    // Per 2026-09-02 16:13 JST 域分色: Agents 是智能 agent 编排, 归 agent 域
    category: "agent",
    categoryLabel: "Core Workspace",
    description: "Agent 中心 (非无限画布: 工作流/设置) — Agent 无限画布在 Canvas 的 Agent 画布选项卡 (per 2026-11-15)",
    icon: Bot,
    isCore: true,
  },
  {
    id: "analytics",
    label: "Analytics",
    code: "05",
    href: "/analytics",
    // Per 2026-09-02 16:13 JST 域分色: Analytics 是工程效能, 归 work 域
    category: "work",
    categoryLabel: "Core Workspace",
    description: "工程效能大盘、燃尽图与遥测指标统计",
    icon: BarChart3,
    isCore: true,
  },
  {
    id: "settings",
    label: "Settings",
    code: "06",
    href: "/settings",
    // Per 2026-09-02 16:13 JST 域分色: Settings 是系统级配置, 归 system 域
    category: "system",
    categoryLabel: "Core Workspace",
    description: "租户全局配置、团队成员、安全与权限管理",
    icon: Settings,
    isCore: true,
  },
  {
      id: "advanced-settings",
      label: "Advanced Settings",
      code: "ADV",
      href: "/settings/advanced/hooks",
      category: "system",
      categoryLabel: "System Extensions",
      description: "Skills、Hooks、MCP 与 Plugins 的统一高级设置入口",
      icon: SlidersHorizontal,
      isCore: true,
    },
  {
    id: "remote",
    label: "Remote Control",
    code: "M",
    href: "/remote",
    // Per 2026-09-02 16:13 JST 域分色: Remote 是手机端连接, 归 system 域
    category: "system",
    categoryLabel: "Core Workspace",
    description: "手机端远程连接 desktop / terminal / files (per 2026-09-01 PHASE-MOBILE-PWA v0.2)",
    icon: Smartphone,
    isCore: true,
  },

  // ── Tactical Views ───────────────────────────────────────────────
  {
    id: "kanban",
    label: "Kanban Board",
    code: "KB",
    href: "/kanban",
    category: "work",
    categoryLabel: "Work Management",
    description: "4 态泳道即时拖拽任务看板",
    icon: SquareKanban,
  },
  {
    id: "timeline",
    label: "Timeline & Gantt",
    code: "TL",
    href: "/projects?tab=timeline",
    category: "work",
    categoryLabel: "Work Management",
    description: "甘特图排期、里程碑与日历时间线联动",
    icon: SquareChartGantt,
  },
  {
    id: "backlog",
    label: "Backlog",
    code: "BL",
    href: "/projects?tab=backlog",
    category: "work",
    categoryLabel: "Work Management",
    description: "需求待办列表与优先级排期池",
    icon: LayoutDashboard,
  },

  // ── Agent & Worktree Tools ───────────────────────────────────────
  {
    id: "agent-windows",
    label: "Agent Windows",
    code: "WIN",
    href: "/agent-windows",
    category: "agent",
    categoryLabel: "Worktree / Agent",
    description: "Agent 多终端并行任务执行窗口",
    icon: Sparkles,
  },
  {
    id: "worktree",
    label: "Worktree Manager",
    code: "WT",
    href: "/worktree",
    category: "agent",
    categoryLabel: "Worktree / Agent",
    description: "Git Worktree 隔离分支工作流与状态机",
    icon: GitBranch,
  },
  {
    id: "validation",
    label: "Validation Test",
    code: "VAL",
    href: "/canvas/canvas-001?tab=agent",
    category: "agent",
    categoryLabel: "Worktree / Agent",
    description: "自动化用例验证与断言测试套件",
    icon: ShieldCheck,
  },
  {
    id: "context",
    label: "Context Graph",
    code: "CTX",
    href: "/context",
    category: "agent",
    categoryLabel: "Worktree / Agent",
    description: "Agent 上下文知识图谱与决策包",
    icon: ListTodo,
  },
  {
    id: "feedback",
    label: "Agent Feedback",
    code: "FB",
    href: "/inbox?type=feedback",
    category: "agent",
    categoryLabel: "Worktree / Agent",
    description: "人机协作反馈回路与异常预警",
    icon: MessageCircleWarning,
  },
  // Per 2026-11-16: /agent-view 路由删除 (redirect 移入 legacy 表) —
  //   入口改为 Canvas「Agent 画布」标签 (?tab=agent), 已合并入 development 模块
  {
      id: "agent-relationships",
      label: "Agent Relationships",
      code: "AR",
      href: "/agent-relationships",
      category: "agent",
      categoryLabel: "Worktree / Agent",
      description: "Agent 关系图谱 (成就/编辑/模板/视图, per 2026-11-15 canvas 自审补注册)",
      icon: GitMerge,
    },

  // ── Work Management Modules ──────────────────────────────────────
  {
    id: "workflow",
    label: "Workflow Engine",
    code: "WF",
    href: "/workflow",
    category: "work",
    categoryLabel: "Work Management",
    description: "自动化工作流编排与状态流转规则",
    icon: Workflow,
  },
  {
      id: "development",
      label: "Development Hub",
      code: "DEV",
      href: "/canvas/canvas-001?tab=agent",
      category: "work",
      categoryLabel: "Work Management",
      description: "变更集 ChangeSet 与分支代码协同 + Agent Canvas (原 /agent-view 路由已删除, 重定向至此)",
      icon: Hammer,
    },
  {
    id: "planning",
    label: "Planning Hub",
    code: "PLN",
    href: "/planning",
    category: "work",
    categoryLabel: "Work Management",
    description: "Sprint 迭代规划与容量负荷评估",
    icon: Calendar,
  },

  // ── Integrations & Security ──────────────────────────────────────
  {
    id: "scm",
    label: "SCM Provider",
    code: "SCM",
    href: "/scm",
    category: "integration",
    categoryLabel: "Integration & Security",
    description: "Git VCS 仓库与 Pull Request 追踪",
    icon: GitFork,
  },
  {
    id: "integration",
    label: "MCP Integrations",
    code: "MCP",
    href: "/integration",
    category: "integration",
    categoryLabel: "Integration & Security",
    description: "第三方工具链与 MCP 服务连接网关",
    icon: Plug,
  },
  {
    id: "api-keys",
    label: "API Keys & Secrets",
    code: "KEY",
    href: "/settings/api-keys",
    category: "integration",
    categoryLabel: "Integration & Security",
    description: "凭据密钥保管库与模型 API Key 配置",
    icon: Key,
  },
  {
    id: "developer-console",
    label: "Developer Console",
    code: "DC",
    href: "/settings/developer",
    category: "integration",
    categoryLabel: "Integration & Security",
    description: "Developer API (REST + MCP) + 出站 Webhook 管理 (per 2026-09-02 14:06 JST 拍板, 2026-11-12 补建路由)",
    icon: Code2,
  },
  {
      id: "webhooks",
      label: "Webhooks",
      code: "WHK",
      href: "/settings/developer?tab=webhooks",
      category: "integration",
      categoryLabel: "Integration & Security",
      description: "出站 Webhook endpoint + 5 域预置通知模板 (Settings → Developer Console 子标签)",
      icon: Webhook,
    },
  {
        id: "cli-profiles",
        label: "CLI Profiles",
        code: "CLI",
        href: "/settings/cli-profiles",
        category: "integration",
        categoryLabel: "Integration & Security",
        description: "命令行环境配置与凭据模板",
        icon: Terminal,
      },
    {
        id: "search",
        label: "Universal Search",
        code: "SRC",
        href: "/search",
        category: "integration",
        categoryLabel: "Integration & Security",
        description: "全域跨模块语义检索与索引",
        icon: Search,
      },

        // ── System & Meta ────────────────────────────────────────────────
      {
        id: "local-runtime",
        label: "Local Runtime",
        code: "RUN",
        href: "/local-runtime",
        category: "system",
        categoryLabel: "System & Meta",
        description: "本地容器执行时与守护进程控制台",
        icon: Server,
      },
      {
        id: "audit",
    label: "Audit Log",
    code: "AUD",
    href: "/audit",
    category: "system",
    categoryLabel: "System & Meta",
    description: "不可篡改操作合规审计日志",
    icon: History,
  },
  {
    id: "automation",
    label: "Automation Triggers",
    code: "AUT",
    href: "/automation",
    category: "system",
    categoryLabel: "System & Meta",
    description: "事件驱动自动化与 Webhook 调度",
    icon: Zap,
  },
  {
    id: "relation",
    label: "Entity Relations",
    code: "REL",
    href: "/relation",
    category: "system",
    categoryLabel: "System & Meta",
    description: "跨域实体依赖网状图谱",
    icon: Network,
  },
  {
    id: "permission",
    label: "RBAC Permissions",
    code: "SEC",
    href: "/permission",
    category: "system",
    categoryLabel: "System & Meta",
    description: "细粒度角色权限策略矩阵",
    icon: ShieldCheck,
  },
  {
    id: "identity",
    label: "Identity & Members",
    code: "IDN",
    href: "/identity",
    category: "system",
    categoryLabel: "System & Meta",
    description: "成员账号、组织架构与鉴权身份",
    icon: Users,
  },
  {
    id: "admin",
    label: "Admin Console",
    code: "ADM",
    href: "/admin",
    category: "system",
    categoryLabel: "System & Meta",
    description: "管理员后台 (Google 登录 · lidian727@gmail.com 唯一管理员)",
    icon: ShieldAlert,
  },
  {
    id: "tenant",
    label: "Tenant Admin",
    code: "TNT",
    href: "/tenant",
    category: "system",
    categoryLabel: "System & Meta",
    description: "多租户隔离与资源配额控制",
    icon: Building2,
  },
  // ── Refactor Sweep (per 2026-09-02 10:41 JST 拍板) ──
  // 分批对已完成任务做重构, 5 状态 todo/doing/testing/review/done 看板,
  // 走完一轮回到 todo, 累计轮次. 跟 Kanban 一样可自定义列.
  {
    id: "refactor",
    label: "Refactor Sweep",
    code: "RFS",
    href: "/refactor",
    category: "work",
    categoryLabel: "Work Management",
    description: "分批次重构已完成任务 · todo→done 循环, 列可自定义",
    icon: RefreshCw,
  },
  {
    id: "nema",
    label: "NEMA Tasks",
    code: "NEMA",
    href: "/nema",
    category: "agent",
    categoryLabel: "Worktree / Agent",
    description: "文件即任务 · 共同编辑文件自动 .nema 侧车, 可打开为 Star 任务",
    icon: FileText,
  },
  {
    id: "ops",
    label: "Ops Console",
    code: "OPS",
    href: "/ops",
    category: "system",
    categoryLabel: "System & Meta",
    description: "运维控制台 (仅管理员, per 2026-11-14 页面结构 7)",
    icon: Monitor,
  },
  {
    id: "sandbox",
    label: "Sandbox",
    code: "SBX",
    href: "/sandbox",
    category: "agent",
    categoryLabel: "Worktree / Agent",
    description: "沙盒控制台 · 会话列表 / 运行命令 (sandboxd gRPC 接入点, WBS 6.5.2)",
    icon: Boxes,
  },
  {
    id: "prototype",
    label: "Prototype",
    code: "PTY",
    href: "/prototype",
    category: "agent",
    categoryLabel: "Worktree / Agent",
    description: "设计原型与实验区画廊 (wireframe / 游戏 / IPA 看板原型)",
    icon: Palette,
  },
  {
    id: "canvas",
    label: "Canvas",
    code: "CNV",
    href: "/canvas",
    category: "agent",
    categoryLabel: "Worktree / Agent",
    description: "无限画布中心 · 白板/Agent画布/关系图 3 标签 (Worktree 5 视图在关系图标签内直达)",
    icon: Network,
  },
  {
    id: "review",
    label: "Review",
    code: "RVW",
    href: "/review",
    category: "core",
    categoryLabel: "Core Workspace",
    description: "自审 / 交叉审核 ReviewRecord 列表 (按 Status 分组, per requirements §27.4 RVW-001/002)",
    icon: MessageSquare,
    isCore: true,
  },
  {
    id: "notification",
    label: "Notifications",
    code: "NTF",
    href: "/notification",
    category: "integration",
    categoryLabel: "Integration & Security",
    description: "站内通知与订阅管理 (per ui-3pane-arch §1.2.1 管理→集成)",
    icon: Bell,
  },
  {
    id: "collaboration",
    label: "Collaboration",
    code: "COL",
    href: "/collaboration",
    category: "system",
    categoryLabel: "System & Meta",
    description: "多用户协同工作区与设备身份 (per ui-3pane-arch §1.2.1 管理→运维)",
    icon: Users,
  },
];

export const MODULE_MAP = new Map<string, ModuleDefinition>(
  ALL_MODULES.map((m) => [m.id, m])
);

// =====================================================================
// NAV_GROUPS — Sidebar 5 组结构 (per docs/frontend/design/ui-3pane-arch.md
// §1.2 v0.2 + §1.2.1 26 路由映射, 2026-11-13 用户发令 "左侧导航按文档")
// 2026-11-14 实测生产与设计书核对后修正:
//   - home-core 补齐 Review (设计书 5 核心项, /review 路由本轮新建)
//   - project 组 + nema (文件即任务, 工作入口)
//   - view 组 + refactor/search (设计书视图族 + "我保存的搜索")
//   - admin-org 移出 admin → admin-dev (内部页, 设计书组织组=Tenant/Identity/Permission/Workspace)
//   - admin-integration + notification (设计书 = SCM/Integration/Notification)
//   - admin-ops + collaboration (设计书 = LocalRuntime/Audit/Automation/Collaboration)
//   - admin-dev 收敛为设计书 4 项 + 新路由兜底 (advanced-settings/developer-console/admin)
//   - other 不再兜底未映射模块: ALL_MODULES 全量显式映射, other 仅承载用户钉选
// =====================================================================
export type NavGroupId =
  | "home-core"
  | "home-personal"
  | "project"
  | "view"
  | "admin-org"
  | "admin-integration"
  | "admin-ops"
  | "admin-dev"
  | "other";

export const NAV_GROUPS: Record<NavGroupId, string[]> = {
  // per 2026-11-14 artifact 设计: Branch 功能 tabs 在顶栏 (DEFAULT_HEADER_TABS),
  // 侧栏收敛为 项目列表(LANE树) + 全局组(收件箱/Agent中心/分析) + 管理(4子组)
  "home-core": ["review", "settings"],
  // 全局组 (per artifact: 左栏底部 全局)
  "home-personal": ["inbox", "agents", "analytics"],
  // 项目与工作流类 (worktree/agent/feedback/validation/review 收纳)
  project: ["projects", "planning", "issues", "worktree", "feedback", "validation", "review"],
  // 视图: 其余视图族
  view: ["timeline", "backlog", "refactor", "search"],
  // per §1.2.1 管理 → 组织 (团队/身份/权限/租户/协同)
    "admin-org": ["team", "identity", "permission", "tenant", "collaboration"],
    // per §1.2.1 管理 → 集成 (SCM/Integration/Notification + 新路由)
      "admin-integration": ["scm", "integration", "notification", "api-keys", "cli-profiles"],
    // per §1.2.1 管理 → 运维 (7 运维控制台 首; LocalRuntime/Audit/Automation + remote)
    "admin-ops": ["ops", "local-runtime", "audit", "automation", "remote"],
  // per §1.2.1 管理 → 开发者 (过渡: Development/Workflow/Relation/Context + 内部页)
  "admin-dev": [
    "development",
    "workflow",
    "relation",
    "context",
    "agent-windows",
    "agent-view",
    "advanced-settings",
    "developer-console",
    "admin",
  ],
  // 仅承载用户钉选自定义 (per §1.2 交互原则 Pinned ≤3); 不再兜底未映射模块
  other: [],
};

export const NAV_GROUP_ORDER: NavGroupId[] = [
  "home-personal",
  "home-core",
  "project",
  "view",
  "admin-org",
  "admin-integration",
  "admin-ops",
  "admin-dev",
  "other",
];


// =====================================================================
// APP MATRIX curated groups. ALL_MODULES remains the compatibility registry for
// existing pins, links and search; a matrix entry is not proof of live capability.
// =====================================================================
export type ModuleGroupId = "tasks" | "canvas" | "execution" | "analytics" | "agents" | "plugins";

export interface ModuleGroupDef {
  id: ModuleGroupId;
  /** Curated module IDs, not all compatibility entries. */
  tabs: string[];
  defaultTab: string;
}

export const MODULE_GROUPS: ModuleGroupDef[] = [
  {
    id: "tasks",
    tabs: ["projects", "kanban"],
    defaultTab: "kanban",
  },
  {
    id: "canvas",
    tabs: ["canvas", "nema"],
    defaultTab: "canvas",
  },
  {
    id: "execution",
    tabs: ["workflow"],
    defaultTab: "workflow",
  },
  {
    id: "analytics",
    tabs: ["analytics"],
    defaultTab: "analytics",
  },
  {
    id: "agents",
    tabs: ["team", "agents", "inbox"],
    defaultTab: "agents",
  },
  {
    id: "plugins",
    tabs: ["settings", "scm"],
    defaultTab: "settings",
  },
];

const matrixModuleIds = new Set(MODULE_GROUPS.flatMap((group) => group.tabs));
export const MATRIX_MODULES = ALL_MODULES.filter((module) => matrixModuleIds.has(module.id));

/** Former entries whose existing views are reachable from a retained module. */
export const MATRIX_SEARCH_ALIASES: Readonly<Record<string, readonly string[]>> = {
  projects: ["timeline", "backlog"],
  kanban: ["issues"],
  inbox: ["notification"],
  settings: ["advanced-settings", "api-keys", "cli-profiles", "developer-console", "webhooks", "identity", "permission", "tenant", "integration"],
};

/** 设置域模块 (右上角用户菜单, 不算汇总模块) */
export const SETTINGS_DOMAIN_IDS = [
  "settings", "advanced-settings", "identity", "permission", "tenant", "admin", "api-keys", "cli-profiles",
] as const;
