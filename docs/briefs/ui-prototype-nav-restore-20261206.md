# Restore Prototype Navigation Coverage

## Objective

Expose the existing Prototype module through the documented sidebar navigation and describe it accurately in every localized App Matrix Canvas group.

## Evidence

CodeGraph project `STAR-D-Star` is at stale fast generation `2026-11-15T15:38:24Z`. Search found `NAV_GROUPS` and `MODULE_GROUPS` in `frontend/src/lib/nav/registry.ts`; coverage reports that file as `metadata_changed`, while the i18n subtree and registry test are excluded. Direct source inspection confirms `prototype` exists in `ALL_MODULES` and `MODULE_GROUPS.canvas.tabs`, but is absent from `NAV_GROUPS`; the `canvas` group descriptions in `en.ts`, `ja.ts`, and `zh-CN.ts` omit Prototype.

## Scope

- Add `prototype` to the sidebar's existing `view` group in `frontend/src/lib/nav/registry.ts`.
- Include Prototype in the Canvas/App Matrix group description in `frontend/src/lib/i18n/en.ts`, `ja.ts`, and `zh-CN.ts`.
- Add a focused registry integrity assertion that the module is available in both the curated matrix group and sidebar navigation, and localized descriptions name it.
- Add `scripts/automation/ui_prototype_nav_restore.py` as a deterministic, idempotent apply/check entry point.

## Boundaries

- Preserve the existing `/prototype` route and `MODULE_GROUPS` membership.
- Do not change Team, Settings, App Matrix control behavior, page content, shared i18n `dictionary.ts`, or the automation registry.
- Keep all changes within the MAGOS manifest for `codex/context-memory-ui-20261205`.

## Acceptance

- Prototype appears in the sidebar `view` group and remains in `MODULE_GROUPS.canvas`.
- The localized `canvas` group description names Prototype in English, Japanese, and Simplified Chinese.
- The focused registry test, automation `--check`, frontend typecheck, Cypher Graph Guardian, and `git diff --check` pass.
- Commit only the registered files with author `Ulysses <ulysses@mavis.local>` and include `scripts/automation/ui_prototype_nav_restore.py` in the commit message.
