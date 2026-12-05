-- @cypher schema=1 source_sha256=5f409d27c9736b397872be88d7c6ac154eddafee700d4906a30aad61114c2237
-- MERGE (self:File {path:"db/migrations/2026-12-05-memory-owner-storage.sql"})
-- MERGE (candidate:Table {id:"memory.user_global_candidate"})
-- MERGE (revision:Table {id:"memory.user_global_preference_revision"})
-- MERGE (receipt:Table {id:"memory.user_global_operation_receipt"})
-- MERGE (rejectionAudit:Table {id:"memory.user_global_operation_rejection_audit"})
-- MERGE (kind:Table {id:"memory.lookup_memory_kind"})
-- MERGE (operation:Table {id:"memory.lookup_user_global_operation"})
-- MERGE (candidateSingleUse:Config {id:"memory.user_global_preference_revision_source_candidate_once",kind:"unique_index"})
-- MERGE (catalogGuard:Symbol {id:"memory.guard_user_global_lookup_scd2",kind:"database_function"})
-- MERGE (reject:Symbol {id:"memory.reject_user_global_t_fact_mutation",kind:"function"})
-- MERGE (catalogGuard)-[:READS]->(kind)
-- MERGE (catalogGuard)-[:READS]->(operation)
-- MERGE (self)-[:WRITES]->(candidate)
-- MERGE (self)-[:WRITES]->(revision)
-- MERGE (self)-[:WRITES]->(receipt)
-- MERGE (self)-[:WRITES]->(rejectionAudit)
-- MERGE (self)-[:WRITES]->(kind)
-- MERGE (self)-[:WRITES]->(operation)
-- MERGE (candidate)-[:REFERENCES]->(kind)
-- MERGE (revision)-[:REFERENCES]->(kind)
-- MERGE (revision)-[:REFERENCES]->(receipt)
-- MERGE (receipt)-[:REFERENCES]->(operation)
-- MERGE (rejectionAudit)-[:REFERENCES]->(operation)
-- MERGE (rejectionAudit)-[:REFERENCES]->(receipt)
-- MERGE (self)-[:CONFIGURES]->(candidateSingleUse)
-- MERGE (self)-[:DEFINES]->(catalogGuard)
-- MERGE (self)-[:DEFINES]->(reject)
-- @endcypher
-- user-global is logically actor-owned. The physical tenant_id is only an
-- Identity home-tenant RLS partition and never grants actor authorization.
CREATE SCHEMA IF NOT EXISTS memory;

-- Global code catalogs contain no actor data. This slice makes them global
-- masters with actor+tenant-context-only SELECT policies; grants remain open.
CREATE TABLE IF NOT EXISTS memory.lookup_memory_kind (
    kind_code TEXT NOT NULL CHECK (length(btrim(kind_code)) > 0),
    version BIGINT NOT NULL CHECK (version > 0),
    generation BIGINT NOT NULL CHECK (generation > 0),
    display_label TEXT NOT NULL CHECK (length(btrim(display_label)) > 0),
    valid_from_ms BIGINT NOT NULL,
    valid_to_ms BIGINT,
    is_current BOOLEAN NOT NULL,
    created_by TEXT NOT NULL CHECK (length(btrim(created_by)) > 0),
    created_at_ms BIGINT NOT NULL,
    updated_by TEXT NOT NULL CHECK (length(btrim(updated_by)) > 0),
    updated_at_ms BIGINT NOT NULL,
    PRIMARY KEY (kind_code, version),
    UNIQUE (kind_code, generation),
    UNIQUE (kind_code, version, generation),
    CHECK (valid_to_ms IS NULL OR valid_to_ms > valid_from_ms),
    CHECK (
        (is_current AND valid_to_ms IS NULL)
        OR (NOT is_current AND valid_to_ms IS NOT NULL)
    ),
    CHECK (created_at_ms > 0 AND updated_at_ms >= created_at_ms)
);
CREATE UNIQUE INDEX IF NOT EXISTS lookup_memory_kind_one_current
    ON memory.lookup_memory_kind(kind_code) WHERE is_current;

CREATE TABLE IF NOT EXISTS memory.lookup_user_global_operation (
    operation_code TEXT NOT NULL CHECK (length(btrim(operation_code)) > 0),
    version BIGINT NOT NULL CHECK (version > 0),
    generation BIGINT NOT NULL CHECK (generation > 0),
    display_label TEXT NOT NULL CHECK (length(btrim(display_label)) > 0),
    valid_from_ms BIGINT NOT NULL,
    valid_to_ms BIGINT,
    is_current BOOLEAN NOT NULL,
    created_by TEXT NOT NULL CHECK (length(btrim(created_by)) > 0),
    created_at_ms BIGINT NOT NULL,
    updated_by TEXT NOT NULL CHECK (length(btrim(updated_by)) > 0),
    updated_at_ms BIGINT NOT NULL,
    PRIMARY KEY (operation_code, version),
    UNIQUE (operation_code, generation),
    UNIQUE (operation_code, version, generation),
    CHECK (valid_to_ms IS NULL OR valid_to_ms > valid_from_ms),
    CHECK (
        (is_current AND valid_to_ms IS NULL)
        OR (NOT is_current AND valid_to_ms IS NOT NULL)
    ),
    CHECK (created_at_ms > 0 AND updated_at_ms >= created_at_ms)
);
CREATE UNIQUE INDEX IF NOT EXISTS lookup_user_global_operation_one_current
    ON memory.lookup_user_global_operation(operation_code) WHERE is_current;

CREATE OR REPLACE FUNCTION memory.guard_user_global_lookup_scd2()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    code_column TEXT;
    catalog_code TEXT;
    max_version BIGINT;
    max_generation BIGINT;
    max_valid_from_ms BIGINT;
    max_valid_to_ms BIGINT;
    has_current BOOLEAN;
BEGIN
    IF TG_OP IN ('DELETE', 'TRUNCATE') THEN
        RAISE EXCEPTION 'memory lookup master facts cannot be physically deleted'
            USING ERRCODE = '23514';
    END IF;

    IF TG_OP = 'UPDATE' THEN
        IF (to_jsonb(NEW) - ARRAY['valid_to_ms', 'is_current', 'updated_by', 'updated_at_ms'])
               IS DISTINCT FROM
           (to_jsonb(OLD) - ARRAY['valid_to_ms', 'is_current', 'updated_by', 'updated_at_ms'])
           OR OLD.is_current IS NOT TRUE
           OR NEW.is_current IS NOT FALSE
           OR OLD.valid_to_ms IS NOT NULL
           OR NEW.valid_to_ms IS NULL
           OR NEW.valid_to_ms <= OLD.valid_from_ms
           OR NEW.updated_at_ms < OLD.updated_at_ms
           OR NEW.updated_at_ms < NEW.valid_to_ms
        THEN
            RAISE EXCEPTION 'memory lookup rows may only be closed once for SCD2'
                USING ERRCODE = '23514';
        END IF;
        RETURN NEW;
    END IF;

    IF TG_OP = 'INSERT' THEN
        code_column := CASE TG_TABLE_NAME
            WHEN 'lookup_memory_kind' THEN 'kind_code'
            WHEN 'lookup_user_global_operation' THEN 'operation_code'
            ELSE NULL
        END;
        IF code_column IS NULL THEN
            RAISE EXCEPTION 'unsupported memory lookup table: %', TG_TABLE_NAME
                USING ERRCODE = '23514';
        END IF;
        catalog_code := to_jsonb(NEW) ->> code_column;
        EXECUTE format(
            'SELECT max(version), max(generation), max(valid_from_ms), max(valid_to_ms), coalesce(bool_or(is_current), false) FROM %I.%I WHERE %I = $1',
            TG_TABLE_SCHEMA,
            TG_TABLE_NAME,
            code_column
        )
        INTO max_version, max_generation, max_valid_from_ms, max_valid_to_ms, has_current
        USING catalog_code;
        IF NEW.is_current IS NOT TRUE
           OR NEW.valid_to_ms IS NOT NULL
           OR (
               max_version IS NOT NULL
               AND (
                   NEW.version <= max_version
                   OR NEW.generation <= max_generation
                   OR NEW.valid_from_ms <= max_valid_from_ms
                   OR NEW.valid_from_ms < max_valid_to_ms
                   OR has_current
               )
           )
        THEN
            RAISE EXCEPTION 'memory lookup versions must advance the current SCD2 generation'
                USING ERRCODE = '23514';
        END IF;
        RETURN NEW;
    END IF;

    RAISE EXCEPTION 'unsupported memory lookup operation: %', TG_OP
        USING ERRCODE = '23514';
END;
$$;

DROP TRIGGER IF EXISTS lookup_memory_kind_scd2_guard
    ON memory.lookup_memory_kind;
CREATE TRIGGER lookup_memory_kind_scd2_guard
    BEFORE INSERT OR UPDATE OR DELETE ON memory.lookup_memory_kind
    FOR EACH ROW EXECUTE FUNCTION memory.guard_user_global_lookup_scd2();
DROP TRIGGER IF EXISTS lookup_memory_kind_no_truncate
    ON memory.lookup_memory_kind;
CREATE TRIGGER lookup_memory_kind_no_truncate
    BEFORE TRUNCATE ON memory.lookup_memory_kind
    FOR EACH STATEMENT EXECUTE FUNCTION memory.guard_user_global_lookup_scd2();

DROP TRIGGER IF EXISTS lookup_user_global_operation_scd2_guard
    ON memory.lookup_user_global_operation;
CREATE TRIGGER lookup_user_global_operation_scd2_guard
    BEFORE INSERT OR UPDATE OR DELETE ON memory.lookup_user_global_operation
    FOR EACH ROW EXECUTE FUNCTION memory.guard_user_global_lookup_scd2();
DROP TRIGGER IF EXISTS lookup_user_global_operation_no_truncate
    ON memory.lookup_user_global_operation;
CREATE TRIGGER lookup_user_global_operation_no_truncate
    BEFORE TRUNCATE ON memory.lookup_user_global_operation
    FOR EACH STATEMENT EXECUTE FUNCTION memory.guard_user_global_lookup_scd2();

INSERT INTO memory.lookup_memory_kind (
    kind_code, version, generation, display_label, valid_from_ms, valid_to_ms,
    is_current, created_by, created_at_ms, updated_by, updated_at_ms
)
SELECT
    'user', 1, 1, 'User preference',
    (EXTRACT(EPOCH FROM statement_timestamp()) * 1000)::BIGINT,
    NULL, TRUE, 'migration:2026-12-05-memory-owner-storage',
    (EXTRACT(EPOCH FROM statement_timestamp()) * 1000)::BIGINT,
    'migration:2026-12-05-memory-owner-storage',
    (EXTRACT(EPOCH FROM statement_timestamp()) * 1000)::BIGINT
WHERE NOT EXISTS (
    SELECT 1 FROM memory.lookup_memory_kind
    WHERE kind_code = 'user' AND version = 1
);
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM memory.lookup_memory_kind
        WHERE kind_code = 'user' AND version = 1 AND generation = 1
          AND display_label = 'User preference' AND is_current
          AND valid_to_ms IS NULL
    ) THEN
        RAISE EXCEPTION 'memory user kind catalog v1 is missing or mismatched';
    END IF;
END;
$$;

INSERT INTO memory.lookup_user_global_operation (
    operation_code, version, generation, display_label, valid_from_ms,
    valid_to_ms, is_current, created_by, created_at_ms, updated_by, updated_at_ms
)
SELECT
    'approve_promote', 1, 1, 'Approve and promote',
    (EXTRACT(EPOCH FROM statement_timestamp()) * 1000)::BIGINT,
    NULL, TRUE, 'migration:2026-12-05-memory-owner-storage',
    (EXTRACT(EPOCH FROM statement_timestamp()) * 1000)::BIGINT,
    'migration:2026-12-05-memory-owner-storage',
    (EXTRACT(EPOCH FROM statement_timestamp()) * 1000)::BIGINT
WHERE NOT EXISTS (
    SELECT 1 FROM memory.lookup_user_global_operation
    WHERE operation_code = 'approve_promote' AND version = 1
);
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM memory.lookup_user_global_operation
        WHERE operation_code = 'approve_promote' AND version = 1
          AND generation = 1 AND display_label = 'Approve and promote'
          AND is_current AND valid_to_ms IS NULL
    ) THEN
        RAISE EXCEPTION 'memory approve_promote operation catalog v1 is missing or mismatched';
    END IF;
END;
$$;

-- M catalogs are read-only through RLS. Seeding above occurs before RLS is
-- enabled; there is no application write policy or owner/BYPASSRLS assumption.
ALTER TABLE memory.lookup_memory_kind ENABLE ROW LEVEL SECURITY;
ALTER TABLE memory.lookup_memory_kind FORCE ROW LEVEL SECURITY;
ALTER TABLE memory.lookup_user_global_operation ENABLE ROW LEVEL SECURITY;
ALTER TABLE memory.lookup_user_global_operation FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS lookup_memory_kind_context_read
    ON memory.lookup_memory_kind;
CREATE POLICY lookup_memory_kind_context_read
    ON memory.lookup_memory_kind
    FOR SELECT
    USING (
        NULLIF(current_setting('app.actor_id', TRUE), '')::UUID IS NOT NULL
        AND NULLIF(current_setting('app.tenant_id', TRUE), '')::UUID IS NOT NULL
        AND NULLIF(current_setting('app.actor_id', TRUE), '')::UUID
            <> '00000000-0000-0000-0000-000000000000'::UUID
        AND NULLIF(current_setting('app.tenant_id', TRUE), '')::UUID
            <> '00000000-0000-0000-0000-000000000000'::UUID
    );

DROP POLICY IF EXISTS lookup_user_global_operation_context_read
    ON memory.lookup_user_global_operation;
CREATE POLICY lookup_user_global_operation_context_read
    ON memory.lookup_user_global_operation
    FOR SELECT
    USING (
        NULLIF(current_setting('app.actor_id', TRUE), '')::UUID IS NOT NULL
        AND NULLIF(current_setting('app.tenant_id', TRUE), '')::UUID IS NOT NULL
        AND NULLIF(current_setting('app.actor_id', TRUE), '')::UUID
            <> '00000000-0000-0000-0000-000000000000'::UUID
        AND NULLIF(current_setting('app.tenant_id', TRUE), '')::UUID
            <> '00000000-0000-0000-0000-000000000000'::UUID
    );

CREATE TABLE IF NOT EXISTS memory.user_global_candidate (
    tenant_id UUID NOT NULL,
    actor_id UUID NOT NULL,
    candidate_id UUID NOT NULL,
    memory_kind_code TEXT NOT NULL CHECK (memory_kind_code = 'user'),
    memory_kind_version BIGINT NOT NULL CHECK (memory_kind_version > 0),
    memory_kind_generation BIGINT NOT NULL CHECK (memory_kind_generation > 0),
    payload_reference TEXT NOT NULL CHECK (length(btrim(payload_reference)) > 0),
    content_digest BYTEA NOT NULL CHECK (octet_length(content_digest) = 32),
    payload_bytes INTEGER NOT NULL CHECK (payload_bytes > 0),
    retention_period_seconds BIGINT NOT NULL CHECK (retention_period_seconds > 0),
    expires_at_ms BIGINT NOT NULL,
    created_by UUID NOT NULL,
    created_at_ms BIGINT NOT NULL,
    PRIMARY KEY (tenant_id, candidate_id),
    FOREIGN KEY (memory_kind_code, memory_kind_version, memory_kind_generation)
        REFERENCES memory.lookup_memory_kind(kind_code, version, generation)
        ON DELETE RESTRICT,
    CHECK (tenant_id <> '00000000-0000-0000-0000-000000000000'::UUID),
    CHECK (actor_id <> '00000000-0000-0000-0000-000000000000'::UUID),
    CHECK (created_by = actor_id),
    CHECK (expires_at_ms > created_at_ms)
);
CREATE INDEX IF NOT EXISTS user_global_candidate_actor_expiry
    ON memory.user_global_candidate(tenant_id, actor_id, expires_at_ms);

CREATE TABLE IF NOT EXISTS memory.user_global_operation_receipt (
    tenant_id UUID NOT NULL,
    receipt_id UUID NOT NULL,
    request_id UUID NOT NULL,
    request_digest BYTEA NOT NULL CHECK (octet_length(request_digest) = 32),
    operation_code TEXT NOT NULL CHECK (operation_code = 'approve_promote'),
    operation_version BIGINT NOT NULL CHECK (operation_version > 0),
    operation_generation BIGINT NOT NULL CHECK (operation_generation > 0),
    actor_id UUID NOT NULL,
    expected_revision BIGINT NOT NULL CHECK (expected_revision >= 0),
    result_revision BIGINT NOT NULL CHECK (result_revision > 0),
    result_digest BYTEA NOT NULL CHECK (octet_length(result_digest) = 32),
    home_tenant_mapping_receipt_id UUID NOT NULL,
    home_tenant_mapping_digest BYTEA NOT NULL CHECK (octet_length(home_tenant_mapping_digest) = 32),
    home_tenant_generation BIGINT NOT NULL CHECK (home_tenant_generation > 0),
    actor_authorization_receipt_id UUID NOT NULL,
    actor_authorization_digest BYTEA NOT NULL CHECK (octet_length(actor_authorization_digest) = 32),
    actor_authorization_generation BIGINT NOT NULL CHECK (actor_authorization_generation > 0),
    context_tenant_id UUID,
    policy_version TEXT NOT NULL CHECK (length(btrim(policy_version)) > 0),
    policy_digest BYTEA NOT NULL CHECK (octet_length(policy_digest) = 32),
    confirmed_candidate_id UUID NOT NULL,
    confirmed_content_digest BYTEA NOT NULL CHECK (octet_length(confirmed_content_digest) = 32),
    confirmed_by_actor_id UUID NOT NULL,
    confirmed_at_ms BIGINT NOT NULL,
    created_at_ms BIGINT NOT NULL,
    PRIMARY KEY (tenant_id, receipt_id),
    UNIQUE (tenant_id, request_id),
    UNIQUE (tenant_id, actor_id, request_id),
    FOREIGN KEY (operation_code, operation_version, operation_generation)
        REFERENCES memory.lookup_user_global_operation(operation_code, version, generation)
        ON DELETE RESTRICT,
    CHECK (tenant_id <> '00000000-0000-0000-0000-000000000000'::UUID),
    CHECK (actor_id <> '00000000-0000-0000-0000-000000000000'::UUID),
    CHECK (confirmed_by_actor_id = actor_id)
);
CREATE INDEX IF NOT EXISTS user_global_receipt_actor_created
    ON memory.user_global_operation_receipt(tenant_id, actor_id, created_at_ms DESC);

CREATE TABLE IF NOT EXISTS memory.user_global_operation_rejection_audit (
    tenant_id UUID NOT NULL,
    actor_id UUID NOT NULL,
    request_id UUID NOT NULL,
    request_digest BYTEA NOT NULL CHECK (octet_length(request_digest) = 32),
    operation_code TEXT NOT NULL CHECK (operation_code = 'approve_promote'),
    operation_version BIGINT NOT NULL CHECK (operation_version > 0),
    operation_generation BIGINT NOT NULL CHECK (operation_generation > 0),
    candidate_id UUID NOT NULL,
    candidate_digest BYTEA NOT NULL CHECK (octet_length(candidate_digest) = 32),
    consumed_request_id UUID NOT NULL,
    home_tenant_mapping_receipt_id UUID NOT NULL,
    home_tenant_mapping_digest BYTEA NOT NULL CHECK (octet_length(home_tenant_mapping_digest) = 32),
    home_tenant_generation BIGINT NOT NULL CHECK (home_tenant_generation > 0),
    actor_authorization_receipt_id UUID NOT NULL,
    actor_authorization_digest BYTEA NOT NULL CHECK (octet_length(actor_authorization_digest) = 32),
    actor_authorization_generation BIGINT NOT NULL CHECK (actor_authorization_generation > 0),
    context_tenant_id UUID,
    policy_version TEXT NOT NULL CHECK (length(btrim(policy_version)) > 0),
    policy_digest BYTEA NOT NULL CHECK (octet_length(policy_digest) = 32),
    confirmed_by_actor_id UUID NOT NULL,
    confirmed_at_ms BIGINT NOT NULL CHECK (confirmed_at_ms > 0),
    rejection_code TEXT NOT NULL CHECK (rejection_code = 'candidate_already_consumed'),
    created_at_ms BIGINT NOT NULL CHECK (created_at_ms > 0),
    PRIMARY KEY (tenant_id, actor_id, request_id),
    FOREIGN KEY (operation_code, operation_version, operation_generation)
        REFERENCES memory.lookup_user_global_operation(operation_code, version, generation)
        ON DELETE RESTRICT,
    FOREIGN KEY (tenant_id, actor_id, consumed_request_id)
        REFERENCES memory.user_global_operation_receipt(tenant_id, actor_id, request_id)
        ON DELETE RESTRICT,
    CHECK (tenant_id <> '00000000-0000-0000-0000-000000000000'::UUID),
    CHECK (actor_id <> '00000000-0000-0000-0000-000000000000'::UUID),
    CHECK (request_id <> consumed_request_id),
    CHECK (confirmed_by_actor_id = actor_id)
);
CREATE INDEX IF NOT EXISTS user_global_rejection_audit_actor_created
    ON memory.user_global_operation_rejection_audit(tenant_id, actor_id, created_at_ms DESC);

CREATE TABLE IF NOT EXISTS memory.user_global_preference_revision (
    tenant_id UUID NOT NULL,
    actor_id UUID NOT NULL,
    memory_id UUID NOT NULL,
    revision BIGINT NOT NULL CHECK (revision > 0),
    memory_kind_code TEXT NOT NULL CHECK (memory_kind_code = 'user'),
    memory_kind_version BIGINT NOT NULL CHECK (memory_kind_version > 0),
    memory_kind_generation BIGINT NOT NULL CHECK (memory_kind_generation > 0),
    payload_reference TEXT NOT NULL CHECK (length(btrim(payload_reference)) > 0),
    content_digest BYTEA NOT NULL CHECK (octet_length(content_digest) = 32),
    source_candidate_id UUID NOT NULL,
    policy_version TEXT NOT NULL CHECK (length(btrim(policy_version)) > 0),
    commit_request_id UUID NOT NULL,
    created_by UUID NOT NULL,
    created_at_ms BIGINT NOT NULL,
    PRIMARY KEY (tenant_id, actor_id, memory_id, revision),
    FOREIGN KEY (memory_kind_code, memory_kind_version, memory_kind_generation)
        REFERENCES memory.lookup_memory_kind(kind_code, version, generation)
        ON DELETE RESTRICT,
    FOREIGN KEY (tenant_id, actor_id, commit_request_id)
        REFERENCES memory.user_global_operation_receipt(tenant_id, actor_id, request_id)
        ON DELETE RESTRICT,
    CHECK (tenant_id <> '00000000-0000-0000-0000-000000000000'::UUID),
    CHECK (actor_id <> '00000000-0000-0000-0000-000000000000'::UUID),
    CHECK (memory_id <> '00000000-0000-0000-0000-000000000000'::UUID),
    CHECK (created_by = actor_id)
);
CREATE INDEX IF NOT EXISTS user_global_revision_actor_memory
    ON memory.user_global_preference_revision(tenant_id, actor_id, memory_id, revision DESC);

DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM memory.user_global_preference_revision
        GROUP BY tenant_id, actor_id, source_candidate_id
        HAVING count(*) > 1
    ) THEN
        RAISE EXCEPTION 'duplicate user-global source candidates require owner review before single-use index';
    END IF;
END;
$$;
CREATE UNIQUE INDEX IF NOT EXISTS user_global_preference_revision_source_candidate_once
    ON memory.user_global_preference_revision(tenant_id, actor_id, source_candidate_id);

CREATE OR REPLACE FUNCTION memory.reject_user_global_t_fact_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'memory user-global transaction facts are append-only'
        USING ERRCODE = '23514';
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS user_global_receipt_no_update_delete
    ON memory.user_global_operation_receipt;
CREATE TRIGGER user_global_receipt_no_update_delete
    BEFORE UPDATE OR DELETE ON memory.user_global_operation_receipt
    FOR EACH ROW EXECUTE FUNCTION memory.reject_user_global_t_fact_mutation();
DROP TRIGGER IF EXISTS user_global_receipt_no_truncate
    ON memory.user_global_operation_receipt;
CREATE TRIGGER user_global_receipt_no_truncate
    BEFORE TRUNCATE ON memory.user_global_operation_receipt
    FOR EACH STATEMENT EXECUTE FUNCTION memory.reject_user_global_t_fact_mutation();
DROP TRIGGER IF EXISTS user_global_rejection_audit_no_update_delete
    ON memory.user_global_operation_rejection_audit;
CREATE TRIGGER user_global_rejection_audit_no_update_delete
    BEFORE UPDATE OR DELETE ON memory.user_global_operation_rejection_audit
    FOR EACH ROW EXECUTE FUNCTION memory.reject_user_global_t_fact_mutation();
DROP TRIGGER IF EXISTS user_global_rejection_audit_no_truncate
    ON memory.user_global_operation_rejection_audit;
CREATE TRIGGER user_global_rejection_audit_no_truncate
    BEFORE TRUNCATE ON memory.user_global_operation_rejection_audit
    FOR EACH STATEMENT EXECUTE FUNCTION memory.reject_user_global_t_fact_mutation();
DROP TRIGGER IF EXISTS user_global_revision_no_update_delete
    ON memory.user_global_preference_revision;
CREATE TRIGGER user_global_revision_no_update_delete
    BEFORE UPDATE OR DELETE ON memory.user_global_preference_revision
    FOR EACH ROW EXECUTE FUNCTION memory.reject_user_global_t_fact_mutation();
DROP TRIGGER IF EXISTS user_global_revision_no_truncate
    ON memory.user_global_preference_revision;
CREATE TRIGGER user_global_revision_no_truncate
    BEFORE TRUNCATE ON memory.user_global_preference_revision
    FOR EACH STATEMENT EXECUTE FUNCTION memory.reject_user_global_t_fact_mutation();

REVOKE UPDATE, DELETE, TRUNCATE
    ON TABLE memory.user_global_operation_receipt,
             memory.user_global_operation_rejection_audit,
             memory.user_global_preference_revision,
             memory.lookup_memory_kind,
             memory.lookup_user_global_operation
    FROM PUBLIC;

ALTER TABLE memory.user_global_candidate ENABLE ROW LEVEL SECURITY;
ALTER TABLE memory.user_global_candidate FORCE ROW LEVEL SECURITY;
ALTER TABLE memory.user_global_operation_receipt ENABLE ROW LEVEL SECURITY;
ALTER TABLE memory.user_global_operation_receipt FORCE ROW LEVEL SECURITY;
ALTER TABLE memory.user_global_operation_rejection_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE memory.user_global_operation_rejection_audit FORCE ROW LEVEL SECURITY;
ALTER TABLE memory.user_global_preference_revision ENABLE ROW LEVEL SECURITY;
ALTER TABLE memory.user_global_preference_revision FORCE ROW LEVEL SECURITY;

-- Actor-owned facts also require context and actor equality, unlike the
-- global M catalogs above, which expose only a context-gated SELECT policy.

DROP POLICY IF EXISTS user_global_candidate_actor_home_tenant
    ON memory.user_global_candidate;
CREATE POLICY user_global_candidate_actor_home_tenant
    ON memory.user_global_candidate
    FOR ALL
    USING (
        tenant_id = NULLIF(current_setting('app.tenant_id', TRUE), '')::UUID
        AND actor_id = NULLIF(current_setting('app.actor_id', TRUE), '')::UUID
    )
    WITH CHECK (
        tenant_id = NULLIF(current_setting('app.tenant_id', TRUE), '')::UUID
        AND actor_id = NULLIF(current_setting('app.actor_id', TRUE), '')::UUID
    );

DROP POLICY IF EXISTS user_global_receipt_actor_home_tenant
    ON memory.user_global_operation_receipt;
CREATE POLICY user_global_receipt_actor_home_tenant
    ON memory.user_global_operation_receipt
    FOR ALL
    USING (
        tenant_id = NULLIF(current_setting('app.tenant_id', TRUE), '')::UUID
        AND actor_id = NULLIF(current_setting('app.actor_id', TRUE), '')::UUID
    )
    WITH CHECK (
        tenant_id = NULLIF(current_setting('app.tenant_id', TRUE), '')::UUID
        AND actor_id = NULLIF(current_setting('app.actor_id', TRUE), '')::UUID
    );

DROP POLICY IF EXISTS user_global_rejection_audit_actor_home_tenant
    ON memory.user_global_operation_rejection_audit;
CREATE POLICY user_global_rejection_audit_actor_home_tenant
    ON memory.user_global_operation_rejection_audit
    FOR ALL
    USING (
        tenant_id = NULLIF(current_setting('app.tenant_id', TRUE), '')::UUID
        AND actor_id = NULLIF(current_setting('app.actor_id', TRUE), '')::UUID
    )
    WITH CHECK (
        tenant_id = NULLIF(current_setting('app.tenant_id', TRUE), '')::UUID
        AND actor_id = NULLIF(current_setting('app.actor_id', TRUE), '')::UUID
    );

DROP POLICY IF EXISTS user_global_revision_actor_home_tenant
    ON memory.user_global_preference_revision;
CREATE POLICY user_global_revision_actor_home_tenant
    ON memory.user_global_preference_revision
    FOR ALL
    USING (
        tenant_id = NULLIF(current_setting('app.tenant_id', TRUE), '')::UUID
        AND actor_id = NULLIF(current_setting('app.actor_id', TRUE), '')::UUID
    )
    WITH CHECK (
        tenant_id = NULLIF(current_setting('app.tenant_id', TRUE), '')::UUID
        AND actor_id = NULLIF(current_setting('app.actor_id', TRUE), '')::UUID
    );
