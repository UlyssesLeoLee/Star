import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { HotUpdateBanner } from "../HotUpdateBanner";

describe("HotUpdateBanner", () => {
  it("renders deferred notice when staged_waiting_idle and hides apply button", async () => {
    render(
      <HotUpdateBanner
        pollIntervalMs={0}
        statusFetcher={async () => ({
          kind: "staged_waiting_idle",
          version: "0.2.0",
          activeTasks: 3,
        })}
      />,
    );

    const banner = await screen.findByTestId("hot-update-banner");
    expect(banner).toHaveTextContent("新版本 0.2.0 已暂存");
    expect(banner).toHaveTextContent("3 个 Runtime 任务运行中");
    expect(screen.queryByTestId("hot-update-apply-btn")).toBeNull();
  });

  it("renders apply button when ready_to_apply and triggers hot-update", async () => {
    const applyTrigger = vi.fn(async () => ({ ok: true }));
    render(
      <HotUpdateBanner
        pollIntervalMs={0}
        statusFetcher={async () => ({
          kind: "ready_to_apply",
          version: "0.2.0",
          activeTasks: 0,
        })}
        applyTrigger={applyTrigger}
      />,
    );

    const btn = await screen.findByTestId("hot-update-apply-btn");
    fireEvent.click(btn);
    await waitFor(() => expect(applyTrigger).toHaveBeenCalledTimes(1));
  });
});
