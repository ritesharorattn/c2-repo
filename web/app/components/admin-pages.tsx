"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  type DemoUser,
  type ManagedUser,
  type UserRole,
} from "../auth-context";
import type {
  AuditAction,
  AuditRecord,
  DocumentCategory,
  KnowledgeDocument,
} from "../data/mock-data";
import {
  featurePermissionRows,
  canViewDocumentContent,
  type PermissionSettings,
} from "../lib/permissions";
import { authenticatedApiFetch } from "../lib/api-client";
import {
  isUploadedDocumentsResponse,
  toKnowledgeDocument,
} from "../lib/document-mapping";
import { Icon } from "./icon";

const categories: DocumentCategory[] = [
  "General",
  "HR",
  "Finance",
  "Engineering",
  "Administration",
];
const roles: UserRole[] = ["Admin", "Engineering", "HR", "Finance"];

function AdminPageHeading({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow: string;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="workspace-heading">
      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        <p className="placeholder-copy">{description}</p>
      </div>
      {action}
    </div>
  );
}

function SearchBox({
  value,
  onChange,
  placeholder,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  label: string;
}) {
  return (
    <label className="search-field admin-search">
      <Icon name="search" />
      <input
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label={label}
      />
    </label>
  );
}

function FilterSelect({
  value,
  onChange,
  label,
  options,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  options: string[];
}) {
  return (
    <label className="admin-filter">
      <span className="visually-hidden">{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map((option) => (
          <option value={option} key={option}>
            {option}
          </option>
        ))}
      </select>
    </label>
  );
}

function initialsFor(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

function formattedToday() {
  return new Date().toLocaleDateString("en-US", {
    month: "short",
    day: "2-digit",
    year: "numeric",
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

interface UserDraft {
  name: string;
  email: string;
  role: UserRole;
  initials: string;
}

function UserFormDialog({
  user,
  error,
  onSave,
  onClose,
}: {
  user: ManagedUser | null;
  error: string;
  onSave: (draft: UserDraft) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(user?.name ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [role, setRole] = useState<UserRole>(user?.role ?? "Engineering");

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSave({ name: name.trim(), email: email.trim(), role, initials: initialsFor(name) });
  };

  return (
    <div className="viewer-backdrop" role="presentation">
      <section
        className="admin-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="user-form-title"
      >
        <header className="admin-dialog-header">
          <div>
            <p className="eyebrow">{user ? "USER DETAILS" : "NEW ACCOUNT"}</p>
            <h2 id="user-form-title">{user ? "Edit user" : "Add user"}</h2>
          </div>
          <button
            className="icon-button"
            type="button"
            aria-label="Close dialog"
            onClick={onClose}
          >
            <Icon name="close" />
          </button>
        </header>
        <form className="admin-form" onSubmit={handleSubmit}>
          <label>
            <span>Name</span>
            <input
              autoFocus
              required
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <label>
            <span>Email</span>
            <input
              required
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>
          <label>
            <span>Application role</span>
            <select value={role} onChange={(event) => setRole(event.target.value as UserRole)}>
              {roles.map((option) => (
                <option value={option} key={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>
          {error && <p className="inline-error" role="alert">{error}</p>}
          <div className="admin-dialog-actions">
            <button className="secondary-button" type="button" onClick={onClose}>
              Cancel
            </button>
            <button className="primary-action" type="submit">
              {user ? "Save changes" : "Add user"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

export function UserManagementPage({
  users,
  currentUser,
  onAddUser,
  onUpdateUser,
  onAudit,
}: {
  users: ManagedUser[];
  currentUser: DemoUser;
  onAddUser: (user: ManagedUser) => void;
  onUpdateUser: (id: string, updates: Partial<ManagedUser>) => void;
  onAudit: (action: AuditAction, resource: string, outcome?: AuditRecord["outcome"]) => void;
}) {
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("All roles");
  const [statusFilter, setStatusFilter] = useState("All statuses");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<ManagedUser | null>(null);
  const [formError, setFormError] = useState("");

  const filteredUsers = users.filter((user) => {
    const matchesSearch = `${user.name} ${user.email}`
      .toLowerCase()
      .includes(search.toLowerCase());
    return (
      matchesSearch &&
      (roleFilter === "All roles" || user.role === roleFilter) &&
      (statusFilter === "All statuses" || user.status === statusFilter)
    );
  });

  const openAddDialog = () => {
    setEditingUser(null);
    setFormError("");
    setDialogOpen(true);
  };

  const openEditDialog = (user: ManagedUser) => {
    setEditingUser(user);
    setFormError("");
    setDialogOpen(true);
  };

  const saveUser = (draft: UserDraft) => {
    const duplicateEmail = users.some(
      (user) =>
        user.email.toLowerCase() === draft.email.toLowerCase() &&
        user.id !== editingUser?.id,
    );
    if (duplicateEmail) {
      setFormError("A user with this email already exists.");
      return;
    }

    if (editingUser) {
      onUpdateUser(editingUser.id, draft);
      if (editingUser.role !== draft.role) {
        onAudit("User role changed", `${editingUser.name} · ${draft.role}`);
      }
      onAudit("User metadata updated", `${draft.name} · ${draft.email}`);
    } else {
      onAddUser({
        ...draft,
        id: `user-${Date.now()}`,
        status: "Active",
        createdAt: formattedToday(),
      });
      onAudit("User created", `${draft.name} · ${draft.email}`);
    }
    setDialogOpen(false);
    setFormError("");
  };

  const toggleStatus = (user: ManagedUser) => {
    if (user.id === currentUser.id && user.status === "Active") return;
    const status = user.status === "Active" ? "Inactive" : "Active";
    onUpdateUser(user.id, { status });
    onAudit("User status changed", `${user.name} · ${status}`);
  };

  return (
    <div className="workspace-page">
      <AdminPageHeading
        eyebrow="ADMINISTRATION"
        title="User Management"
        description="Manage application roles and account status."
        action={
          <button className="primary-action" type="button" onClick={openAddDialog}>
            <span aria-hidden="true">+</span>
            Add user
          </button>
        }
      />
      <div className="admin-toolbar">
        <SearchBox
          label="Search users"
          onChange={setSearch}
          placeholder="Search name or email"
          value={search}
        />
        <FilterSelect
          label="Filter by role"
          onChange={setRoleFilter}
          options={["All roles", ...roles]}
          value={roleFilter}
        />
        <FilterSelect
          label="Filter by status"
          onChange={setStatusFilter}
          options={["All statuses", "Active", "Inactive"]}
          value={statusFilter}
        />
      </div>
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Email</th>
              <th>Application role</th>
              <th>Status</th>
              <th>Created</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {filteredUsers.map((user) => (
              <tr key={user.id}>
                <td>
                  <span className="table-user">
                    <span className="avatar">{user.initials}</span>
                    <strong>{user.name}</strong>
                  </span>
                </td>
                <td>{user.email}</td>
                <td>
                  <span className={`role-badge ${user.role === "Admin" ? "admin" : ""}`}>
                    {user.role}
                  </span>
                </td>
                <td>
                  <span className={`status-pill ${user.status.toLowerCase()}`}>
                    {user.status}
                  </span>
                </td>
                <td>{user.createdAt}</td>
                <td>
                  <div className="table-actions">
                    <button
                      className="text-button"
                      type="button"
                      onClick={() => openEditDialog(user)}
                    >
                      Edit
                    </button>
                    <button
                      className="text-button"
                      type="button"
                      disabled={user.id === currentUser.id && user.status === "Active"}
                      title={
                        user.id === currentUser.id && user.status === "Active"
                          ? "You cannot deactivate your active session."
                          : undefined
                      }
                      onClick={() => toggleStatus(user)}
                    >
                      {user.status === "Active" ? "Deactivate" : "Activate"}
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {filteredUsers.length === 0 && (
              <tr>
                <td colSpan={6}>
                  <div className="table-empty-state">
                    <strong>No users match these filters</strong>
                    <span>Try a different search or filter.</span>
                  </div>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="demo-notice">Changes are held in frontend state for this session only.</p>
      {dialogOpen && (
        <UserFormDialog
          error={formError}
          onClose={() => setDialogOpen(false)}
          onSave={saveUser}
          user={editingUser}
        />
      )}
    </div>
  );
}

export function RolesPermissionsPage({
  permissions,
  onChange,
}: {
  permissions: PermissionSettings;
  onChange: (settings: PermissionSettings) => void;
}) {
  const updateFeature = (
    key: keyof PermissionSettings["featureAccess"],
    role: UserRole,
    allowed: boolean,
  ) => {
    onChange({
      ...permissions,
      featureAccess: {
        ...permissions.featureAccess,
        [key]: {
          ...permissions.featureAccess[key],
          [role]: allowed,
        },
      },
    });
  };

  const updateRoleAccess = (
    category: DocumentCategory,
    role: UserRole,
    allowed: boolean,
  ) => {
    if (role === "Admin" && (category === "HR" || category === "Finance")) {
      return;
    }

    const currentRoles = permissions.documentAccess[category];
    onChange({
      ...permissions,
      documentAccess: {
        ...permissions.documentAccess,
        [category]: allowed
          ? [...new Set([...currentRoles, role])]
          : currentRoles.filter((currentRole) => currentRole !== role),
      },
    });
  };

  return (
    <div className="workspace-page">
      <AdminPageHeading
        eyebrow="ADMINISTRATION"
        title="Roles & Permissions"
        description="Application roles control administrative capabilities and document access."
      />
      <div className="role-overview-grid">
        <article className="role-overview-card">
          <span className="role-overview-icon admin-icon">
            <Icon name="shield" />
          </span>
          <div>
            <h2>Application roles</h2>
            <p>
              <strong>Admin</strong> can use management features when enabled below.
              <strong> Engineering, HR and Finance</strong> receive content according to
              their role and the document permissions below.
            </p>
          </div>
        </article>
      </div>

      <section className="permissions-section">
        <div className="section-heading">
          <h2>Application feature permissions</h2>
          <span className="subtle-label">Edit role access</span>
        </div>
        <div className="admin-table-wrap">
          <table className="admin-table permission-table">
            <thead>
              <tr>
                <th>Feature</th>
                {roles.map((role) => (
                  <th key={role}>{role}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {featurePermissionRows.map((row) => (
                <tr key={row.key}>
                  <td>{row.label}</td>
                  {roles.map((role) => (
                    <td key={role}>
                      <label className="permission-toggle">
                        <input
                          type="checkbox"
                          checked={permissions.featureAccess[row.key][role]}
                          disabled={row.key === "dashboard"}
                          onChange={(event) =>
                            updateFeature(row.key, role, event.target.checked)
                          }
                        />
                        <span>{permissions.featureAccess[row.key][role] ? "Yes" : "No"}</span>
                      </label>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="helper-text">
          Dashboard access is required to keep every account anchored in a workspace.
          Knowledge pages are available only to users with the matching role.
        </p>
      </section>

      <section className="permissions-section">
        <div className="section-heading">
          <h2>Document access by role</h2>
          <span className="subtle-label">Explicit content access</span>
        </div>
        <div className="admin-table-wrap">
          <table className="admin-table document-permission-table">
            <thead>
              <tr>
                <th>Document category</th>
                {roles.map((role) => (
                  <th key={role}>{role}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {categories.map((category) => (
                <tr key={category}>
                  <td>{category} documents</td>
                  {roles.map((role) => (
                    <td key={role}>
                      <label className="permission-toggle">
                        <input
                          type="checkbox"
                          checked={permissions.documentAccess[category].includes(role)}
                          disabled={
                            role === "Admin" &&
                            (category === "HR" || category === "Finance")
                          }
                          onChange={(event) =>
                            updateRoleAccess(category, role, event.target.checked)
                          }
                        />
                        <span className="visually-hidden">
                          {permissions.documentAccess[category].includes(role)
                            ? `Allow ${role}`
                            : `Deny ${role}`}
                        </span>
                      </label>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="helper-text">
          Admin role alone does not grant confidential content access. A user must
          have a matching role and the document category must allow that role.
        </p>
      </section>
    </div>
  );
}

export interface DocumentDraft {
  title: string;
  category: DocumentCategory;
  audience: UserRole | "General";
  version: string;
  effectiveDate: string;
  status: KnowledgeDocument["status"];
}

function toDateInput(value: string) {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "";
  const year = parsed.getFullYear();
  const month = `${parsed.getMonth() + 1}`.padStart(2, "0");
  const day = `${parsed.getDate()}`.padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function DocumentFormDialog({
  document,
  onSave,
  onClose,
}: {
  document: KnowledgeDocument | null;
  onSave: (draft: DocumentDraft, file?: File) => Promise<void> | void;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(document?.title ?? "");
  const [category, setCategory] = useState<DocumentCategory>(
    document?.category ?? "General",
  );
  const [audience, setAudience] = useState<UserRole | "General">(
    document?.audience ?? "General",
  );
  const version = document?.version ?? "1.0";
  const [effectiveDate, setEffectiveDate] = useState(
    document ? toDateInput(document.effectiveDate) : "",
  );
  const [status, setStatus] = useState<KnowledgeDocument["status"]>(
    document?.status ?? "Active",
  );
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [formError, setFormError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!document && !selectedFile) {
      setFormError("Select a PDF, DOCX, or Markdown file to upload.");
      return;
    }
    if (selectedFile && selectedFile.size > 25 * 1024 * 1024) {
      setFormError("The selected file exceeds the 25 MiB upload limit.");
      return;
    }
    if (
      selectedFile &&
      !/\.(pdf|docx|md|markdown)$/iu.test(selectedFile.name)
    ) {
      setFormError("Only PDF, DOCX, and Markdown files are supported.");
      return;
    }

    setIsSaving(true);
    setFormError("");
    let saved = false;
    try {
      await onSave(
        {
          title: title.trim(),
          category,
          audience,
          version: version.trim(),
          effectiveDate,
          status,
        },
        selectedFile ?? undefined,
      );
      saved = true;
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : "Unable to save the document.",
      );
    } finally {
      setIsSaving(false);
    }
    if (saved) {
      onClose();
    }
  };

  return (
    <div className="viewer-backdrop" role="presentation">
      <section
        className="admin-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="document-form-title"
      >
        <header className="admin-dialog-header">
          <div>
            <p className="eyebrow">{document ? "DOCUMENT DETAILS" : "UPLOAD DOCUMENT"}</p>
            <h2 id="document-form-title">
              {document ? "Edit document" : "Upload and index document"}
            </h2>
          </div>
          <button
            className="icon-button"
            type="button"
            aria-label="Close dialog"
            onClick={onClose}
            disabled={isSaving}
          >
            <Icon name="close" />
          </button>
        </header>
        <form className="admin-form" onSubmit={handleSubmit}>
          <label>
            <span>Document name</span>
            <input
              autoFocus
              required
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
          </label>
          <div className="form-two-column">
            <label>
              <span>Category</span>
              <select
                value={category}
                onChange={(event) => setCategory(event.target.value as DocumentCategory)}
              >
                {categories.map((option) => (
                  <option value={option} key={option}>
                    {option}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Role access</span>
              <select
                value={audience}
                onChange={(event) =>
                  setAudience(event.target.value as UserRole | "General")
                }
              >
                <option value="General">All roles (General)</option>
                {roles.map((option) => (
                  <option value={option} key={option}>
                    {option}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="form-two-column">
            <label>
              <span>Version</span>
              <input
                readOnly
                value={version}
              />
              {document && (
                <small>Version increases by 0.1 when you save.</small>
              )}
            </label>
            <label>
              <span>Effective date</span>
              <input
                type="date"
                required
                value={effectiveDate}
                onChange={(event) => setEffectiveDate(event.target.value)}
              />
            </label>
          </div>
          {document && (
            <label>
              <span>Status</span>
              <select
                value={status}
                onChange={(event) =>
                  setStatus(event.target.value as KnowledgeDocument["status"])
                }
              >
                <option value="Active">Active</option>
                <option value="In review">In review</option>
              </select>
            </label>
          )}
          {(!document || document.isApiUploaded) && (
            <label className="file-picker">
              <span>
                {document ? "Replace document file (optional)" : "Document file"}
              </span>
              <input
                required={!document}
                type="file"
                accept=".pdf,.docx,.md,.markdown"
                disabled={isSaving}
                onChange={(event) => {
                  setSelectedFile(event.target.files?.[0] ?? null);
                  setFormError("");
                }}
              />
              <small>
                {selectedFile?.name ??
                  (document
                    ? `Current file: ${document.fileName ?? "not available"} · select a replacement to reindex`
                    : "PDF, DOCX, or Markdown · maximum file size 25 MiB")}
              </small>
            </label>
          )}
          {formError && (
            <p className="inline-error" role="alert">
              {formError}
            </p>
          )}
          <div className="admin-dialog-actions">
            <button
              className="secondary-button"
              type="button"
              disabled={isSaving}
              onClick={onClose}
            >
              Cancel
            </button>
            <button className="primary-action" type="submit" disabled={isSaving}>
              {isSaving
                ? document
                  ? selectedFile
                    ? "Replacing and indexing..."
                    : "Saving..."
                  : "Uploading and indexing..."
                : document
                  ? "Save changes"
                  : "Upload document"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

export function DocumentManagementPage({
  currentUser,
  permissions,
  onSave,
  onDelete,
  onOpenDocument,
}: {
  currentUser: DemoUser;
  permissions: PermissionSettings;
  onSave: (
    document: KnowledgeDocument | null,
    draft: DocumentDraft,
    file?: File,
  ) => Promise<void> | void;
  onDelete: (document: KnowledgeDocument) => Promise<boolean> | boolean;
  onOpenDocument: (document: KnowledgeDocument) => void;
}) {
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("All categories");
  const [roleFilter, setRoleFilter] = useState("All roles");
  const [statusFilter, setStatusFilter] = useState("All statuses");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingDocument, setEditingDocument] = useState<KnowledgeDocument | null>(null);
  const [apiDocuments, setApiDocuments] = useState<KnowledgeDocument[]>([]);
  const [apiListError, setApiListError] = useState("");
  const [isLoadingDocuments, setIsLoadingDocuments] = useState(true);
  const [refreshRequest, setRefreshRequest] = useState(0);
  const [apiActionError, setApiActionError] = useState("");
  const [deletingDocumentId, setDeletingDocumentId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const loadDocuments = async () => {
      setIsLoadingDocuments(true);
      try {
        const response = await authenticatedApiFetch(
          "/api/v1/documents",
          { cache: "no-store" },
        );
        let payload: unknown;
        try {
          payload = await response.json();
        } catch {
          throw new Error("The document service returned an invalid response.");
        }
        if (!response.ok) {
          const error =
            isRecord(payload) && typeof payload.error === "string"
              ? payload.error
              : "Unable to load uploaded documents.";
          throw new Error(error);
        }
        if (!isUploadedDocumentsResponse(payload)) {
          throw new Error("The document service returned an invalid response.");
        }
        if (active) {
          setApiDocuments(payload.documents.map(toKnowledgeDocument));
          setApiListError("");
        }
      } catch (error) {
        if (active) {
          setApiListError(
            error instanceof Error
              ? error.message
              : "Unable to load uploaded documents.",
          );
        }
      } finally {
        if (active) {
          setIsLoadingDocuments(false);
        }
      }
    };
    void loadDocuments();
    return () => {
      active = false;
    };
  }, [refreshRequest]);

  const filteredDocuments = apiDocuments.filter((document) => {
    const matchesSearch = `${document.title} ${document.category} ${document.audience}`
      .toLowerCase()
      .includes(search.toLowerCase());
    return (
      matchesSearch &&
      (categoryFilter === "All categories" || document.category === categoryFilter) &&
      (roleFilter === "All roles" || document.audience === roleFilter) &&
      (statusFilter === "All statuses" || document.status === statusFilter)
    );
  });

  const openDialog = (document: KnowledgeDocument | null) => {
    setEditingDocument(document);
    setDialogOpen(true);
  };

  const handleDelete = async (document: KnowledgeDocument) => {
    setDeletingDocumentId(document.id);
    setApiActionError("");
    try {
      const deleted = await onDelete(document);
      if (deleted) {
        setRefreshRequest((current) => current + 1);
      }
    } catch (error) {
      setRefreshRequest((current) => current + 1);
      setApiActionError(
        error instanceof Error ? error.message : "Unable to delete the document.",
      );
    } finally {
      setDeletingDocumentId(null);
    }
  };

  return (
    <div className="workspace-page">
      <AdminPageHeading
        eyebrow="ADMINISTRATION"
        title="Document Management"
        description="Manage documents available to your team. Edit and delete actions follow server-side document permissions."
        action={
          <button className="primary-action" type="button" onClick={() => openDialog(null)}>
            <span aria-hidden="true">+</span>
            Add document
          </button>
        }
      />
      <div className="admin-toolbar document-admin-toolbar">
        <SearchBox
          label="Search documents"
          onChange={setSearch}
          placeholder="Search document title"
          value={search}
        />
        <FilterSelect
          label="Filter by category"
          onChange={setCategoryFilter}
          options={["All categories", ...categories]}
          value={categoryFilter}
        />
        <FilterSelect
          label="Filter by role"
          onChange={setRoleFilter}
          options={["All roles", "General", ...roles]}
          value={roleFilter}
        />
        <FilterSelect
          label="Filter by status"
          onChange={setStatusFilter}
          options={["All statuses", "Active", "In review"]}
          value={statusFilter}
        />
      </div>
      {apiListError && (
        <p className="inline-error" role="alert">
          Documents could not be loaded from the server: {apiListError}
        </p>
      )}
      {apiActionError && (
        <p className="inline-error" role="alert">
          {apiActionError}
        </p>
      )}
      {isLoadingDocuments && (
        <p className="demo-notice" aria-live="polite">
          Loading documents from the server database...
        </p>
      )}
      <div className="admin-table-wrap">
        <table className="admin-table document-admin-table">
          <thead>
            <tr>
              <th>Document</th>
              <th>Category</th>
              <th>Role access</th>
              <th>Version</th>
              <th>Effective</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {filteredDocuments.map((document) => {
              const canPreview = canViewDocumentContent(
                currentUser,
                document,
                permissions,
              );
              return (
                <tr key={document.id}>
                  <td>
                    <div className="managed-document-name">
                      <strong>{document.title}</strong>
                      {document.fileName && (
                        <small>
                          {document.fileName} ·{" "}
                          {document.isApiUploaded ? "stored in API" : "local demo"}
                        </small>
                      )}
                    </div>
                  </td>
                  <td>{document.category}</td>
                  <td>{document.audience === "General" ? "All roles" : document.audience}</td>
                  <td>{document.version}</td>
                  <td>{document.effectiveDate}</td>
                  <td>
                    <span className={`status-pill ${document.status.toLowerCase().replace(" ", "-")}`}>
                      {document.status}
                    </span>
                  </td>
                  <td>
                    <div className="table-actions">
                      {canPreview ? (
                        <button
                          className="text-button"
                          type="button"
                          onClick={() => onOpenDocument(document)}
                        >
                          View
                        </button>
                      ) : (
                        <span className="restricted-label" title="No explicit content access">
                          <Icon name="lock" width={14} height={14} />
                        </span>
                      )}
                      {document.canEdit && (
                        <button
                          className="text-button"
                          type="button"
                          onClick={() => openDialog(document)}
                        >
                          Edit
                        </button>
                      )}
                      {document.canDelete && (
                        <button
                          className="text-button danger-text"
                          type="button"
                          disabled={deletingDocumentId !== null}
                          onClick={() => void handleDelete(document)}
                        >
                          {deletingDocumentId === document.id
                            ? "Deleting..."
                            : "Delete"}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
            {filteredDocuments.length === 0 && (
              <tr>
                <td colSpan={7}>
                  <div className="table-empty-state">
                    <strong>
                      {apiDocuments.length === 0
                        ? "No documents are available in the server database"
                        : "No documents match these filters"}
                    </strong>
                    {apiDocuments.length > 0 && (
                      <span>Try a different search or filter.</span>
                    )}
                  </div>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="demo-notice">
        Documents shown here are loaded from the server database. Editing
        updates document metadata; previews show indexed section content.
      </p>
      {dialogOpen && (
        <DocumentFormDialog
          document={editingDocument}
          onClose={() => setDialogOpen(false)}
          onSave={async (draft, file) => {
            await onSave(editingDocument, draft, file);
            setRefreshRequest((current) => current + 1);
          }}
        />
      )}
    </div>
  );
}

export function AuditLogsPage({ records }: { records: AuditRecord[] }) {
  const [search, setSearch] = useState("");
  const [actionFilter, setActionFilter] = useState("All actions");
  const [roleFilter, setRoleFilter] = useState("All roles");
  const [outcomeFilter, setOutcomeFilter] = useState("All outcomes");
  const actions = [...new Set(records.map((record) => record.action))];

  const filteredRecords = records.filter((record) => {
    const matchesSearch =
      `${record.user} ${record.role} ${record.action} ${record.resource}`
        .toLowerCase()
        .includes(search.toLowerCase());
    return (
      matchesSearch &&
      (actionFilter === "All actions" || record.action === actionFilter) &&
      (roleFilter === "All roles" || record.role === roleFilter) &&
      (outcomeFilter === "All outcomes" || record.outcome === outcomeFilter)
    );
  });

  return (
    <div className="workspace-page">
      <AdminPageHeading
        eyebrow="ADMINISTRATION · DEMO ACTIVITY"
        title="Audit Logs"
        description="Example activity records for demonstrating workspace audit views."
      />
      <div className="demo-notice audit-notice">
        These are demonstration records only. No real user activity is recorded.
      </div>
      <div className="admin-toolbar">
        <SearchBox
          label="Search audit logs"
          onChange={setSearch}
          placeholder="Search user, resource or action"
          value={search}
        />
        <FilterSelect
          label="Filter by action"
          onChange={setActionFilter}
          options={["All actions", ...actions]}
          value={actionFilter}
        />
        <FilterSelect
          label="Filter by role"
          onChange={setRoleFilter}
          options={["All roles", ...roles]}
          value={roleFilter}
        />
        <FilterSelect
          label="Filter by outcome"
          onChange={setOutcomeFilter}
          options={["All outcomes", "Success", "Denied"]}
          value={outcomeFilter}
        />
      </div>
      <div className="admin-table-wrap">
        <table className="admin-table audit-table">
          <thead>
            <tr>
              <th>Timestamp</th>
              <th>User</th>
              <th>Role</th>
              <th>Action</th>
              <th>Resource</th>
              <th>Outcome</th>
            </tr>
          </thead>
          <tbody>
            {filteredRecords.map((record) => (
              <tr key={record.id}>
                <td>{record.timestamp}</td>
                <td>{record.user}</td>
                <td>{record.role}</td>
                <td>{record.action}</td>
                <td>{record.resource}</td>
                <td>
                  <span className={`status-pill ${record.outcome.toLowerCase()}`}>
                    {record.outcome}
                  </span>
                </td>
              </tr>
            ))}
            {filteredRecords.length === 0 && (
              <tr>
                <td colSpan={6}>
                  <div className="table-empty-state">
                    <strong>No activity matches these filters</strong>
                    <span>Try a different search or filter.</span>
                  </div>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AccessDeniedPage({ onDashboard }: { onDashboard: () => void }) {
  return (
    <div className="access-denied">
      <span className="denied-icon">
        <Icon name="lock" width={24} height={24} />
      </span>
      <p className="eyebrow">ACCESS RESTRICTED</p>
      <h1>You don&apos;t have access to this page</h1>
      <p>Page access is based on your application role.</p>
      <button className="primary-action" type="button" onClick={onDashboard}>
        Return to dashboard
      </button>
    </div>
  );
}
