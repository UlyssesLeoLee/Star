// =====================================================================
// 存储位置设置 (工作树根路径 + 记忆 / 文档 / 临时文件的保存位置)
// =====================================================================
// 本模块只保存"位置配置" (提供方 + 路径或云端文件夹), 不保存任何凭据、令牌或密码。
// 云盘 (Google 云端硬盘、百度网盘) 的授权与读写未接入: 本应用不执行 OAuth 授权, 不保存令牌。
// NAS 与本机目录的读写也未接入 (需桌面端实现), 因此界面只能显示"已保存"而不是"已可用"。
// =====================================================================

export const STORAGE_PROVIDERS = ["local", "nas", "google_drive", "baidu_netdisk"] as const;
export type StorageProvider = (typeof STORAGE_PROVIDERS)[number];

export const STORAGE_PROVIDER_LABEL: Record<StorageProvider, string> = {
  local: "本机目录",
  nas: "NAS（网络共享 / 挂载路径）",
  google_drive: "Google 云端硬盘",
  baidu_netdisk: "百度网盘",
};

/** 云端提供方: 路径为云端文件夹 (以 "/" 开头的逻辑路径), 连接需要用户在对应服务中授权。 */
export const CLOUD_PROVIDERS: readonly StorageProvider[] = ["google_drive", "baidu_netdisk"];

export function isCloudProvider(provider: StorageProvider): boolean {
  return CLOUD_PROVIDERS.includes(provider);
}

export const STORAGE_KINDS = ["memory", "documents", "temp"] as const;
export type StorageKind = (typeof STORAGE_KINDS)[number];

export const STORAGE_KIND_LABEL: Record<StorageKind, string> = {
  memory: "记忆",
  documents: "文档",
  temp: "临时文件",
};

export interface StorageLocation {
  provider: StorageProvider;
  /** 本机与 NAS: 绝对路径; 云盘: 以 "/" 开头的云端文件夹路径。 */
  path: string;
}

/** 某类数据的保存位置: 跟随工作树根, 或指定位置。 */
export type StorageRoute = { mode: "inherit" } | { mode: "location"; location: StorageLocation };

export const STORAGE_LIMITS = {
  pathMax: 260,
  cloudPathMax: 200,
} as const;

export interface StorageSettingsInput {
  worktreeRoot: StorageLocation;
  routes: Record<StorageKind, StorageRoute>;
}

export interface StorageSettings extends StorageSettingsInput {
  /** 乐观并发版本 (CAS): 从未保存为 0, 每次成功保存 +1。 */
  revision: number;
  updatedAt: string;
}

export function defaultStorageInput(): StorageSettingsInput {
  return {
    worktreeRoot: { provider: "local", path: "" },
    routes: {
      memory: { mode: "inherit" },
      documents: { mode: "inherit" },
      temp: { mode: "inherit" },
    },
  };
}
