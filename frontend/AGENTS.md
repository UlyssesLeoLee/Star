# Frontend UI boundaries

- File and checkout views must read only data bound to the currently authorized Worktree or Runtime, with explicit source context and capability state. Never use a global browser task store as checkout files, and subscribe to reactive state instead of reading `.getState()` during render. Show an unconnected/disabled state when the source is unavailable.
- Keep sidebar pins and header-tab pins as separate navigation destinations. A module may remain available for a destination where it is not pinned, and each group control must reflect and change its actual destination.
- Keep prototype surfaces clearly marked as simulated or unconnected. Disable actions without real handlers and persistence; never imply that generation, attachment, or export completed when it did not.
- Size dialogs opened from `AppShell` within its central workspace and available viewport, preserving the shell navigation; contain scrolling inside the dialog content.
