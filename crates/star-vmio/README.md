# star-vmio

Desktop control for Star's agent swarm through the local VMIO service
(`vmio.exe serve`, `http://127.0.0.1:8765`).

Every worker is an agent of its own, `star/<tenant>/<worker>`. VMIO keeps the
books on who works where, so two workers, or a worker and the person at the
computer, do not overwrite each other.

| Need | Tool |
|---|---|
| Keep others out of a window, area, element, the foreground, or any agreed name | `vmio_claim` / `vmio_release` |
| Act only if nobody touched it since I looked | `if_revision` on every action |
| Prove the result, wait for it | `vmio_assert` |
| Claim, act and prove as one unit; retry without acting twice | `vmio_sequence` with `idempotency_key` |
| See who works, waits or collided | `vmio_agents`, `vmio_events` |
| End a worker: its actions, claims, devices | `vmio_agent_release` |

## From the REST API

`/api/v1/runtime/computer-use/`

- `POST action` `{tool, arguments, mode, target_title, approved, worker_id}` runs the tool.
  409 with `source_kind` `claimed`, `changed`, `busy` or `deadlock`: somebody is in
  the way, nothing was done. 422: an assertion or step failed. 503: VMIO does not
  answer, whether anything happened is unknown.
- `GET swarm?since=` agents and events of the tenant.
- `POST stop` ends all of Star's desktop control, also in the middle of a text, and
  keeps it off until `POST resume`.

## From the dispatcher

`DesktopAgent` is an `AgentTaskExecutor` and a `SubAgent` for tasks of kind
`desktop_control`:

```json
{
  "purpose": "fill in the form",
  "approved": true,
  "claim": [{ "ref": "e12" }],
  "wait_ms": 30000,
  "steps": [{ "tool": "vmio_ui_action", "arguments": { "ref": "e12", "action": "set_text", "text": "hello" } }],
  "checks": [{ "that": "element", "ref": "e12", "value": "hello" }]
}
```

`approved` is taken at its word: whoever queues the task must have asked a person.
`star-dispatcher` has no production caller yet; the REST API is the live path.

## CLI agents that Star starts

They get `VMIO_AGENT=star/<tenant>/<agent>-<id>` and `VMIO_AGENT_CLEANUP=1`. The
VMIO MCP bridge takes its name from there, provided the CLI passes its environment
on to MCP servers. If it does not, the bridge is named after the client and the kill
switch does not reach it; set both variables in that CLI's MCP configuration then.

## Settings

| Variable | Meaning |
|---|---|
| `STAR_VMIO_URL` | Service address; must be http on this computer |
| `VMIO_TOKEN` | Token, if the service requires one |

## Tests

`cargo test -p star-vmio`. The live tests need a running service and a throwaway
window with one text box, see `tests/live.rs`.
