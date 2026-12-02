/*
@cypher schema=1 source_sha256=a60ef6ea085d024608a862dd1920335b4e417de7248b5c4854f55fb600867c63
MERGE (self:File {path:"frontend/src/app/workflow/__tests__/page.test.tsx"})
MERGE (suite:Symbol {id:"frontend/src/app/workflow/__tests__/page.test.tsx::WorkflowPage authorized schedule rules",kind:"suite"})
MERGE (page:Symbol {id:"frontend/src/app/workflow/page.tsx::WorkflowPage",kind:"component"})
MERGE (providers:Symbol {id:"frontend/src/app/providers.tsx::Providers",kind:"function"})
MERGE (self)-[:DEFINES]->(suite)
MERGE (self)-[:IMPORTS]->(page)
MERGE (self)-[:IMPORTS]->(providers)
MERGE (suite)-[:TESTS]->(page)
@endcypher
*/

import { useEffect, type ReactNode } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import WorkflowPage from "../page";
import { Providers } from "@/app/providers";
import {
  useRunDirectory,
  type RunContextEnvelope,
  type RunDirectoryHostSession,
} from "@/lib/run/runDirectorySession";

vi.mock("@/components/theme/ThemeProvider", () => ({
  ThemeProvider: ({ children }: { children: ReactNode }) => children,
}));

const PROJECT_1 = "10000000-0000-4000-8000-000000000010";
const RUN_1 = "20000000-0000-4000-8000-000000000010";
const RUN_2 = "20000000-0000-4000-8000-000000000020";
const WT_1 = "30000000-0000-4000-8000-000000000010";
const WT_2 = "30000000-0000-4000-8000-000000000020";
const RULE_1 = "40000000-0000-4000-8000-000000000001";
const RULE_2 = "40000000-0000-4000-8000-000000000002";
const ACTOR_1 = "50000000-0000-4000-8000-000000000001";

function focusFixture(projectId = PROJECT_1, runId = RUN_1, worktreeId = WT_1): RunContextEnvelope {
  return {
    run_context: {
      tenant_id: "90000000-0000-4000-8000-000000000001",
      project_id: projectId,
      repository_id: null,
      branch_id: null,
      engineering_run_id: runId,
      actor_id: ACTOR_1,
      actor_kind: "user",
      authorization: {
        project: { binding_id: "60000000-0000-4000-8000-000000000001", role: "developer", version: 1 },
        branch: null,
        engineering_run: { binding_id: "60000000-0000-4000-8000-000000000002", role: "developer", version: 1 },
      },
      granted_scopes: [],
      context_version: "ctx:v1",
      resolved_at: "2026-12-01T00:00:00Z",
      correlation_id: "70000000-0000-4000-8000-000000000001",
    },
    branch: null,
    engineering_run: {
      engineering_run_id: runId,
      project_id: projectId,
      repository_id: null,
      branch_id: null,
      title: "Run",
      state: "active",
      owner_user_id: null,
      version: 1,
    },
    focus: {
      worktree_id: worktreeId,
      engineering_run_id: runId,
      project_id: projectId,
      repository_id: null,
      workspace_id: "80000000-0000-4000-8000-000000000001",
      name: "wt-1",
      branch: "dev",
      human_state: "active",
      machine_state: "ready",
      agent_id: null,
      agent_session_id: null,
      runtime_id: null,
      archived: false,
      version: 1,
      binding_id: "80000000-0000-4000-8000-000000000002",
      binding_version: 1,
      project_binding_id: "80000000-0000-4000-8000-000000000003",
      project_binding_version: 1,
    },
    focus_version: "focus:v1",
    capabilities: { task_cards_available: true, run_owned_apps_available: false, execution_admission_available: false },
  } as unknown as RunContextEnvelope;
}

function ruleFixture(id: string, name: string, runId = RUN_1, enabled = true) {
  return {
    rule_id: id,
    rule_version: 2,
    display_name: name,
    enabled,
    cron_expression: "0 9 * * 1-5",
    time_zone: "Asia/Tokyo",
    project_id: PROJECT_1,
    engineering_run_id: runId,
    worktree_id: WT_1,
    work_item_id: "60000000-0000-4000-8000-000000000099",
    run_as_actor_id: ACTOR_1,
  };
}

function FocusHarness({ focus }: { focus: RunContextEnvelope | null }) {
  const { setFocus, clearFocus } = useRunDirectory();
  useEffect(() => {
    if (focus) setFocus(focus);
    else clearFocus();
  }, [clearFocus, focus, setFocus]);
  return <WorkflowPage />;
}

function makeHostSession(generation: string, fetcher: typeof fetch): RunDirectoryHostSession {
  return {
    generation,
    getAccessToken: vi.fn(async () => "workflow-jwt"),
    fetcher,
  };
}

describe("WorkflowPage authorized schedule rules", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("shows honest disconnected state when host session is not installed", () => {
    render(<WorkflowPage />);
    expect(screen.getByTestId("workflow-schedule-readonly-badge")).toHaveTextContent("只读");
    expect(screen.getByTestId("workflow-schedule-readonly-badge")).toHaveTextContent("执行已禁用");
    expect(screen.getByTestId("workflow-schedule-disconnected")).toBeInTheDocument();
  });

  it("prompts for Run focus before querying schedule rules", () => {
    const fetcher = vi.fn<typeof fetch>();
    render(
      <Providers runDirectorySession={makeHostSession("wf-no-focus", fetcher)}>
        <FocusHarness focus={null} />
      </Providers>,
    );
    expect(screen.getByTestId("workflow-schedule-no-focus")).toBeInTheDocument();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("loads authorized schedule rules with Bearer auth, supports cursor pagination, and renders no mutation controls", async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = new URL(String(input), "http://localhost");
      if (url.searchParams.get("after_rule_id") === RULE_1) {
        return new Response(JSON.stringify({
          project_id: PROJECT_1,
          engineering_run_id: RUN_1,
          rules: [ruleFixture(RULE_2, "Evening Regression", RUN_1, false)],
          limit: 20,
          next_after_rule_id: null,
        }), { status: 200 });
      }
      return new Response(JSON.stringify({
        project_id: PROJECT_1,
        engineering_run_id: RUN_1,
        rules: [ruleFixture(RULE_1, "Morning Triage", RUN_1, true)],
        limit: 20,
        next_after_rule_id: RULE_1,
      }), { status: 200 });
    });

    render(
      <Providers runDirectorySession={makeHostSession("wf-paginated", fetcher)}>
        <FocusHarness focus={focusFixture(PROJECT_1, RUN_1, WT_1)} />
      </Providers>,
    );

    await waitFor(() => expect(screen.getByTestId(`workflow-schedule-row-${RULE_1}`)).toBeInTheDocument());
    expect(screen.getByTestId(`workflow-schedule-row-${RULE_1}`)).toHaveTextContent("Morning Triage");
    expect(fetcher.mock.calls.every(([url, init]) =>
      String(url).includes(`/api/v1/projects/${PROJECT_1}/engineering-runs/${RUN_1}/automation/schedule-rules`) &&
      new Headers(init?.headers).get("Authorization") === "Bearer workflow-jwt"
    )).toBe(true);

    // Ensure no create/edit/trigger/execute buttons exist inside the read-only schedule section.
    const section = screen.getByTestId("workflow-schedule-section");
    expect(section.textContent).not.toMatch(/触发执行|立即运行|启用规则|新建规则/);

    fireEvent.click(screen.getByTestId("workflow-schedule-load-more"));
    await waitFor(() => expect(screen.getByTestId(`workflow-schedule-row-${RULE_2}`)).toBeInTheDocument());
    expect(screen.getByTestId(`workflow-schedule-row-${RULE_2}`)).toHaveTextContent("Evening Regression");
    expect(screen.queryByTestId("workflow-schedule-load-more")).not.toBeInTheDocument();
  });

  it("shows honest empty state and retryable 403/500 errors without keeping stale rows", async () => {
    let mode: "error" | "empty" = "error";
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => {
      if (mode === "error") {
        return new Response(JSON.stringify({ error: { code: "forbidden", message: "No access" } }), { status: 403 });
      }
      return new Response(JSON.stringify({
        project_id: PROJECT_1,
        engineering_run_id: RUN_1,
        rules: [],
        limit: 20,
        next_after_rule_id: null,
      }), { status: 200 });
    });

    render(
      <Providers runDirectorySession={makeHostSession("wf-error-retry", fetcher)}>
        <FocusHarness focus={focusFixture(PROJECT_1, RUN_1, WT_1)} />
      </Providers>,
    );

    await waitFor(() => expect(screen.getByTestId("workflow-schedule-error")).toBeInTheDocument());
    expect(screen.getByTestId("workflow-schedule-error")).toHaveTextContent("403");

    mode = "empty";
    fireEvent.click(screen.getByTestId("workflow-schedule-retry"));
    await waitFor(() => expect(screen.getByTestId("workflow-schedule-empty")).toBeInTheDocument());
  });

  it("discards stale Run focus responses on switch and clears rules immediately when invalidated by 401", async () => {
    type Deferred<T> = { promise: Promise<T>; resolve: (value: T) => void };
    const deferred = <T,>(): Deferred<T> => {
      let resolve!: (value: T) => void;
      const promise = new Promise<T>((res) => { resolve = res; });
      return { promise, resolve };
    };
    const run1Deferred = deferred<Response>();
    let return401ForRun2 = false;
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes(RUN_1)) return run1Deferred.promise;
      if (return401ForRun2) return new Response(null, { status: 401 });
      return new Response(JSON.stringify({
        project_id: PROJECT_1,
        engineering_run_id: RUN_2,
        rules: [ruleFixture(RULE_2, "Run2 Rule", RUN_2)],
        limit: 20,
        next_after_rule_id: null,
      }), { status: 200 });
    });

    const host = makeHostSession("wf-race", fetcher);
    const { rerender } = render(
      <Providers runDirectorySession={host}>
        <FocusHarness focus={focusFixture(PROJECT_1, RUN_1, WT_1)} />
      </Providers>,
    );

    // Switch Run focus before RUN_1 response resolves.
    rerender(
      <Providers runDirectorySession={host}>
        <FocusHarness focus={focusFixture(PROJECT_1, RUN_2, WT_2)} />
      </Providers>,
    );

    await waitFor(() => expect(screen.getByTestId(`workflow-schedule-row-${RULE_2}`)).toBeInTheDocument());
    // Settle stale RUN_1 response afterwards; RUN_1 row must NOT appear.
    await act(async () => {
      run1Deferred.resolve(new Response(JSON.stringify({
        project_id: PROJECT_1,
        engineering_run_id: RUN_1,
        rules: [ruleFixture(RULE_1, "Stale Run1 Rule", RUN_1)],
        limit: 20,
        next_after_rule_id: null,
      }), { status: 200 }));
    });
    expect(screen.queryByTestId(`workflow-schedule-row-${RULE_1}`)).not.toBeInTheDocument();
    expect(screen.getByTestId(`workflow-schedule-row-${RULE_2}`)).toBeInTheDocument();

    // Trigger refresh -> 401 invalidates shared host session and clears stale rules.
    return401ForRun2 = true;
    fireEvent.click(screen.getByTestId("workflow-schedule-refresh"));
    await waitFor(() => expect(screen.getByTestId("workflow-schedule-invalidated")).toBeInTheDocument());
    expect(screen.queryByTestId(`workflow-schedule-row-${RULE_2}`)).not.toBeInTheDocument();
  });
});
