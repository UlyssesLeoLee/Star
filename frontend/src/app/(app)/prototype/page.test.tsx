/*
@cypher schema=1 source_sha256=1ec5d1f7144d1e7e53ac1da09b9a1a6c1c4ab890d23f7ab6556ac807a4225fa6
MERGE (self:File {path:"frontend/src/app/(app)/prototype/page.test.tsx"})
MERGE (exampleBoundary:Symbol {id:"frontend/src/app/(app)/prototype/page.test.tsx::example_boundary_and_disabled_actions",kind:"test"})
MERGE (checkingHealth:Symbol {id:"frontend/src/app/(app)/prototype/page.test.tsx::health_check_pending_no_post",kind:"test"})
MERGE (runPipeline:Symbol {id:"frontend/src/app/(app)/prototype/page.tsx::runPipeline",kind:"function"})
MERGE (callGemArc:Symbol {id:"frontend/src/app/(app)/prototype/page.tsx::callGemArc",kind:"function"})
MERGE (checkGemArcStatus:Symbol {id:"frontend/src/app/(app)/prototype/page.tsx::checkGemArcStatus",kind:"function"})
MERGE (healthEndpoint:Endpoint {path:"/api/gemarc",method:"GET"})
MERGE (self)-[:DEFINES]->(exampleBoundary)
MERGE (self)-[:DEFINES]->(checkingHealth)
MERGE (exampleBoundary)-[:TESTS]->(:Symbol {id:"frontend/src/app/(app)/prototype/page.tsx::PrototypePage",kind:"component"})
MERGE (exampleBoundary)-[:TESTS]->(runPipeline)
MERGE (exampleBoundary)-[:TESTS]->(callGemArc)
MERGE (exampleBoundary)-[:TESTS]->(checkGemArcStatus)
MERGE (exampleBoundary)-[:TESTS]->(healthEndpoint)
MERGE (checkingHealth)-[:TESTS]->(:Symbol {id:"frontend/src/app/(app)/prototype/page.tsx::PrototypePage",kind:"component"})
MERGE (checkingHealth)-[:TESTS]->(checkGemArcStatus)
MERGE (checkingHealth)-[:TESTS]->(healthEndpoint)
@endcypher
*/

import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import PrototypePage from "./page";

afterEach(() => {
  vi.unstubAllGlobals();
});

function mockGemArcHealth(localStatus: "ok" | "down", remoteStatus: "ok" | "down") {
  const fetchMock = vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({
      local: { status: localStatus },
      remote: { status: remoteStatus },
    }),
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function gemArcPostCalls(fetchMock: ReturnType<typeof vi.fn>) {
  return fetchMock.mock.calls.filter(([, init]) =>
    (init as RequestInit | undefined)?.method === "POST",
  );
}

describe("Prototype example boundary", () => {
  it("labels the GemArc demo scope and disables unconnected Star actions", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        local: { status: "ok" },
        remote: { status: "ok" },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<PrototypePage />);

    expect(screen.getByTestId("prototype-generate")).toBeDisabled();
    expect(screen.getByTestId("prototype-scope-notice")).toHaveTextContent("未绑定 Star 项目");
    expect(screen.getByTestId("prototype-scope-notice")).toHaveTextContent("project=prototype-demo");
    expect(screen.getByTestId("prototype-example-generation-note")).toHaveTextContent("project=prototype-demo");
    expect(screen.getByRole("button", { name: "远端 GemArc 示例项目" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "本地 GemArc 示例项目" })).toBeInTheDocument();
    expect(screen.queryByText("当前 Branch 的接口")).not.toBeInTheDocument();

    expect(screen.getByTestId("prototype-static-preview-label")).toHaveTextContent("静态示例预览");
    expect(screen.getByTestId("prototype-static-preview-label")).toHaveTextContent("不是本次 GemArc 响应结果");
    expect(screen.getByTestId("prototype-example-context")).toHaveTextContent("固定示例引用");
    expect(screen.getByTestId("prototype-example-version")).toHaveTextContent("版本历史（示例）");
    expect(screen.getByText("T-142 relation-api.md（示例）")).toBeInTheDocument();
    expect(screen.getByText("ipa-s03-005 画面設計（示例）")).toBeInTheDocument();

    const typeSelectors = screen.getAllByRole("button").filter((button) =>
      button.getAttribute("data-testid")?.startsWith("prototype-gen-"),
    );
    expect(typeSelectors).toHaveLength(8);
    typeSelectors.forEach((button) => expect(button).toBeDisabled());

    for (const name of [
      /添加上下文.*未接入/,
      /从模板.*未接入/,
      /交互预览.*未接入/,
      /^导出（未接入）$/,
      /分享.*未接入/,
      /附加到任务卡 T-142.*未接入/,
      /放进画布白板.*未接入/,
      /导出 HTML \/ 视频.*未接入/,
      /缩放 80%.*未接入/,
      /适配.*未接入/,
      /图层.*未接入/,
      /评论.*未接入/,
      /界面类型.*未接入/,
      /主色.*未接入/,
    ]) {
      expect(screen.getByRole("button", { name })).toBeDisabled();
    }

    await waitFor(() => {
      expect(screen.getByTestId("prototype-gemarc-status")).toHaveTextContent("GemArc MCP 在线");
    });
    expect(fetchMock).toHaveBeenCalledWith("/api/gemarc", { method: "GET" });
    expect(screen.getByTestId("prototype-scope-notice")).not.toHaveTextContent(/已绑定|已附加|导出完成|分享完成/);

    fireEvent.click(screen.getByTestId("prototype-generate"));
    await waitFor(() => {
      const postCalls = fetchMock.mock.calls.filter(([, init]) =>
        (init as RequestInit | undefined)?.method === "POST",
      );
      expect(postCalls).toHaveLength(6);
    });
    await waitFor(() => expect(screen.getByTestId("prototype-generate")).toBeEnabled());
    const firstPost = fetchMock.mock.calls.find(([, init]) =>
      (init as RequestInit | undefined)?.method === "POST",
    )?.[1] as RequestInit | undefined;
    const firstRequest = JSON.parse(String(firstPost?.body));
    expect(firstRequest.params.arguments).toMatchObject({ project: "prototype-demo" });
    expect(firstRequest.params._meta.source).toBe("remote");
  });

  it("keeps remote generation disabled when remote is down and local is healthy", async () => {
    const fetchMock = mockGemArcHealth("ok", "down");
    render(<PrototypePage />);

    const generateButton = screen.getByTestId("prototype-generate");
    expect(generateButton).toBeDisabled();
    await waitFor(() => {
      expect(screen.getByTestId("prototype-gemarc-status")).toHaveTextContent("GemArc MCP 离线");
    });
    expect(generateButton).toBeDisabled();
    fireEvent.click(generateButton);
    expect(gemArcPostCalls(fetchMock)).toHaveLength(0);
  });

  it("keeps local generation disabled when local is down and remote is healthy", async () => {
    const fetchMock = mockGemArcHealth("down", "ok");
    render(<PrototypePage />);

    const generateButton = screen.getByTestId("prototype-generate");
    await waitFor(() => {
      expect(screen.getByTestId("prototype-gemarc-status")).toHaveTextContent("GemArc MCP 在线");
    });
    fireEvent.click(screen.getByRole("button", { name: "本地 GemArc 示例项目" }));
    expect(generateButton).toBeDisabled();
    await waitFor(() => {
      expect(screen.getByTestId("prototype-gemarc-status")).toHaveTextContent("GemArc MCP 离线");
    });
    expect(generateButton).toBeDisabled();
    fireEvent.click(generateButton);
    expect(gemArcPostCalls(fetchMock)).toHaveLength(0);
  });

  it("runs a healthy local GemArc example with local request metadata", async () => {
    const fetchMock = mockGemArcHealth("ok", "down");
    render(<PrototypePage />);

    await waitFor(() => {
      expect(screen.getByTestId("prototype-gemarc-status")).toHaveTextContent("GemArc MCP 离线");
    });
    fireEvent.click(screen.getByRole("button", { name: "本地 GemArc 示例项目" }));
    await waitFor(() => {
      expect(screen.getByTestId("prototype-gemarc-status")).toHaveTextContent("GemArc MCP 在线");
    });

    fireEvent.click(screen.getByTestId("prototype-generate"));
    await waitFor(() => expect(gemArcPostCalls(fetchMock)).toHaveLength(6));
    await waitFor(() => expect(screen.getByTestId("prototype-generate")).toBeEnabled());
    const firstPost = gemArcPostCalls(fetchMock)[0][1] as RequestInit;
    const firstRequest = JSON.parse(String(firstPost.body));
    expect(firstRequest.params.arguments).toMatchObject({ project: "prototype-demo" });
    expect(firstRequest.params._meta.source).toBe("local");
  });

  it("keeps generation disabled and issues no POST while health is checking", async () => {
    const fetchMock = vi.fn().mockReturnValue(new Promise(() => {}));
    vi.stubGlobal("fetch", fetchMock);
    render(<PrototypePage />);

    const generateButton = screen.getByTestId("prototype-generate");
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith("/api/gemarc", { method: "GET" });
    });
    expect(screen.getByTestId("prototype-gemarc-status")).toHaveTextContent("GemArc 检测中");
    expect(generateButton).toBeDisabled();
    fireEvent.click(generateButton);
    expect(gemArcPostCalls(fetchMock)).toHaveLength(0);
  });

});
