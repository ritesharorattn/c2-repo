# Document ingestion

The API accepts an authenticated, manager-only multipart upload at
`POST /v1/documents/ingest`. Send one `metadata` form field containing JSON and
one `file` field. Metadata requires `title`, `category`, `ownerTeamId`,
`allowedTeamIds`, and `effectiveDate` (a `YYYY-MM-DD` date or `null`). An
optional `documentId` adds a new version to an existing logical document.
Unknown metadata fields are rejected; filenames, checksums, and storage paths
are generated or derived server-side.

Supported file extensions and MIME types:

| Extension | MIME type |
| --- | --- |
| `.pdf` | `application/pdf` |
| `.docx` | `application/vnd.openxmlformats-officedocument.wordprocessingml.document` |
| `.txt` | `text/plain` |
| `.md`, `.markdown` | `text/markdown`, `text/x-markdown`, or `text/plain` |

Uploads are limited to 25 MiB. The multipart receiver streams the file to a
private temporary file, validates the filename, extension, MIME type and size,
then moves it to a generated, non-user-controlled path. The default local
storage directory is `.data/document-storage`; Compose persists files in the
`document-files` volume. Set `DOCUMENT_STORAGE_DIR` to change the API storage
root. Files use restrictive directory/file permissions and are never served
directly by the API.

The API computes SHA-256 itself and rejects a checksum already registered by
the ingestion pipeline. Parsing is isolated under `api/src/ingestion/parsers`,
while section-aware splitting is implemented under
`api/src/chunking`. PDF extraction retains page numbers; DOCX, TXT, and
Markdown do not provide page metadata. Markdown headings and recognizable
numbered/all-uppercase plain-text headings form sections. DOCX heading styles
are preserved.

The original is retained when processing fails, while the version is marked
`failed` with a non-sensitive failure code. Extracted sections and chunks are
inserted in one transaction with the `completed` status transition. A new
logical document is activated in that same transaction; an ingested version
of an existing document does not replace its currently active version.
Failed or incomplete versions cannot pass document read-policy checks.
Processing failures return the failed document and version IDs. Retry a failed
version with `POST /v1/document-versions/{documentVersionId}/retry`; the API
revalidates the stored file checksum before processing it again. A retry is
rejected while the version is not in the `failed` state.

Each section stores its extracted text and page range. Chunks reference the
same document and version, their section, heading, source character offsets,
and page range. The `document_chunk_access` view resolves each chunk through
the version's team mappings, so access changes remain authoritative and are
not copied into stale chunk metadata.

Example:

```sh
curl -X POST http://localhost:4000/v1/documents/ingest \
  -H 'X-API-Key: <api-key>' \
  -F 'metadata={"title":"Employee Handbook","category":"HR","ownerTeamId":"<team-uuid>","allowedTeamIds":["<team-uuid>"],"effectiveDate":null}' \
  -F 'file=@handbook.pdf;type=application/pdf'
```

The endpoint responds with the document ID, version ID, version number,
processing status, and whether it activated the version. It does not return
extracted text, storage paths, or parser errors. API audit events record the
client, request, outcome, and document ID only; they never include API keys,
filenames, or document content. Embeddings and LLM integration are not part of
this pipeline.
