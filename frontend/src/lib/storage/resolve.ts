// =====================================================================
// 解析某类数据的实际保存位置 (纯函数, 不读写任何文件)
// =====================================================================
// 连接状态是诚实的: 保存的配置不等于可用。
//   unset         未填写路径 (工作树根为空, 且该类跟随它)
//   not_connected 云端提供方: 需要用户在该服务中完成授权; 本应用未执行授权, 也未接入读写
//   saved_only    本机 / NAS: 配置已保存, 但读写尚未接入 (需桌面端实现)
// =====================================================================

import { isCloudProvider } from "./types";
import type { StorageKind, StorageLocation, StorageRoute, StorageProvider } from "./types";

export type StorageConnection = "unset" | "not_connected" | "saved_only";

export const STORAGE_CONNECTION_LABEL: Record<StorageConnection, string> = {
  unset: "未设置路径",
  not_connected: "未接入：需要在该服务中完成授权，本应用未执行授权，也未接入读写",
  saved_only: "已保存，读写尚未接入（需桌面端实现）",
};

export interface ResolvedStorageRoute {
  kind: StorageKind;
  provider: StorageProvider;
  path: string;
  source: "inherit" | "location";
  connection: StorageConnection;
}

export function resolveStorageRoute(
  settings: { worktreeRoot: StorageLocation; routes: Record<StorageKind, StorageRoute> },
  kind: StorageKind,
): ResolvedStorageRoute {
  const route = settings.routes[kind];
  const source = route.mode === "location" ? "location" : "inherit";
  const location = route.mode === "location" ? route.location : settings.worktreeRoot;
  const path = location.path.trim();
  let connection: StorageConnection;
  if (path === "") connection = "unset";
  else if (isCloudProvider(location.provider)) connection = "not_connected";
  else connection = "saved_only";
  return { kind, provider: location.provider, path, source, connection };
}
