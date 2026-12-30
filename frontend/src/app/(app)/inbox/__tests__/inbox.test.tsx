/*
@cypher schema=1 source_sha256=9f6b9d1c19710c1641d8c7639171454eb7eaba2e75cc72b555c525be7c11bb72
MERGE (self:File {path:"frontend/src/app/(app)/inbox/__tests__/inbox.test.tsx"})
MERGE (suite:Symbol {id:"frontend/src/app/(app)/inbox/__tests__/inbox.test.tsx::inbox 真实通知 API",kind:"suite"})
MERGE (page:File {path:"frontend/src/app/(app)/inbox/page.tsx"})
MERGE (i18n:File {path:"frontend/src/lib/i18n"})
MERGE (server:File {path:"frontend/src/mocks/server.ts"})
MERGE (notifApi:File {path:"frontend/src/lib/notifications/notificationsApi.ts"})
MERGE (self)-[:DEFINES]->(suite)
MERGE (self)-[:IMPORTS]->(page)
MERGE (self)-[:IMPORTS]->(i18n)
MERGE (self)-[:IMPORTS]->(server)
MERGE (self)-[:IMPORTS]->(notifApi)
MERGE (suite)-[:TESTS]->(page)
@endcypher
*/
// =====================================================================
// inbox.test.tsx — 收件箱真实通知 API 行为测试 (per 2026-11-17)
//
// 覆盖 (任务书验收清单):
//   1. real-mode 未开启 → 诚实未接入态, 不渲染 mock 通知
//   2. 加载中态
//   3. 真实拉取成功渲染 + 分类 tabs 过滤
//   4. 空数据 → 诚实空态
//   5. 后端不可达 → "未接入" + 原因, 且不出现 mock 内容
//   6. 已读切换失败 → 乐观更新回滚
//   7. 已读切换成功 → 真实 API 生效
//
// 方式: real-mode 经 localStorage 开启 (use_real_api / real_api_base /
//   real_api_key), 真实请求走 realFetch → MSW 拦截 /api/v1/notifications*。
//   (per 守门 #25: 集成测试不发真 HTTP)
// =====================================================================

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { act, render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { StrictMode, type ReactNode } from "react";
import { http, HttpResponse, delay } from "msw";
import InboxPage from "../page";
import { I18nProvider } from "@/lib/i18n";
import { server } from "@/mocks/server";
import type { Notification } from "@/types/notifications";
import * as notificationsApi from "@/lib/notifications/notificationsApi";
import { useStore } from "@/lib/store";

function renderWithI18n(ui: ReactNode) {
  return render(<I18nProvider initialLanguage="zh-CN">{ui}</I18nProvider>);
}

/** 开启 real-mode (localStorage 三档优先级最高) */
function enableRealMode() {
  window.localStorage.setItem("use_real_api", "true");
  window.localStorage.setItem("real_api_base", "http://localhost:3000");
  window.localStorage.setItem("real_api_key", "test-key");
}

const REAL_NOTIFS: Notification[] = [
  {
    id: "notif-1",
    tenant_id: "tenant-1",
    kind: "review_request",
    subject: "请评审 PR #50 关系权重实现",
    body: "Agent A 提交了关系权重实现，等待人工评审",
    subject_url: "/pr/50",
    actor_id: "usr-1",
    actor_name: "Agent A",
    target_type: "merge_request",
    target_id: "pr-50",
    read: false,
    created_at: "2026-11-17T02:00:00.000Z",
  },
  {
    id: "notif-2",
    tenant_id: "tenant-1",
    kind: "comment",
    subject: "评论 TASK-142 BFS 环检测",
    body: "自环判定已补，需要确认是否输出完整环路径",
    subject_url: null,
    actor_id: "usr-2",
    actor_name: "Agent B",
    target_type: "work_item",
    target_id: "wi-142",
    read: true,
    created_at: "2026-11-17T01:00:00.000Z",
  },
  {
    id: "notif-3",
    tenant_id: "tenant-1",
    kind: "system",
    subject: "CI failed: Star-frontend #117",
    body: "typecheck exit 1 — see log",
    subject_url: null,
    actor_id: null,
    actor_name: null,
    target_type: "agent",
    target_id: "ci-117",
    read: false,
    created_at: "2026-11-17T00:00:00.000Z",
  },
];

/** 后端 RestResponse envelope (与 crates/star-api-rest response.rs 对齐) */
function ok(data: unknown) {
  return HttpResponse.json({ data, meta: {} });
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

function storageChanged(key: string | null, storageArea: Storage = window.localStorage) {
  const event = new StorageEvent("storage", { key, storageArea });
  Object.defineProperty(event, "oldValue", { get: () => { throw new Error("old value must not be read"); } });
  Object.defineProperty(event, "newValue", { get: () => { throw new Error("new value must not be read"); } });
  return event;
}

const MOCK_FIXTURE_MARKERS = [/PR #44/, /n-00[1-9]/, /wt-context-cache/, /budget_alert/];

describe("inbox 真实通知 API", () => {
  beforeEach(() => {
    window.localStorage.clear();
    useStore.setState({
      workItems: [],
      pullRequests: [],
      notifications: [],
      auditEvents: [],
      comments: [],
    });
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("常规云端/本地模式（real-mode 未开启）→ 接入 /api/inbox 与真实工作区状态，不出现 mock 通知且 @我/审计可用", async () => {
    server.use(
      http.get("/api/inbox", () =>
        HttpResponse.json({
          items: [
            {
              id: "inb-1",
              actorId: "usr-1",
              type: "mention",
              title: "@我 请评审 A2A 架构文档",
              body: "请确认接口契约章节",
              source: "pr-review",
              read: false,
              createdAt: "2026-12-26T10:00:00.000Z",
            },
            {
              id: "inb-2",
              actorId: "usr-1",
              type: "audit",
              title: "策略审计：已拦截未授权写入",
              body: "Harness 拦截高风险工具调用",
              source: "harness",
              read: false,
              createdAt: "2026-12-26T09:00:00.000Z",
            },
          ],
          total: 2,
          unreadCount: 2,
          filter: "all",
          limit: 100,
        }),
      ),
      http.post("/api/inbox", async ({ request }) => {
        const body = (await request.json()) as { action?: string; id?: string };
        if (body.action === "mark_all_read") {
          return HttpResponse.json({ updatedCount: 2, unreadCount: 0 });
        }
        return HttpResponse.json({ item: { id: body.id, read: body.action === "mark_read" }, unreadCount: 1 });
      }),
    );

    renderWithI18n(<InboxPage />);
    expect(await screen.findByTestId("inbox-item-inb-1")).toBeInTheDocument();
    expect(screen.getByTestId("inbox-item-inb-2")).toBeInTheDocument();
    expect(screen.getByTestId("inbox-unread-count")).toHaveTextContent("2");
    expect(screen.getByTestId("inbox-category-mention")).toBeEnabled();
    expect(screen.getByTestId("inbox-category-audit")).toBeEnabled();

    // 按 @我 过滤
    fireEvent.click(screen.getByTestId("inbox-category-mention"));
    expect(screen.getByTestId("inbox-item-inb-1")).toBeInTheDocument();
    expect(screen.queryByTestId("inbox-item-inb-2")).toBeNull();

    // 按 审计 过滤
    fireEvent.click(screen.getByTestId("inbox-category-audit"));
    expect(screen.getByTestId("inbox-item-inb-2")).toBeInTheDocument();
    expect(screen.queryByTestId("inbox-item-inb-1")).toBeNull();

    // 恢复全部并点击一键全部已读
    fireEvent.click(screen.getByTestId("inbox-category-all"));
    fireEvent.click(screen.getByTestId("inbox-mark-all-read"));
    await waitFor(() => expect(screen.getByTestId("inbox-unread-count")).toHaveTextContent("0"));

    // 绝不出现任何历史 mock 数据
    for (const marker of MOCK_FIXTURE_MARKERS) {
      expect(screen.queryByText(marker)).toBeNull();
    }
  });

  it("常规模式下工作区为空且 /api/inbox 未登录 → 展示诚实空态，无 real-mode 报错且无 mock 数据", async () => {
    server.use(
      http.get("/api/inbox", () => HttpResponse.json({ error: "UNAUTHORIZED" }, { status: 401 })),
    );
    renderWithI18n(<InboxPage />);
    expect(await screen.findByTestId("status-notice-empty")).toBeInTheDocument();
    expect(screen.queryByText(/real-mode 未开启/)).toBeNull();
    for (const marker of MOCK_FIXTURE_MARKERS) {
      expect(screen.queryByText(marker)).toBeNull();
    }
  });

  it("常规模式下自动聚合工作区阻塞任务卡并支持在收件箱内一键解除阻塞", async () => {
    server.use(
      http.get("/api/inbox", () => HttpResponse.json({ items: [], total: 0, unreadCount: 0 })),
    );
    useStore.setState({
      workItems: [
        {
          id: "wi-blk-1",
          tenant_id: "ten-1",
          project_id: "prj-1",
          key: "A2A-9",
          title: "接口鉴权阻塞确认",
          description: "需要确认 OAuth Scope",
          kind: "task",
          status: "blocked",
          priority: "p1",
          reporter_id: "usr-1",
          labels: [],
          created_at: "2026-12-26T08:00:00.000Z",
          updated_at: "2026-12-26T08:30:00.000Z",
        },
      ],
    });
    renderWithI18n(<InboxPage />);
    expect(await screen.findByTestId("inbox-item-ws-task-wi-blk-1")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("inbox-task-unblock"));
    await waitFor(() =>
      expect(useStore.getState().workItems[0]?.status).toBe("in_progress"),
    );
  });

  it("加载中态: 初始为 loading, 不预填 mock 数据", async () => {
    enableRealMode();
    server.use(
      http.get("/api/v1/notifications", async () => {
        await delay(120);
        return ok({ notifications: REAL_NOTIFS, total: 3, limit: 200, offset: 0 });
      }),
    );
    renderWithI18n(<InboxPage />);
    // 初始态 = 加载中 (不是 mock 数据)
    expect(screen.getByTestId("status-notice-loading")).toBeInTheDocument();
    expect(screen.queryByTestId("inbox-list")).toBeNull();
    // 请求完成后进入就绪态
    expect(await screen.findByTestId("inbox-item-notif-1")).toBeInTheDocument();
  });

  it("成功渲染真实通知 + 分类 tabs 过滤", async () => {
    enableRealMode();
    server.use(
      http.get("/api/v1/notifications", () =>
        ok({ notifications: REAL_NOTIFS, total: 3, limit: 200, offset: 0 }),
      ),
    );
    renderWithI18n(<InboxPage />);

    expect(await screen.findByTestId("inbox-item-notif-1")).toBeInTheDocument();
    expect(screen.getByTestId("inbox-item-notif-2")).toBeInTheDocument();
    expect(screen.getByTestId("inbox-item-notif-3")).toBeInTheDocument();
    // 未读徽标 = 2 (notif-1 / notif-3)
    expect(screen.getByTestId("inbox-unread-count")).toHaveTextContent("2");
    // 默认选中第一条 → 详情面板 + 跳转链接 (subject_url 存在)
    expect(screen.getByTestId("inbox-detail")).toBeInTheDocument();
    expect(screen.getByTestId("inbox-open-branch")).toHaveAttribute("href", "/pr/50");

    // 分类过滤: 评论 tab 只显示 notif-2
    fireEvent.click(screen.getByTestId("inbox-category-comment"));
    expect(screen.getByTestId("inbox-item-notif-2")).toBeInTheDocument();
    expect(screen.queryByTestId("inbox-item-notif-1")).toBeNull();
    expect(screen.queryByTestId("inbox-item-notif-3")).toBeNull();

    // 未读 tab 只显示 read=false 的 notif-1 / notif-3
    fireEvent.click(screen.getByTestId("inbox-category-unread"));
    expect(screen.getByTestId("inbox-item-notif-1")).toBeInTheDocument();
    expect(screen.getByTestId("inbox-item-notif-3")).toBeInTheDocument();
    expect(screen.queryByTestId("inbox-item-notif-2")).toBeNull();

    // @我 / 审计 尚未接通后端分类来源 → 显式禁用并标注未接入
    expect(screen.getByTestId("inbox-category-mention")).toBeDisabled();
    expect(screen.getByTestId("inbox-category-mention")).toHaveTextContent("@我（未接入）");
    expect(screen.getByTestId("inbox-category-audit")).toBeDisabled();
    expect(screen.getByTestId("inbox-category-audit")).toHaveTextContent("审计（未接入）");

    // 全部 tab 恢复 3 条
    fireEvent.click(screen.getByTestId("inbox-category-all"));
    expect(screen.getByTestId("inbox-item-notif-1")).toBeInTheDocument();
    expect(screen.getByTestId("inbox-item-notif-2")).toBeInTheDocument();
    expect(screen.getByTestId("inbox-item-notif-3")).toBeInTheDocument();
  });

  it("空数据 → 诚实空态", async () => {
    enableRealMode();
    server.use(
      http.get("/api/v1/notifications", () =>
        ok({ notifications: [], total: 0, limit: 200, offset: 0 }),
      ),
    );
    renderWithI18n(<InboxPage />);

    expect(await screen.findByTestId("status-notice-empty")).toBeInTheDocument();
    expect(screen.getByText("暂无通知")).toBeInTheDocument();
    expect(screen.queryByTestId("inbox-list")).toBeNull();
  });

  it("后端不可达 → 未接入 + 原因, 不出现 mock 内容", async () => {
    enableRealMode();
    server.use(
      http.get("/api/v1/notifications", () => HttpResponse.error()),
    );
    renderWithI18n(<InboxPage />);

    expect(await screen.findByTestId("status-notice-disconnected")).toBeInTheDocument();
    expect(screen.getByTestId("inbox-error-detail")).toHaveTextContent(/不可达/);
    expect(screen.getByTestId("inbox-retry")).toBeInTheDocument();
    // 关键纪律: 失败绝不回落 mock 数据
    expect(screen.queryByTestId("inbox-list")).toBeNull();
    for (const marker of MOCK_FIXTURE_MARKERS) {
      expect(screen.queryByText(marker)).toBeNull();
    }
  });

  it("已读切换失败 → 乐观更新后回滚", async () => {
    enableRealMode();
    server.use(
      http.get("/api/v1/notifications", () =>
        ok({ notifications: [REAL_NOTIFS[0]], total: 1, limit: 200, offset: 0 }),
      ),
      http.patch("/api/v1/notifications/:id", async () => {
        await delay(100);
        return HttpResponse.json({ error: { code: "internal" } }, { status: 500 });
      }),
    );
    renderWithI18n(<InboxPage />);
    await screen.findByTestId("inbox-item-notif-1");
    expect(screen.getByTestId("inbox-unread-count")).toHaveTextContent("1");

    // 点击标为已读 → 乐观更新 (徽标 0) → 失败 → 回滚 (徽标 1)
    fireEvent.click(screen.getByTestId("inbox-mark-read"));
    await waitFor(() => expect(screen.getByTestId("inbox-unread-count")).toHaveTextContent("0"));
    await waitFor(() => expect(screen.getByTestId("inbox-unread-count")).toHaveTextContent("1"));
    // 只恢复显示；服务端结果需要重新读取才能确认。
    expect(screen.getByTestId("status-notice-failed")).toBeInTheDocument();
    expect(screen.getByTestId("inbox-write-unconfirmed")).toHaveTextContent("仅恢复了显示状态");
    expect(screen.getByTestId("inbox-write-unconfirmed")).toHaveTextContent("服务端可能已完成写入");
    expect(screen.getByTestId("inbox-mark-read")).toBeDisabled();
  });

  it("已读切换成功 → 走真实 API 并更新状态", async () => {
    enableRealMode();
    let patchCount = 0;
    server.use(
      http.get("/api/v1/notifications", () =>
        ok({ notifications: [REAL_NOTIFS[0]], total: 1, limit: 200, offset: 0 }),
      ),
      http.patch("/api/v1/notifications/:id", async ({ request }) => {
        patchCount += 1;
        const body = (await request.json()) as { read?: boolean };
        return ok({ notification: { ...REAL_NOTIFS[0], read: body.read ?? true } });
      }),
    );
    renderWithI18n(<InboxPage />);
    await screen.findByTestId("inbox-item-notif-1");
    expect(screen.getByTestId("inbox-unread-count")).toHaveTextContent("1");

    fireEvent.click(screen.getByTestId("inbox-mark-read"));
    await waitFor(() => expect(screen.getByTestId("inbox-unread-count")).toHaveTextContent("0"));
    expect(patchCount).toBe(1);
    // 按钮切换为 标为未读
    expect(screen.getByTestId("inbox-mark-read")).toHaveTextContent("标为未读");
  });

  it.each([401, 403])("PATCH %i 清除通知并要求显式重试", async (status) => {
    enableRealMode();
    let listCount = 0;
    let patchCount = 0;
    server.use(
      http.get("/api/v1/notifications", () => {
        listCount += 1;
        return ok({ notifications: [REAL_NOTIFS[0]], total: 1, limit: 200, offset: 0 });
      }),
      http.patch("/api/v1/notifications/:id", () => {
        patchCount += 1;
        return HttpResponse.json({ error: { code: "unauthorized" } }, { status });
      }),
    );
    renderWithI18n(<InboxPage />);
    await screen.findByTestId("inbox-item-notif-1");

    fireEvent.click(screen.getByTestId("inbox-mark-read"));
    expect(await screen.findByTestId("status-notice-unauthorized")).toBeInTheDocument();
    expect(screen.queryByTestId("inbox-list")).toBeNull();
    expect(screen.queryByTestId("inbox-detail")).toBeNull();
    expect(screen.queryByText(REAL_NOTIFS[0].subject)).toBeNull();
    expect(patchCount).toBe(1);
    expect(listCount).toBe(1);

    fireEvent.click(screen.getByTestId("inbox-retry"));
    expect(await screen.findByTestId("inbox-item-notif-1")).toBeInTheDocument();
    expect(listCount).toBe(2);
    expect(patchCount).toBe(1);
  });

  it("失权后，较早的列表成功响应不能恢复旧通知", async () => {
    enableRealMode();
    const oldList = deferred<Notification[]>();
    const list = vi.spyOn(notificationsApi, "listNotifications")
      .mockReturnValueOnce(oldList.promise)
      .mockResolvedValueOnce([REAL_NOTIFS[0]]);
    vi.spyOn(notificationsApi, "markRead").mockRejectedValue(
      new notificationsApi.NotificationsApiError("unauthorized", "unauthorized", 401),
    );
    render(<StrictMode><I18nProvider initialLanguage="zh-CN"><InboxPage /></I18nProvider></StrictMode>);
    await screen.findByTestId("inbox-item-notif-1");
    expect(list).toHaveBeenCalledTimes(2);

    fireEvent.click(screen.getByTestId("inbox-mark-read"));
    await screen.findByTestId("status-notice-unauthorized");
    await act(async () => {
      oldList.resolve([REAL_NOTIFS[0]]);
      await oldList.promise;
    });
    expect(screen.getByTestId("status-notice-unauthorized")).toBeInTheDocument();
    expect(screen.queryByTestId("inbox-list")).toBeNull();
  });

  it.each(["success", "unauthorized"] as const)(
    "重试后忽略失权前的旧写入 %s 响应",
    async (oldOutcome) => {
      enableRealMode();
      const oldMutation = deferred<Notification>();
      const list = vi.spyOn(notificationsApi, "listNotifications")
        .mockResolvedValue([REAL_NOTIFS[0], REAL_NOTIFS[1]]);
      const oldWrite = vi.spyOn(notificationsApi, "markRead").mockReturnValue(oldMutation.promise);
      const deniedWrite = vi.spyOn(notificationsApi, "markUnread").mockRejectedValue(
        new notificationsApi.NotificationsApiError("forbidden", "unauthorized", 403),
      );
      renderWithI18n(<InboxPage />);
      await screen.findByTestId("inbox-item-notif-1");
      fireEvent.click(screen.getByTestId("inbox-mark-read"));
      fireEvent.click(screen.getByTestId("inbox-item-notif-2"));
      fireEvent.click(screen.getByTestId("inbox-mark-read"));
      await screen.findByTestId("status-notice-unauthorized");
      expect(oldWrite).toHaveBeenCalledTimes(1);
      expect(deniedWrite).toHaveBeenCalledTimes(1);

      fireEvent.click(screen.getByTestId("inbox-retry"));
      await screen.findByTestId("inbox-item-notif-1");
      expect(screen.getByTestId("inbox-unread-count")).toHaveTextContent("1");
      expect(screen.getByTestId("inbox-write-unconfirmed")).toHaveTextContent("结果仍未确认");
      expect(screen.getByTestId("inbox-mark-read")).toBeDisabled();
      await act(async () => {
        if (oldOutcome === "success") {
          oldMutation.resolve({ ...REAL_NOTIFS[0], read: true });
          await oldMutation.promise;
        } else {
          oldMutation.reject(new notificationsApi.NotificationsApiError("expired", "unauthorized", 401));
          await oldMutation.promise.catch(() => undefined);
        }
      });
      expect(screen.queryByTestId("status-notice-unauthorized")).toBeNull();
      expect(screen.getByTestId("inbox-unread-count")).toHaveTextContent("1");
      expect(list).toHaveBeenCalledTimes(2);
      expect(oldWrite).toHaveBeenCalledTimes(1);
      expect(deniedWrite).toHaveBeenCalledTimes(1);
    },
  );

  it("同一通知的写入未结束时不会再次发送", async () => {
    enableRealMode();
    const pending = deferred<Notification>();
    vi.spyOn(notificationsApi, "listNotifications").mockResolvedValue([REAL_NOTIFS[0]]);
    const markRead = vi.spyOn(notificationsApi, "markRead").mockReturnValue(pending.promise);
    const markUnread = vi.spyOn(notificationsApi, "markUnread");
    renderWithI18n(<InboxPage />);
    await screen.findByTestId("inbox-item-notif-1");

    const button = screen.getByTestId("inbox-mark-read");
    fireEvent.click(button);
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(markRead).toHaveBeenCalledTimes(1);
    expect(markUnread).not.toHaveBeenCalled();
    await act(async () => {
      pending.resolve({ ...REAL_NOTIFS[0], read: true });
      await pending.promise;
    });
    expect(button).toBeEnabled();
    expect(button).toHaveTextContent("标为未读");
  });

  it.each(["real_api_key", "real_api_base", "use_real_api", null])(
    "跨文档存储事件 %s 退役当前收件箱，直到显式重试",
    async (key) => {
      enableRealMode();
      const list = vi.spyOn(notificationsApi, "listNotifications").mockResolvedValue([REAL_NOTIFS[0]]);
      const markRead = vi.spyOn(notificationsApi, "markRead");
      renderWithI18n(<InboxPage />);
      await screen.findByTestId("inbox-item-notif-1");

      act(() => { window.dispatchEvent(storageChanged(key)); });
      expect(screen.getByTestId("status-notice-disconnected")).toHaveTextContent("通知连接设置已变化");
      expect(screen.queryByTestId("inbox-list")).toBeNull();
      expect(screen.queryByTestId("inbox-detail")).toBeNull();
      expect(screen.queryByText(REAL_NOTIFS[0].subject)).toBeNull();
      expect(list).toHaveBeenCalledTimes(1);
      expect(markRead).not.toHaveBeenCalled();

      fireEvent.click(screen.getByTestId("inbox-retry"));
      expect(await screen.findByTestId("inbox-item-notif-1")).toBeInTheDocument();
      expect(list).toHaveBeenCalledTimes(2);
      expect(markRead).not.toHaveBeenCalled();
    },
  );

  it("忽略无关的本地存储及其他存储区域变更", async () => {
    enableRealMode();
    const list = vi.spyOn(notificationsApi, "listNotifications").mockResolvedValue([REAL_NOTIFS[0]]);
    renderWithI18n(<InboxPage />);
    await screen.findByTestId("inbox-item-notif-1");

    act(() => {
      window.dispatchEvent(storageChanged("star-theme"));
      window.dispatchEvent(storageChanged("real_api_key", window.sessionStorage));
      window.dispatchEvent(storageChanged(null, window.sessionStorage));
    });
    expect(screen.getByTestId("inbox-item-notif-1")).toBeInTheDocument();
    expect(screen.queryByTestId("status-notice-disconnected")).toBeNull();
    expect(list).toHaveBeenCalledTimes(1);
  });

  it("存储事件发生后即使尚未重渲染也不能发起写入", async () => {
    enableRealMode();
    vi.spyOn(notificationsApi, "listNotifications").mockResolvedValue([REAL_NOTIFS[0]]);
    const markRead = vi.spyOn(notificationsApi, "markRead");
    renderWithI18n(<InboxPage />);
    await screen.findByTestId("inbox-item-notif-1");
    const oldButton = screen.getByTestId("inbox-mark-read");

    act(() => {
      window.dispatchEvent(storageChanged("real_api_key"));
      expect(oldButton.isConnected).toBe(true);
      oldButton.click();
    });
    expect(markRead).not.toHaveBeenCalled();
    expect(screen.getByTestId("status-notice-disconnected")).toBeInTheDocument();
  });

  it("存储事件后忽略迟到的旧列表结果", async () => {
    enableRealMode();
    const oldList = deferred<Notification[]>();
    const list = vi.spyOn(notificationsApi, "listNotifications")
      .mockReturnValueOnce(oldList.promise)
      .mockResolvedValueOnce([REAL_NOTIFS[0]]);
    render(<StrictMode><I18nProvider initialLanguage="zh-CN"><InboxPage /></I18nProvider></StrictMode>);
    await screen.findByTestId("inbox-item-notif-1");
    expect(list).toHaveBeenCalledTimes(2);

    act(() => { window.dispatchEvent(storageChanged("real_api_base")); });
    await act(async () => {
      oldList.resolve([REAL_NOTIFS[0]]);
      await oldList.promise;
    });
    expect(screen.getByTestId("status-notice-disconnected")).toBeInTheDocument();
    expect(screen.queryByTestId("inbox-list")).toBeNull();
    expect(list).toHaveBeenCalledTimes(2);
  });

  it.each(["success", "unauthorized"] as const)(
    "存储事件后的重试不被旧写入 %s 结果覆盖",
    async (oldOutcome) => {
      enableRealMode();
      const oldMutation = deferred<Notification>();
      const list = vi.spyOn(notificationsApi, "listNotifications").mockResolvedValue([REAL_NOTIFS[0]]);
      const markRead = vi.spyOn(notificationsApi, "markRead").mockReturnValue(oldMutation.promise);
      renderWithI18n(<InboxPage />);
      await screen.findByTestId("inbox-item-notif-1");
      fireEvent.click(screen.getByTestId("inbox-mark-read"));

      act(() => { window.dispatchEvent(storageChanged("use_real_api")); });
      expect(screen.getByTestId("status-notice-disconnected")).toBeInTheDocument();
      expect(list).toHaveBeenCalledTimes(1);
      expect(markRead).toHaveBeenCalledTimes(1);
      fireEvent.click(screen.getByTestId("inbox-retry"));
      await screen.findByTestId("inbox-item-notif-1");
      expect(screen.getByTestId("inbox-unread-count")).toHaveTextContent("1");
      expect(screen.getByTestId("inbox-write-unconfirmed")).toHaveTextContent("结果仍未确认");
      expect(screen.getByTestId("inbox-mark-read")).toBeDisabled();

      await act(async () => {
        if (oldOutcome === "success") {
          oldMutation.resolve({ ...REAL_NOTIFS[0], read: true });
          await oldMutation.promise;
        } else {
          oldMutation.reject(new notificationsApi.NotificationsApiError("expired", "unauthorized", 401));
          await oldMutation.promise.catch(() => undefined);
        }
      });
      expect(screen.queryByTestId("status-notice-unauthorized")).toBeNull();
      expect(screen.getByTestId("inbox-unread-count")).toHaveTextContent("1");
      expect(list).toHaveBeenCalledTimes(2);
      expect(markRead).toHaveBeenCalledTimes(1);
    },
  );

  it("服务端已写入但响应失败时，主动读取只展示快照、不确认写入或重放", async () => {
    enableRealMode();
    let serverRead = false;
    let listCount = 0;
    let patchCount = 0;
    server.use(
      http.get("/api/v1/notifications", () => {
        listCount += 1;
        return ok({ notifications: [{ ...REAL_NOTIFS[0], read: serverRead }], total: 1, limit: 200, offset: 0 });
      }),
      http.patch("/api/v1/notifications/:id", () => {
        patchCount += 1;
        serverRead = true;
        return HttpResponse.json({ error: { code: "response_lost" } }, { status: 500 });
      }),
    );
    renderWithI18n(<InboxPage />);
    await screen.findByTestId("inbox-item-notif-1");

    fireEvent.click(screen.getByTestId("inbox-mark-read"));
    const notice = await screen.findByTestId("inbox-write-unconfirmed");
    expect(notice).toHaveTextContent("仅恢复了显示状态");
    expect(notice).toHaveTextContent("服务端可能已完成写入");
    expect(screen.getByTestId("inbox-unread-count")).toHaveTextContent("1");
    expect(screen.getByTestId("inbox-mark-read")).toBeDisabled();
    expect(listCount).toBe(1);
    expect(patchCount).toBe(1);

    fireEvent.click(screen.getByTestId("inbox-reconcile"));
    await waitFor(() => expect(screen.getByTestId("inbox-unread-count")).toHaveTextContent("0"));
    expect(screen.getByTestId("inbox-write-unconfirmed")).toHaveTextContent("结果仍未确认");
    expect(screen.getByTestId("inbox-mark-read")).toHaveTextContent("标为未读");
    expect(screen.getByTestId("inbox-mark-read")).toBeDisabled();
    expect(listCount).toBe(2);
    expect(patchCount).toBe(1);
  });

  it("快照早于服务端迟到提交时仍保持未确认且不重新开放写入", async () => {
    enableRealMode();
    let serverRead = false;
    let listCount = 0;
    let patchCount = 0;
    server.use(
      http.get("/api/v1/notifications", () => {
        listCount += 1;
        return ok({ notifications: [{ ...REAL_NOTIFS[0], read: serverRead }], total: 1, limit: 200, offset: 0 });
      }),
      http.patch("/api/v1/notifications/:id", () => {
        patchCount += 1;
        return HttpResponse.json({ error: { code: "response_lost" } }, { status: 500 });
      }),
    );
    renderWithI18n(<InboxPage />);
    await screen.findByTestId("inbox-item-notif-1");
    fireEvent.click(screen.getByTestId("inbox-mark-read"));
    await screen.findByTestId("inbox-write-unconfirmed");

    fireEvent.click(screen.getByTestId("inbox-reconcile"));
    await screen.findByTestId("inbox-item-notif-1");
    expect(screen.getByTestId("inbox-unread-count")).toHaveTextContent("1");
    expect(screen.getByTestId("inbox-write-unconfirmed")).toHaveTextContent("结果仍未确认");
    expect(screen.getByTestId("inbox-mark-read")).toBeDisabled();
    expect(patchCount).toBe(1);

    // The original request commits on the server only after the snapshot above.
    serverRead = true;
    fireEvent.click(screen.getByTestId("inbox-reconcile"));
    await waitFor(() => expect(screen.getByTestId("inbox-unread-count")).toHaveTextContent("0"));
    expect(screen.getByTestId("inbox-write-unconfirmed")).toHaveTextContent("结果仍未确认");
    expect(screen.getByTestId("inbox-mark-read")).toBeDisabled();
    expect(listCount).toBe(3);
    expect(patchCount).toBe(1);
  });

  it("快照读取失败并重试后仍保留未知写入结果", async () => {
    enableRealMode();
    let listCount = 0;
    let patchCount = 0;
    server.use(
      http.get("/api/v1/notifications", () => {
        listCount += 1;
        if (listCount === 2) return HttpResponse.json({ error: {} }, { status: 500 });
        return ok({ notifications: [REAL_NOTIFS[0]], total: 1, limit: 200, offset: 0 });
      }),
      http.patch("/api/v1/notifications/:id", () => {
        patchCount += 1;
        return HttpResponse.json({ error: {} }, { status: 500 });
      }),
    );
    renderWithI18n(<InboxPage />);
    await screen.findByTestId("inbox-item-notif-1");
    fireEvent.click(screen.getByTestId("inbox-mark-read"));
    await screen.findByTestId("inbox-write-unconfirmed");

    fireEvent.click(screen.getByTestId("inbox-reconcile"));
    await screen.findByTestId("inbox-retry");
    fireEvent.click(screen.getByTestId("inbox-retry"));
    await screen.findByTestId("inbox-item-notif-1");
    expect(screen.getByTestId("inbox-write-unconfirmed")).toHaveTextContent("结果仍未确认");
    expect(screen.getByTestId("inbox-mark-read")).toBeDisabled();
    expect(listCount).toBe(3);
    expect(patchCount).toBe(1);
  });

  it("核对前等待其他已发送写入结束", async () => {
    enableRealMode();
    const pending = deferred<Notification>();
    const list = vi.spyOn(notificationsApi, "listNotifications")
      .mockResolvedValue([REAL_NOTIFS[0], REAL_NOTIFS[1]]);
    const markRead = vi.spyOn(notificationsApi, "markRead").mockReturnValue(pending.promise);
    const markUnread = vi.spyOn(notificationsApi, "markUnread").mockRejectedValue(
      new notificationsApi.NotificationsApiError("server error", "http_error", 500),
    );
    renderWithI18n(<InboxPage />);
    await screen.findByTestId("inbox-item-notif-1");
    fireEvent.click(screen.getByTestId("inbox-mark-read"));
    fireEvent.click(screen.getByTestId("inbox-item-notif-2"));
    fireEvent.click(screen.getByTestId("inbox-mark-read"));
    await screen.findByTestId("inbox-write-unconfirmed");

    const reconcile = screen.getByTestId("inbox-reconcile");
    expect(reconcile).toBeDisabled();
    expect(screen.getByText("正在等待其他更新结束。")).toBeInTheDocument();
    fireEvent.click(reconcile);
    expect(list).toHaveBeenCalledTimes(1);
    expect(markRead).toHaveBeenCalledTimes(1);
    expect(markUnread).toHaveBeenCalledTimes(1);

    await act(async () => {
      pending.resolve({ ...REAL_NOTIFS[0], read: true });
      await pending.promise;
    });
    expect(reconcile).toBeEnabled();
    fireEvent.click(reconcile);
    await screen.findByTestId("inbox-item-notif-1");
    expect(list).toHaveBeenCalledTimes(2);
    expect(markRead).toHaveBeenCalledTimes(1);
    expect(markUnread).toHaveBeenCalledTimes(1);
  });

  it("按 URL ?type= 参数初始化对应收件箱分类", async () => {
    enableRealMode();
    window.history.replaceState({}, "", "/inbox?type=comment");
    server.use(
      http.get("/api/v1/notifications", () =>
        ok({ notifications: REAL_NOTIFS, total: REAL_NOTIFS.length, limit: 200, offset: 0 }),
      ),
    );
    renderWithI18n(<InboxPage />);
    await screen.findByTestId("inbox-item-notif-2");
    expect(screen.getByTestId("inbox-category-comment")).toHaveAttribute("data-active", "true");
    expect(screen.queryByTestId("inbox-item-notif-1")).toBeNull();
    window.history.replaceState({}, "", "/");
  });
});
