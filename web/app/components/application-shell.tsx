"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  AuthProvider,
  useAuth,
  type DemoLoginUser,
  type UserRole,
} from "../auth-context";
import {
  AccessDeniedPage,
  AuditLogsPage,
  DocumentManagementPage,
  RolesPermissionsPage,
  UserManagementPage,
  type DocumentDraft,
} from "./admin-pages";
import { DocumentViewer } from "./document-viewer";
import { Icon } from "./icon";
import {
  ChatPage,
  DashboardPage,
  DocumentLibraryPage,
  PagePlaceholder,
  RoleKnowledgePage,
} from "./workspace-pages";
import {
  initialAuditRecords,
  type AuditAction,
  type AuditRecord,
  type KnowledgeDocument,
} from "../data/mock-data";
import {
  canAccessPage,
  canViewDocumentContent,
  getNavigation,
  initialPermissionSettings,
  type PermissionSettings,
  type NavigationItem,
} from "../lib/permissions";
import { apiFetch, authenticatedApiFetch } from "../lib/api-client";
import {
  isUploadedDocumentsResponse,
  toKnowledgeDocument,
} from "../lib/document-mapping";

const PAGE_ROUTES: Record<string, string> = {
  login: "login",
  dashboard: "dashboard",
  assistant: "assistant",
  documents: "documents",
  hr: "hr",
  finance: "finance",
  "document-management": "document-management",
  users: "users",
  roles: "roles",
  audit: "audit",
};

const ROUTE_PAGE_KEYS = Object.fromEntries(
  Object.entries(PAGE_ROUTES).map(([pageKey, route]) => [route, pageKey]),
);

function getPageKey(pathname: string): string {
  const route = pathname.split("/").filter(Boolean)[0] ?? "dashboard";
  return ROUTE_PAGE_KEYS[route] ?? route;
}

function getPageRoute(pageKey: string): string {
  return `/${PAGE_ROUTES[pageKey] ?? pageKey}`;
}

interface DocumentUploadResponse {
  doc_id: string;
  section_count: number;
  chunk_count: number;
  status: "Active" | "In review";
}

interface DocumentEditResponse {
  doc_id: string;
  version: string;
}

interface DocumentPreviewResponse {
  doc_id: string;
  sections: Array<{
    heading: string;
    heading_path: string[];
    page_start: number | null;
    page_end: number | null;
    content: string;
  }>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isUserRole(value: unknown): value is UserRole {
  return (
    value === "Admin" ||
    value === "Engineering" ||
    value === "HR" ||
    value === "Finance"
  );
}

function getErrorMessage(value: unknown): string | undefined {
  return isRecord(value) && typeof value.error === "string"
    ? value.error
    : undefined;
}

function getInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

function isDocumentUploadResponse(
  value: unknown,
): value is DocumentUploadResponse {
  return (
    isRecord(value) &&
    typeof value.doc_id === "string" &&
    typeof value.section_count === "number" &&
    typeof value.chunk_count === "number" &&
    (value.status === "Active" || value.status === "In review")
  );
}

function isDocumentEditResponse(
  value: unknown,
): value is DocumentEditResponse {
  return (
    isRecord(value) &&
    typeof value.doc_id === "string" &&
    typeof value.version === "string"
  );
}

function isDocumentPreviewResponse(
  value: unknown,
): value is DocumentPreviewResponse {
  return (
    isRecord(value) &&
    typeof value.doc_id === "string" &&
    Array.isArray(value.sections) &&
    value.sections.every(
      (section) =>
        isRecord(section) &&
        typeof section.heading === "string" &&
        Array.isArray(section.heading_path) &&
        section.heading_path.every((heading) => typeof heading === "string") &&
        (typeof section.page_start === "number" || section.page_start === null) &&
        (typeof section.page_end === "number" || section.page_end === null) &&
        typeof section.content === "string",
    )
  );
}

function formatDocumentDate(value: string): string {
  return new Date(`${value}T12:00:00`).toLocaleDateString("en-US", {
    month: "short",
    day: "2-digit",
    year: "numeric",
  });
}

function isDemoUsersResponse(
  value: unknown,
): value is { enabled: boolean; users: DemoLoginUser[] } {
  return (
    isRecord(value) &&
    typeof value.enabled === "boolean" &&
    Array.isArray(value.users) &&
    value.users.every(
      (user) =>
        isRecord(user) &&
        typeof user.name === "string" &&
        typeof user.email === "string" &&
        isUserRole(user.teamName),
    )
  );
}

function LoginPage() {
  const { login } = useAuth();
  const [demoUsers, setDemoUsers] = useState<DemoLoginUser[]>([]);
  const [isLoadingUsers, setIsLoadingUsers] = useState(true);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [loginError, setLoginError] = useState("");

  useEffect(() => {
    let active = true;
    void apiFetch("/api/v1/users", {
      cache: "no-store",
    })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error("Unable to load demo accounts.");
        }
        const payload: unknown = await response.json();
        if (!isDemoUsersResponse(payload)) {
          throw new Error("The demo login service returned an invalid response.");
        }
        if (active && payload.enabled) {
          setDemoUsers(payload.users);
        }
      })
      .catch((error: unknown) => {
        console.error("Demo login options could not be loaded", {
          errorName: error instanceof Error ? error.name : "UnknownError",
        });
      })
      .finally(() => {
        if (active) {
          setIsLoadingUsers(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const handleLogin = async (email: string) => {
    if (isLoggingIn) {
      return;
    }

    setIsLoggingIn(true);
    setLoginError("");
    try {
      await login(email);
    } catch (error) {
      setLoginError(
        error instanceof Error ? error.message : "Unable to sign in.",
      );
    } finally {
      setIsLoggingIn(false);
    }
  };

  return (
    <main className="login-page">
      <header className="login-header">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            <Icon name="shield" width={19} height={19} />
          </span>
          <span>
            <strong>Knowledge</strong>
            <small>Secure Assistant</small>
          </span>
        </div>
        <span className="secure-status">
          <span className="status-dot" />
          Secure workspace
        </span>
      </header>

      <section className="login-content">
        <div className="login-heading">
          <p className="eyebrow">WELCOME BACK</p>
          <h1>Choose your account</h1>
          <p>Select a user to open their team workspace.</p>
        </div>

        <section className="demo-login-section" aria-labelledby="demo-login-title">
          <h2 id="demo-login-title">Available users</h2>
          <p>Choose a user to test their team access.</p>
          {demoUsers.length > 0 ? (
            <div className="demo-grid">
              {demoUsers.map((user) => (
                <button
                  className="demo-card"
                  type="button"
                  key={user.email}
                  disabled={isLoggingIn}
                  onClick={() => void handleLogin(user.email)}
                >
                  <span className="avatar">{getInitials(user.name)}</span>
                  <span className="demo-user">
                    <strong>{user.name}</strong>
                    <span>{user.email}</span>
                  </span>
                  <span className={`role-badge ${user.teamName === "Admin" ? "admin" : ""}`}>
                    {user.teamName}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <p role={isLoadingUsers ? "status" : "alert"}>
              {isLoadingUsers
                ? "Loading available users..."
                : "No users are available to sign in."}
            </p>
          )}
        </section>

        {loginError && (
          <p className="inline-error" role="alert">
            {loginError}
          </p>
        )}
      </section>
    </main>
  );
}

function ApplicationShell() {
  const {
    currentUser,
    isReady,
    logout,
    users,
    addUser,
    updateUser,
  } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const activeKey = getPageKey(pathname);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [isGeneratingApiKey, setIsGeneratingApiKey] = useState(false);
  const [generatedApiKey, setGeneratedApiKey] = useState("");
  const [apiKeyError, setApiKeyError] = useState("");
  const [apiKeyCopied, setApiKeyCopied] = useState(false);
  const [pendingQuestion, setPendingQuestion] = useState("");
  const [selectedDocument, setSelectedDocument] =
    useState<KnowledgeDocument | null>(null);
  const [selectedSectionHeading, setSelectedSectionHeading] = useState<string>();
  const [isDocumentPreviewLoading, setIsDocumentPreviewLoading] = useState(false);
  const [documentPreviewError, setDocumentPreviewError] = useState("");
  const [workspaceDocuments, setWorkspaceDocuments] =
    useState<KnowledgeDocument[]>([]);
  const [documentListError, setDocumentListError] = useState("");
  const [permissions, setPermissions] = useState<PermissionSettings>(
    initialPermissionSettings,
  );
  const [auditRecords, setAuditRecords] =
    useState<AuditRecord[]>(initialAuditRecords);
  const lastLoginUserId = useRef<string | null>(null);
  const documentPreviewRequest = useRef(0);
  const apiKeyRequestVersion = useRef(0);
  const userMenuRef = useRef<HTMLDivElement>(null);

  const recordAudit = useCallback(
    (
      action: AuditAction,
      resource: string,
      outcome: AuditRecord["outcome"] = "Success",
    ) => {
      const now = new Date();
      setAuditRecords((current) => [
        {
          id: `audit-${now.getTime()}-${current.length}`,
          timestamp: now.toLocaleString("en-US", {
            month: "short",
            day: "2-digit",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
          }),
          user: currentUser?.name ?? "Unknown user",
          role: currentUser?.role ?? "Admin",
          action,
          resource,
          outcome,
        },
        ...current,
      ]);
    },
    [currentUser],
  );

  useEffect(() => {
    if (!currentUser) {
      lastLoginUserId.current = null;
      return;
    }

    if (lastLoginUserId.current !== currentUser.id) {
      lastLoginUserId.current = currentUser.id;
      recordAudit("User login", "Knowledge workspace");
    }
  }, [currentUser, recordAudit]);

  useEffect(() => {
    if (!isReady) {
      return;
    }
    if (!currentUser && activeKey !== "login") {
      router.replace("/login");
    } else if (currentUser && activeKey === "login") {
      router.replace("/dashboard");
    }
  }, [activeKey, currentUser, isReady, router]);

  useEffect(() => {
    if (!isReady || !currentUser) {
      setWorkspaceDocuments([]);
      setDocumentListError("");
      return;
    }

    const request = new AbortController();
    let active = true;
    const loadDocuments = async () => {
      try {
        const response = await authenticatedApiFetch("/api/v1/documents", {
          cache: "no-store",
          signal: request.signal,
        });
        let payload: unknown;
        try {
          payload = await response.json();
        } catch {
          throw new Error("The document service returned an invalid response.");
        }
        if (!response.ok) {
          throw new Error(getErrorMessage(payload) ?? "Unable to load documents.");
        }
        if (!isUploadedDocumentsResponse(payload)) {
          throw new Error("The document service returned an invalid response.");
        }
        if (active) {
          setWorkspaceDocuments(payload.documents.map(toKnowledgeDocument));
          setDocumentListError("");
        }
      } catch (error) {
        if (active && !request.signal.aborted) {
          setWorkspaceDocuments([]);
          setDocumentListError(
            error instanceof Error ? error.message : "Unable to load documents.",
          );
        }
      }
    };
    void loadDocuments();
    return () => {
      active = false;
      request.abort();
    };
  }, [currentUser?.id, isReady]);

  useEffect(() => {
    if (!userMenuOpen) {
      return;
    }

    const closeOnOutsideClick = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !userMenuRef.current?.contains(event.target)
      ) {
        setUserMenuOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setUserMenuOpen(false);
      }
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [userMenuOpen]);

  if (!isReady) {
    return (
      <main className="login-page" aria-busy="true">
        <p>Restoring your session...</p>
      </main>
    );
  }

  if (!currentUser) {
    return <LoginPage />;
  }
  if (activeKey === "login") {
    return (
      <main className="login-page" aria-busy="true">
        <p>Opening your workspace...</p>
      </main>
    );
  }

  const navigation = getNavigation(currentUser, permissions);
  const activeItem =
    navigation.find((item) => item.key === activeKey) ??
    navigation[0] ?? {
      label: "Dashboard",
      icon: "grid" as const,
      key: "dashboard",
    };
  const pageIsAllowed = canAccessPage(currentUser, activeKey, permissions);

  const handleNavigation = (item: NavigationItem) => {
    router.push(getPageRoute(item.key));
    setMobileMenuOpen(false);
  };

  const navigateToKey = (pageKey: string) => {
    router.push(getPageRoute(pageKey));
  };

  const handleOpenDocument = async (
    document: KnowledgeDocument,
    sectionHeading?: string,
  ): Promise<void> => {
    if (canViewDocumentContent(currentUser, document, permissions)) {
      setSelectedDocument(document);
      setSelectedSectionHeading(sectionHeading);
      setDocumentPreviewError("");
      recordAudit("Document viewed", document.title);
      const requestId = ++documentPreviewRequest.current;
      if (!document.isApiUploaded) {
        setIsDocumentPreviewLoading(false);
        return;
      }

      setIsDocumentPreviewLoading(true);
      try {
        const response = await authenticatedApiFetch(
          `/api/v1/documents/${encodeURIComponent(document.id)}/preview`,
          { cache: "no-store" },
        );
        let payload: unknown;
        try {
          payload = await response.json();
        } catch {
          throw new Error("The document preview service returned an invalid response.");
        }
        if (!response.ok) {
          throw new Error(getErrorMessage(payload) ?? "Unable to load document preview.");
        }
        if (
          !isDocumentPreviewResponse(payload) ||
          payload.doc_id !== document.id
        ) {
          throw new Error("The document preview service returned an invalid response.");
        }
        if (documentPreviewRequest.current === requestId) {
          setSelectedDocument((current) =>
            current?.id === document.id
              ? {
                  ...current,
                  sections: payload.sections.map((section) => ({
                    heading: section.heading,
                    headingPath: section.heading_path,
                    page: section.page_start,
                    pageEnd: section.page_end,
                    content: section.content,
                  })),
                }
              : current,
          );
        }
      } catch (error) {
        if (documentPreviewRequest.current === requestId) {
          setDocumentPreviewError(
            error instanceof Error ? error.message : "Unable to load document preview.",
          );
        }
      } finally {
        if (documentPreviewRequest.current === requestId) {
          setIsDocumentPreviewLoading(false);
        }
      }
    } else {
      recordAudit("Document access denied", document.title, "Denied");
    }
  };

  const handleSelectQuestion = (question: string) => {
    setPendingQuestion(question);
    navigateToKey("assistant");
  };

  const saveDocument = async (
    existingDocument: KnowledgeDocument | null,
    draft: DocumentDraft,
    file?: File,
  ): Promise<void> => {
    const lastUpdated = new Date().toLocaleDateString("en-US", {
      month: "short",
      day: "2-digit",
      year: "numeric",
    });
    const effectiveDate = formatDocumentDate(draft.effectiveDate);

    if (existingDocument) {
      if (existingDocument.isApiUploaded) {
        const metadata = JSON.stringify({
          title: draft.title,
          category: draft.category,
          date: draft.effectiveDate,
          version: draft.version,
          status: draft.status,
        });
        let body: BodyInit;
        const headers: Record<string, string> = {};
        if (file) {
          const formData = new FormData();
          formData.append("metadata", metadata);
          formData.append("file", file, file.name);
          body = formData;
        } else {
          headers["content-type"] = "application/json";
          body = metadata;
        }

        let response: Response;
        try {
          response = await authenticatedApiFetch(
            `/api/v1/documents/${encodeURIComponent(existingDocument.id)}`,
            {
              method: "PATCH",
              headers,
              body,
              cache: "no-store",
            },
          );
        } catch {
          throw new Error("Unable to reach the document service.");
        }

        let payload: unknown;
        try {
          payload = await response.json();
        } catch {
          throw new Error("The document service returned an invalid response.");
        }
        if (!response.ok) {
          throw new Error(
            getErrorMessage(payload) ?? "Unable to update the document.",
          );
        }
        if (!isDocumentEditResponse(payload)) {
          throw new Error("The document service returned an invalid response.");
        }

        const updatedDocument = {
          ...existingDocument,
          ...draft,
          version: payload.version,
          effectiveDate,
          lastUpdated,
          ...(file ? { fileName: file.name } : {}),
          ...(file ? { sections: [] } : {}),
        };
        setWorkspaceDocuments((current) =>
          current.map((document) =>
            document.id === existingDocument.id ? updatedDocument : document,
          ),
        );
        setSelectedDocument((current) =>
          current?.id === existingDocument.id ? updatedDocument : current,
        );
        recordAudit(
          file ? "Document content replaced" : "Document metadata updated",
          draft.title,
        );
        return;
      }

      const updatedDocument = {
        ...existingDocument,
        ...draft,
        effectiveDate,
        lastUpdated,
      };
      setWorkspaceDocuments((current) =>
        current.map((document) =>
          document.id === existingDocument.id ? updatedDocument : document,
        ),
      );
      setSelectedDocument((current) =>
        current?.id === existingDocument.id ? updatedDocument : current,
      );
      recordAudit("Document metadata updated", draft.title);
      return;
    }

    if (!file) {
      throw new Error("Select a document file to upload.");
    }

    const formData = new FormData();
    formData.append(
      "metadata",
      JSON.stringify({
        title: draft.title,
        category: draft.category,
        date: draft.effectiveDate,
        version: draft.version,
        status: draft.status,
      }),
    );
    formData.append("file", file, file.name);

    let response: Response;
    try {
      response = await authenticatedApiFetch(
        "/api/v1/documents/upload",
        {
          method: "POST",
          body: formData,
          cache: "no-store",
        },
      );
    } catch {
      throw new Error("Unable to reach the document upload service.");
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new Error("The document upload service returned an invalid response.");
    }
    if (!response.ok) {
      throw new Error(getErrorMessage(payload) ?? "Unable to upload the document.");
    }
    if (!isDocumentUploadResponse(payload)) {
      throw new Error("The document upload service returned an invalid response.");
    }

    const newDocument: KnowledgeDocument = {
      id: payload.doc_id,
      title: draft.title,
      category: draft.category,
      audience: draft.audience,
      version: draft.version,
      status: payload.status,
      effectiveDate,
      lastUpdated,
      fileName: file.name,
      isApiUploaded: true,
      sections: [],
    };
    setWorkspaceDocuments((current) => [newDocument, ...current]);
    recordAudit("Document uploaded", draft.title);
  };

  const deleteDocument = async (
    document: KnowledgeDocument,
  ): Promise<boolean> => {
    if (!window.confirm(`Permanently delete "${document.title}"?`)) {
      return false;
    }
    if (document.isApiUploaded) {
      let response: Response;
      try {
        response = await authenticatedApiFetch(
          `/api/v1/documents/${encodeURIComponent(document.id)}`,
          { method: "DELETE", cache: "no-store" },
        );
      } catch {
        throw new Error("Unable to reach the document service.");
      }
      if (!response.ok) {
        let payload: unknown;
        try {
          payload = await response.json();
        } catch {
          throw new Error("The document service returned an invalid response.");
        }
        throw new Error(
          getErrorMessage(payload) ?? "Unable to delete the document.",
        );
      }
    }
    setWorkspaceDocuments((current) =>
      current.filter((entry) => entry.id !== document.id),
    );
    if (selectedDocument?.id === document.id) {
      setSelectedDocument(null);
      setSelectedSectionHeading(undefined);
    }
    recordAudit("Document deleted", document.title);
    return true;
  };

  const handleLogout = async () => {
    apiKeyRequestVersion.current += 1;
    setMobileMenuOpen(false);
    setUserMenuOpen(false);
    setIsGeneratingApiKey(false);
    setGeneratedApiKey("");
    setApiKeyError("");
    setApiKeyCopied(false);
    setPendingQuestion("");
    setSelectedDocument(null);
    setSelectedSectionHeading(undefined);
    await logout();
    router.replace("/login");
  };

  const handleGenerateApiKey = async () => {
    if (isGeneratingApiKey) {
      return;
    }
    const requestVersion = ++apiKeyRequestVersion.current;
    setIsGeneratingApiKey(true);
    setApiKeyError("");
    setApiKeyCopied(false);
    try {
      const response = await authenticatedApiFetch("/api/v1/api-keys", {
        method: "POST",
        cache: "no-store",
      });
      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        throw new Error("The API key service returned an invalid response.");
      }
      if (!response.ok) {
        throw new Error(getErrorMessage(payload) ?? "Unable to generate an API key.");
      }
      if (
        !isRecord(payload) ||
        typeof payload.apiKey !== "string" ||
        typeof payload.id !== "string"
      ) {
        throw new Error("The API key service returned an invalid response.");
      }
      if (requestVersion === apiKeyRequestVersion.current) {
        setGeneratedApiKey(payload.apiKey);
      }
    } catch (error) {
      if (requestVersion === apiKeyRequestVersion.current) {
        setApiKeyError(
          error instanceof Error ? error.message : "Unable to generate an API key.",
        );
      }
    } finally {
      if (requestVersion === apiKeyRequestVersion.current) {
        setIsGeneratingApiKey(false);
      }
    }
  };

  const handleCopyApiKey = async () => {
    if (!generatedApiKey) {
      return;
    }
    try {
      await navigator.clipboard.writeText(generatedApiKey);
      setApiKeyCopied(true);
      setApiKeyError("");
    } catch {
      setApiKeyError("Unable to copy the API key. Select and copy it manually.");
    }
  };

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileMenuOpen ? "sidebar-open" : ""}`}>
        <div className="sidebar-brand">
          <span className="brand-mark" aria-hidden="true">
            <Icon name="shield" width={19} height={19} />
          </span>
          <span>
            <strong>Knowledge</strong>
            <small>Secure Assistant</small>
          </span>
          <button
            className="mobile-close"
            type="button"
            aria-label="Close navigation"
            onClick={() => setMobileMenuOpen(false)}
          >
            ×
          </button>
        </div>

        <nav className="navigation" aria-label="Primary navigation">
          <p className="nav-label">WORKSPACE</p>
          {navigation.map((item) => (
            <button
              className={`nav-item ${activeKey === item.key ? "active" : ""}`}
              type="button"
              key={item.key}
              onClick={() => handleNavigation(item)}
            >
              <Icon name={item.icon} />
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        <div className="sidebar-profile">
          <span className="avatar">{currentUser.initials}</span>
          <div className="profile-copy">
            <strong>{currentUser.name}</strong>
            <span>{currentUser.role}</span>
          </div>
        </div>
      </aside>

      {mobileMenuOpen && (
        <button
          className="sidebar-backdrop"
          type="button"
          aria-label="Close navigation"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      <div className="app-main">
        <header className="app-header">
          <button
            className="menu-button"
            type="button"
            aria-label="Open navigation"
            onClick={() => setMobileMenuOpen(true)}
          >
            <Icon name="menu" />
          </button>
          <div className="header-context">
            <span className="header-title">Secure Knowledge Assistant</span>
          </div>
          <div className="header-user" ref={userMenuRef}>
            <button
              className="user-menu-trigger"
              type="button"
              aria-haspopup="true"
              aria-expanded={userMenuOpen}
              aria-controls="user-menu"
              onClick={() => setUserMenuOpen((open) => !open)}
            >
              <span className="header-user-copy">
                <strong>{currentUser.name}</strong>
                <span>{currentUser.role}</span>
              </span>
              <span className="avatar">{currentUser.initials}</span>
              <span className="user-menu-chevron" aria-hidden="true">⌄</span>
            </button>
            {userMenuOpen && (
              <div
                className="user-menu"
                id="user-menu"
                role="group"
                aria-label="User actions"
              >
                <button
                  className="user-menu-action"
                  type="button"
                  disabled={isGeneratingApiKey}
                  onClick={() => void handleGenerateApiKey()}
                >
                  {isGeneratingApiKey
                    ? "Generating API key..."
                    : generatedApiKey
                      ? "Generate another API key"
                      : "Get API key"}
                </button>
                {generatedApiKey && (
                  <div className="generated-api-key">
                    <span>Copy this key now. It will only be shown here.</span>
                    <code>{generatedApiKey}</code>
                    <button
                      className="api-key-copy"
                      type="button"
                      onClick={() => void handleCopyApiKey()}
                    >
                      {apiKeyCopied ? "Copied" : "Copy key"}
                    </button>
                  </div>
                )}
                {apiKeyError && (
                  <p className="user-menu-error" role="alert">
                    {apiKeyError}
                  </p>
                )}
                <button
                  className="user-menu-action logout-menu-action"
                  type="button"
                  onClick={() => void handleLogout()}
                >
                  <Icon name="logout" />
                  Logout
                </button>
              </div>
            )}
          </div>
        </header>

        <main className="main-content">
          {documentListError && (
            <p className="inline-error" role="alert">
              Documents could not be loaded: {documentListError}
            </p>
          )}
          {!pageIsAllowed ? (
            <AccessDeniedPage onDashboard={() => navigateToKey("dashboard")} />
          ) : (
            <>
              {activeKey === "dashboard" && (
                <DashboardPage
                  documents={workspaceDocuments}
                  onNavigate={navigateToKey}
                  onOpenDocument={handleOpenDocument}
                  onSelectQuestion={handleSelectQuestion}
                  permissions={permissions}
                  user={currentUser}
                  userCount={users.length}
                />
              )}
              {activeKey === "assistant" && (
                <ChatPage
                  initialQuestion={pendingQuestion}
                  onInitialQuestionConsumed={() => setPendingQuestion("")}
                  onOpenDocument={handleOpenDocument}
                  onQuestionAsked={(question) =>
                    recordAudit("Chatbot question asked", question)
                  }
                  permissions={permissions}
                  user={currentUser}
                />
              )}
              {activeKey === "documents" && (
                <DocumentLibraryPage
                  documents={workspaceDocuments}
                  onOpenDocument={handleOpenDocument}
                  permissions={permissions}
                  user={currentUser}
                />
              )}
              {activeKey === "hr" && (
                <RoleKnowledgePage
                  documents={workspaceDocuments}
                  onOpenDocument={handleOpenDocument}
                  permissions={permissions}
                  role="HR"
                  user={currentUser}
                />
              )}
              {activeKey === "finance" && (
                <RoleKnowledgePage
                  documents={workspaceDocuments}
                  onOpenDocument={handleOpenDocument}
                  permissions={permissions}
                  role="Finance"
                  user={currentUser}
                />
              )}
              {activeKey === "users" && (
                <UserManagementPage
                  currentUser={currentUser}
                  onAddUser={addUser}
                  onAudit={recordAudit}
                  onUpdateUser={updateUser}
                  users={users}
                />
              )}
              {activeKey === "roles" && (
                <RolesPermissionsPage
                  onChange={setPermissions}
                  permissions={permissions}
                />
              )}
              {activeKey === "document-management" && (
                <DocumentManagementPage
                  currentUser={currentUser}
                  onDelete={deleteDocument}
                  onOpenDocument={handleOpenDocument}
                  onSave={saveDocument}
                  permissions={permissions}
                />
              )}
              {activeKey === "audit" && <AuditLogsPage records={auditRecords} />}
              {["document-management", "users", "roles", "audit"].indexOf(
                activeKey,
              ) === -1 &&
                ![
                  "dashboard",
                  "assistant",
                  "documents",
                  "hr",
                  "finance",
                ].includes(activeKey) && (
                  <PagePlaceholder title={activeItem.label} />
                )}
            </>
          )}
        </main>
      </div>
      {selectedDocument && (
        <DocumentViewer
          document={selectedDocument}
          error={documentPreviewError}
          initialSectionHeading={selectedSectionHeading}
          isLoading={isDocumentPreviewLoading}
          onClose={() => {
            documentPreviewRequest.current += 1;
            setSelectedDocument(null);
            setDocumentPreviewError("");
            setIsDocumentPreviewLoading(false);
          }}
        />
      )}
    </div>
  );
}

export default function Home() {
  return (
    <AuthProvider>
      <ApplicationShell />
    </AuthProvider>
  );
}
