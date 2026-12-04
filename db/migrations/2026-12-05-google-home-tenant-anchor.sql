-- @cypher schema=1 source_sha256=c9dc19db908b4b4727dcfcf82244826eefb1778824b5b84c8e616a8f264e4274
-- MERGE (self:File {path:"db/migrations/2026-12-05-google-home-tenant-anchor.sql"})
-- MERGE (identityPeople:Table {id:"star_identity.identity_people"})
-- MERGE (anchorGuard:Symbol {id:"db/migrations/2026-12-05-google-home-tenant-anchor.sql::reject_home_tenant_anchor_mutation",kind:"function"})
-- MERGE (self)-[:WRITES]->(identityPeople)
-- MERGE (self)-[:DEFINES]->(anchorGuard)
-- @endcypher
-- Establishes an immutable identity-owner mapping anchor; it is not an authorization grant.
ALTER TABLE star_identity.identity_people ADD COLUMN IF NOT EXISTS home_tenant_generation BIGINT NOT NULL DEFAULT 1 CHECK (home_tenant_generation > 0);
COMMENT ON COLUMN star_identity.identity_people.home_tenant_generation IS 'Immutable positive generation for the user-global home-tenant mapping; not an authorization grant.';
CREATE OR REPLACE FUNCTION star_identity.reject_home_tenant_anchor_mutation() RETURNS TRIGGER LANGUAGE plpgsql AS $$ BEGIN IF NEW.home_tenant_id IS DISTINCT FROM OLD.home_tenant_id OR NEW.home_tenant_generation IS DISTINCT FROM OLD.home_tenant_generation THEN RAISE EXCEPTION 'identity home-tenant anchor is immutable' USING ERRCODE='23514'; END IF; RETURN NEW; END; $$;
DROP TRIGGER IF EXISTS identity_people_home_tenant_anchor_immutable ON star_identity.identity_people;
CREATE TRIGGER identity_people_home_tenant_anchor_immutable BEFORE UPDATE OF home_tenant_id, home_tenant_generation ON star_identity.identity_people FOR EACH ROW EXECUTE FUNCTION star_identity.reject_home_tenant_anchor_mutation();
