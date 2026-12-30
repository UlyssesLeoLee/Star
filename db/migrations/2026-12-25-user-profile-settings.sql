-- Per-user profile settings persistence (Neon / PostgreSQL)
-- Strictly actor-owned inside star_identity with FORCE ROW LEVEL SECURITY.
-- Reuses star_identity.identity_people(user_id), audit_auth_change(), and reject_auth_delete().

CREATE SCHEMA IF NOT EXISTS star_identity;

CREATE TABLE IF NOT EXISTS star_identity.user_profile_settings (
    user_id UUID NOT NULL REFERENCES star_identity.identity_people(user_id),
    tenant_id UUID NOT NULL,
    schema_version INTEGER NOT NULL DEFAULT 1 CHECK (schema_version > 0),
    settings JSONB NOT NULL DEFAULT '{}'::JSONB,
    revision BIGINT NOT NULL DEFAULT 1 CHECK (revision > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by UUID NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_by UUID NOT NULL,
    PRIMARY KEY (tenant_id, user_id),
    CHECK (jsonb_typeof(settings) = 'object')
);

CREATE INDEX IF NOT EXISTS user_profile_settings_user_idx
    ON star_identity.user_profile_settings(user_id);

CREATE OR REPLACE FUNCTION star_identity.bump_user_profile_settings_revision()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.revision := OLD.revision + 1;
    NEW.updated_at := NOW();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS user_profile_settings_bump_revision
    ON star_identity.user_profile_settings;
CREATE TRIGGER user_profile_settings_bump_revision
    BEFORE UPDATE OF settings, schema_version
    ON star_identity.user_profile_settings
    FOR EACH ROW
    EXECUTE FUNCTION star_identity.bump_user_profile_settings_revision();

DROP TRIGGER IF EXISTS user_profile_settings_auth_audit
    ON star_identity.user_profile_settings;
CREATE TRIGGER user_profile_settings_auth_audit
    AFTER INSERT OR UPDATE
    ON star_identity.user_profile_settings
    FOR EACH ROW
    EXECUTE FUNCTION star_identity.audit_auth_change();

DROP TRIGGER IF EXISTS user_profile_settings_no_delete
    ON star_identity.user_profile_settings;
CREATE TRIGGER user_profile_settings_no_delete
    BEFORE DELETE
    ON star_identity.user_profile_settings
    FOR EACH ROW
    EXECUTE FUNCTION star_identity.reject_auth_delete();

ALTER TABLE star_identity.user_profile_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE star_identity.user_profile_settings FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS user_profile_settings_actor_scope
    ON star_identity.user_profile_settings;
CREATE POLICY user_profile_settings_actor_scope
    ON star_identity.user_profile_settings
    USING (
        user_id = NULLIF(current_setting('app.current_actor_id', true), '')::UUID
        AND tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::UUID
    )
    WITH CHECK (
        user_id = NULLIF(current_setting('app.current_actor_id', true), '')::UUID
        AND tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::UUID
    );
