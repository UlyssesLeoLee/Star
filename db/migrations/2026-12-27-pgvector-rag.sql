-- STAR Unified Vector & RAG Code Reuse Migration (PostgreSQL pgvector)
-- Requires PostgreSQL 15+ with pgvector extension installed.

CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS work_item_embeddings (
  work_item_id TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  project_id TEXT NOT NULL,
  work_item_key TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL DEFAULT '',
  dimension INTEGER NOT NULL DEFAULT 128 CHECK (dimension BETWEEN 16 AND 4096),
  embedding vector(128) NOT NULL,
  ext_embedding JSONB,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (tenant_id, work_item_id)
);

CREATE INDEX IF NOT EXISTS idx_work_item_embeddings_tenant_project
  ON work_item_embeddings (tenant_id, project_id);

CREATE INDEX IF NOT EXISTS idx_work_item_embeddings_hnsw
  ON work_item_embeddings USING hnsw (embedding vector_cosine_ops);

ALTER TABLE work_item_embeddings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS work_item_embeddings_tenant_isolation ON work_item_embeddings;
CREATE POLICY work_item_embeddings_tenant_isolation
  ON work_item_embeddings
  USING (tenant_id = current_setting('app.current_tenant_id', true))
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true));

CREATE TABLE IF NOT EXISTS rag_code_assets (
  asset_id TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  project_id TEXT NOT NULL DEFAULT '',
  work_item_id TEXT,
  work_item_key TEXT,
  title TEXT NOT NULL,
  language TEXT NOT NULL DEFAULT 'typescript',
  file_path TEXT,
  branch_name TEXT,
  snippet TEXT NOT NULL,
  tags TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  dimension INTEGER NOT NULL DEFAULT 128 CHECK (dimension BETWEEN 16 AND 4096),
  embedding vector(128) NOT NULL,
  ext_embedding JSONB,
  reuse_count INTEGER NOT NULL DEFAULT 0,
  verified BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (tenant_id, asset_id)
);

CREATE INDEX IF NOT EXISTS idx_rag_code_assets_tenant_project
  ON rag_code_assets (tenant_id, project_id);

CREATE INDEX IF NOT EXISTS idx_rag_code_assets_hnsw
  ON rag_code_assets USING hnsw (embedding vector_cosine_ops);

ALTER TABLE rag_code_assets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS rag_code_assets_tenant_isolation ON rag_code_assets;
CREATE POLICY rag_code_assets_tenant_isolation
  ON rag_code_assets
  USING (tenant_id = current_setting('app.current_tenant_id', true))
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true));
