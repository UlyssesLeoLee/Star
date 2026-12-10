// =====================================================================
// 存储位置设置: 校验、解析、CAS 存储 (FR-ST 系列, 见 docs/requirements/SRS-STORAGE-LOCATION-001.md)
// =====================================================================

import { beforeEach, describe, expect, it } from "vitest";
import { resolveStorageRoute } from "./resolve";
import { useStorageStore } from "./store";
import { defaultStorageInput } from "./types";
import type { StorageLocation, StorageSettingsInput } from "./types";
import { normalizeStorageInput, validateStorageLocation, validateStorageSettings } from "./validation";

function input(overrides: Partial<StorageSettingsInput> = {}): StorageSettingsInput {
  return { ...defaultStorageInput(), ...overrides };
}

describe("存储位置校验", () => {
  const codes = (location: StorageLocation, requirePath = true) =>
    validateStorageLocation(location, "field", requirePath).map((issue) => issue.code);

  it("本机与 NAS 接受盘符、UNC 与 POSIX 绝对路径", () => {
    expect(codes({ provider: "local", path: "D:\\Star\\worktrees" })).toEqual([]);
    expect(codes({ provider: "nas", path: "\\\\nas\\share\\star" })).toEqual([]);
    expect(codes({ provider: "nas", path: "/mnt/nas/star" })).toEqual([]);
  });

  it("本机与 NAS 拒绝相对路径、.. 段、网址与疑似凭据", () => {
    expect(codes({ provider: "local", path: "worktrees" })).toEqual(["path_not_absolute"]);
    expect(codes({ provider: "local", path: "D:\\a\\..\\b" })).toEqual(["path_traversal"]);
    expect(codes({ provider: "nas", path: "https://nas.example/share" })).toContain("path_is_url");
    expect(codes({ provider: "local", path: "D:\\x?token=abc" })).toEqual(["path_looks_secret"]);
  });

  it("云盘路径须以 / 开头且使用正斜杠", () => {
    expect(codes({ provider: "google_drive", path: "/Star/memory" })).toEqual([]);
    expect(codes({ provider: "baidu_netdisk", path: "/Star/memory" })).toEqual([]);
    expect(codes({ provider: "baidu_netdisk", path: "Star\\memory" })).toEqual(["path_not_logical"]);
  });

  it("控制字符与超长路径被拒绝; 工作树根可留空, 指定位置必须填写", () => {
    expect(codes({ provider: "local", path: "D:\\a\u0007b" })).toContain("path_control_chars");
    expect(codes({ provider: "local", path: `D:\\${"a".repeat(300)}` })).toContain("path_too_long");
    expect(codes({ provider: "local", path: "  " }, false)).toEqual([]);
    expect(codes({ provider: "local", path: "  " }, true)).toEqual(["path_required"]);
  });

  it("整份设置: 指定位置的路径错误按字段报告", () => {
    const issues = validateStorageSettings(
      input({
        routes: {
          memory: { mode: "location", location: { provider: "local", path: "rel" } },
          documents: { mode: "inherit" },
          temp: { mode: "inherit" },
        },
      }),
    );
    expect(issues).toEqual([{ code: "path_not_absolute", field: "routes.memory" }]);
  });

  it("归一化去除路径首尾空白", () => {
    const normalized = normalizeStorageInput(input({ worktreeRoot: { provider: "local", path: "  D:\\w  " } }));
    expect(normalized.worktreeRoot.path).toBe("D:\\w");
  });
});

describe("解析保存位置", () => {
  it("未指定的类别跟随工作树根, 指定位置优先; 空路径为未设置", () => {
    const settings = {
      worktreeRoot: { provider: "local" as const, path: "D:\\w" },
      routes: {
        memory: { mode: "inherit" as const },
        documents: { mode: "location" as const, location: { provider: "nas" as const, path: "/mnt/docs" } },
        temp: { mode: "inherit" as const },
      },
    };
    expect(resolveStorageRoute(settings, "memory")).toMatchObject({
      path: "D:\\w",
      source: "inherit",
      connection: "saved_only",
    });
    expect(resolveStorageRoute(settings, "documents")).toMatchObject({
      provider: "nas",
      source: "location",
      connection: "saved_only",
    });
    const unset = { ...settings, worktreeRoot: { provider: "local" as const, path: "" } };
    expect(resolveStorageRoute(unset, "temp").connection).toBe("unset");
  });

  it("云盘保存的位置标为未接入, 不标为可用", () => {
    const settings = {
      worktreeRoot: { provider: "google_drive" as const, path: "/Star" },
      routes: {
        memory: { mode: "inherit" as const },
        documents: { mode: "inherit" as const },
        temp: { mode: "inherit" as const },
      },
    };
    expect(resolveStorageRoute(settings, "memory").connection).toBe("not_connected");
  });
});

describe("存储位置存储", () => {
  beforeEach(() => {
    localStorage.clear();
    useStorageStore.setState({ settings: { revision: 0, ...defaultStorageInput(), updatedAt: "" }, persistenceError: null });
  });

  it("首次保存版本为 1; 过期版本返回 revision_conflict 且状态不变", () => {
    const store = useStorageStore.getState();
    const first = store.saveSettings(0, input({ worktreeRoot: { provider: "local", path: "D:\\w" } }));
    expect(first.ok).toBe(true);
    expect(useStorageStore.getState().settings.revision).toBe(1);
    expect(store.saveSettings(0, input())).toEqual({
      ok: false,
      error: { code: "revision_conflict", currentRevision: 1 },
    });
    expect(useStorageStore.getState().settings.worktreeRoot.path).toBe("D:\\w");
  });

  it("校验失败时不保存, 状态保持不变", () => {
    const result = useStorageStore.getState().saveSettings(0, input({ worktreeRoot: { provider: "local", path: "relative" } }));
    expect(result).toEqual({
      ok: false,
      error: { code: "validation", issues: [{ code: "path_not_absolute", field: "worktreeRoot" }] },
    });
    expect(useStorageStore.getState().settings.revision).toBe(0);
  });
});
