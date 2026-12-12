# STAR — Agent 入口

本文件是始终加载的短入口，不复制需求、架构正文、历史记录或任务简报。保持在 8 KiB 以内；具体规则放在规范文档中，按任务加载。

## 开始工作前

1. 阅读 `README.md` 与 `docs/INDEX.md`。
2. 从索引中选择当前任务相关的需求、基本设计、详细设计、ADR 和测试文档；不要一次性加载整个 `docs/`。
3. 核对当前源码、测试和 `.github/workflows/`。日期化报告、旧提示词和历史修订记录不是当前实现或当前规则的证明。

## 不可违反的约束

- **证据优先**：设计文档、UI、mock、seed、Noop、stub、dry-run 或未验证的内存行为都不能单独证明生产能力。结论必须对应实际代码、测试或运行证据。
- **保留用户数据**：保护 dirty/untracked/ignored 文件、活动 worktree 和分支。未经明确授权，不得 force-push、清理活动 worktree、删除远端分支、覆盖用户内容或整分支合并。
- **身份真实**：使用实际认证的 GitHub/commit 身份。不得冒充 Ulysses、伪造签名或审批、编造历史；未获得的审批必须如实标为待确认。
- **架构边界**：涉及授权、owner、持久化、幂等、取消、预算、provider/version 的改动，必须遵循当前需求与 ADR；不得用 UI 状态或 mock 绕过边界。
- **安全默认拒绝**：安全关键的授权、Hook 和执行路径必须 fail closed；不得向 Agent/Plugin 暴露凭据、任意宿主 Shell 或无限制宿主挂载。
- **依赖合规**：新增或分发第三方组件前，核对完整传递依赖与分发闭包的许可证义务。

## 按任务加载

- 需求与总体设计：`docs/requirements.md`、`docs/basic-design.md`、`docs/INDEX.md`。
- 架构与决策：`docs/architecture/`、`docs/adr/`、`docs/specs/`，以及对应领域设计。
- Agent 与并行工作：`docs/agents/5-domain-leads.md`。
- 前端：`docs/frontend-design.md` 与相关 `docs/frontend-internal-*.md`。
- 数据、安全、运行时、集成：分别加载 `docs/data-design.md`、`docs/security-design.md`、`docs/runtime-design.md`、`docs/integration-design.md`。
- 测试、发布与运维：`docs/test-design.md`、`docs/uat-design.md`、`docs/ci-cd.md` 及相关 workflow。

## 验证与维护

CI workflow 是自动化门禁的事实来源。先运行与改动相关的最小验证，再按风险扩大验证范围；报告真实命令和结果，不把未执行标为 PASS。

本文件上限为 8 KiB。新增的任务专属步骤应进入对应规范、ADR、测试或运维文档，并通过本入口按需引用；不要把历史材料重新粘贴进来。
