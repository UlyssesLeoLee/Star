/*
@cypher schema=1 source_sha256=b539c36c5cd92f6cc996acb46c446866b20d9590a40e5de72878a305622ba516
MERGE (self:File {path:"frontend/src/lib/notifications/notificationsApi.test.ts"})
MERGE (suite:Symbol {id:"frontend/src/lib/notifications/notificationsApi.test.ts::notification request deadlines",kind:"suite"})
MERGE (api:File {path:"frontend/src/lib/notifications/notificationsApi.ts"})
MERGE (mode:File {path:"frontend/src/mocks/real-mode.ts"})
MERGE (inbox:File {path:"frontend/src/app/(app)/inbox/page.tsx"})
MERGE (self)-[:DEFINES]->(suite)
MERGE (self)-[:IMPORTS]->(api)
MERGE (self)-[:IMPORTS]->(mode)
MERGE (self)-[:IMPORTS]->(inbox)
MERGE (suite)-[:TESTS]->(api)
MERGE (suite)-[:TESTS]->(inbox)
@endcypher
*/

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { getRealModeState, realFetch } from "@/mocks/real-mode";
import { listNotifications, markRead, NOTIFICATIONS_REQUEST_TIMEOUT_MS } from "./notificationsApi";
import InboxPage from "@/app/(app)/inbox/page";
import { I18nProvider } from "@/lib/i18n";

vi.mock("@/mocks/real-mode", () => ({
  getRealModeState: vi.fn(),
  realFetch: vi.fn(),
}));

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

function signalOfFirstRequest(): AbortSignal {
  const signal = vi.mocked(realFetch).mock.calls[0]?.[1]?.signal;
  if (!signal) throw new Error("request did not receive an AbortSignal");
  return signal;
}

describe("notification request deadlines", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.mocked(realFetch).mockReset();
    vi.mocked(getRealModeState).mockReset();
    vi.mocked(getRealModeState).mockReturnValue({
      enabled: true, source: "localStorage", base_url: "", api_key: null,
    });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("aborts and releases a fetch that ignores its signal at the deadline", async () => {
    const caller = new AbortController();
    const removeListener = vi.spyOn(caller.signal, "removeEventListener");
    vi.mocked(realFetch).mockImplementation(() => new Promise<Response>(() => undefined));
    const request = listNotifications({}, caller.signal);
    const rejected = expect(request).rejects.toMatchObject({ code: "network_error", status: null, message: "通知请求超过 30 秒。" });
    const signal = signalOfFirstRequest();

    await vi.advanceTimersByTimeAsync(NOTIFICATIONS_REQUEST_TIMEOUT_MS - 1);
    expect(signal.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await rejected;
    expect(signal.aborted).toBe(true);
    expect(vi.mocked(realFetch)).toHaveBeenCalledTimes(1);
    expect(removeListener).toHaveBeenCalledWith("abort", expect.any(Function));
    expect(vi.getTimerCount()).toBe(0);
  });

  it("uses the same overall deadline when JSON decoding hangs", async () => {
    const deferredResponse = deferred<Response>();
    vi.mocked(realFetch).mockReturnValue(deferredResponse.promise);
    const response = new Response(null, { status: 200 });
    const readBody = vi.spyOn(response, "json").mockImplementation(() => new Promise(() => undefined));
    const request = listNotifications();
    const rejected = expect(request).rejects.toMatchObject({ code: "network_error", status: null });
    const signal = signalOfFirstRequest();

    await vi.advanceTimersByTimeAsync(20_000);
    deferredResponse.resolve(response);
    await vi.advanceTimersByTimeAsync(0);
    expect(readBody).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(NOTIFICATIONS_REQUEST_TIMEOUT_MS - 20_001);
    expect(signal.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await rejected;
    expect(signal.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("clears its deadline after a successful response", async () => {
    const caller = new AbortController();
    const removeListener = vi.spyOn(caller.signal, "removeEventListener");
    vi.mocked(realFetch).mockResolvedValue(
      new Response(JSON.stringify({ data: { notifications: [], total: 0, limit: 200, offset: 0 } }), { status: 200 }),
    );
    const request = listNotifications({}, caller.signal);
    const signal = signalOfFirstRequest();
    await expect(request).resolves.toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
    expect(removeListener).toHaveBeenCalledWith("abort", expect.any(Function));
    caller.abort();
    await vi.advanceTimersByTimeAsync(NOTIFICATIONS_REQUEST_TIMEOUT_MS);
    expect(signal.aborted).toBe(false);
  });

  it("does not fetch when the caller has already aborted", async () => {
    const caller = new AbortController();
    caller.abort();
    await expect(listNotifications({}, caller.signal)).rejects.toMatchObject({ code: "network_error", message: "通知请求已取消。" });
    expect(vi.mocked(realFetch)).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("does not start a request if cancellation occurs while its listener is installed", async () => {
    const caller = new AbortController();
    const addListener = caller.signal.addEventListener.bind(caller.signal);
    vi.spyOn(caller.signal, "addEventListener").mockImplementation((type, listener, options) => {
      addListener(type, listener, options);
      caller.abort();
    });
    await expect(listNotifications({}, caller.signal)).rejects.toMatchObject({ code: "network_error" });
    expect(vi.mocked(realFetch)).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("propagates caller cancellation and releases a mutation even if fetch ignores abort", async () => {
    const caller = new AbortController();
    const removeListener = vi.spyOn(caller.signal, "removeEventListener");
    vi.mocked(realFetch).mockImplementation(() => new Promise<Response>(() => undefined));
    const request = markRead("notification-1", caller.signal);
    const rejected = expect(request).rejects.toMatchObject({ code: "network_error", status: null });
    const signal = signalOfFirstRequest();
    caller.abort();
    await rejected;
    expect(signal.aborted).toBe(true);
    expect(vi.mocked(realFetch)).toHaveBeenCalledTimes(1);
    expect(removeListener).toHaveBeenCalledWith("abort", expect.any(Function));
    expect(vi.getTimerCount()).toBe(0);
  });

  it("releases a stalled response body when the caller cancels", async () => {
    const caller = new AbortController();
    const removeListener = vi.spyOn(caller.signal, "removeEventListener");
    const response = new Response(null, { status: 200 });
    const readBody = vi.spyOn(response, "json").mockImplementation(() => new Promise(() => undefined));
    vi.mocked(realFetch).mockResolvedValue(response);
    const request = listNotifications({}, caller.signal);
    const rejected = expect(request).rejects.toMatchObject({ code: "network_error", status: null });
    const signal = signalOfFirstRequest();

    await vi.advanceTimersByTimeAsync(0);
    expect(readBody).toHaveBeenCalledTimes(1);
    caller.abort();
    await rejected;
    expect(signal.aborted).toBe(true);
    expect(removeListener).toHaveBeenCalledWith("abort", expect.any(Function));
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([401, 403])("returns HTTP %i immediately without reading a body", async (status) => {
    const caller = new AbortController();
    const removeListener = vi.spyOn(caller.signal, "removeEventListener");
    const response = new Response(null, { status });
    const readBody = vi.spyOn(response, "json");
    vi.mocked(realFetch).mockResolvedValue(response);
    const request = listNotifications({}, caller.signal);
    const signal = signalOfFirstRequest();
    await expect(request).rejects.toMatchObject({ code: "unauthorized", status });
    expect(readBody).not.toHaveBeenCalled();
    expect(signal.aborted).toBe(false);
    expect(removeListener).toHaveBeenCalledWith("abort", expect.any(Function));
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([401, 403, 500])("cancels the unread HTTP %i error body without waiting for it", async (status) => {
    const cancel = vi.fn(() => new Promise<void>(() => undefined));
    const body = new ReadableStream<Uint8Array>({ cancel });
    vi.mocked(realFetch).mockResolvedValue(new Response(body, { status }));
    const code = status === 500 ? "http_error" : "unauthorized";

    await expect(listNotifications()).rejects.toMatchObject({ code, status });
    expect(cancel).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("preserves the authorization error when error-body cancellation rejects", async () => {
    const cancel = vi.fn().mockRejectedValue(new Error("cancel failed"));
    vi.mocked(realFetch).mockResolvedValue(new Response(new ReadableStream<Uint8Array>({ cancel }), { status: 401 }));

    await expect(listNotifications()).rejects.toMatchObject({ code: "unauthorized", status: 401 });
    expect(cancel).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([
    ["network", "network_error"],
    ["parse", "parse_error"],
    ["http", "http_error"],
  ] as const)("cleans up after an immediate %s failure", async (kind, code) => {
    const caller = new AbortController();
    const removeListener = vi.spyOn(caller.signal, "removeEventListener");
    if (kind === "network") {
      vi.mocked(realFetch).mockRejectedValue(new Error("unreachable"));
    } else if (kind === "parse") {
      vi.mocked(realFetch).mockResolvedValue(new Response("not-json", { status: 200 }));
    } else {
      vi.mocked(realFetch).mockResolvedValue(new Response(null, { status: 500 }));
    }

    await expect(listNotifications({}, caller.signal)).rejects.toMatchObject({ code });
    expect(removeListener).toHaveBeenCalledWith("abort", expect.any(Function));
    expect(vi.getTimerCount()).toBe(0);
  });

  it("sends a timed-out mutation once and ignores its late response", async () => {
    const delayed = deferred<Response>();
    vi.mocked(realFetch).mockReturnValue(delayed.promise);
    const settled = vi.fn();
    const request = markRead("notification-1");
    const rejected = expect(request).rejects.toMatchObject({ code: "network_error", status: null, message: "通知请求超过 30 秒；写入结果可能未知。" });
    void request.then(() => settled("success"), () => settled("error"));
    const signal = signalOfFirstRequest();

    await vi.advanceTimersByTimeAsync(NOTIFICATIONS_REQUEST_TIMEOUT_MS);
    await rejected;
    expect(signal.aborted).toBe(true);
    expect(vi.mocked(realFetch)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(realFetch).mock.calls[0]?.[1]).toMatchObject({
      method: "PATCH", body: JSON.stringify({ read: true }),
    });

    const late = new Response(JSON.stringify({ data: { notification: { id: "notification-1", read: true } } }), { status: 200 });
    const readBody = vi.spyOn(late, "json");
    const cancelBody = vi.spyOn(late.body!, "cancel");
    delayed.resolve(late);
    await vi.advanceTimersByTimeAsync(0);
    expect(readBody).not.toHaveBeenCalled();
    expect(cancelBody).toHaveBeenCalledOnce();
    expect(settled).toHaveBeenCalledTimes(1);
    expect(settled).toHaveBeenCalledWith("error");
    expect(vi.mocked(realFetch)).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("puts Inbox in the unconfirmed state after a timed-out write", async () => {
    const notification = {
      id: "notification-1", tenant_id: "tenant-1", kind: "notice",
      subject: "Timeout example", body: "A write may have reached the server.",
      subject_url: null, actor_id: null, actor_name: null, target_type: "work_item",
      target_id: "task-1", read: false, created_at: "2026-11-27T00:00:00Z",
    };
    vi.mocked(realFetch).mockImplementation(async (_path, init) => {
      if (init?.method === "PATCH") return new Promise<Response>(() => undefined);
      return new Response(JSON.stringify({
        data: { notifications: [notification], total: 1, limit: 200, offset: 0 },
      }), { status: 200 });
    });
    render(createElement(I18nProvider, { initialLanguage: "zh-CN", children: createElement(InboxPage) }));
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.getByTestId("inbox-item-notification-1")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("inbox-mark-read"));
    await act(async () => { await vi.advanceTimersByTimeAsync(NOTIFICATIONS_REQUEST_TIMEOUT_MS); });

    expect(screen.getByTestId("inbox-write-unconfirmed")).toBeInTheDocument();
    expect(screen.getByTestId("inbox-mark-read")).toBeDisabled();
    const requests = vi.mocked(realFetch).mock.calls;
    expect(requests.filter(([, init]) => init?.method === "PATCH")).toHaveLength(1);
    expect(requests.filter(([, init]) => init?.method !== "PATCH")).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("does not start a timer or fetch while real mode is disabled", async () => {
    vi.mocked(getRealModeState).mockReturnValue({
      enabled: false, source: "default-false", base_url: "", api_key: null,
    });
    await expect(listNotifications()).rejects.toMatchObject({ code: "real_mode_disabled" });
    expect(vi.mocked(realFetch)).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});
