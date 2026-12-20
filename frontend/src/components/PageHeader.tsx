"use client";

import { clsx } from "clsx";
import { useTranslation, interpolate } from "@/lib/i18n";

export function PageHeader({
  title, subtitle, description, icon, track, count, action, actions,
}: {
  title: string;
  subtitle?: string;
  description?: string;
  icon?: React.ReactNode;
  track?: string;
  count?: number | string;
  action?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  const { t } = useTranslation();
  const desc = subtitle ?? description;
  const act = action ?? actions;
  return (
    <div className="mb-7 flex flex-wrap items-start sm:items-end justify-between gap-4 border-b-2 border-[var(--cel-ink,var(--color-border))] pb-4">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2.5 mb-1.5">
          {icon}
          <h1 className="text-2xl font-black text-ink tracking-tight">{title}</h1>
          {track && (
            <span className="pill border-line text-ink-dim font-mono text-xs font-semibold">
              {interpolate(t.pageHeader.trackPill, { track })}
            </span>
          )}
          {count !== undefined && (
            <span className="anime-hud-tag">
              {count}
            </span>
          )}
        </div>
        {desc && <p className="text-sm text-ink-dim max-w-3xl leading-relaxed font-normal mt-1">{desc}</p>}
      </div>
      {act && <div>{act}</div>}
    </div>
  );
}

export function Stat({
  label, value, hint, tone, accent, icon: Icon, bare = false,
}: {
  label: string;
  value: string | number;
  hint?: string;
  tone?: "ok" | "warn" | "err" | "info" | "default";
  accent?: string;
  // React 19 兼容: ElementType 默认变窄, 这里给 icon 一个 component type
  // with size + className props.
  icon?: React.ComponentType<{ size?: number; className?: string }>;
  /** bare=true: 纯内容无 .card 外壳 — 供 CelCard3D 包裹 (避免双卡套娃)
   *  或状态条内联统计 (per 2026-11-21 UI/UX 内边距规范化) */
  bare?: boolean;
}) {
  const { t } = useTranslation();
  const effectiveTone = tone ?? (accent === "primary" ? "info" : accent === "success" ? "ok" : "default");
  const color = {
    ok: "text-ok drop-shadow-[0_0_8px_rgba(16,185,129,0.4)]",
    warn: "text-warn drop-shadow-[0_0_8px_rgba(245,158,11,0.4)]",
    err: "text-err drop-shadow-[0_0_8px_rgba(255,51,102,0.4)]",
    info: "text-info drop-shadow-[0_0_8px_rgba(0,240,255,0.4)]",
    default: "text-ink",
  }[effectiveTone];
  return (
    <div
      style={{ transformStyle: "preserve-3d" }}
      className={bare ? "group min-w-0" : "card group hover:border-accent/50 hover:shadow-[0_4px_16px_rgba(0,0,0,0.25)] transition-all duration-200"}
    >
      <div
        style={{ transform: "translateZ(1px)" }}
        className="text-xs uppercase tracking-wider text-ink-mute flex items-center justify-between font-mono font-bold"
      >
        <span className="flex items-center gap-1.5">
          {Icon && <Icon size={13} className="text-accent" />}
          {label}
        </span>
        <span className="opacity-0 group-hover:opacity-100 text-[10px] font-mono text-accent transition-opacity font-bold">
          {t.pageHeader.telemetryTag}
        </span>
      </div>
      <div
        style={{ transform: "translateZ(2px)" }}
        className={clsx("text-2xl font-bold mt-1 font-mono tabular-nums tracking-tight", color)}
      >
        {value}
      </div>
      {hint && (
        <div style={{ transform: "translateZ(1px)" }} className="text-xs text-ink-mute mt-1 leading-snug">
          {hint}
        </div>
      )}
    </div>
  );
}

export function SectionTitle({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 mb-4 pb-2.5 border-b-2 border-[var(--cel-ink,var(--color-border))]">
      <h2 className="text-sm uppercase tracking-wider text-ink font-black font-mono">{children}</h2>
      {action}
    </div>
  );
}
