import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import LocalRuntimePage from "../page";
import { I18nProvider } from "@/lib/i18n";
import { useLocalRuntimeAgentStore } from "@/lib/runtime/localRuntimeAgentStore";

vi.mock("next/navigation", () => ({
  usePathname: () => "/local-runtime",
}));

describe("LocalRuntimePage", () => {
  beforeEach(() => {
    useLocalRuntimeAgentStore.setState({
      config: {
        endpointUrl: "http://127.0.0.1:8081",
        installRoot: "F:\\StarBackend",
        mountRoot: "",
        heartbeatIntervalSec: 15,
        autoLaunchOnLogin: true,
        autoBridgeDetected: false,
      },
      defaultBridgedAgentId: null,
      discovered: {},
      customAgents: [],
      logs: [],
    });
  });

  it("renders clean tabbed runtime console and switches tabs", () => {
    render(<I18nProvider><LocalRuntimePage /></I18nProvider>);
    expect(screen.getByTestId("runtime-panel-overview")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("runtime-tab-discover"));
    expect(screen.getByTestId("runtime-panel-discover")).toBeInTheDocument();
    expect(screen.getByTestId("runtime-agent-claude-code")).toBeInTheDocument();
    expect(screen.getByTestId("runtime-agent-codex-cli")).toBeInTheDocument();
    expect(screen.getByTestId("runtime-agent-qwen-code")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("runtime-bridge-toggle-claude-code"));
    expect(useLocalRuntimeAgentStore.getState().discovered["claude-code"]?.bridged).toBe(true);
  });

  it("allows adding a custom local agent and reflects it in the bridge tab", () => {
    render(<I18nProvider><LocalRuntimePage /></I18nProvider>);
    fireEvent.click(screen.getByTestId("runtime-tab-custom"));
    fireEvent.change(screen.getByTestId("custom-agent-name"), {
      target: { value: "My Ollama Qwen3" },
    });
    fireEvent.change(screen.getByTestId("custom-agent-target"), {
      target: { value: "http://127.0.0.1:11434/v1" },
    });
    fireEvent.click(screen.getByTestId("custom-agent-add-btn"));

    expect(useLocalRuntimeAgentStore.getState().customAgents).toHaveLength(1);
    fireEvent.click(screen.getByTestId("runtime-tab-bridge"));
    expect(screen.getByText("My Ollama Qwen3")).toBeInTheDocument();
  });
});
