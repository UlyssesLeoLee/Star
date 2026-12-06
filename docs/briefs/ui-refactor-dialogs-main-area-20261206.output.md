# Lane Output: ui-refactor-dialogs-main-area-20261206

## 实施摘要

- `AddRefactorColumnDialog` 与 `AddRefactorCardsDialog` 在存在 `[data-testid="app-main"]` 时通过 portal 挂载到 AppShell 主区域；主区域内铺满可用中心区域。
- 找不到主区域时回退到 `document.body`，显示居中且受视口宽高约束的弹窗。
- 列弹窗面板和卡片列表支持内部滚动；保留现有表单、提交和关闭处理，并为卡片弹窗补充 dialog 语义与标题关联。
- 新增 `RefactorDialogs.test.tsx`，覆盖两种挂载位置、回退尺寸、关闭行为和卡片列表滚动；新增带源码漂移保护的幂等 apply/check 自动化脚本。
- 未提交。工作范围限于本 lane 声明的两个组件、测试、自动化脚本和任务文档。

## 验证命令与结果

以下命令和结果均来自本会话可见的终端调用记录；未从结果推测额外命令。

### 幂等自动化

在 worktree 根目录执行：

```powershell
py -3 scripts/automation/ui_refactor_dialogs_main_area.py --apply
py -3 scripts/automation/ui_refactor_dialogs_main_area.py --apply
py -3 scripts/automation/ui_refactor_dialogs_main_area.py --check
py -3 scripts/automation/ui_refactor_dialogs_main_area.py --check
```

- 最终居中修正后的第一轮：第一次 apply 更新两个组件；第二次报告 `already applied`；两次 check 均通过。
- Cypher 头部修正后的复核：两次 apply 均报告 `already applied`；两次 check 均通过。

### 定向测试和类型检查

在 `frontend` 目录执行：

```powershell
pnpm exec vitest run src/components/refactor/RefactorDialogs.test.tsx
pnpm run typecheck
```

- Vitest：1 个测试文件、4 个测试通过。
- Typecheck：`tsc --noEmit` 通过。
- 执行时临时建立了指向 `D:\Star\frontend\node_modules` 的 junction；目标经核对后用于验证，测试结束后已移除 junction。

### 脚本、图头和差异检查

在 worktree 根目录执行：

```powershell
py -3 -m py_compile scripts/automation/ui_refactor_dialogs_main_area.py
py -3 C:\Users\leo19\.codex\skills\CypherGraph-Guardian\skill\cypher-graph-guardian\scripts\cgg_guard.py --changed --stamp
py -3 C:\Users\leo19\.codex\skills\CypherGraph-Guardian\skill\cypher-graph-guardian\scripts\cgg_guard.py --changed
git diff --check
```

- Python 编译通过。
- CypherGraph Guardian 最终 `--changed --stamp` 与后续只读 `--changed` 均通过，报告检查 4 个源码文件。
- `git diff --check` 通过。
- 第一次 Guardian stamp 曾因自动化脚本内嵌的两个 Cypher 头部字符串被识别为额外头部而失败；拆分字符串字面量后重新 stamp 和只读检查均通过。
- 另尝试 Prettier 检查，但指定的 `D:\Star\frontend\node_modules\.bin\prettier.cmd` 不存在，未能运行该检查。

## Dispatch 状态

MAGOS dispatcher 的任务状态仍为 `deferred`（状态文件中的 `exit_code` 仍为 `null`）。本 lane 的 native worker 实施和上述验证已完成；此输出记录不修改 brief 或 dispatch 状态文件。
