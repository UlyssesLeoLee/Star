// SPDX-License-Identifier: MIT OR Apache-2.0
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createGithubBranchViaBridge,
  createGithubRepoViaBridge,
  fetchLocalGitDiff,
  fetchLocalGitStatus,
  isValidGithubBranchName,
  isValidGithubRepoName,
} from "./githubBridge";

describe("githubBridge", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("validates repo and branch names safely", () => {
    expect(isValidGithubRepoName("a2a-office")).toBe(true);
    expect(isValidGithubRepoName("a2a/evil")).toBe(false);
    expect(isValidGithubRepoName("../escape")).toBe(false);

    expect(isValidGithubBranchName("feat/a2a-docs")).toBe(true);
    expect(isValidGithubBranchName("../main")).toBe(false);
    expect(isValidGithubBranchName("-flag")).toBe(false);
    expect(isValidGithubBranchName("feat//bad")).toBe(false);
  });

  it("calls POST /api/v1/runtime/github/repos and maps response", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          ok: true,
          owner: "UlyssesLeoLee",
          name: "a2a-office",
          full_name: "UlyssesLeoLee/a2a-office",
          html_url: "https://github.com/UlyssesLeoLee/a2a-office",
          default_branch: "main",
          created_branch: "feat/a2a-docs",
          already_existed: false,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const res = await createGithubRepoViaBridge({
      endpointUrl: "http://127.0.0.1:8081",
      name: "a2a-office",
      visibility: "private",
      branch: "feat/a2a-docs",
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(res.ok).toBe(true);
    expect(res.fullName).toBe("UlyssesLeoLee/a2a-office");
    expect(res.createdBranch).toBe("feat/a2a-docs");
  });

  it("calls POST /api/v1/runtime/github/branches with validated owner/repo", async () => {
    const invalid = await createGithubBranchViaBridge({
      repo: "bad-format",
      branch: "feat/docs",
    });
    expect(invalid.ok).toBe(false);

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          ok: true,
          repo: "UlyssesLeoLee/a2a-office",
          branch: "feat/a2a-docs",
          base_branch: "main",
          sha: "abc123",
          already_existed: false,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    const res = await createGithubBranchViaBridge({
      repo: "UlyssesLeoLee/a2a-office",
      branch: "feat/a2a-docs",
    });
    expect(res.ok).toBe(true);
    expect(res.sha).toBe("abc123");
  });

  it("fetches local git status and diff from local runtime", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            cwd: "d:\\Star",
            branch: "dev...origin/dev",
            clean: false,
            entries: [{ status: " M", path: "README.md" }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            cwd: "d:\\Star",
            diff_stat: " README.md | 2 +-",
            diff_preview: "+new line",
            truncated: false,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );

    const status = await fetchLocalGitStatus({ endpointUrl: "http://127.0.0.1:8081" });
    expect(status.ok).toBe(true);
    expect(status.branch).toBe("dev...origin/dev");
    expect(status.entries).toHaveLength(1);

    const diff = await fetchLocalGitDiff({ endpointUrl: "http://127.0.0.1:8081" });
    expect(diff.ok).toBe(true);
    expect(diff.diffStat).toContain("README.md");
    expect(diff.diffPreview).toContain("+new line");
  });
});
