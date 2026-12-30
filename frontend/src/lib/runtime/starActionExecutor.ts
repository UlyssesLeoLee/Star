// SPDX-License-Identifier: MIT OR Apache-2.0
"use client";

import { useStore } from "@/lib/store";
import { useOfficeStore } from "@/lib/office/officeEngine";
import { useGitModuleStore } from "@/lib/runtime/gitModuleStore";
import {
  createGithubRepoDirectWithPat,
  createGithubRepoViaBridge,
  getSavedGithubPat,
} from "@/lib/runtime/githubBridge";
import { bindWorkItemToBranch } from "@/lib/agent/versionProjectBridge";
import { triggerAgentOnStageMove } from "@/lib/agent/stageTriggerEngine";
import { syncProjectToCanvas } from "@/lib/canvas/syncProjectCanvas";
import { useDeliveryStore } from "@/lib/delivery/deliveryStore";
import { useNavStore } from "@/lib/nav/navStore";
import { parseStarActions } from "@/lib/runtime/localRuntimeAgentChat";
import type { PendingGithubRepoSpec } from "@/components/git/GithubBindModal";

export async function executeStarChatActions(params: {
  replyText: string;
  onRequestGithubBind: (pending: PendingGithubRepoSpec) => void;
}): Promise<string[]> {
  const actions = parseStarActions(params.replyText);
  if (actions.length === 0) return [];

  const actionNotes: string[] = [];
  let lastProjectId: string | undefined;
  let lastTenantId: string | undefined;

  for (const action of actions) {
    if (action.type === "create_project") {
      const existing = useStore
        .getState()
        .projects.find((p) => p.name.trim().toLowerCase() === action.name.toLowerCase());
      if (existing) {
        lastProjectId = existing.id;
        lastTenantId = existing.tenant_id;
        actionNotes.push(`ℹ️ 项目「${existing.name}」已存在（Key: ${existing.key}）。`);
      } else {
        const created = useStore.getState().addProject({
          name: action.name,
          key: action.key,
          visibility: action.visibility,
        });
        lastProjectId = created.id;
        lastTenantId = created.tenant_id;
        actionNotes.push(`✅ 已创建项目：**${created.name}**（Key: ${created.key}）。`);
      }
    } else if (action.type === "create_task") {
      const storeState = useStore.getState();
      const targetProject =
        (action.projectName
          ? storeState.projects.find(
              (p) => p.name.trim().toLowerCase() === action.projectName!.toLowerCase(),
            )
          : undefined) ??
        (action.projectKey
          ? storeState.projects.find((p) => p.key.toUpperCase() === action.projectKey)
          : undefined) ??
        (lastProjectId
          ? storeState.projects.find((p) => p.id === lastProjectId)
          : undefined) ??
        storeState.projects[0];
      if (!targetProject) {
        actionNotes.push(`⚠️ 未找到目标项目，无法创建任务「${action.title}」。`);
        continue;
      }
      const duplicate = storeState.workItems.find(
        (w) =>
          w.project_id === targetProject.id &&
          w.title.trim().toLowerCase() === action.title.toLowerCase(),
      );
      if (duplicate) {
        actionNotes.push(`ℹ️ 任务「${duplicate.title}」已存在（${duplicate.key}）。`);
        continue;
      }
      const createdTaskId = storeState.addWorkItem({
        tenant_id: lastTenantId ?? targetProject.tenant_id,
        project_id: targetProject.id,
        title: action.title,
        description: action.description ?? "",
        kind: action.kind ?? "task",
        status: "todo",
        priority: "p2",
        reporter_id: storeState.identities[0]?.id ?? "usr-001",
        labels: action.labels ?? ["ipa", "doc"],
        ipa_skill_ids: action.ipaSkillIds,
        localOnly: true,
      });
      const createdTask = useStore
        .getState()
        .workItems.find((w) => w.id === createdTaskId);
      actionNotes.push(
        `✅ 已创建任务卡：**${createdTask?.title ?? action.title}**（${createdTask?.key ?? createdTaskId} · ${targetProject.name}）。`,
      );
    } else if (action.type === "bind_branch") {
      const storeState = useStore.getState();
      const target = storeState.workItems.find(
        (w) =>
          (action.taskKey && w.key.toLowerCase() === action.taskKey.toLowerCase()) ||
          (action.taskTitle && w.title.toLowerCase() === action.taskTitle.toLowerCase()),
      );
      if (target) {
        const resBind = bindWorkItemToBranch({
          workItemId: target.id,
          branchName: action.branchName,
        });
        lastProjectId = target.project_id;
        actionNotes.push(`🌿 已为「${target.key}」绑定分支：\`${resBind.branchName}\``);
      }
    } else if (action.type === "move_task") {
      const storeState = useStore.getState();
      const target = storeState.workItems.find(
        (w) =>
          (action.taskKey && w.key.toLowerCase() === action.taskKey.toLowerCase()) ||
          (action.taskTitle && w.title.toLowerCase() === action.taskTitle.toLowerCase()),
      );
      if (target) {
        const prevStatus = target.status;
        if (prevStatus !== action.toStatus) {
          storeState.transitionWorkItem(target.id, action.toStatus);
          lastProjectId = target.project_id;
          if (action.toStatus === "done" || action.toStatus === "review") {
            useDeliveryStore.getState().recordDeliveryFromWorkItem(
              { ...target, status: action.toStatus },
              { branch: target.branch_name ?? undefined },
            );
          }
          void triggerAgentOnStageMove({
            workItem: { ...target, status: action.toStatus },
            fromStatus: prevStatus,
            toStatus: action.toStatus,
            worktreeId: target.worktree_id,
            branchName: target.branch_name ?? undefined,
          });
          actionNotes.push(`🚀 已将「${target.key}」流转至 \`${action.toStatus}\` 并触发自动化编排`);
        }
      }
    } else if (action.type === "create_office_doc") {
      const targetProjId =
        lastProjectId ||
        useNavStore.getState().selectedProjectId ||
        useStore.getState().projects[0]?.id;
      const createdDoc = useOfficeStore
        .getState()
        .createDocument(action.kind, action.title, targetProjId);
      if (action.content && action.kind === "writer") {
        useOfficeStore.getState().updateDocument(createdDoc.id, { content: action.content });
      }
      actionNotes.push(`📄 已生成 Office ${action.kind.toUpperCase()} 文档：**${createdDoc.title}**（可在 /office 打开）`);
    } else if (action.type === "create_github_repo") {
      const storeState = useStore.getState();
      const targetProj =
        (action.projectName
          ? storeState.projects.find(
              (p) => p.name.toLowerCase() === action.projectName!.toLowerCase(),
            )
          : undefined) ??
        (lastProjectId
          ? storeState.projects.find((p) => p.id === lastProjectId)
          : undefined) ??
        storeState.projects[0];
      const gitState = useGitModuleStore.getState();
      const savedPat = getSavedGithubPat();
      const pending: PendingGithubRepoSpec = {
        name: action.name,
        description: action.description,
        visibility: action.visibility ?? "private",
        projectId: targetProj?.id,
        projectName: targetProj?.name,
      };
      if (!gitState.githubAccount.connected && !savedPat) {
        params.onRequestGithubBind(pending);
        actionNotes.push(
          `🔗 Agent 请求创建 GitHub 仓库 \`${action.name}\`，检测到尚未绑定 GitHub，已弹出绑定引导窗口。`,
        );
      } else {
        const createdRepo = savedPat
          ? await createGithubRepoDirectWithPat({
              token: savedPat,
              name: action.name,
              description: action.description,
              visibility: action.visibility ?? "private",
            })
          : await createGithubRepoViaBridge({
              name: action.name,
              description: action.description,
              visibility: action.visibility ?? "private",
            });
        if (createdRepo.ok && createdRepo.fullName) {
          gitState.upsertRepo({
            fullName: createdRepo.fullName,
            htmlUrl: createdRepo.htmlUrl ?? `https://github.com/${createdRepo.fullName}`,
            visibility: action.visibility ?? "private",
            defaultBranch: createdRepo.defaultBranch ?? "main",
            branches: [createdRepo.defaultBranch ?? "main"],
            projectId: targetProj?.id,
            projectName: targetProj?.name,
          });
          if (targetProj) lastProjectId = targetProj.id;
          actionNotes.push(`🐙 Agent 已自主创建 GitHub 仓库：**${createdRepo.fullName}**`);
        } else if (!savedPat) {
          params.onRequestGithubBind(pending);
          actionNotes.push(`🔗 本地 gh 桥接未就绪，已弹出 GitHub 绑定引导窗口。`);
        } else {
          actionNotes.push(`⚠️ GitHub 建库失败：${createdRepo.error ?? "未知错误"}`);
        }
      }
    }
  }

  if (lastProjectId) {
    syncProjectToCanvas(lastProjectId);
  }
  return actionNotes;
}
