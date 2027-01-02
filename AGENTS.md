# Agent instructions

- Keep changes scoped to the requested task.
- Preserve unrelated files, user data, and active worktree state.

## Interactive UI & Canvas Quality Rules

- **No fake-green jsdom tests**: Never bypass CSS `pointer-events: none`, `opacity: 0`, or layout clipping via jsdom `fireEvent`. Interactive drag/hover/linking unit tests must assert `opacity: 1` and `pointerEvents: auto` on real interactive states and test non-1:1 container rects, non-1 zoom, and non-zero viewport offsets.
- **Single-source-of-truth coordinates**: All `<svg viewBox=...>` interactive canvases must route forward (`clientToWorld`, `clientToSvg`, `clientDeltaToWorld`, `zoomViewportAtClient`) and inverse (`svgToContainerOffset`, `worldRectToContainerCss`) transforms through `frontend/src/lib/canvas/coords.ts`. Any coordinate or overlay fix requires auditing the entire component for mixed coordinate spaces and background `<rect>` elements missing `pointerEvents="none"`.
- **Six-stage end-to-end checklist for new UI/node capabilities**: Every new interactive feature (e.g., flow node kinds, ports, tools, side docks) must be wired and verified end-to-end across Types → State/Store → Render → Pointer/Keyboard Events → Execution Engine → Narrow-Viewport Layout (`1280x800` with side panels open). Floating centered toolbars must declare `max-w-` + `flex-wrap` to prevent clipping.
- **Real-browser gesture & pixel verification before release**: Before shipping changes to interactive canvases, boards, or editors, verify in a real Chromium session (or `npm run test:e2e:canvas-gate`) using actual mouse drags (`down -> move -> up`), direct clicks without occlusion, and `getBoundingClientRect()` overlay alignment deltas (`<= 2px`).
