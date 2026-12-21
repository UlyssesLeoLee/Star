# Star UAT 实测执行报告（2026-12-20）

- **测试日期**：2026-12-20 (PST) / 2026-12-21 (UTC)
- **被测环境**：
  - 线上生产：`https://star-ca.vercel.app`（部署 `dpl_34NYUDdcd3oKbTi97CAGY5fXdZs2`，分支 `dev@a0b68fa3`）
  - 本地后端（测试机已挂载）：`http://127.0.0.1:8081`
- **证据归档目录**：`docs/evidence/uat-2026-12-20/`

---

## 1. 测试执行总览

| 测试层 | 执行范围 | 结果 | 证据文件 |
| --- | --- | --- | --- |
| **TypeScript + Vitest** | `tsc --noEmit` + 7 套件（含 `mathematicalInvariants.test.ts`、登录页与核心 API） | **34 / 34 通过（0 错）** | [vitest-and-tsc.log](../evidence/uat-2026-12-20/vitest-and-tsc.log) |
| **Rust 领域单元测试** | `cargo test -p domain-agent --lib` | **189 / 189 通过** | [rust-domain-agent.log](../evidence/uat-2026-12-20/rust-domain-agent.log) |
| **Playwright E2E（第 1 轮 `--workers=3`）** | `uat-business-acceptance` + `geometric-invariants` + `harness-security`（30 用例） | **21 通过 / 5 跳过 / 4 异常**（`ERR_CONNECTION_RESET` 与外链 `load` 超时） | [playwright-workers3-network-reset-anomaly.log](../evidence/uat-2026-12-20/playwright-workers3-network-reset-anomaly.log) |
| **Playwright 几何与安全复跑（`--workers=2`）** | `geometric-invariants-e2e.spec.ts`（7 档视口 × G1–G6 + 10 组 JWT 对抗） | **11 / 11 通过** | [playwright-geometric-workers2-pass.log](../evidence/uat-2026-12-20/playwright-geometric-workers2-pass.log) |
| **已登录浏览器真实 UAT** | `/inbox`、右侧聊天栏、`/agents`、`/settings?tab=providers`、`/memory`、`/analytics`、`390×844` | **0 Console Error**；已修复 3 项，留存 6 项异常待后续跟进 | 见第 3 节截图归档 |

---

## 2. 已修复并复测通过的问题（`dev@a0b68fa3`）

1. **右侧聊天栏 `即时通信` 挤压**：`320px` 栏内原 `w-64` 左右分栏将对话区压成窄条；已新增 `compact` 纵排模式，复测显示会话列表与输入框上下完整呈现。
2. **移动端 `390×844` 主内容区被压至 `60px`**：已将 `--chat-rail-w` 在 `<768px` 下设为 `0px`（浮层覆盖），复测 `main` 恢复至 `380×768`，截图见 [browser-uat-round2-inbox-fixed.png](../evidence/uat-2026-12-20/browser-uat-round2-inbox-fixed.png)。
3. **审批请求缺少 Bearer 鉴权头**：已在 [RightChatRail.tsx](../../frontend/src/components/chat/RightChatRail.tsx) 为 `/api/agent/approvals` 补齐 `Authorization: Bearer` 请求头。

---

## 3. 本轮实测发现的异常与保存的 Evidence

| 编号 | 级别 | 页面 / 阶段 | 异常现象 | 根因分析 | 证据 |
| --- | --- | --- | --- | --- | --- |
| **UAT-ANO-01** | **High** | `/inbox` 右侧栏「Todo / 审批」 | `GET https://star-ca.vercel.app/api/agent/approvals` 返回 **`HTTP 401`**，提示「请先登录后查看待审批项与 Shadow 快照」 | 当前浏览器会话由本地后端（`127.0.0.1:8081`）签发，Vercel 云端 Next.js 路由校验 `STAR_SESSION_SECRET` 不认本地签发令牌（Fail-Closed） | [browser-uat-round1-final.png](../evidence/uat-2026-12-20/browser-uat-round1-final.png) |
| **UAT-ANO-02** | **High** | `/agents` | `GET /api/v1/agents` 与 `GET /api/v1/argo/nodes` 返回 **`HTTP 404`**；页面展示 `Argo CLI 未接入` 与 `Agent Sessions 加载失败` | Vercel 生产环境未部署对应 Rust/Argo 后端代理或仅存在云端部分路由 | [browser-uat-round1-final.png](../evidence/uat-2026-12-20/browser-uat-round1-final.png) |
| **UAT-ANO-03** | **Medium** | 全局路由切换 | 每次路由切换触发 `GET http://127.0.0.1:8081/api/v1/admin/status` 返回 **`HTTP 403 Forbidden`** | 本地后端管理员状态探针在非管理员/跨域或未授权状态下仍持续轮询 | [rust-domain-agent.log](../evidence/uat-2026-12-20/rust-domain-agent.log) / 浏览器网络日志 |
| **UAT-ANO-04** | **Medium** | `/inbox`、`/settings`、`/agents` | 悬浮 4 方块「应用快捷导航」图标遮挡主区域左上角标题（如 `全局 / 收件箱` 中的 `全局 /` 与设置侧边栏 `账户`） | 悬浮快捷入口固定定位与主内容左上角缺少安全留白 | [browser-uat-round2-inbox-fixed.png](../evidence/uat-2026-12-20/browser-uat-round2-inbox-fixed.png) |
| **UAT-ANO-05** | **Medium** | `/settings?tab=providers` | 亮黄色主按钮使用白色文字（`登录豆包工作`、`配置个人 Gemini Key`、`添加大模型 / 供应商`）对比度偏低且长文案换行；`Google Gemini` 卡片仍显示 `未登录` | 主题高亮色与文字对比度未按 WCAG AA 校准；Google 账号登录未自动绑定 `google-ai` 提供商态 | [browser-uat-settings-providers-contrast.png](../evidence/uat-2026-12-20/browser-uat-settings-providers-contrast.png) |
| **UAT-ANO-06** | **Medium** | `/agents` 卡片 & `390×844` 移动端 | `AVATAR SPEC // S-CLASS` 中 `REALTIME_GLSL_NPR_3D` 与 `3-BAND CEL RAMP` 徽标裁切重叠；移动端 `390×844` 展开右侧栏时顶部栏与底部 `Project 目录` 条仍轻度遮挡聊天栏首尾 | 徽标容器缺少 `flex-wrap`；移动端浮层 `top/bottom` 未避让固定底栏 | [browser-uat-round2-inbox-fixed.png](../evidence/uat-2026-12-20/browser-uat-round2-inbox-fixed.png) |
| **UAT-ANO-07** | **Low** | Playwright 并发压测 | `--workers=3` 并发访问线上 `/login` 时出现 1 次 `net::ERR_CONNECTION_RESET` 与 3 次 `waitUntil: "load"` 30s 超时（降为 `--workers=2` 后 11/11 全绿） | 并发较高时受外部 Google GSI 脚本 (`accounts.google.com/gsi/client`) 加载耗时及连接重置影响，建议 E2E 统一使用 `waitUntil: "domcontentloaded"` | [playwright-workers3-network-reset-anomaly.log](../evidence/uat-2026-12-20/playwright-workers3-network-reset-anomaly.log) / [playwright-geometric-workers2-pass.log](../evidence/uat-2026-12-20/playwright-geometric-workers2-pass.log) |

---

## 4. 后续建议行动项

1. **云端/本地会话与 API 互通**：在本地后端补充 `/api/agent/approvals` 代理或统一云端签发密钥策略，并处理 `/api/v1/agents`、`/api/v1/argo/nodes` 的云端降级展示（避免裸露 404 报错）。
2. **UI 细节精修**：为悬浮「应用快捷导航」按钮避让主标题区；将 `/settings?tab=providers` 亮黄按钮文字调整为深色高对比度；为 `AVATAR SPEC` 徽标组与移动端浮层栏补齐 `flex-wrap` 与底栏安全边距。
3. **Playwright 稳定性加固**：将 `geometric-invariants-e2e.spec.ts` 中的 `waitUntil: "load"` 调整为 `domcontentloaded` + 按钮可交互等待，避免外部 Google 脚本波动触发 30s 超时。
