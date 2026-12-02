# Document metadata management

The document module manages metadata and lifecycle only. It does not upload
files, parse content, or generate embeddings.

## Metadata and version lifecycle

`documents` is the stable logical record. Each upload creates a
`document_versions` row containing its title, category, owner team, effective
date, filename, SHA-256 checksum, storage location, upload time, uploader, and
processing status. Each version has its own `document_access` team mappings.

New documents and versions start as `pending` and are not readable. The
processing lifecycle is `pending -> processing -> completed` or `failed`;
failed versions can be reset to pending. A manager can activate only a
completed version with at least one allowed team. The document's
`active_version_id` pointer selects exactly one version. A new pending version
does not replace the current active version; activation switches the pointer
atomically. Deactivation makes the logical document unavailable without
deleting version history.

Read authorization resolves only the active version of an active document,
requires that version to be completed, and compares its allowed teams with
the authenticated client's server-resolved memberships before returning the
active version ID. There is no content retrieval in this module.

## Team access and management permissions

Access mappings support multiple teams per version. The migration seeds a
reserved `GENERAL` team and the authentication resolver includes it for every
authenticated API client, so explicitly granting `GENERAL` allows
company-wide access.

Document-management rights use the separate `documents:manage` client
permission. This permission allows metadata and lifecycle operations but
does not add HR, Finance, or other reading teams. No role implicitly grants
access to document content.

## Usage

Apply migrations with `npm run db:migrate`. Provision `documents:manage`
through the client-permission repository for trusted management clients.
Document services expose create, paginated list, details, new version,
processing status, allowed-team mapping, activate/deactivate, and
read-authorization operations.

The database stores only metadata and a storage-location reference. File
upload, storage operations, parsing, and embeddings are intentionally
deferred.
