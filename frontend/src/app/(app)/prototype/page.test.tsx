/*
@cypher schema=1 source_sha256=aea30dd2c2f0856e4c6cafa7372a901fa9d20397af17db24b590c84ddcd61a4d
MERGE (self:File {path:"frontend/src/app/(app)/prototype/page.test.tsx"})
MERGE (exampleBoundary:Symbol {id:"frontend/src/app/(app)/prototype/page.test.tsx::example_boundary_and_disabled_actions",kind:"test"})
MERGE (runPipeline:Symbol {id:"frontend/src/app/(app)/prototype/page.tsx::runPipeline",kind:"function"})
MERGE (callGemArc:Symbol {id:"frontend/src/app/(app)/prototype/page.tsx::callGemArc",kind:"function"})
MERGE (self)-[:DEFINES]->(exampleBoundary)
MERGE (exampleBoundary)-[:TESTS]->(:Symbol {id:"frontend/src/app/(app)/prototype/page.tsx::PrototypePage",kind:"component"})
MERGE (exampleBoundary)-[:TESTS]->(runPipeline)
MERGE (exampleBoundary)-[:TESTS]->(callGemArc)
@endcypher
*/

import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import PrototypePage from "./page";

afterEach(() => {
  vi.unstubAllGlobals();
});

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
});
