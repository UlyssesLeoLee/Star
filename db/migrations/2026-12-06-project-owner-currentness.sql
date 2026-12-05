-- Canonical Project identity and per-actor current authorization facts.
-- This migration intentionally does not backfill permission.project_role_binding:
-- that legacy table has no FK to a canonical Project identity and cannot establish
-- a trustworthy inventory or owner-issued authorization generation.
-- No production role names or grants are declared here; deployment owner/runtime
-- role assignments remain OPEN pending the target database contract.
--
-- W/T/M classification:
--   M: owner_bootstrap_state, project_identity_key, project_identity_revision,
--      project_authorization_revision, repository_association_revision (SCD2).
--   T: project_audit_event (append-only audit fact).
--   W: none; no short-lived operational/work table is introduced.

CREATE SCHEMA IF NOT EXISTS project_owner;

-- Bootstrap is intentionally pending because no trusted legacy Project inventory
-- or authorization source has been selected. Empty owner tables are not proof that
-- the canonical owner has been initialized.
CREATE TABLE project_owner.owner_bootstrap_state (
    singleton BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (singleton IS TRUE),
    status TEXT NOT NULL CHECK (status IN ('bootstrap_required', 'ready')),
    source_revision TEXT,
    completed_at TIMESTAMPTZ,
    CHECK (
        (status = 'bootstrap_required' AND source_revision IS NULL AND completed_at IS NULL)
        OR (status = 'ready' AND source_revision IS NOT NULL AND completed_at IS NOT NULL)
    )
);

INSERT INTO project_owner.owner_bootstrap_state (singleton, status)
VALUES (TRUE, 'bootstrap_required')
ON CONFLICT (singleton) DO NOTHING;

CREATE TABLE project_owner.project_identity_key (
    tenant_id UUID NOT NULL CHECK (tenant_id <> '00000000-0000-0000-0000-000000000000'),
    project_id UUID NOT NULL CHECK (project_id <> '00000000-0000-0000-0000-000000000000'),
    created_by_actor_id UUID NOT NULL CHECK (created_by_actor_id <> '00000000-0000-0000-0000-000000000000'),
    created_at TIMESTAMPTZ NOT NULL DEFAULT transaction_timestamp(),
    PRIMARY KEY (tenant_id, project_id)
);

CREATE TABLE project_owner.project_identity_revision (
    tenant_id UUID NOT NULL,
    project_id UUID NOT NULL,
    identity_revision BIGINT NOT NULL CHECK (identity_revision > 0),
    display_name TEXT NOT NULL CHECK (length(btrim(display_name)) BETWEEN 1 AND 200),
    status TEXT NOT NULL CHECK (status IN ('active', 'inactive')),
    changed_by_actor_id UUID NOT NULL CHECK (changed_by_actor_id <> '00000000-0000-0000-0000-000000000000'),
    valid_from TIMESTAMPTZ NOT NULL DEFAULT transaction_timestamp(),
    valid_to TIMESTAMPTZ,
    PRIMARY KEY (tenant_id, project_id, identity_revision),
    FOREIGN KEY (tenant_id, project_id)
        REFERENCES project_owner.project_identity_key (tenant_id, project_id),
    CHECK (valid_to IS NULL OR valid_to >= valid_from)
);

CREATE UNIQUE INDEX uq_project_identity_revision_current
    ON project_owner.project_identity_revision (tenant_id, project_id)
    WHERE valid_to IS NULL;

CREATE TABLE project_owner.project_authorization_revision (
    tenant_id UUID NOT NULL,
    project_id UUID NOT NULL,
    actor_id UUID NOT NULL CHECK (actor_id <> '00000000-0000-0000-0000-000000000000'),
    authorization_generation BIGINT NOT NULL CHECK (authorization_generation > 0),
    status TEXT NOT NULL CHECK (status IN ('active', 'revoked')),
    role TEXT NOT NULL CHECK (role IN ('viewer', 'developer', 'project_admin')),
    capabilities TEXT[] NOT NULL DEFAULT '{}',
    granted_by_actor_id UUID NOT NULL CHECK (granted_by_actor_id <> '00000000-0000-0000-0000-000000000000'),
    valid_from TIMESTAMPTZ NOT NULL DEFAULT transaction_timestamp(),
    valid_to TIMESTAMPTZ,
    PRIMARY KEY (tenant_id, project_id, actor_id, authorization_generation),
    FOREIGN KEY (tenant_id, project_id)
        REFERENCES project_owner.project_identity_key (tenant_id, project_id),
    CHECK (valid_to IS NULL OR valid_to >= valid_from),
    CHECK (capabilities <@ ARRAY['project:read', 'project:write']::TEXT[]),
    CHECK (status <> 'active' OR cardinality(capabilities) > 0),
    CHECK (role <> 'viewer' OR NOT ('project:write' = ANY(capabilities))),
    CHECK (status <> 'revoked' OR cardinality(capabilities) = 0)
);

CREATE UNIQUE INDEX uq_project_authorization_revision_current_actor
    ON project_owner.project_authorization_revision (tenant_id, project_id, actor_id)
    WHERE valid_to IS NULL;
CREATE INDEX idx_project_authorization_revision_current_actor
    ON project_owner.project_authorization_revision (tenant_id, actor_id, project_id)
    WHERE valid_to IS NULL AND status = 'active';

CREATE TABLE project_owner.repository_association_revision (
    tenant_id UUID NOT NULL,
    project_id UUID NOT NULL,
    association_id UUID NOT NULL CHECK (association_id <> '00000000-0000-0000-0000-000000000000'),
    repository_id UUID NOT NULL CHECK (repository_id <> '00000000-0000-0000-0000-000000000000'),
    association_revision BIGINT NOT NULL CHECK (association_revision > 0),
    status TEXT NOT NULL CHECK (status IN ('active', 'retiring', 'retired')),
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    changed_by_actor_id UUID NOT NULL CHECK (changed_by_actor_id <> '00000000-0000-0000-0000-000000000000'),
    valid_from TIMESTAMPTZ NOT NULL DEFAULT transaction_timestamp(),
    valid_to TIMESTAMPTZ,
    PRIMARY KEY (tenant_id, project_id, association_id, association_revision),
    FOREIGN KEY (tenant_id, project_id)
        REFERENCES project_owner.project_identity_key (tenant_id, project_id),
    CHECK (valid_to IS NULL OR valid_to >= valid_from),
    CHECK (status = 'active' OR NOT is_default)
);

CREATE UNIQUE INDEX uq_project_repository_association_revision_current
    ON project_owner.repository_association_revision
       (tenant_id, project_id, association_id)
    WHERE valid_to IS NULL;
CREATE UNIQUE INDEX uq_project_repository_association_default_current
    ON project_owner.repository_association_revision (tenant_id, project_id)
    WHERE valid_to IS NULL AND status = 'active' AND is_default;
CREATE INDEX idx_project_repository_association_current
    ON project_owner.repository_association_revision (tenant_id, project_id, repository_id)
    WHERE valid_to IS NULL AND status = 'active';

CREATE TABLE project_owner.project_audit_event (
    event_id UUID PRIMARY KEY CHECK (event_id <> '00000000-0000-0000-0000-000000000000'),
    tenant_id UUID NOT NULL,
    project_id UUID NOT NULL,
    actor_id UUID NOT NULL CHECK (actor_id <> '00000000-0000-0000-0000-000000000000'),
    event_type TEXT NOT NULL CHECK (event_type IN (
        'project_created', 'project_revised', 'authorization_granted',
        'authorization_revoked', 'repository_associated', 'repository_revised'
    )),
    owner_api_version SMALLINT NOT NULL CHECK (owner_api_version = 1),
    owner_revision BIGINT NOT NULL CHECK (owner_revision > 0),
    correlation_id UUID NOT NULL CHECK (correlation_id <> '00000000-0000-0000-0000-000000000000'),
    occurred_at TIMESTAMPTZ NOT NULL DEFAULT transaction_timestamp(),
    FOREIGN KEY (tenant_id, project_id)
        REFERENCES project_owner.project_identity_key (tenant_id, project_id)
);

CREATE OR REPLACE FUNCTION project_owner.reject_versioned_fact_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'Project Owner master facts cannot be deleted';
    END IF;
    IF OLD.valid_to IS NOT NULL
       OR NEW.valid_to IS NULL
       OR (to_jsonb(NEW) - 'valid_to') IS DISTINCT FROM (to_jsonb(OLD) - 'valid_to') THEN
        RAISE EXCEPTION 'Project Owner SCD2 rows may only be closed once';
    END IF;
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION project_owner.reject_immutable_fact_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'Project Owner immutable facts cannot be updated or deleted';
    RETURN NULL;
END;
$$;

CREATE TRIGGER project_identity_key_immutable
    BEFORE UPDATE OR DELETE ON project_owner.project_identity_key
    FOR EACH ROW EXECUTE FUNCTION project_owner.reject_immutable_fact_mutation();
CREATE TRIGGER project_identity_revision_scd2
    BEFORE UPDATE OR DELETE ON project_owner.project_identity_revision
    FOR EACH ROW EXECUTE FUNCTION project_owner.reject_versioned_fact_mutation();
CREATE TRIGGER project_authorization_revision_scd2
    BEFORE UPDATE OR DELETE ON project_owner.project_authorization_revision
    FOR EACH ROW EXECUTE FUNCTION project_owner.reject_versioned_fact_mutation();
CREATE TRIGGER repository_association_revision_scd2
    BEFORE UPDATE OR DELETE ON project_owner.repository_association_revision
    FOR EACH ROW EXECUTE FUNCTION project_owner.reject_versioned_fact_mutation();
CREATE TRIGGER project_audit_event_immutable
    BEFORE UPDATE OR DELETE ON project_owner.project_audit_event
    FOR EACH ROW EXECUTE FUNCTION project_owner.reject_immutable_fact_mutation();

DO $$
DECLARE
    table_name TEXT;
BEGIN
    FOREACH table_name IN ARRAY ARRAY[
        'project_identity_key', 'project_identity_revision',
        'project_authorization_revision', 'repository_association_revision',
        'project_audit_event'
    ] LOOP
        EXECUTE format('ALTER TABLE project_owner.%I ENABLE ROW LEVEL SECURITY', table_name);
        EXECUTE format('ALTER TABLE project_owner.%I FORCE ROW LEVEL SECURITY', table_name);
        EXECUTE format('CREATE POLICY %I ON project_owner.%I FOR ALL USING (tenant_id = NULLIF(current_setting(''app.tenant_id'', true), '''')::UUID) WITH CHECK (tenant_id = NULLIF(current_setting(''app.tenant_id'', true), '''')::UUID)', table_name || '_tenant_isolation', table_name);
    END LOOP;
END;
$$;

-- Runtime may observe the global readiness bit but receives no mutation policy.
-- A future trusted bootstrap operation must be designed and reviewed separately.
ALTER TABLE project_owner.owner_bootstrap_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE project_owner.owner_bootstrap_state FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_bootstrap_state_read
    ON project_owner.owner_bootstrap_state
    FOR SELECT
    USING (singleton IS TRUE);

COMMENT ON TABLE project_owner.project_identity_key IS
    'M: immutable canonical Project identity key owned by Project Owner; no backfill is inferred from legacy membership.';
COMMENT ON TABLE project_owner.project_identity_revision IS
    'M/SCD2: canonical Project identity revisions. Currentness is the open valid_to row.';
COMMENT ON TABLE project_owner.project_authorization_revision IS
    'M/SCD2: direct actor-to-Project capability facts. Tenant membership and JWT snapshots are not grants.';
COMMENT ON TABLE project_owner.repository_association_revision IS
    'M/SCD2: optional 0..N Repository associations; Repository identity remains SCM-owned; default is metadata only.';
COMMENT ON TABLE project_owner.project_audit_event IS
    'T/append-only: canonical Project identity, authorization, and Repository association owner events.';
COMMENT ON COLUMN project_owner.project_authorization_revision.authorization_generation IS
    'Monotonic per actor/Project currentness generation; a new grant/revocation must close the old row and append a greater generation.';
COMMENT ON COLUMN project_owner.repository_association_revision.is_default IS
    'Optional UI selection metadata only; never an ACL or implicit Run binding.';
COMMENT ON TABLE project_owner.owner_bootstrap_state IS
    'M/bootstrap control: starts bootstrap_required; missing or pending state fails all Project Owner reads closed until a trusted inventory/backfill protocol exists.';
