// SPDX-License-Identifier: MIT OR Apache-2.0
import { beforeEach, describe, expect, it, vi } from "vitest";
import { setBackendTarget } from "@/lib/backendTarget";
import * as authMod from "@/lib/auth";
import {
  fetchUserProfileSettings,
  saveUserProfileSettings,
} from "../userProfileSettingsClient";

describe("userProfileSettingsClient", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it("returns null without sending request when unauthenticated", async () => {
    vi.spyOn(authMod, "getSession").mockReturnValue(null);
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    expect(await fetchUserProfileSettings()).toBeNull();
    expect(await saveUserProfileSettings({ theme: "dark" })).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("uses cloud /api/user/settings in cloud mode and initializes cleanly", async () => {
    setBackendTarget({ mode: "cloud", localOrigin: "http://127.0.0.1:8081" });
    vi.spyOn(authMod, "getSession").mockReturnValue({
      token: "tok-123",
      payload: { sub: "user-1", exp: Math.floor(Date.now() / 1000) + 3600 },
    } as ReturnType<typeof authMod.getSession>);

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          userId: "user-1",
          schemaVersion: 1,
          revision: 0,
          settings: {},
          updatedAt: null,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const res = await fetchUserProfileSettings();
    expect(res?.settings).toEqual({});
    expect(fetchSpy).toHaveBeenCalledWith(
      "/api/user/settings",
      expect.objectContaining({
        method: "GET",
        headers: expect.objectContaining({ Authorization: "Bearer tok-123" }),
      }),
    );
  });

  it("routes to local backend /api/v1/user/settings in local mode", async () => {
    setBackendTarget({ mode: "local", localOrigin: "http://127.0.0.1:8081" });
    vi.spyOn(authMod, "getSession").mockReturnValue({
      token: "tok-local",
      payload: { sub: "user-2", exp: Math.floor(Date.now() / 1000) + 3600 },
    } as ReturnType<typeof authMod.getSession>);

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          userId: "user-2",
          schemaVersion: 1,
          revision: 1,
          settings: { locale: "zh-CN" },
          updatedAt: "2026-12-25T10:00:00.000Z",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const saved = await saveUserProfileSettings({ locale: "zh-CN" });
    expect(saved?.revision).toBe(1);
    expect(fetchSpy).toHaveBeenCalledWith(
      "http://127.0.0.1:8081/api/v1/user/settings",
      expect.objectContaining({ method: "PUT" }),
    );
  });
});
