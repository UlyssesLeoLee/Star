-- SPDX-License-Identifier: MIT OR Apache-2.0
-- Commercial-Grade Append-Only Tamper-Evident Security Audit Chain (PostgreSQL / Neon)
-- - Enforces tenant isolation via ENABLE + FORCE ROW LEVEL SECURITY
-- - Enforces immutability via BEFORE UPDATE OR DELETE trigger (no silent alteration/deletion)

BEGIN;

CREATE TABLE IF NOT EXISTS star_security_audit_log (
    seq             BIGSERIAL NOT NULL,
    event_id        TEXT PRIMARY KEY,
    tenant_id       TEXT NOT NULL,
    actor_id        TEXT NOT NULL,
    category        TEXT NOT NULL CHECK (
                        category IN (
                            'auth', 'authz', 'tenant_isolation', 'secret_access',
                            'langgraph', 'computer_use', 'admin_ops', 'data_access'
                        )
                    ),
    action          TEXT NOT NULL,
    outcome         TEXT NOT NULL CHECK (outcome IN ('allow', 'deny', 'error')),
    resource_type   TEXT NOT NULL,
    resource_id     TEXT NOT NULL,
    ip_hash         TEXT,
    metadata_json   JSONB NOT NULL DEFAULT '{}'::jsonb,
    occurred_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    prev_hash       TEXT NOT NULL CHECK (char_length(prev_hash) = 64),
    event_hash      TEXT NOT NULL CHECK (char_length(event_hash) = 64),
    UNIQUE (tenant_id, seq)
);

CREATE INDEX IF NOT EXISTS idx_star_security_audit_tenant_time
    ON star_security_audit_log (tenant_id, occurred_at DESC);

CREATE INDEX IF NOT EXISTS idx_star_security_audit_tenant_actor
    ON star_security_audit_log (tenant_id, actor_id, occurred_at DESC);

ALTER TABLE star_security_audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE star_security_audit_log FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS star_security_audit_tenant_isolation ON star_security_audit_log;
CREATE POLICY star_security_audit_tenant_isolation
    ON star_security_audit_log
    USING (tenant_id = current_setting('app.current_tenant_id', true))
    WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true));

-- Immutability guard: block UPDATE / DELETE on security audit rows even for privileged sessions
CREATE OR REPLACE FUNCTION star_prevent_security_audit_mutation()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'SECURITY_AUDIT_IMMUTABLE: UPDATE and DELETE are forbidden on star_security_audit_log';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_star_security_audit_immutable ON star_security_audit_log;
CREATE TRIGGER trg_star_security_audit_immutable
    BEFORE UPDATE OR DELETE ON star_security_audit_log
    FOR EACH ROW
    EXECUTE FUNCTION star_prevent_security_audit_mutation();

COMMIT;
