import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  EdgeStateStore,
  _resetEdgeStateMemoryStoreForTests,
  detectEdgeStoreMode,
  loadCollection,
  saveCollection,
} from "../edgeStateStore";

interface TestRecord {
  id: string;
  label: string;
  count: number;
}

const ENV_KEYS = [
  "KV_REST_API_URL",
  "KV_REST_API_TOKEN",
  "STAR_EDGE_STATE_DIR",
] as const;

let savedEnv: Record<string, string | undefined> = {};
const tempDirs: string[] = [];

beforeEach(() => {
  savedEnv = {};
  for (const key of ENV_KEYS) {
    savedEnv[key] = process.env[key];
    delete process.env[key];
  }
  _resetEdgeStateMemoryStoreForTests();
});

afterEach(async () => {
  vi.restoreAllMocks();
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = savedEnv[key];
    }
  }
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await fs.rm(dir, { recursive: true, force: true });
    }
  }
});

describe("EdgeStateStore", () => {
  it("supports memory mode roundtrip when no KV or dir env vars are configured", async () => {
    expect(detectEdgeStoreMode()).toBe("memory");

    const sample: TestRecord[] = [
      { id: "rec-1", label: "alpha", count: 1 },
      { id: "rec-2", label: "beta", count: 2 },
    ];

    await saveCollection("test-memory-ns", sample);
    const loaded = await loadCollection<TestRecord>("test-memory-ns");
    expect(loaded).toEqual(sample);

    // Mutating returned array does not corrupt stored snapshot
    loaded.push({ id: "rec-3", label: "gamma", count: 3 });
    const reloaded = await loadCollection<TestRecord>("test-memory-ns");
    expect(reloaded).toHaveLength(2);
  });

  it("persists across store reloads in local_file mode using STAR_EDGE_STATE_DIR", async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "star-edge-state-"));
    tempDirs.push(tempDir);
    process.env.STAR_EDGE_STATE_DIR = tempDir;

    expect(detectEdgeStoreMode()).toBe("local_file");

    const sample: TestRecord[] = [
      { id: "local-1", label: "persisted", count: 42 },
    ];

    const writer = new EdgeStateStore<TestRecord>("approvals-test");
    await writer.save(sample);

    // Clear in-memory fallback to prove reload actually reads from disk
    _resetEdgeStateMemoryStoreForTests();

    const reader = new EdgeStateStore<TestRecord>("approvals-test");
    const loaded = await reader.load();
    expect(loaded).toEqual(sample);

    const fileContents = await fs.readFile(
      path.join(tempDir, "approvals-test.json"),
      "utf8",
    );
    expect(JSON.parse(fileContents)).toEqual(sample);
  });

  it("performs /get/ and /set/ roundtrip in kv_rest mode via fetch", async () => {
    process.env.KV_REST_API_URL = "https://kv.example.test";
    process.env.KV_REST_API_TOKEN = "secret-kv-token";

    expect(detectEdgeStoreMode()).toBe("kv_rest");

    const kvBacking = new Map<string, string>();
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const authHeader =
        init?.headers && !Array.isArray(init.headers)
          ? (init.headers as Record<string, string>).Authorization
          : undefined;
      expect(authHeader).toBe("Bearer secret-kv-token");

      if (url.includes("/set/")) {
        const key = decodeURIComponent(url.split("/set/")[1]);
        kvBacking.set(key, String(init?.body ?? "[]"));
        return new Response(JSON.stringify({ result: "OK" }), { status: 200 });
      }

      if (url.includes("/get/")) {
        const key = decodeURIComponent(url.split("/get/")[1]);
        const value = kvBacking.get(key) ?? null;
        return new Response(JSON.stringify({ result: value }), { status: 200 });
      }

      return new Response("Not Found", { status: 404 });
    });

    vi.stubGlobal("fetch", fetchMock);

    const sample: TestRecord[] = [{ id: "kv-1", label: "remote", count: 99 }];
    await saveCollection("memory-kv", sample);

    // Clear in-memory fallback to prove load() reads from mocked KV REST
    _resetEdgeStateMemoryStoreForTests();

    const loaded = await loadCollection<TestRecord>("memory-kv");
    expect(loaded).toEqual(sample);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[0][0])).toContain("https://kv.example.test/set/");
    expect(String(fetchMock.mock.calls[1][0])).toContain("https://kv.example.test/get/");
  });

  it("falls back gracefully to memory when fs throws EROFS", async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "star-edge-erofs-"));
    tempDirs.push(tempDir);
    process.env.STAR_EDGE_STATE_DIR = tempDir;

    expect(detectEdgeStoreMode()).toBe("local_file");

    const erofsError = Object.assign(new Error("EROFS: read-only file system"), {
      code: "EROFS",
    });
    vi.spyOn(fs, "mkdir").mockRejectedValue(erofsError);
    vi.spyOn(fs, "writeFile").mockRejectedValue(erofsError);
    vi.spyOn(fs, "readFile").mockRejectedValue(erofsError);

    const sample: TestRecord[] = [{ id: "ro-1", label: "fallback", count: 7 }];

    await expect(saveCollection("erofs-ns", sample)).resolves.toBeUndefined();
    const loaded = await loadCollection<TestRecord>("erofs-ns");
    expect(loaded).toEqual(sample);
  });
});
