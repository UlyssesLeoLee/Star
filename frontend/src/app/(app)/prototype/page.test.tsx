/*
@cypher schema=1 source_sha256=5470758245d5daa3704af5413391760edf5969264d3270eca5d23819333a3688
MERGE (self:File {path:"frontend/src/app/(app)/prototype/page.test.tsx"})
MERGE (exampleBoundary:Symbol {id:"frontend/src/app/(app)/prototype/page.test.tsx::example_boundary_no_generation",kind:"test"})
MERGE (checkingHealth:Symbol {id:"frontend/src/app/(app)/prototype/page.test.tsx::health_check_pending_no_post",kind:"test"})
MERGE (checkGemArcStatus:Symbol {id:"frontend/src/app/(app)/prototype/page.tsx::checkGemArcStatus",kind:"function"})
MERGE (healthEndpoint:Endpoint {path:"/api/gemarc",method:"GET"})
MERGE (self)-[:DEFINES]->(exampleBoundary)
MERGE (self)-[:DEFINES]->(checkingHealth)
MERGE (exampleBoundary)-[:TESTS]->(:Symbol {id:"frontend/src/app/(app)/prototype/page.tsx::PrototypePage",kind:"component"})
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
  it("labels the example scope and never submits unbound generation", async () => {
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
    expect(screen.getByTestId("prototype-scope-notice")).toHaveTextContent("未接入 Star 项目");
    expect(screen.getByTestId("prototype-scope-notice")).not.toHaveTextContent("prototype-demo");
    expect(screen.getByTestId("prototype-example-generation-note")).toHaveTextContent("不会提交到外部连接器或 Star");
    expect(screen.getByRole("button", { name: "远端 GemArc 服务状态" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "本地 GemArc 服务状态" })).toBeInTheDocument();
    expect(screen.queryByText("当前 Branch 的接口")).not.toBeInTheDocument();

    expect(screen.getByTestId("prototype-static-preview-label")).toHaveTextContent("静态示例预览");
    expect(screen.getByTestId("prototype-static-preview-label")).toHaveTextContent("不是本次生成结果");
    expect(screen.getByText("演示样式；未执行仓库操作")).toBeInTheDocument();
    expect(screen.queryByText(/已合并到 dev|GEMARC_MCP_PAT|GEMARC_REMOTE_TOKEN/)).not.toBeInTheDocument();
    expect(screen.getByTestId("prototype-example-context")).toHaveTextContent("固定示例引用");
    expect(screen.getByTestId("prototype-example-version")).toHaveTextContent("版本历史 · 未接入");
    expect(screen.getByTestId("prototype-example-version")).toHaveTextContent("此页面未提供已保存版本");
    expect(screen.getByText("relation-api.md（示例文件）")).toBeInTheDocument();
    expect(screen.getByText("画面设计（示例文档）")).toBeInTheDocument();
    expect(screen.queryByText(/T-\d+|v\d+|ipa-s\d+/)).not.toBeInTheDocument();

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
      /附加到任务卡.*未接入/,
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
    expect(screen.getByTestId("prototype-generate")).toBeDisabled();
    expect(gemArcPostCalls(fetchMock)).toHaveLength(0);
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
    fireEvent.click(screen.getByRole("button", { name: "本地 GemArc 服务状态" }));
    expect(generateButton).toBeDisabled();
    await waitFor(() => {
      expect(screen.getByTestId("prototype-gemarc-status")).toHaveTextContent("GemArc MCP 离线");
    });
    expect(generateButton).toBeDisabled();
    fireEvent.click(generateButton);
    expect(gemArcPostCalls(fetchMock)).toHaveLength(0);
  });

  it("reports local service health without enabling generation", async () => {
    const fetchMock = mockGemArcHealth("ok", "down");
    render(<PrototypePage />);

    fireEvent.click(screen.getByRole("button", { name: "本地 GemArc 服务状态" }));
    await waitFor(() => {
      expect(screen.getByTestId("prototype-gemarc-status")).toHaveTextContent("GemArc MCP 在线");
    });
    expect(screen.getByTestId("prototype-generate")).toBeDisabled();
    fireEvent.click(screen.getByTestId("prototype-generate"));
    expect(gemArcPostCalls(fetchMock)).toHaveLength(0);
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
