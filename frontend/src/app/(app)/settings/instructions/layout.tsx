"use client";

// 指令配置的外层布局: 标题、三个子页签 (系统提示词 / 函数调用 / 每轮引导) 。
// 与高级设置的子页签保持同一结构; 子页签之间的切换不丢失未保存草稿以外的任何已保存配置。

import { GuardedLink as Link } from "@/components/navigation/GuardedLink";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { clsx } from "clsx";
import { useTranslation } from "@/lib/i18n";
import { INSTRUCTION_TABS } from "@/lib/instructions/tabs";

export default function InstructionSettingsLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? "";
  const { t } = useTranslation();
  const moduleInfo = t.navModules.instructions;

  return (
    <section className="mx-auto w-full max-w-[1440px] p-4 md:p-6" data-testid="instruction-settings">
      <header className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-mono uppercase tracking-[0.22em] text-accent">{moduleInfo.categoryLabel}</p>
          <h1 className="mt-1 text-2xl font-semibold text-ink">{moduleInfo.label}</h1>
          <p className="mt-1 max-w-3xl text-sm text-ink-dim">{moduleInfo.description}</p>
        </div>
        <Link href="/settings" className="text-xs text-ink-mute underline decoration-line underline-offset-4 hover:text-ink">
          {t.navModules.settings.label}
        </Link>
      </header>

      <nav aria-label="指令配置导航" className="mb-5 flex gap-1 overflow-x-auto border-b border-line" data-testid="instruction-settings-tabs">
        {INSTRUCTION_TABS.map((tab) => {
          const active = pathname === tab.href || pathname.startsWith(`${tab.href}/`);
          return (
            <Link
              key={tab.id}
              href={tab.href}
              aria-current={active ? "page" : undefined}
              data-testid={`instruction-settings-tab-${tab.id}`}
              className={clsx(
                "inline-flex shrink-0 items-center gap-2 border-b-2 px-4 py-3 text-sm transition-colors",
                active ? "border-accent text-accent" : "border-transparent text-ink-dim hover:border-line hover:text-ink",
              )}
            >
              <span>{tab.label}</span>
            </Link>
          );
        })}
      </nav>
      {children}
    </section>
  );
}
