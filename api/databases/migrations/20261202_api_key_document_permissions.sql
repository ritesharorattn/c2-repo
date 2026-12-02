CREATE TABLE IF NOT EXISTS teams (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(100) NOT NULL UNIQUE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE users
    ADD COLUMN IF NOT EXISTS name VARCHAR(150),
    ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'users'
          AND column_name = 'full_name'
    ) THEN
        EXECUTE 'UPDATE users SET name = full_name WHERE name IS NULL';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'users'
          AND column_name = 'status'
    ) THEN
        EXECUTE 'UPDATE users SET is_active = (status = ''Active'')';
    END IF;
END
$$;

UPDATE users
SET name = COALESCE(name, email)
WHERE name IS NULL;

ALTER TABLE users
    ALTER COLUMN name SET NOT NULL;

CREATE TABLE IF NOT EXISTS user_teams (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    team_id UUID NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    PRIMARY KEY (user_id, team_id)
);

DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'users'
          AND column_name = 'role_code'
    ) THEN
        EXECUTE '
            INSERT INTO teams (name)
            SELECT role_name
            FROM (
                SELECT DISTINCT ON (lower(role_code)) role_code AS role_name
                FROM users
                WHERE role_code IS NOT NULL AND btrim(role_code) <> ''''
                ORDER BY lower(role_code), role_code
            ) AS legacy_roles
            WHERE NOT EXISTS (
                SELECT 1
                FROM teams
                WHERE lower(teams.name) = lower(legacy_roles.role_name)
            )
            ON CONFLICT (name) DO NOTHING
        ';
        EXECUTE '
            INSERT INTO user_teams (user_id, team_id)
            SELECT owner.id, team.id
            FROM users AS owner
            JOIN teams AS team
              ON lower(team.name) = lower(owner.role_code)
            WHERE owner.role_code IS NOT NULL
            ON CONFLICT (user_id, team_id) DO NOTHING
        ';
    END IF;
END
$$;

CREATE TABLE IF NOT EXISTS api_keys (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    team_id UUID NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
    key_hash VARCHAR(255) NOT NULL UNIQUE,
    name VARCHAR(100),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    expires_at TIMESTAMPTZ,
    last_used_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_api_keys_user_id ON api_keys(user_id);
CREATE INDEX IF NOT EXISTS idx_api_keys_team_id ON api_keys(team_id);

ALTER TABLE api_keys
    ADD COLUMN IF NOT EXISTS revoked_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS document_permissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    team_id UUID NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
    can_view BOOLEAN NOT NULL DEFAULT FALSE,
    can_edit BOOLEAN NOT NULL DEFAULT FALSE,
    can_delete BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (document_id, team_id)
);

CREATE INDEX IF NOT EXISTS idx_document_permissions_team_document
    ON document_permissions(team_id, document_id);

DO $$
BEGIN
    IF to_regclass('document_team_access') IS NOT NULL THEN
        EXECUTE '
            INSERT INTO document_permissions (
                document_id,
                team_id,
                can_view,
                can_edit,
                can_delete
            )
            SELECT document_id, team_id, TRUE, FALSE, FALSE
            FROM document_team_access
            ON CONFLICT (document_id, team_id) DO NOTHING
        ';
    END IF;
END
$$;
