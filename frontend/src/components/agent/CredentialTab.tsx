/*
@cypher schema=1 source_sha256=ee2a6744c989949a5d749570c4a8ed26f32d799407067d02d5821d1d503d2e9a
MERGE (self:File {path:"frontend/src/components/agent/CredentialTab.tsx"})
@endcypher
*/
/**
 * CredentialTab - 凭证 tab 组件 (per ADR-0051 §2.3)
 *
 * 守门合规:
 * - 守门 #5: 不打印 value, 仅 key 引用
 * - 守门 #13 c: per-agent 隔离
 */

import * as React from "react";
import {
  AgentCredentialStore,
  getAgentCredentialStore,
} from "../../lib/agent/credentials";
import {
  CREDENTIAL_PROVIDER_MAP,
  type AgentCredential,
  type AgentId,
  type CredentialKind,
} from "../../lib/agent/types";
import { ProviderCatalogSelect } from "../settings/ProviderCatalogSelect";

interface CredentialTabProps {
  agentId: AgentId;
  store?: AgentCredentialStore;
}

export function CredentialTab({
  agentId,
  store = getAgentCredentialStore(),
}: CredentialTabProps): React.ReactElement {
  const [creds, setCreds] = React.useState<AgentCredential[]>([]);
  const [newKind, setNewKind] = React.useState<CredentialKind>("alibaba_token_plan");
  const [newDisplayName, setNewDisplayName] = React.useState("");
  const [newEnvKey, setNewEnvKey] = React.useState(
    CREDENTIAL_PROVIDER_MAP.alibaba_token_plan.defaultEnvKey,
  );
  const [customProviderName, setCustomProviderName] = React.useState("");
  const [validationError, setValidationError] = React.useState<string | null>(null);

  // 测用: 初始加载
  React.useEffect(() => {
    setCreds(store.list(agentId));
  }, [agentId, store]);

  const handleKindChange = (kind: CredentialKind) => {
    const prevMeta = CREDENTIAL_PROVIDER_MAP[newKind];
    const nextMeta = CREDENTIAL_PROVIDER_MAP[kind];
    setNewKind(kind);
    setValidationError(null);
    // 自动填充推荐环境变量名（若未自定义或仍是上一个默认项）
    if (!newEnvKey.trim() || newEnvKey === prevMeta.defaultEnvKey) {
      setNewEnvKey(nextMeta.defaultEnvKey);
    }
    if (kind !== "custom") {
      setCustomProviderName("");
    }
  };

  const handleAdd = () => {
    const resolvedDisplayName =
      newDisplayName.trim() ||
      (newKind === "custom"
        ? customProviderName.trim()
        : CREDENTIAL_PROVIDER_MAP[newKind].label);
    const resolvedEnvKey = newEnvKey.trim();

    if (!resolvedDisplayName || !resolvedEnvKey) {
      setValidationError(
        "请先选择凭据类型（如阿里 Token Plan / OpenAI / DeepSeek 或自定义），并填写显示名称与环境变量名（Env Key）。",
      );
      return;
    }
    setValidationError(null);
    const cred = store.add(agentId, {
      kind: newKind,
      displayName: resolvedDisplayName,
      envKey: resolvedEnvKey,
    });
    setCreds(store.list(agentId));
    setNewDisplayName("");
    setCustomProviderName("");
    return cred;
  };

  const handleRemove = (id: string) => {
    store.remove(agentId, id);
    setCreds(store.list(agentId));
  };

  const handleActivate = (id: string) => {
    store.activate(agentId, id);
    setCreds(store.list(agentId));
  };

  return (
    <div className="credential-tab" data-testid="credential-tab">
      <h3>{agentId} 凭证配置 (per-agent, per ADR-0051)</h3>

      {/* 新增凭证 form (per 守门 #5: env_key 不存 value) */}
      <div className="credential-tab__form">
        <ProviderCatalogSelect
          value={newKind}
          onChange={handleKindChange}
          testId="credential-tab-kind"
          ariaLabel="选择 API 凭据类型"
        />

        {newKind === "custom" && (
          <input
            type="text"
            placeholder="自定义服务商名称（如 MyGateway）"
            value={customProviderName}
            onChange={(e) => setCustomProviderName(e.target.value)}
            data-testid="credential-tab-custom-provider"
          />
        )}

        <input
          type="text"
          placeholder={`显示名称（默认：${CREDENTIAL_PROVIDER_MAP[newKind].label}）`}
          value={newDisplayName}
          onChange={(e) => {
            setNewDisplayName(e.target.value);
            if (validationError) setValidationError(null);
          }}
          data-testid="credential-tab-display-name"
        />
        <input
          type="text"
          placeholder={`Env Key (e.g. ${CREDENTIAL_PROVIDER_MAP[newKind].defaultEnvKey || "MY_API_KEY"})`}
          value={newEnvKey}
          onChange={(e) => {
            setNewEnvKey(e.target.value);
            if (validationError) setValidationError(null);
          }}
          data-testid="credential-tab-env-key"
        />
        <button
          type="button"
          onClick={handleAdd}
          data-testid="credential-tab-add"
        >
          + Add Credential
        </button>
      </div>

      {validationError && (
        <p
          role="alert"
          data-testid="credential-tab-validation-error"
          className="credential-tab__error"
        >
          {validationError}
        </p>
      )}

      {/* 凭证列表 */}
      <ul className="credential-tab__list" data-testid="credential-tab-list">
        {creds.length === 0 && (
          <li className="credential-tab__empty">暂无凭证, 在上方选择类型并添加</li>
        )}
        {creds.map((cred) => (
          <li
            key={cred.id}
            className={`credential-tab__item ${cred.active ? "active" : ""}`}
            data-testid={`credential-tab-item-${cred.kind}`}
          >
            <div className="credential-tab__item-info">
              <strong>{cred.displayName}</strong>
              <span>{CREDENTIAL_PROVIDER_MAP[cred.kind]?.label ?? cred.kind}</span>
              <span>env: {cred.envKey}</span>
              {cred.active && <span className="badge">active</span>}
            </div>
            <div className="credential-tab__item-actions">
              {!cred.active && (
                <button
                  onClick={() => handleActivate(cred.id)}
                  data-testid={`credential-tab-activate-${cred.kind}`}
                >
                  Activate
                </button>
              )}
              <button
                onClick={() => handleRemove(cred.id)}
                data-testid={`credential-tab-remove-${cred.kind}`}
              >
                Remove
              </button>
            </div>
          </li>
        ))}
      </ul>

      {/* 守门 #5: 凭证值不在此显示, 仅 env_key (per EX-05 IdempotencyManager 同模式) */}
      <p className="credential-tab__note">
        * 凭证值由 KMS 加密 (per V2-1 crates/star-credential), 运行时解密注入, 不在此显示 (per 守门 #5)
      </p>
    </div>
  );
}

export default CredentialTab;
