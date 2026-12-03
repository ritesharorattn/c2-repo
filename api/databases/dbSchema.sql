
-- =====================================================
-- 1. EXTENSIONS
-- =====================================================

CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pgcrypto;


-- =====================================================
-- 2. TEAMS
-- =====================================================

CREATE TABLE teams (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(100) NOT NULL UNIQUE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);


-- =====================================================
-- 3. USERS
-- =====================================================

CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(150) NOT NULL,
    email VARCHAR(255) NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);


-- =====================================================
-- 4. USER TEAMS
-- =====================================================

CREATE TABLE user_teams (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    team_id UUID NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ DEFAULT NOW(),

    PRIMARY KEY (user_id, team_id)
);


-- =====================================================
-- 5. API KEYS
-- =====================================================

CREATE TABLE api_keys (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    team_id UUID NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
    key_hash VARCHAR(255) NOT NULL UNIQUE,
    name VARCHAR(100),
    is_active BOOLEAN DEFAULT TRUE,
    expires_at TIMESTAMPTZ,
    last_used_at TIMESTAMPTZ,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);


-- =====================================================
-- 6. DOCUMENTS
-- =====================================================

CREATE TABLE documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title VARCHAR(255) NOT NULL,
    doc_code VARCHAR(100) NOT NULL UNIQUE,
    description TEXT,
    category VARCHAR(100),
    source_filename VARCHAR(255),
    access_scope VARCHAR(20) NOT NULL DEFAULT 'restricted'
        CHECK (access_scope IN ('all', 'restricted')),
    status VARCHAR(30) NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'archived')),
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);


-- =====================================================
-- 7. DOCUMENT VERSIONS
-- =====================================================

CREATE TABLE document_versions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    version VARCHAR(30) NOT NULL,
    effective_date DATE,
    status VARCHAR(30) NOT NULL DEFAULT 'draft'
        CHECK (status IN ('draft', 'current', 'superseded')),
    file_path TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),

    UNIQUE (document_id, version)
);


-- =====================================================
-- 8. DOCUMENT PERMISSIONS
-- =====================================================

CREATE TABLE document_permissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    team_id UUID NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
    can_view BOOLEAN NOT NULL DEFAULT FALSE,
    can_edit BOOLEAN NOT NULL DEFAULT FALSE,
    can_delete BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW(),

    UNIQUE (document_id, team_id)
);


-- =====================================================
-- 9. DOCUMENT TEAM ACCESS
-- =====================================================

CREATE TABLE document_team_access (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    team_id UUID NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ DEFAULT NOW(),

    UNIQUE (document_id, team_id)
);


-- =====================================================
-- 10. DOCUMENT SECTIONS
-- =====================================================

CREATE TABLE document_sections (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    version_id UUID NOT NULL REFERENCES document_versions(id) ON DELETE CASCADE,
    parent_section_id UUID REFERENCES document_sections(id) ON DELETE CASCADE,
    section_number VARCHAR(50),
    title VARCHAR(500) NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW()
);


-- =====================================================
-- 11. DOCUMENT CHUNKS
-- =====================================================

CREATE TABLE document_chunks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    section_id UUID NOT NULL REFERENCES document_sections(id) ON DELETE CASCADE,
    chunk_index INTEGER NOT NULL,
    content TEXT NOT NULL,
    embedding VECTOR(1536),
    token_count INTEGER,
    metadata JSONB DEFAULT '{}'::JSONB,
    created_at TIMESTAMPTZ DEFAULT NOW(),

    UNIQUE (section_id, chunk_index)
);


-- =====================================================
-- 12. AUDIT LOGS
-- =====================================================

CREATE TABLE audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    request_id UUID,
    client_id TEXT,
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    team_id UUID REFERENCES teams(id) ON DELETE SET NULL,
    api_key_id UUID REFERENCES api_keys(id) ON DELETE SET NULL,
    tool_name VARCHAR(100) NOT NULL,
    query_text TEXT,
    outcome VARCHAR(50) NOT NULL,
    duration_ms INTEGER,
    execution_time_ms INTEGER,
    created_at TIMESTAMPTZ DEFAULT NOW()
);


-- =====================================================
-- 13. INDEXES
-- =====================================================

-- Authentication
CREATE INDEX idx_api_keys_user_id
    ON api_keys(user_id);

CREATE INDEX idx_api_keys_team_id
    ON api_keys(team_id);

-- Documents
CREATE INDEX idx_documents_status
    ON documents(status);

CREATE INDEX idx_document_versions_document_id
    ON document_versions(document_id);

CREATE INDEX idx_document_versions_status
    ON document_versions(status);

-- Access control
CREATE INDEX idx_document_team_access_team
    ON document_team_access(team_id);

CREATE INDEX idx_document_permissions_team_document
    ON document_permissions(team_id, document_id);

-- Sections and chunks
CREATE INDEX idx_sections_version_id
    ON document_sections(version_id);

CREATE INDEX idx_chunks_section_id
    ON document_chunks(section_id);

-- Vector similarity search
CREATE INDEX idx_chunks_embedding
    ON document_chunks
    USING hnsw (embedding vector_cosine_ops);

-- Audit logs
CREATE INDEX idx_audit_logs_created_at
    ON audit_logs(created_at DESC);

CREATE INDEX idx_audit_logs_team_id
    ON audit_logs(team_id);

CREATE INDEX idx_audit_logs_request_id
    ON audit_logs(request_id);


-- =====================================================
-- 14. INITIAL TEAMS
-- =====================================================

INSERT INTO teams (name)
VALUES
    ('HR'),
    ('Finance'),
    ('Engineering'),
    ('Admin')
ON CONFLICT (name) DO NOTHING;


-- =====================================================
-- DONE
-- =====================================================
