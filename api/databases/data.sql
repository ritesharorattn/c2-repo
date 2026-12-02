BEGIN;

INSERT INTO documents (
  title,
  doc_code,
  description,
  category,
  source_filename,
  access_scope,
  status
)
VALUES (
  'Employee Handbook',
  'sample-employee-handbook',
  'Sample organization-wide policy document.',
  'General',
  'employee-handbook.md',
  'all',
  'active'
)
ON CONFLICT (doc_code) DO UPDATE
SET title = EXCLUDED.title,
    description = EXCLUDED.description,
    category = EXCLUDED.category,
    source_filename = EXCLUDED.source_filename,
    access_scope = EXCLUDED.access_scope,
    status = EXCLUDED.status;

INSERT INTO document_versions (
  document_id,
  version,
  effective_date,
  status
)
SELECT id, '1.0', CURRENT_DATE, 'current'
FROM documents
WHERE doc_code = 'sample-employee-handbook'
ON CONFLICT (document_id, version) DO NOTHING;

INSERT INTO document_sections (
  version_id,
  section_number,
  title,
  sort_order
)
SELECT version.id, '1', 'Annual Leave', 1
FROM documents AS document
JOIN document_versions AS version
  ON version.document_id = document.id AND version.version = '1.0'
WHERE document.doc_code = 'sample-employee-handbook'
  AND NOT EXISTS (
    SELECT 1
    FROM document_sections AS existing
    WHERE existing.version_id = version.id
      AND existing.section_number = '1'
  );

INSERT INTO document_chunks (
  section_id,
  chunk_index,
  content,
  token_count,
  metadata
)
SELECT
  section.id,
  1,
  'Employees should review their current leave balance and submit time-off requests through the company leave process.',
  20,
  '{"heading_path":["Employee Handbook","Annual Leave"],"page_start":null,"page_end":null,"embedding_model":"seed"}'::JSONB
FROM document_sections AS section
JOIN document_versions AS version ON version.id = section.version_id
JOIN documents AS document ON document.id = version.document_id
WHERE document.doc_code = 'sample-employee-handbook'
  AND section.section_number = '1'
  AND NOT EXISTS (
    SELECT 1
    FROM document_chunks AS existing
    WHERE existing.section_id = section.id AND existing.chunk_index = 1
  );

INSERT INTO documents (
  title,
  doc_code,
  description,
  category,
  access_scope,
  status
)
VALUES
  (
    'HR Leave Administration',
    'demo-hr-leave-administration',
    'Team-restricted demonstration policy for HR access checks.',
    'HR',
    'restricted',
    'active'
  ),
  (
    'Finance Month-End Close',
    'demo-finance-month-end-close',
    'Team-restricted demonstration policy for Finance access checks.',
    'Finance',
    'restricted',
    'active'
  ),
  (
    'Engineering On-Call Runbook',
    'demo-engineering-on-call',
    'Team-restricted demonstration policy for Engineering access checks.',
    'Engineering',
    'restricted',
    'active'
  ),
  (
    'Administration Access Review',
    'demo-admin-access-review',
    'Team-restricted demonstration policy for Admin access checks.',
    'Administration',
    'restricted',
    'active'
  )
ON CONFLICT (doc_code) DO UPDATE
SET title = EXCLUDED.title,
    description = EXCLUDED.description,
    category = EXCLUDED.category,
    access_scope = EXCLUDED.access_scope,
    status = EXCLUDED.status;

INSERT INTO document_versions (document_id, version, effective_date, status)
SELECT id, '1.0', CURRENT_DATE, 'current'
FROM documents
WHERE doc_code IN (
  'demo-hr-leave-administration',
  'demo-finance-month-end-close',
  'demo-engineering-on-call',
  'demo-admin-access-review'
)
ON CONFLICT (document_id, version) DO NOTHING;

INSERT INTO document_sections (version_id, section_number, title, sort_order)
SELECT version.id, '1', 'Access guidance', 1
FROM documents AS document
JOIN document_versions AS version
  ON version.document_id = document.id AND version.version = '1.0'
WHERE document.doc_code IN (
  'demo-hr-leave-administration',
  'demo-finance-month-end-close',
  'demo-engineering-on-call',
  'demo-admin-access-review'
)
  AND NOT EXISTS (
    SELECT 1
    FROM document_sections AS existing
    WHERE existing.version_id = version.id
    AND existing.section_number = '1'
  );

INSERT INTO document_chunks (
  section_id,
  chunk_index,
  content,
  token_count,
  metadata
)
SELECT
  section.id,
  1,
  CASE document.doc_code
    WHEN 'demo-hr-leave-administration'
    THEN 'HR users can view the leave administration procedure. Only authorized document permissions allow changes.'
    WHEN 'demo-finance-month-end-close'
    THEN 'Finance users can view and edit the month-end close procedure. Deletion requires a separate permission.'
    WHEN 'demo-engineering-on-call'
    THEN 'Engineering users can view and delete the on-call runbook. Editing requires a separate permission.'
    ELSE 'Admin users can view, edit, and delete this document when those permissions are granted.'
  END,
  18,
  jsonb_build_object(
    'heading_path',
    jsonb_build_array(document.title, section.title),
    'page_start',
    NULL,
    'page_end',
    NULL,
    'embedding_model',
    'seed'
  )
FROM documents AS document
JOIN document_versions AS version ON version.document_id = document.id
JOIN document_sections AS section
  ON section.version_id = version.id AND section.section_number = '1'
WHERE document.doc_code IN (
  'demo-hr-leave-administration',
  'demo-finance-month-end-close',
  'demo-engineering-on-call',
  'demo-admin-access-review'
)
  AND NOT EXISTS (
    SELECT 1
    FROM document_chunks AS existing
    WHERE existing.section_id = section.id AND existing.chunk_index = 1
  );

INSERT INTO document_permissions (
  document_id,
  team_id,
  can_view,
  can_edit,
  can_delete
)
SELECT document.id, team.id, TRUE,
     document.doc_code IN (
       'demo-finance-month-end-close',
       'demo-admin-access-review'
     ),
     document.doc_code IN (
       'demo-engineering-on-call',
       'demo-admin-access-review'
     )
FROM documents AS document
JOIN teams AS team
  ON team.name = CASE document.doc_code
    WHEN 'demo-hr-leave-administration' THEN 'HR'
    WHEN 'demo-finance-month-end-close' THEN 'Finance'
    WHEN 'demo-engineering-on-call' THEN 'Engineering'
    ELSE 'Admin'
  END
WHERE document.doc_code IN (
  'demo-hr-leave-administration',
  'demo-finance-month-end-close',
  'demo-engineering-on-call',
  'demo-admin-access-review'
)
ON CONFLICT (document_id, team_id) DO UPDATE
SET can_view = EXCLUDED.can_view,
    can_edit = EXCLUDED.can_edit,
    can_delete = EXCLUDED.can_delete;

COMMIT;
