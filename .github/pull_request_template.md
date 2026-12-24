## WBS

<!-- Required: WBS item(s) this PR delivers, e.g. Q1.4 -->
- WBS-ID:

## What & why

<!-- One paragraph. Link the issue/spec. -->

## Impact

- [ ] Frontend / edge API
- [ ] Rust crates / runtime
- [ ] Auth / OAuth / tenant isolation
- [ ] CI/CD, release, hot-update
- [ ] Docs only
- [ ] Breaking API / contract change (add the `breaking-change` label and migration notes)

## Test evidence

<!-- Paste commands actually run and their result lines. -->
- UT / IT:
- E2E / smoke:
- Rust:

## Checklist

- [ ] PR is ≤ 1500 changed lines (otherwise split it)
- [ ] New TODOs follow `TODO(owner, WBS-ID): ...`
- [ ] No secrets, tokens or personal data in code, logs or fixtures
- [ ] Smoke checks updated if a login, protected route or health contract changed (`scripts/smoke/`)
