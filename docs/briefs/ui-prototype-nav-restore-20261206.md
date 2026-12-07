# Restore Prototype Navigation Coverage

## Objective
Expose the existing Prototype module through an actual visible sidebar entry and describe it accurately in every localized App Matrix Canvas group.

## Owner and isolation
- Branch: `codex/context-memory-ui-20261205`.
- Worktree: `D:/Star/.worktrees/context-memory-ui-20261205`.
- Base: `dev` at the lane's recorded base.
- Use only paths in this registered lane manifest.
- Do not rebase, merge, clean, or change other lanes.

## Current evidence
- `SidebarShortcuts.tsx` reads user-pinned modules from `sidebarItemIds` and its default global entries only from `NAV_GROUPS["home-personal"]`.
- No current UI consumer reads `NAV_GROUPS.view`; adding Prototype there alone does not render a visible sidebar entry.
- The Prototype module route and Canvas `MODULE_GROUPS` membership already exist. This task restores a real sidebar link and keeps the localized Canvas descriptions.
- Codebase Memory MCP coverage calls returned `Transport closed`; CodeGraph showed the current `SidebarShortcuts` source. Candidate-lane registry content must be checked directly because CodeGraph is rooted at `D:/Star`.

## Scope
- Put Prototype in the registry group actually consumed by the sidebar global shortcut list (`home-personal`); remove it from `view` if the registry integrity rules require unique group membership.
- Retain the existing `view` membership: current registry data already repeats `review` across `home-core` and `project`, and no integrity test requires unique navigation-group membership.
- Keep the existing route and Canvas `MODULE_GROUPS` membership.
- Update the integrity assertion and `scripts/automation/ui_prototype_nav_restore.py --check` to verify the consumed sidebar group, not the unused `view` entry.
- Preserve the English, Japanese, and Simplified Chinese Canvas descriptions.
- Do not modify `SidebarShortcuts.tsx` or files outside the registered manifest.

## Acceptance
- Prototype is rendered by the current sidebar shortcut path when not separately pinned.
- The integrity test verifies `NAV_GROUPS["home-personal"]` includes Prototype and its route resolves.
- Localized Canvas descriptions include Prototype in all three locales.
- Focused registry test, automation `--check`, frontend typecheck, CypherGraph Guardian, and `git diff --check` pass.
- Commit only registered files with author `Ulysses <ulysses@mavis.local>` and include `scripts/automation/ui_prototype_nav_restore.py` in the commit message.

## Read COMMENTS
- Check for task comments addressed to this task before editing; none were included in the original dispatch context.
