// SPDX-License-Identifier: MIT OR Apache-2.0
"use client";

import {
  CREDENTIAL_CATEGORY_LABEL,
  CREDENTIAL_CATEGORY_ORDER,
  CREDENTIAL_PROVIDER_CATALOG,
  type CredentialKind,
} from "@/lib/agent/types";

export interface ProviderCatalogSelectProps {
  value: string;
  onChange: (kind: CredentialKind) => void;
  testId?: string;
  ariaLabel?: string;
  className?: string;
}

/**
 * Single reusable grouped provider selector shared across onboarding,
 * CredentialTab, and /settings/api-keys.
 */
export function ProviderCatalogSelect({
  value,
  onChange,
  testId,
  ariaLabel = "选择供应商 / 凭据类型",
  className,
}: ProviderCatalogSelectProps) {
  return (
    <select
      aria-label={ariaLabel}
      data-testid={testId}
      value={value}
      onChange={(e) => onChange(e.target.value as CredentialKind)}
      className={className}
    >
      {CREDENTIAL_CATEGORY_ORDER.map((category) => (
        <optgroup key={category} label={CREDENTIAL_CATEGORY_LABEL[category]}>
          {CREDENTIAL_PROVIDER_CATALOG.filter((p) => p.category === category).map((p) => (
            <option key={p.kind} value={p.kind}>
              {p.label}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}
