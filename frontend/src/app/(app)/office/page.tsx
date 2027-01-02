"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Bot,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  FileText,
  FolderPlus,
  Monitor,
  Play,
  Plus,
  Presentation,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
} from "lucide-react";
import { clsx } from "clsx";
import toast from "react-hot-toast";
import { PageHeader } from "@/components/PageHeader";
import { getSession } from "@/lib/auth";
import { useStore } from "@/lib/store";
import { useNavStore } from "@/lib/nav/navStore";
import { bindWorkItemToBranch } from "@/lib/agent/versionProjectBridge";
import { starEventBus } from "@/lib/events/starEventBus";
import { ensureStarDomainSubscribers } from "@/lib/events/registerDefaultSubscribers";
import { useDeliveryStore } from "@/lib/delivery/deliveryStore";
import {
  CALC_COLS,
  CALC_ROWS,
  evaluateSheetCell,
  exportSheetToCsv,
  renderWriterMarkdownHtml,
  useOfficeStore,
  type OfficeDocKind,
  type OfficeSlide,
} from "@/lib/office/officeEngine";
import {
  dispatchDesktopA2aTask,
  probeDesktopOffice,
  pullDocumentsFromDesktop,
  pushDocumentToDesktop,
  syncThemeToDesktop,
  type DeckTemplateStyle,
  type DesktopOfficeHealth,
  type OfficeThemeId,
} from "@/lib/office/desktopOfficeBridge";
import {
  executeLocalA2aOfficeSkill,
  type A2aTaskRecord,
} from "@/lib/a2a/a2aProtocol";

const OFFICE_THEME_STYLES: Record<
  OfficeThemeId,
  {
    label: string;
    shell: string;
    card: string;
    soft: string;
    text: string;
    mute: string;
    border: string;
  }
> = {
  cyber: {
    label: "深空赛博",
    shell: "bg-transparent",
    card: "bg-bg-card border-line text-ink",
    soft: "bg-bg-soft/50 border-line text-ink",
    text: "text-ink",
    mute: "text-ink-mute",
    border: "border-line",
  },
  light: {
    label: "极简浅昼",
    shell: "bg-[#f4f7fb] rounded-2xl text-[#0f172a]",
    card: "bg-white border-[#d6e0ec] text-[#0f172a] shadow-sm",
    soft: "bg-[#f8fafc] border-[#d6e0ec] text-[#0f172a]",
    text: "text-[#0f172a]",
    mute: "text-[#52647c]",
    border: "border-[#d6e0ec]",
  },
  paper: {
    label: "护眼柔纸",
    shell: "bg-[#f7f1e3] rounded-2xl text-[#2c2418]",
    card: "bg-[#fffdf7] border-[#dfd3bc] text-[#2c2418] shadow-sm",
    soft: "bg-[#f9f3e6] border-[#dfd3bc] text-[#2c2418]",
    text: "text-[#2c2418]",
    mute: "text-[#766750]",
    border: "border-[#dfd3bc]",
  },
  contrast: {
    label: "高对比",
    shell: "bg-black rounded-2xl text-white",
    card: "bg-[#0a0a0a] border-[#facc15] text-white",
    soft: "bg-black border-[#facc15] text-white",
    text: "text-white",
    mute: "text-[#fde047]",
    border: "border-[#facc15]",
  },
};

const A2A_QUICK_SCENARIOS = [
  { label: "需求规格", skillId: "office_writer" as const, prompt: "编写 A2A 办公软件 UI/UX 与多主题优化验收规格书" },
  { label: "研发预算", skillId: "office_calc" as const, prompt: "核算 A2A Office v1.2.0 主题与交互升级工时与预算" },
  { label: "汇报 PPT", skillId: "office_deck" as const, prompt: "汇报 STAR 平台与 A2A Office 双向数据互通成果" },
];

export default function OfficePage() {
  const documents = useOfficeStore((s) => s.documents);
  const activeDocId = useOfficeStore((s) => s.activeDocId);
  const createDocument = useOfficeStore((s) => s.createDocument);
  const setActiveDocId = useOfficeStore((s) => s.setActiveDocId);
  const updateDocument = useOfficeStore((s) => s.updateDocument);
  const setSheetCell = useOfficeStore((s) => s.setSheetCell);
  const deleteDocument = useOfficeStore((s) => s.deleteDocument);

  const projects = useStore((s) => s.projects);
  const selectedProjectId = useNavStore((s) => s.selectedProjectId);
  const activeProjectId = selectedProjectId || projects[0]?.id || "";

  const activeDoc = useMemo(
    () => documents.find((d) => d.id === activeDocId) ?? documents[0] ?? null,
    [documents, activeDocId],
  );

  const [selectedCell, setSelectedCell] = useState<string>("B5");
  const [writerMode, setWriterMode] = useState<"split" | "edit" | "preview">("split");
  const [activeSlideIdx, setActiveSlideIdx] = useState(0);
  const [presenting, setPresenting] = useState(false);
  const [officeTheme, setOfficeTheme] = useState<OfficeThemeId>(() => {
    if (typeof window === "undefined") return "cyber";
    const saved = window.localStorage.getItem("star.office.theme");
    return saved === "light" || saved === "paper" || saved === "contrast" ? saved : "cyber";
  });
  const [deckStyle, setDeckStyle] = useState<DeckTemplateStyle>("midnight");
  const themeCfg = OFFICE_THEME_STYLES[officeTheme];

  const handleSelectTheme = (nextTheme: OfficeThemeId) => {
    setOfficeTheme(nextTheme);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem("star.office.theme", nextTheme);
      } catch {
        // ignore
      }
    }
    void syncThemeToDesktop({ theme: nextTheme, deckStyle });
    toast.success(`已切换 A2A Office 主题：${OFFICE_THEME_STYLES[nextTheme].label}`);
  };

  const writerOutline = useMemo(() => {
    if (!activeDoc || activeDoc.kind !== "writer") return [];
    const lines = activeDoc.content.split(/\r?\n/);
    const out: Array<{ level: number; text: string; line: number }> = [];
    lines.forEach((raw, idx) => {
      const m = /^(#{1,3})\s+(.+)$/.exec(raw.trim());
      if (m) out.push({ level: m[1].length, text: m[2].trim(), line: idx + 1 });
    });
    return out;
  }, [activeDoc]);

  const writerStats = useMemo(() => {
    const txt = activeDoc?.content ?? "";
    const cjk = (txt.match(/[\u4e00-\u9fff]/g) ?? []).length;
    const latin = (txt.replace(/[\u4e00-\u9fff]/g, " ").match(/[A-Za-z0-9_'-]+/g) ?? []).length;
    const words = cjk + latin;
    return {
      chars: txt.length,
      words,
      lines: txt ? txt.split("\n").length : 0,
      readMin: Math.max(1, Math.ceil(words / 300)),
    };
  }, [activeDoc?.content]);

  useEffect(() => {
    if (!activeDoc) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        toast.success(`已保存「${activeDoc.title}」(Ctrl+S)`);
        return;
      }
      if (activeDoc.kind === "deck" && e.key === "F5") {
        e.preventDefault();
        setPresenting((v) => !v);
        return;
      }
      if (presenting && activeDoc.kind === "deck") {
        if (e.key === "ArrowRight" || e.key === " ") {
          setActiveSlideIdx((i) => Math.min(activeDoc.slides.length - 1, i + 1));
        } else if (e.key === "ArrowLeft") {
          setActiveSlideIdx((i) => Math.max(0, i - 1));
        } else if (e.key === "Escape") {
          setPresenting(false);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [presenting, activeDoc]);

  // A2A Collaboration State
  const [a2aFrom, setA2aFrom] = useState("planner-agent");
  const [a2aTo, setA2aTo] = useState("writer-agent");
  const [a2aSkill, setA2aSkill] = useState<"office_writer" | "office_calc" | "office_deck">("office_writer");
  const [a2aPeerUrl, setA2aPeerUrl] = useState("");
  const [a2aPrompt, setA2aPrompt] = useState("");
  const [a2aSending, setA2aSending] = useState(false);
  const [a2aTasks, setA2aTasks] = useState<A2aTaskRecord[]>([]);
  const [desktopHealth, setDesktopHealth] = useState<DesktopOfficeHealth | null>(null);
  const [syncingDesktop, setSyncingDesktop] = useState(false);

  const refreshDesktopBridge = async () => {
    const h = await probeDesktopOffice();
    setDesktopHealth(h);
  };

  useEffect(() => {
    void refreshDesktopBridge();
  }, []);

  const handlePushToDesktop = async () => {
    if (!activeDoc || syncingDesktop) return;
    setSyncingDesktop(true);
    try {
      const res = await pushDocumentToDesktop(activeDoc);
      await refreshDesktopBridge();
      if (res.ok) {
        toast.success(`已将「${activeDoc.title}」同步推送至 A2A Office Desktop (v${res.version})`);
      } else {
        toast.error(`推送桌面端失败：${res.error}`);
      }
    } finally {
      setSyncingDesktop(false);
    }
  };

  const handlePullFromDesktop = async () => {
    if (syncingDesktop) return;
    setSyncingDesktop(true);
    try {
      const res = await pullDocumentsFromDesktop({ projectId: activeProjectId || undefined });
      await refreshDesktopBridge();
      if (res.ok) {
        toast.success(`已从桌面端拉取：新增 ${res.importedCount} 份、更新 ${res.updatedCount} 份`);
      } else {
        toast.error(`拉取桌面端失败：${res.error}`);
      }
    } finally {
      setSyncingDesktop(false);
    }
  };

  const handleDispatchToDesktopAgent = async () => {
    const prompt = a2aPrompt.trim() || `桌面端协同：${activeDoc?.title ?? "A2A 办公文档"}`;
    if (a2aSending) return;
    setA2aSending(true);
    try {
      const res = await dispatchDesktopA2aTask({
        skillId: a2aSkill,
        prompt,
        fromAgentId: a2aFrom,
        toAgentId: "a2a-office-desktop",
        projectId: activeProjectId || undefined,
      });
      await refreshDesktopBridge();
      if (res.ok) {
        setA2aPrompt("");
        toast.success(`本地桌面端 Agent 已执行并双向同步产物${res.doc ? `「${res.doc.title}」` : ""}`);
      } else {
        toast.error(`桌面端 Agent 调用失败：${res.error}`);
      }
    } finally {
      setA2aSending(false);
    }
  };

  useEffect(() => {
    setActiveSlideIdx(0);
    setPresenting(false);
  }, [activeDoc?.id]);

  const handleDownload = (filename: string, content: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSyncToStarTask = () => {
    if (!activeDoc) return;
    const store = useStore.getState();
    const targetProject =
      store.projects.find((p) => p.id === activeProjectId) ?? store.projects[0];
    if (!targetProject) {
      toast.error("请先在项目页创建一个 STAR 项目");
      return;
    }
    const wiId = store.addWorkItem({
      tenant_id: targetProject.tenant_id,
      project_id: targetProject.id,
      title: `[Office · ${activeDoc.kind.toUpperCase()}] ${activeDoc.title}`,
      description:
        activeDoc.kind === "writer"
          ? activeDoc.content.slice(0, 600)
          : activeDoc.kind === "calc"
            ? exportSheetToCsv(activeDoc.cells).slice(0, 600)
            : activeDoc.slides.map((s) => `${s.title}: ${s.bullets.join("; ")}`).join("\n"),
      kind: "task",
      status: "todo",
      priority: "p2",
      reporter_id: store.identities[0]?.id ?? "usr-001",
      labels: ["office", "a2a", activeDoc.kind],
      localOnly: true,
    });
    updateDocument(activeDoc.id, { linkedWorkItemId: wiId, projectId: targetProject.id });
    bindWorkItemToBranch({ workItemId: wiId });
    const createdItem = useStore.getState().workItems.find((w) => w.id === wiId);
    const dlv = useDeliveryStore.getState().recordDelivery({
      projectId: targetProject.id,
      workItemId: wiId,
      workItemKey: createdItem?.key ?? wiId,
      title: activeDoc.title,
      compileStatus: "pending",
      deployStatus: "not_deployed",
      deployEnvironment: "preview",
      officeOutputSummary: `Office ${activeDoc.kind.toUpperCase()} 产物已生成并同步`,
    });
    ensureStarDomainSubscribers();
    if (createdItem) {
      starEventBus.emit("workItem.created", {
        workItem: createdItem,
        projectId: targetProject.id,
      });
    }
    starEventBus.emit("officeDoc.updated", {
      docId: activeDoc.id,
      title: activeDoc.title,
      projectId: targetProject.id,
      version: (activeDoc.version ?? 1) + 1,
    });
    starEventBus.emit("delivery.recorded", {
      deliveryId: dlv.id,
      projectId: targetProject.id,
      workItemKey: dlv.workItemKey,
    });
    toast.success(`已同步为任务卡并绑定分支、通过事件总线联动无限画布与交付中心`);
  };

  const dispatchA2aSkill = async (params: {
    fromAgentId: string;
    toAgentId: string;
    skillId: string;
    prompt: string;
    peerUrl?: string;
  }): Promise<{ ok: boolean; task?: A2aTaskRecord; error?: string }> => {
    const session = getSession();
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (session?.token) headers.Authorization = `Bearer ${session.token}`;
    let res: Response;
    try {
      res = await fetch("/api/a2a/tasks", {
        method: "POST",
        credentials: "include",
        headers,
        body: JSON.stringify({
          method: "tasks/send",
          params,
        }),
      });
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "A2A 网络请求失败",
      };
    }
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      task?: A2aTaskRecord;
      error?: string;
      message?: string;
    } | null;
    if (res.ok && data?.task) {
      return { ok: true, task: data.task };
    }
    if (res.status === 401 && session) {
      const now = new Date().toISOString();
      const artifacts = executeLocalA2aOfficeSkill({
        fromAgentId: params.fromAgentId,
        toAgentId: params.toAgentId,
        skillId: params.skillId,
        prompt: params.prompt,
      });
      return {
        ok: true,
        task: {
          id: `a2a-local-${Date.now().toString(36)}`,
          tenantId: "local",
          actorId: "authenticated-user",
          fromAgentId: params.fromAgentId,
          toAgentId: params.toAgentId,
          skillId: params.skillId,
          prompt: params.prompt,
          status: "completed",
          artifacts,
          history: [
            {
              at: now,
              status: "completed",
              note: "Executed locally in authenticated STAR session",
            },
          ],
          createdAt: now,
          updatedAt: now,
        },
      };
    }
    return {
      ok: false,
      error: data?.message ?? data?.error ?? `A2A 调用失败 (${res.status})`,
    };
  };

  const handleRunA2a = async () => {
    const prompt = a2aPrompt.trim();
    if (!prompt || a2aSending) return;
    setA2aSending(true);
    try {
      const result = await dispatchA2aSkill({
        fromAgentId: a2aFrom,
        toAgentId: a2aTo,
        skillId: a2aSkill,
        prompt,
        ...(a2aPeerUrl.trim() ? { peerUrl: a2aPeerUrl.trim() } : {}),
      });
      if (!result.ok || !result.task) {
        toast.error(result.error ?? "A2A 调用失败");
        return;
      }
      const task = result.task;
      setA2aTasks((prev) => [task, ...prev]);
      setA2aPrompt("");

      const firstPart = task.artifacts[0]?.parts[0]?.data as
        | {
            kind?: OfficeDocKind;
            title?: string;
            content?: string;
            cells?: Record<string, string>;
            slides?: OfficeSlide[];
          }
        | undefined;
      if (firstPart?.kind) {
        const created = createDocument(firstPart.kind, firstPart.title, activeProjectId);
        updateDocument(created.id, {
          ...(firstPart.content !== undefined ? { content: firstPart.content } : {}),
          ...(firstPart.cells ? { cells: firstPart.cells } : {}),
          ...(firstPart.slides ? { slides: firstPart.slides } : {}),
        });
      }
      toast.success(`A2A 协同完成 (${task.fromAgentId} → ${task.toAgentId})`);
    } finally {
      setA2aSending(false);
    }
  };

  const handleRunFullA2aSuite = async () => {
    const prompt = a2aPrompt.trim() || "STAR A2A 智能办公软件套件";
    if (a2aSending) return;
    setA2aSending(true);
    try {
      const skills: Array<{ skillId: "office_writer" | "office_calc" | "office_deck"; to: string }> = [
        { skillId: "office_writer", to: "writer-agent" },
        { skillId: "office_calc", to: "calc-agent" },
        { skillId: "office_deck", to: "deck-agent" },
      ];
      for (const s of skills) {
        const result = await dispatchA2aSkill({
          fromAgentId: a2aFrom,
          toAgentId: s.to,
          skillId: s.skillId,
          prompt,
        });
        if (result.ok && result.task) {
          setA2aTasks((prev) => [result.task!, ...prev]);
          const part = result.task.artifacts[0]?.parts[0]?.data as
            | {
                kind?: OfficeDocKind;
                title?: string;
                content?: string;
                cells?: Record<string, string>;
                slides?: OfficeSlide[];
              }
            | undefined;
          if (part?.kind) {
            const doc = createDocument(part.kind, part.title, activeProjectId);
            updateDocument(doc.id, {
              ...(part.content !== undefined ? { content: part.content } : {}),
              ...(part.cells ? { cells: part.cells } : {}),
              ...(part.slides ? { slides: part.slides } : {}),
            });
          }
        }
      }
      toast.success("A2A 多智能体协同已生成全套文档、表格与演示文稿");
    } finally {
      setA2aSending(false);
    }
  };

  const themeCssVars: React.CSSProperties | undefined =
    officeTheme === "light"
      ? ({
          "--color-text": "#0f172a",
          "--color-text-dim": "#334155",
          "--color-text-muted": "#475569",
          "--color-surface": "#f8fafc",
          "--color-surface-2": "#ffffff",
          "--color-border": "#cbd5e1",
          "--cel-text-primary": "#0f172a",
          "--cel-text-secondary": "#475569",
        } as React.CSSProperties)
      : officeTheme === "paper"
        ? ({
            "--color-text": "#2c2418",
            "--color-text-dim": "#4a3d2a",
            "--color-text-muted": "#6e5c42",
            "--color-surface": "#f9f3e6",
            "--color-surface-2": "#fffdf7",
            "--color-border": "#d6c7a9",
            "--cel-text-primary": "#2c2418",
            "--cel-text-secondary": "#6e5c42",
          } as React.CSSProperties)
        : undefined;

  return (
    <div
      data-testid="office-page"
      data-office-theme={officeTheme}
      style={themeCssVars}
      className={clsx("max-w-7xl mx-auto p-4 md:p-6 space-y-4 transition-colors", themeCfg.shell)}
    >
      <PageHeader
        title="STAR A2A Office 套件"
        subtitle="文档 (Writer) · 公式表格 (Calc) · 演示放映 (Deck) · 多主题皮肤 & A2A 双向互通"
        icon={<FileText className="text-accent" size={20} />}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {/* A2AO-1: Multi-Theme Switcher synced with Desktop v1.2.0 */}
            <div
              role="group"
              aria-label="Office 主题切换"
              data-testid="office-theme-switcher"
              className="inline-flex items-center gap-0.5 rounded-lg border border-line bg-bg-soft p-0.5"
            >
              {(["cyber", "light", "paper", "contrast"] as OfficeThemeId[]).map((tid) => (
                <button
                  key={tid}
                  type="button"
                  data-testid={`office-theme-${tid}`}
                  onClick={() => handleSelectTheme(tid)}
                  className={clsx(
                    "rounded-md px-2 py-1 text-[10px] font-semibold transition cursor-pointer",
                    officeTheme === tid
                      ? "bg-accent text-[#0b1222]"
                      : "text-ink-mute hover:text-ink",
                  )}
                >
                  {OFFICE_THEME_STYLES[tid].label}
                </button>
              ))}
            </div>
            <span
              data-testid="office-desktop-bridge-badge"
              className={clsx(
                "inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-mono",
                desktopHealth?.online
                  ? "border-ok/40 bg-ok/10 text-ok"
                  : "border-line bg-bg-soft text-ink-mute",
              )}
            >
              <Monitor size={11} />
              {desktopHealth?.online
                ? `桌面端在线 v${desktopHealth.version ?? "1.1.0"} (${desktopHealth.docCount ?? 0} 份)`
                : "桌面端未启动 (19420)"}
            </span>
            <button
              type="button"
              disabled={!desktopHealth?.online || !activeDoc || syncingDesktop}
              data-testid="office-push-desktop-btn"
              onClick={() => void handlePushToDesktop()}
              className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-2 py-1.5 text-[11px] text-cyan-200 hover:bg-cyan-500/20 disabled:opacity-40 cursor-pointer"
            >
              推送到桌面端
            </button>
            <button
              type="button"
              disabled={!desktopHealth?.online || syncingDesktop}
              data-testid="office-pull-desktop-btn"
              onClick={() => void handlePullFromDesktop()}
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2 py-1.5 text-[11px] text-emerald-200 hover:bg-emerald-500/20 disabled:opacity-40 cursor-pointer"
            >
              <RefreshCw size={11} /> 从桌面端拉取
            </button>
            <button
              type="button"
              data-testid="office-new-writer"
              onClick={() => createDocument("writer", undefined, activeProjectId)}
              className="inline-flex items-center gap-1 rounded-lg border border-line bg-bg-card px-2.5 py-1.5 text-xs text-ink hover:border-accent cursor-pointer"
            >
              <Plus size={12} /> 新建文档
            </button>
            <button
              type="button"
              data-testid="office-new-calc"
              onClick={() => createDocument("calc", undefined, activeProjectId)}
              className="inline-flex items-center gap-1 rounded-lg border border-line bg-bg-card px-2.5 py-1.5 text-xs text-ink hover:border-accent cursor-pointer"
            >
              <FileSpreadsheet size={12} /> 新建表格
            </button>
            <button
              type="button"
              data-testid="office-new-deck"
              onClick={() => createDocument("deck", undefined, activeProjectId)}
              className="inline-flex items-center gap-1 rounded-lg border border-line bg-bg-card px-2.5 py-1.5 text-xs text-ink hover:border-accent cursor-pointer"
            >
              <Presentation size={12} /> 新建演示
            </button>
          </div>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* 左侧文档列表 */}
        <aside className={clsx("lg:col-span-3 rounded-xl border p-3 space-y-2 transition-colors", themeCfg.card)}>
          <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-wider text-ink-mute">
            <span>文档工作区 ({documents.length})</span>
            <a
              href="/api/a2a/agent-card"
              target="_blank"
              rel="noreferrer"
              className="text-accent hover:underline"
            >
              Agent Card
            </a>
          </div>
          {documents.length === 0 ? (
            <p className="text-xs text-ink-mute py-4 text-center">
              暂无 Office 文档，点击右上角新建或右侧发起 A2A 协同生成。
            </p>
          ) : (
            <ul className="space-y-1">
              {documents.map((doc) => (
                <li
                  key={doc.id}
                  className={clsx(
                    "flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs cursor-pointer",
                    activeDoc?.id === doc.id
                      ? "border-accent bg-accent/10 text-ink font-semibold"
                      : "border-line/60 bg-bg-soft/40 text-ink-dim hover:border-accent/50",
                  )}
                  onClick={() => setActiveDocId(doc.id)}
                >
                  <div className="min-w-0 flex items-center gap-1.5">
                    {doc.kind === "writer" ? (
                      <FileText size={12} className="shrink-0 text-accent" />
                    ) : doc.kind === "calc" ? (
                      <FileSpreadsheet size={12} className="shrink-0 text-ok" />
                    ) : (
                      <Presentation size={12} className="shrink-0 text-warn" />
                    )}
                    <span className="truncate">{doc.title}</span>
                  </div>
                  <button
                    type="button"
                    aria-label="删除文档"
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteDocument(doc.id);
                    }}
                    className="text-ink-mute hover:text-err shrink-0"
                  >
                    <Trash2 size={11} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>

        {/* 中间主编辑区 */}
        <section className={clsx("lg:col-span-6 rounded-xl border p-4 space-y-3 min-h-[540px] transition-colors", themeCfg.card)}>
          {!activeDoc ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-16 space-y-2">
              <Sparkles size={24} className="text-accent" />
              <p className="text-sm font-semibold text-ink">欢迎使用 STAR A2A Office</p>
              <p className="text-xs text-ink-mute max-w-md">
                支持 Markdown 文档（Writer）、公式电子表格（Calc）与幻灯片放映（Deck），并可通过右侧 A2A 协议让多个 Agent 自动协同生成办公产物并同步到看板任务卡。
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2.5">
                <input
                  type="text"
                  value={activeDoc.title}
                  onChange={(e) => updateDocument(activeDoc.id, { title: e.target.value })}
                  data-testid="office-doc-title"
                  className="flex-1 min-w-[180px] bg-transparent text-sm font-bold text-ink focus:outline-none border-b border-transparent focus:border-accent"
                />
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    data-testid="office-sync-task-btn"
                    onClick={handleSyncToStarTask}
                    className="inline-flex items-center gap-1 rounded border border-accent/40 bg-accent/10 px-2 py-1 text-[10px] font-semibold text-accent hover:bg-accent/20 cursor-pointer"
                  >
                    <FolderPlus size={11} /> 转为任务卡+分支
                  </button>
                  <button
                    type="button"
                    data-testid="office-export-btn"
                    onClick={() => {
                      if (activeDoc.kind === "writer") {
                        handleDownload(`${activeDoc.title}.md`, activeDoc.content, "text/markdown");
                      } else if (activeDoc.kind === "calc") {
                        handleDownload(
                          `${activeDoc.title}.csv`,
                          exportSheetToCsv(activeDoc.cells),
                          "text/csv",
                        );
                      } else {
                        handleDownload(
                          `${activeDoc.title}.json`,
                          JSON.stringify(activeDoc.slides, null, 2),
                          "application/json",
                        );
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded border border-line px-2 py-1 text-[10px] text-ink-dim hover:text-ink cursor-pointer"
                  >
                    <Download size={11} /> 导出
                  </button>
                </div>
              </div>

              {activeDoc.kind === "writer" && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-lg border border-line bg-bg-soft/50 px-2 py-1">
                    <div className="flex flex-wrap items-center gap-1">
                      {[
                        { label: "H1", snippet: "\n# 标题\n" },
                        { label: "H2", snippet: "\n## 小节\n" },
                        { label: "加粗", snippet: "**重点内容**" },
                        { label: "待办", snippet: "\n- [ ] 待办事项\n" },
                        { label: "代码块", snippet: "\n```ts\n// code\n```\n" },
                      ].map((tool) => (
                        <button
                          key={tool.label}
                          type="button"
                          onClick={() =>
                            updateDocument(activeDoc.id, {
                              content: `${activeDoc.content}${tool.snippet}`,
                            })
                          }
                          className="rounded border border-line bg-bg-card px-2 py-0.5 text-[10px] text-ink-dim hover:border-accent hover:text-ink cursor-pointer"
                        >
                          {tool.label}
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center gap-1.5">
                      {(["split", "edit", "preview"] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setWriterMode(m)}
                          className={clsx(
                            "rounded border px-2 py-0.5 text-[10px] cursor-pointer",
                            writerMode === m
                              ? "border-accent bg-accent/15 text-accent font-semibold"
                              : "border-line text-ink-dim hover:text-ink",
                          )}
                        >
                          {m === "split" ? "分栏" : m === "edit" ? "仅编辑" : "纯预览"}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() =>
                          handleDownload(
                            `${activeDoc.title}.html`,
                            `<!doctype html><html><meta charset="utf-8"><title>${activeDoc.title}</title><body>${renderWriterMarkdownHtml(activeDoc.content)}</body></html>`,
                            "text/html",
                          )
                        }
                        className="rounded border border-line px-2 py-0.5 text-[10px] text-ink-dim hover:text-ink cursor-pointer"
                      >
                        导出 HTML
                      </button>
                    </div>
                  </div>
                  {writerOutline.length > 0 && (
                    <div
                      data-testid="office-writer-toc"
                      className={clsx("flex flex-wrap items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[10px]", themeCfg.soft)}
                    >
                      <span className={clsx("font-mono font-semibold", themeCfg.mute)}>大纲 TOC:</span>
                      {writerOutline.map((h) => (
                        <span
                          key={`${h.line}-${h.text}`}
                          className="rounded bg-accent/10 px-1.5 py-0.5 text-accent"
                        >
                          {"#".repeat(h.level)} {h.text}
                        </span>
                      ))}
                    </div>
                  )}
                  <div className={clsx("grid gap-3", writerMode === "split" ? "grid-cols-1 md:grid-cols-2" : "grid-cols-1")}>
                    {writerMode !== "preview" && (
                      <textarea
                        value={activeDoc.content}
                        onChange={(e) => updateDocument(activeDoc.id, { content: e.target.value })}
                        rows={16}
                        data-testid="office-writer-editor"
                        className={clsx(
                          "w-full rounded-lg border p-3 font-mono text-xs leading-relaxed focus:border-accent focus:outline-none",
                          themeCfg.soft,
                        )}
                      />
                    )}
                    {writerMode !== "edit" && (
                      <div
                        data-testid="office-writer-preview"
                        className={clsx(
                          "rounded-lg border p-3 text-xs space-y-1.5 overflow-y-auto max-h-[360px] [&_h1]:text-base [&_h1]:font-bold [&_h2]:text-sm [&_h2]:font-semibold [&_code]:font-mono [&_code]:px-1",
                          themeCfg.soft,
                        )}
                        dangerouslySetInnerHTML={{
                          __html: renderWriterMarkdownHtml(activeDoc.content),
                        }}
                      />
                    )}
                  </div>
                  <div className={clsx("flex items-center justify-between text-[10px] font-mono", themeCfg.mute)}>
                    <span>词数: {writerStats.words} · 字符: {writerStats.chars} · 预计阅读 {writerStats.readMin} 分钟</span>
                    <span>行数: {writerStats.lines} · 快捷键 Ctrl+S 保存</span>
                  </div>
                </div>
              )}

              {activeDoc.kind === "calc" && (
                <div className="space-y-2">
                  <div className={clsx("flex items-center gap-2 rounded-lg border px-2.5 py-1.5", themeCfg.soft)}>
                    <span className="font-mono text-xs font-bold text-accent w-8">{selectedCell}</span>
                    <span className="text-[11px] font-mono text-accent">fx</span>
                    <input
                      type="text"
                      value={activeDoc.cells[selectedCell] ?? ""}
                      onChange={(e) => setSheetCell(activeDoc.id, selectedCell, e.target.value)}
                      placeholder="输入数值或公式，如 =SUM(B2:B4)"
                      data-testid="office-calc-formula-bar"
                      className="flex-1 bg-transparent font-mono text-xs focus:outline-none"
                    />
                  </div>
                  {/* A2AO-4: Quick formula insert strip */}
                  <div className="flex flex-wrap items-center gap-1 text-[10px]">
                    <span className={themeCfg.mute}>快捷函数：</span>
                    {[
                      { label: "SUM", fn: "=SUM(B2:B4)" },
                      { label: "AVG", fn: "=ROUND(AVG(B2:B4), 2)" },
                      { label: "MAX", fn: "=MAX(B2:B4)" },
                      { label: "MIN", fn: "=MIN(B2:B4)" },
                      { label: "IF", fn: '=IF(B5>10,"达标","待补")' },
                    ].map((f) => (
                      <button
                        key={f.label}
                        type="button"
                        onClick={() => setSheetCell(activeDoc.id, selectedCell, f.fn)}
                        className="rounded border border-line bg-bg-soft/60 px-2 py-0.5 font-mono text-accent hover:border-accent cursor-pointer"
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                  <div className="overflow-x-auto rounded-lg border border-line">
                    <table className="w-full border-collapse text-xs">
                      <thead>
                        <tr className="bg-bg-soft">
                          <th className="w-8 border border-line p-1 font-mono text-[10px] text-ink-mute" />
                          {CALC_COLS.map((c) => (
                            <th
                              key={c}
                              className="border border-line p-1 font-mono text-[10px] text-ink-mute"
                            >
                              {c}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {CALC_ROWS.map((r) => (
                          <tr key={r}>
                            <td className="border border-line bg-bg-soft/60 p-1 text-center font-mono text-[10px] text-ink-mute">
                              {r}
                            </td>
                            {CALC_COLS.map((c) => {
                              const ref = `${c}${r}`;
                              const computed = evaluateSheetCell(ref, activeDoc.cells);
                              const isSelected = selectedCell === ref;
                              const isError = computed.startsWith("#");
                              return (
                                <td
                                  key={ref}
                                  data-testid={`calc-cell-${ref}`}
                                  onClick={() => setSelectedCell(ref)}
                                  className={clsx(
                                    "border border-line p-1.5 font-mono text-[11px] cursor-cell min-w-[72px]",
                                    isError
                                      ? "bg-err/15 text-err font-semibold"
                                      : isSelected
                                        ? "bg-accent/15 ring-1 ring-inset ring-accent text-ink"
                                        : "text-ink-dim hover:bg-bg-soft/40",
                                  )}
                                >
                                  {computed}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {activeDoc.kind === "deck" && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const nextSlide: OfficeSlide = {
                            id: `sl-${Date.now().toString(36)}`,
                            title: `第 ${activeDoc.slides.length + 1} 页`,
                            bullets: ["新增要点"],
                          };
                          updateDocument(activeDoc.id, {
                            slides: [...activeDoc.slides, nextSlide],
                          });
                          setActiveSlideIdx(activeDoc.slides.length);
                        }}
                        className="rounded border border-line px-2 py-1 text-[10px] hover:border-accent cursor-pointer"
                      >
                        + 添加幻灯片
                      </button>
                      <select
                        value={deckStyle}
                        onChange={(e) => {
                          const nextStyle = e.target.value as DeckTemplateStyle;
                          setDeckStyle(nextStyle);
                          void syncThemeToDesktop({ theme: officeTheme, deckStyle: nextStyle });
                        }}
                        aria-label="幻灯片配色模板"
                        className="rounded border border-line bg-bg-soft px-2 py-1 text-[10px] text-ink"
                      >
                        <option value="midnight">极夜蓝</option>
                        <option value="business">商务白</option>
                        <option value="warm">暖纸金</option>
                      </select>
                      <button
                        type="button"
                        data-testid="office-deck-present"
                        onClick={() => setPresenting((v) => !v)}
                        className="inline-flex items-center gap-1 rounded border border-accent/40 bg-accent/10 px-2 py-1 text-[10px] font-semibold text-accent cursor-pointer"
                      >
                        <Play size={10} /> {presenting ? "退出放映 (Esc)" : "沉浸放映 (F5)"}
                      </button>
                      {activeDoc.slides.length > 1 && (
                        <button
                          type="button"
                          onClick={() => {
                            const next = activeDoc.slides.filter((_, idx) => idx !== activeSlideIdx);
                            updateDocument(activeDoc.id, { slides: next });
                            setActiveSlideIdx((i) => Math.max(0, Math.min(i, next.length - 1)));
                          }}
                          className="rounded border border-err/40 px-2 py-1 text-[10px] text-err hover:bg-err/10 cursor-pointer"
                        >
                          删除当前页
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-1 text-[11px] font-mono text-ink-mute">
                      <button
                        type="button"
                        disabled={activeSlideIdx <= 0}
                        onClick={() => setActiveSlideIdx((i) => Math.max(0, i - 1))}
                        className="p-1 rounded border border-line disabled:opacity-40"
                      >
                        <ChevronLeft size={12} />
                      </button>
                      <span>
                        {activeDoc.slides.length > 0 ? activeSlideIdx + 1 : 0} /{" "}
                        {activeDoc.slides.length}
                      </span>
                      <button
                        type="button"
                        disabled={activeSlideIdx >= activeDoc.slides.length - 1}
                        onClick={() =>
                          setActiveSlideIdx((i) => Math.min(activeDoc.slides.length - 1, i + 1))
                        }
                        className="p-1 rounded border border-line disabled:opacity-40"
                      >
                        <ChevronRight size={12} />
                      </button>
                    </div>
                  </div>

                  {/* A2AO-5: Deck thumbnail strip + styled stage + progress bar */}
                  {activeDoc.slides.length > 0 && (
                    <div className="flex gap-1.5 overflow-x-auto pb-1">
                      {activeDoc.slides.map((sl, idx) => (
                        <button
                          key={sl.id}
                          type="button"
                          onClick={() => setActiveSlideIdx(idx)}
                          className={clsx(
                            "shrink-0 w-32 rounded-lg border px-2 py-1.5 text-left text-[10px] transition cursor-pointer",
                            idx === activeSlideIdx
                              ? "border-accent bg-accent/15 font-semibold"
                              : "border-line/70 opacity-75 hover:opacity-100",
                          )}
                        >
                          <div className="font-mono text-accent">#{idx + 1}</div>
                          <div className="truncate">{sl.title}</div>
                        </button>
                      ))}
                    </div>
                  )}

                  {activeDoc.slides[activeSlideIdx] && (
                    <div
                      className={clsx(
                        "rounded-xl border p-5 space-y-3 min-h-[260px] transition-colors",
                        presenting
                          ? deckStyle === "business"
                            ? "bg-gradient-to-br from-white to-[#e8f2ff] text-[#0f172a] border-[#0284c7]"
                            : deckStyle === "warm"
                              ? "bg-gradient-to-br from-[#fcf8ee] to-[#f4e6cb] text-[#2c2418] border-[#b45309]"
                              : "bg-gradient-to-br from-[#0b1328] to-[#111f3f] text-white border-accent"
                          : themeCfg.soft,
                      )}
                    >
                      {presenting ? (
                        <div className="space-y-4 py-4">
                          <h2 className="text-xl font-bold">
                            {activeDoc.slides[activeSlideIdx].title}
                          </h2>
                          <ul className="list-disc pl-5 space-y-2 text-sm">
                            {activeDoc.slides[activeSlideIdx].bullets.map((b, idx) => (
                              <li key={idx}>{b}</li>
                            ))}
                          </ul>
                          <div className="pt-4">
                            <div className="h-1.5 w-full rounded-full bg-slate-500/25 overflow-hidden">
                              <div
                                className="h-full bg-accent transition-all"
                                style={{
                                  width: `${Math.round(((activeSlideIdx + 1) / activeDoc.slides.length) * 100)}%`,
                                }}
                              />
                            </div>
                          </div>
                        </div>
                      ) : (
                        <>
                          <input
                            type="text"
                            value={activeDoc.slides[activeSlideIdx].title}
                            onChange={(e) => {
                              const next = activeDoc.slides.map((sl, i) =>
                                i === activeSlideIdx ? { ...sl, title: e.target.value } : sl,
                              );
                              updateDocument(activeDoc.id, { slides: next });
                            }}
                            className="w-full rounded border border-line bg-bg-card px-2.5 py-1.5 text-sm font-bold text-ink"
                          />
                          <textarea
                            rows={5}
                            value={activeDoc.slides[activeSlideIdx].bullets.join("\n")}
                            onChange={(e) => {
                              const next = activeDoc.slides.map((sl, i) =>
                                i === activeSlideIdx
                                  ? { ...sl, bullets: e.target.value.split("\n") }
                                  : sl,
                              );
                              updateDocument(activeDoc.id, { slides: next });
                            }}
                            placeholder="每行一个幻灯片要点"
                            className="w-full rounded border border-line bg-bg-card p-2.5 text-xs text-ink"
                          />
                          <input
                            type="text"
                            value={activeDoc.slides[activeSlideIdx].notes ?? ""}
                            onChange={(e) => {
                              const next = activeDoc.slides.map((sl, i) =>
                                i === activeSlideIdx ? { ...sl, notes: e.target.value } : sl,
                              );
                              updateDocument(activeDoc.id, { slides: next });
                            }}
                            placeholder="讲者备注（Speaker Notes）..."
                            className="w-full rounded border border-line bg-bg-card px-2.5 py-1 text-[11px] text-ink-dim"
                          />
                        </>
                      )}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </section>

        {/* 右侧 A2A 协同面板 */}
        <aside className={clsx("lg:col-span-3 rounded-xl border p-3.5 space-y-3 transition-colors", themeCfg.card)}>
          <div className="flex items-center gap-1.5 text-xs font-semibold">
            <Bot size={14} className="text-accent" />
            <span>A2A Agent 协同编排</span>
          </div>

          {/* A2AO-6: Quick Scenario Templates */}
          <div className="flex flex-wrap gap-1">
            {A2A_QUICK_SCENARIOS.map((tpl) => (
              <button
                key={tpl.label}
                type="button"
                onClick={() => {
                  setA2aSkill(tpl.skillId);
                  setA2aPrompt(tpl.prompt);
                }}
                className="rounded border border-line bg-bg-soft/60 px-2 py-0.5 text-[10px] text-accent hover:border-accent cursor-pointer"
              >
                {tpl.label}
              </button>
            ))}
          </div>

          <div className="space-y-2 text-[11px]">
            <div className="grid grid-cols-2 gap-1.5">
              <div>
                <label className="block text-[10px] text-ink-mute mb-0.5">发起 Agent</label>
                <input
                  type="text"
                  value={a2aFrom}
                  onChange={(e) => setA2aFrom(e.target.value)}
                  className="w-full h-7 rounded border border-line bg-bg-soft px-2 font-mono text-[10px] text-ink"
                />
              </div>
              <div>
                <label className="block text-[10px] text-ink-mute mb-0.5">目标 Agent</label>
                <input
                  type="text"
                  value={a2aTo}
                  onChange={(e) => setA2aTo(e.target.value)}
                  className="w-full h-7 rounded border border-line bg-bg-soft px-2 font-mono text-[10px] text-ink"
                />
              </div>
            </div>

            <div>
              <label className="block text-[10px] text-ink-mute mb-0.5">协作技能</label>
              <select
                value={a2aSkill}
                onChange={(e) =>
                  setA2aSkill(e.target.value as "office_writer" | "office_calc" | "office_deck")
                }
                data-testid="a2a-skill-select"
                className="w-full h-7 rounded border border-line bg-bg-soft px-2 text-xs text-ink"
              >
                <option value="office_writer">office_writer · 文档起草</option>
                <option value="office_calc">office_calc · 表格公式建模</option>
                <option value="office_deck">office_deck · 演示文稿生成</option>
              </select>
            </div>

            <div>
              <label className="block text-[10px] text-ink-mute mb-0.5">
                外部 A2A Peer URL（可选）
              </label>
              <input
                type="url"
                value={a2aPeerUrl}
                onChange={(e) => setA2aPeerUrl(e.target.value)}
                placeholder="https://peer-agent.example/a2a"
                className="w-full h-7 rounded border border-line bg-bg-soft px-2 font-mono text-[10px] text-ink"
              />
            </div>

            <div>
              <label className="block text-[10px] text-ink-mute mb-0.5">A2A 协同任务指令</label>
              <textarea
                rows={3}
                value={a2aPrompt}
                onChange={(e) => setA2aPrompt(e.target.value)}
                placeholder="例如：编写 Q1 办公软件研发计划与预算表..."
                data-testid="a2a-prompt-input"
                className="w-full rounded border border-line bg-bg-soft p-2 text-xs text-ink"
              />
            </div>

            <button
              type="button"
              disabled={!a2aPrompt.trim() || a2aSending}
              onClick={() => void handleRunA2a()}
              data-testid="a2a-send-btn"
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-[#111827] hover:bg-accent-soft disabled:opacity-50 cursor-pointer"
            >
              <Send size={12} /> {a2aSending ? "A2A 协同中…" : "发起 A2A 协同"}
            </button>
            <button
              type="button"
              disabled={a2aSending}
              onClick={() => void handleRunFullA2aSuite()}
              data-testid="a2a-full-suite-btn"
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-accent/50 bg-accent/10 px-3 py-1.5 text-[11px] font-semibold text-accent hover:bg-accent/20 disabled:opacity-50 cursor-pointer"
            >
              <Sparkles size={12} /> A2A 全套协同（文档+表格+演示）
            </button>
            {desktopHealth?.online && (
              <button
                type="button"
                disabled={a2aSending}
                onClick={() => void handleDispatchToDesktopAgent()}
                data-testid="a2a-desktop-dispatch-btn"
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-ok/50 bg-ok/10 px-3 py-1.5 text-[11px] font-semibold text-ok hover:bg-ok/20 disabled:opacity-50 cursor-pointer"
              >
                <Monitor size={12} /> 直连桌面端 Agent (19420) 执行并同步
              </button>
            )}
          </div>

          <div className="border-t border-line pt-2 space-y-1.5">
            <div className="text-[10px] font-mono uppercase tracking-wider text-ink-mute">
              A2A 协同记录 ({a2aTasks.length})
            </div>
            {a2aTasks.length === 0 ? (
              <p className="text-[10px] text-ink-mute">
                支持标准 A2A 协议（`/api/a2a/agent-card` 与 `/api/a2a/tasks`）。
              </p>
            ) : (
              <ul className="max-h-48 overflow-y-auto space-y-1.5 text-[10px]">
                {a2aTasks.map((t) => (
                  <li key={t.id} className="rounded border border-line/70 bg-bg-soft/40 p-2 space-y-0.5">
                    <div className="flex items-center justify-between font-mono">
                      <span className="text-accent">
                        {t.fromAgentId} → {t.toAgentId}
                      </span>
                      <span className="text-ok">{t.status}</span>
                    </div>
                    <div className="truncate text-ink-dim">{t.prompt}</div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
