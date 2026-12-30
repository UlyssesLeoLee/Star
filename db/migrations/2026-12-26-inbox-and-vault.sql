-- SPDX-License-Identifier: MIT OR Apache-2.0
-- Phase N27: Additive PostgreSQL / Neon DDL for tenant-isolated Inbox items
-- and encrypted LLM provider credential vault (zero secret plaintext storage).
--
-- Apply via psql or Star Local Database Setup script against target database.
-- All statements are idempotent (IF NOT EXISTS / DROP POLICY IF EXISTS).

BEGIN;

-- =====================================================================
-- 1. star_inbox_items — Persistent Dual-Channel Actionable Inbox
-- =====================================================================
CREATE TABLE IF NOT EXISTS star_inbox_items (
    id              UUID PRIMARY KEY,
    tenant_id       UUID NOT NULL,
    recipient_id    TEXT NOT NULL,
    item_type       TEXT NOT NULL CHECK (item_type IN ('mention', 'audit')),
    title           TEXT NOT NULL,
    body            TEXT NOT NULL DEFAULT '',
    source          TEXT NOT NULL DEFAULT 'workspace',
    severity        TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warn', 'error')),
    work_item_id    TEXT,
    project_id      TEXT,
    read_at         TIMESTAMPTZ,
    archived_at     TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_star_inbox_items_tenant_recipient
    ON star_inbox_items (tenant_id, recipient_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_star_inbox_items_unread
    ON star_inbox_items (tenant_id, recipient_id)
    WHERE read_at IS NULL AND archived_at IS NULL;

ALTER TABLE star_inbox_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE star_inbox_items FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS star_inbox_items_tenant_isolation ON star_inbox_items;
CREATE POLICY star_inbox_items_tenant_isolation
    ON star_inbox_items
    USING (
        tenant_id::text = current_setting('app.current_tenant_id', true)
        AND recipient_id = current_setting('app.current_actor_id', true)
    )
    WITH CHECK (
        tenant_id::text = current_setting('app.current_tenant_id', true)
        AND recipient_id = current_setting('app.current_actor_id', true)
    );

-- =====================================================================
-- 2. star_encrypted_provider_vault — AES-256-GCM Encrypted Provider Keys
--    Stores ciphertext + IV + auth tag + key version only (never plaintext).
-- =====================================================================
CREATE TABLE IF NOT EXISTS star_encrypted_provider_vault (
    id              UUID PRIMARY KEY,
    tenant_id       UUID NOT NULL,
    user_id         TEXT NOT NULL,
    provider_id     TEXT NOT NULL,
    display_label   TEXT NOT NULL DEFAULT '',
    endpoint_url    TEXT,
    model_id        TEXT,
    key_version     INTEGER NOT NULL DEFAULT 1,
    ciphertext_b64  TEXT NOT NULL,
    iv_b64          TEXT NOT NULL,
    auth_tag_b64    TEXT NOT NULL,
    key_fingerprint TEXT NOT NULL,
    last_verified_at TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, user_id, provider_id)
);

CREATE INDEX IF NOT EXISTS idx_star_provider_vault_tenant_user
    ON star_encrypted_provider_vault (tenant_id, user_id);

ALTER TABLE star_encrypted_provider_vault ENABLE ROW LEVEL SECURITY;
ALTER TABLE star_encrypted_provider_vault FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS star_provider_vault_tenant_isolation ON star_encrypted_provider_vault;
CREATE POLICY star_provider_vault_tenant_isolation
    ON star_encrypted_provider_vault
    USING (
        tenant_id::text = current_setting('app.current_tenant_id', true)
        AND user_id = current_setting('app.current_actor_id', true)
    )
    WITH CHECK (
        tenant_id::text = current_setting('app.current_tenant_id', true)
        AND user_id = current_setting('app.current_actor_id', true)
    );

COMMIT;
