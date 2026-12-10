"use client";

// 存储位置设置面板: 工作树根路径, 以及记忆 / 文档 / 临时文件各自的保存位置。
// 连接状态是诚实的: 本机与 NAS 只表示"已保存、读写未接入"; 云盘表示"未接入 (需在服务中授权)"。
// 配置只保存在本浏览器; 本面板不保存任何凭据, 也不执行任何授权。

import { useEffect, useMemo, useState } from "react";
import { resolveStorageRoute, STORAGE_CONNECTION_LABEL } from "@/lib/storage/resolve";
import type { StorageConnection } from "@/lib/storage/resolve";
import { useStorageStore, useStorageStoreHydrated } from "@/lib/storage/store";
import {
  isCloudProvider,
  STORAGE_KINDS,
  STORAGE_KIND_LABEL,
  STORAGE_PROVIDERS,
  STORAGE_PROVIDER_LABEL,
} from "@/lib/storage/types";
import type { StorageKind, StorageLocation, StorageProvider, StorageRoute, StorageSettingsInput } from "@/lib/storage/types";
import { STORAGE_ISSUE_MESSAGE, validateStorageSettings } from "@/lib/storage/validation";

const FIELD_CLASS =
  "w-full rounded border border-line bg-bg-soft px-2 py-1.5 text-xs text-ink outline-none focus:border-accent";
const LABEL_CLASS = "block space-y-1 text-[11px] text-ink-dim";
const CONNECTION_CLASS: Record<StorageConnection, string> = {
  unset: "text-ink-mute",
  not_connected: "text-warn",
  saved_only: "text-ink-dim",
};

function pathPlaceholder(provider: StorageProvider): string {
  return isCloudProvider(provider) ? "/Star/worktrees（云端文件夹）" : "例如 D:\\Star\\worktrees 或 /mnt/nas/star";
}

function LocationFields({
  location,
  onChange,
  testPrefix,
}: {
  location: StorageLocation;
  onChange: (next: StorageLocation) => void;
  testPrefix: string;
}) {
  return (
    <div className="grid gap-2 md:grid-cols-[1fr_2fr]">
      <label className={LABEL_CLASS}>
        保存位置类型
        <select
          data-testid={`${testPrefix}-provider`}
          className={FIELD_CLASS}
          value={location.provider}
          onChange={(e) => onChange({ ...location, provider: e.target.value as StorageProvider })}
        >
          {STORAGE_PROVIDERS.map((provider) => (
            <option key={provider} value={provider}>
              {STORAGE_PROVIDER_LABEL[provider]}
            </option>
          ))}
        </select>
      </label>
      <label className={LABEL_CLASS}>
        路径（云盘为云端文件夹）
        <input
          data-testid={`${testPrefix}-path`}
          className={`${FIELD_CLASS} font-mono`}
          value={location.path}
          placeholder={pathPlaceholder(location.provider)}
          onChange={(e) => onChange({ ...location, path: e.target.value })}
        />
      </label>
    </div>
  );
}

export function StoragePanel() {
  const hydrated = useStorageStoreHydrated();
  const settings = useStorageStore((s) => s.settings);
  const persistenceError = useStorageStore((s) => s.persistenceError);
  const [draft, setDraft] = useState<StorageSettingsInput | null>(null);
  const [loadedRevision, setLoadedRevision] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [conflictRevision, setConflictRevision] = useState<number | null>(null);

  // 水合完成后载入已保存的配置 (首帧与服务端渲染一致, 不读取本地存储)。
  useEffect(() => {
    if (hydrated && draft === null) {
      setDraft({ worktreeRoot: settings.worktreeRoot, routes: settings.routes });
      setLoadedRevision(settings.revision);
    }
  }, [hydrated, draft, settings]);

  const issues = useMemo(() => (draft === null ? [] : validateStorageSettings(draft)), [draft]);
  const resolved = useMemo(() => STORAGE_KINDS.map((kind) => resolveStorageRoute(settings, kind)), [settings]);
  const externallyChanged = hydrated && draft !== null && loadedRevision !== settings.revision;

  const setRoute = (kind: StorageKind, route: StorageRoute) =>
    setDraft((current) => (current === null ? current : { ...current, routes: { ...current.routes, [kind]: route } }));

  const handleSave = () => {
    if (draft === null) return;
    if (issues.length > 0) {
      setNotice("请先修正上方的问题，配置未保存。");
      return;
    }
    const result = useStorageStore.getState().saveSettings(loadedRevision, draft);
    if (result.ok) {
      setLoadedRevision(result.value.revision);
      setConflictRevision(null);
      setNotice(`已保存（revision ${result.value.revision}）。工作树创建尚未读取此路径。`);
      return;
    }
    if (result.error.code === "revision_conflict") {
      setConflictRevision(result.error.currentRevision);
      setNotice("保存被拒绝：配置已被其他窗口修改，草稿已保留。");
      return;
    }
    setNotice("校验未通过，配置未保存。");
  };

  const handleReload = () => {
    const latest = useStorageStore.getState().settings;
    setDraft({ worktreeRoot: latest.worktreeRoot, routes: latest.routes });
    setLoadedRevision(latest.revision);
    setConflictRevision(null);
    setNotice("已重新载入最新配置；草稿已被替换。");
  };

  if (!hydrated || draft === null) {
    return (
      <div data-testid="storage-panel-loading" className="rounded-xl border border-line bg-bg-card p-4 text-xs text-ink-mute">
        正在载入本地存储位置配置…
      </div>
    );
  }

  return (
    <div data-testid="storage-panel" className="space-y-4">
      <div data-testid="storage-scope-notice" className="space-y-1 rounded-lg border border-line bg-bg-soft/60 p-3 text-[11px] text-ink-dim">
        <p>配置只保存在本浏览器（localStorage），不会同步到服务端，也不保存任何凭据、令牌或密码。</p>
        <p>工作树创建尚未读取这里的路径（未接入）；本机与 NAS 的读写也未接入，需要桌面端实现。</p>
        <p>
          Google 云端硬盘与百度网盘需要你在对应服务中完成授权。本应用不执行授权、不保存令牌，这里只保存云端文件夹路径。
        </p>
      </div>

      {persistenceError !== null && (
        <p data-testid="storage-persistence-error" className="rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-[11px] text-warn">
          {persistenceError}
        </p>
      )}
      {externallyChanged && (
        <div data-testid="storage-external-change" className="flex flex-wrap items-center gap-2 rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-[11px] text-warn">
          <span>配置已被其他窗口修改（当前 revision {settings.revision}，你打开时为 {loadedRevision}）。</span>
          <button type="button" onClick={handleReload} className="font-semibold underline">
            重新载入
          </button>
        </div>
      )}
      {conflictRevision !== null && !externallyChanged && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-[11px] text-warn">
          <span>保存被拒绝：配置已被其他窗口修改（当前 revision {conflictRevision}）。草稿已保留。</span>
          <button type="button" onClick={handleReload} className="font-semibold underline">
            重新载入
          </button>
        </div>
      )}

      <section className="space-y-3 rounded-xl border border-line bg-bg-card p-4">
        <h3 className="text-sm font-semibold text-ink">工作树根路径</h3>
        <p className="text-[11px] text-ink-dim">未单独指定位置的记忆、文档和临时文件都跟随这里。留空表示使用应用默认位置。</p>
        <LocationFields
          location={draft.worktreeRoot}
          onChange={(location) => setDraft((current) => (current === null ? current : { ...current, worktreeRoot: location }))}
          testPrefix="storage-root"
        />
      </section>

      <section className="space-y-3 rounded-xl border border-line bg-bg-card p-4">
        <h3 className="text-sm font-semibold text-ink">记忆、文档与临时文件的保存位置</h3>
        {STORAGE_KINDS.map((kind) => {
          const route = draft.routes[kind];
          return (
            <div key={kind} data-testid={`storage-route-${kind}`} className="space-y-2 rounded-lg border border-line/60 p-3">
              <label className={LABEL_CLASS}>
                {STORAGE_KIND_LABEL[kind]}
                <select
                  data-testid={`storage-route-${kind}-mode`}
                  className={FIELD_CLASS}
                  value={route.mode}
                  onChange={(e) =>
                    setRoute(
                      kind,
                      e.target.value === "inherit" ? { mode: "inherit" } : { mode: "location", location: { provider: "local", path: "" } },
                    )
                  }
                >
                  <option value="inherit">跟随工作树根</option>
                  <option value="location">指定位置</option>
                </select>
              </label>
              {route.mode === "location" && (
                <LocationFields
                  location={route.location}
                  onChange={(location) => setRoute(kind, { mode: "location", location })}
                  testPrefix={`storage-route-${kind}`}
                />
              )}
            </div>
          );
        })}
      </section>

      {issues.length > 0 && (
        <ul data-testid="storage-issues" className="space-y-1 rounded-lg border border-warn/40 bg-warn/10 p-3">
          {issues.map((issue, index) => (
            <li key={`${issue.field}-${issue.code}-${index}`} className="text-[11px] text-warn">
              {issue.field}：{STORAGE_ISSUE_MESSAGE[issue.code]}
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          data-testid="storage-save"
          onClick={handleSave}
          disabled={issues.length > 0}
          className="rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-white hover:bg-accent-soft disabled:cursor-not-allowed disabled:opacity-50"
        >
          保存存储位置
        </button>
        {notice !== null && (
          <p data-testid="storage-notice" className="text-[11px] text-ink-dim">
            {notice}
          </p>
        )}
      </div>

      <section data-testid="storage-status" className="space-y-2 rounded-xl border border-line bg-bg-card p-4">
        <h3 className="text-sm font-semibold text-ink">已保存配置的解析结果</h3>
        <p className="text-[11px] text-ink-dim">以下是已保存配置的解析结果，不是未保存的草稿。</p>
        <ul className="space-y-1.5">
          {resolved.map((item) => (
            <li key={item.kind} data-testid={`storage-status-${item.kind}`} className="rounded-lg border border-line/60 bg-bg-soft/40 px-3 py-2 text-[11px]">
              <p className="font-semibold text-ink">
                {STORAGE_KIND_LABEL[item.kind]} · {STORAGE_PROVIDER_LABEL[item.provider]} ·{" "}
                {item.source === "inherit" ? "跟随工作树根" : "指定位置"}
              </p>
              <p className="font-mono text-ink-dim">{item.path === "" ? "（未设置路径）" : item.path}</p>
              <p data-testid={`storage-connection-${item.kind}`} className={CONNECTION_CLASS[item.connection]}>
                {STORAGE_CONNECTION_LABEL[item.connection]}
              </p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
