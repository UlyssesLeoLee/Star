// =====================================================================
// 存储位置校验 (纯函数)
// =====================================================================
// - 本机与 NAS: 绝对路径 (盘符、UNC 或 POSIX 绝对路径); 云盘: 以 "/" 开头、使用正斜杠的云端文件夹。
// - 拒绝 .. 段、控制字符、网址, 以及疑似令牌 / 密码 / 密钥的写法 (本模块不保存凭据)。
// - worktreeRoot 允许留空 (表示未设置, 使用应用默认位置); 指定的记忆 / 文档 / 临时位置必须填写路径。
// =====================================================================

import { CLOUD_PROVIDERS, STORAGE_KINDS, STORAGE_LIMITS, STORAGE_PROVIDERS, isCloudProvider } from "./types";
import type { StorageLocation, StorageSettingsInput } from "./types";

export type StorageIssueCode =
  | "provider_invalid"
  | "path_required"
  | "path_too_long"
  | "path_control_chars"
  | "path_not_absolute"
  | "path_not_logical"
  | "path_traversal"
  | "path_is_url"
  | "path_looks_secret";

export interface StorageIssue {
  code: StorageIssueCode;
  /** 字段路径, 例如 worktreeRoot、routes.memory。 */
  field: string;
}

export const STORAGE_ISSUE_MESSAGE: Record<StorageIssueCode, string> = {
  provider_invalid: "保存位置的类型不合法",
  path_required: "请填写路径，或改为跟随工作树根",
  path_too_long: `路径过长（本机与 NAS 不超过 ${STORAGE_LIMITS.pathMax} 字符，云盘不超过 ${STORAGE_LIMITS.cloudPathMax} 字符）`,
  path_control_chars: "路径不能包含控制字符",
  path_not_absolute: "本机与 NAS 路径须为绝对路径，例如 D:\\Star\\worktrees、\\\\nas\\share 或 /mnt/nas",
  path_not_logical: "云盘路径须以 / 开头、使用正斜杠，表示云端文件夹",
  path_traversal: "路径不能包含 .. 段",
  path_is_url: "请填写路径，不要填写网址",
  path_looks_secret: "路径中疑似包含令牌、密码或密钥；请勿在此保存凭据",
};

const ABSOLUTE_LOCAL = /^([A-Za-z]:[\\/]|\\\\[^\\/]+[\\/][^\\/]+|\/)/;
const CONTROL = /[\u0000-\u001f\u007f]/;
const TRAVERSAL = /(^|[\\/])\.\.([\\/]|$)/;
const URL_LIKE = /^[a-z][a-z0-9+.-]*:\/\//i;
const SECRET_LIKE = /(token|password|passwd|secret|api[_-]?key|access[_-]?key|authorization|bearer)\s*[=:]/i;

/** 校验单个保存位置。requirePath 为 false 时允许空路径 (仅用于工作树根)。 */
export function validateStorageLocation(location: StorageLocation, field: string, requirePath: boolean): StorageIssue[] {
  if (!(STORAGE_PROVIDERS as readonly string[]).includes(location.provider)) {
    return [{ code: "provider_invalid", field }];
  }
  const path = location.path.trim();
  if (path === "") return requirePath ? [{ code: "path_required", field }] : [];

  const issues: StorageIssue[] = [];
  const cloud = isCloudProvider(location.provider);
  if (path.length > (cloud ? STORAGE_LIMITS.cloudPathMax : STORAGE_LIMITS.pathMax)) {
    issues.push({ code: "path_too_long", field });
  }
  if (CONTROL.test(path)) issues.push({ code: "path_control_chars", field });
  if (URL_LIKE.test(path)) issues.push({ code: "path_is_url", field });
  if (TRAVERSAL.test(path)) issues.push({ code: "path_traversal", field });
  if (SECRET_LIKE.test(path)) issues.push({ code: "path_looks_secret", field });
  if (cloud) {
    if (!path.startsWith("/") || path.includes("\\")) issues.push({ code: "path_not_logical", field });
  } else if (!ABSOLUTE_LOCAL.test(path)) {
    issues.push({ code: "path_not_absolute", field });
  }
  return issues;
}

/** 校验整份存储位置设置。 */
export function validateStorageSettings(input: StorageSettingsInput): StorageIssue[] {
  const issues = validateStorageLocation(input.worktreeRoot, "worktreeRoot", false);
  for (const kind of STORAGE_KINDS) {
    const route = input.routes[kind];
    if (route.mode === "location") {
      issues.push(...validateStorageLocation(route.location, `routes.${kind}`, true));
    }
  }
  return issues;
}

/** 去除路径首尾空白 (保存前归一化, 不改变含义)。 */
export function normalizeStorageInput(input: StorageSettingsInput): StorageSettingsInput {
  const routes = { ...input.routes };
  for (const kind of STORAGE_KINDS) {
    const route = routes[kind];
    if (route.mode === "location") {
      routes[kind] = { mode: "location", location: { provider: route.location.provider, path: route.location.path.trim() } };
    }
  }
  return {
    worktreeRoot: { provider: input.worktreeRoot.provider, path: input.worktreeRoot.path.trim() },
    routes,
  };
}
