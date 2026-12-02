"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { type DemoUser, type UserRole } from "../auth-context";
import { authenticatedApiFetch } from "../lib/api-client";
import {
  recentQuestionsByRole,
  recentUserActivity,
  suggestedQuestions,
  audienceLabel,
  type DocumentCategory,
  type KnowledgeDocument,
} from "../data/mock-data";
import {
  canAccessRoleKnowledge,
  canViewDocumentContent,
  getAccessibleDocuments,
  getVisibleDocumentMetadata,
  type PermissionSettings,
} from "../lib/permissions";
import { Icon } from "./icon";

interface PageActions {
  onNavigate: (key: string) => void;
  onOpenDocument: (document: KnowledgeDocument) => void;
  onSelectQuestion: (question: string) => void;
  documents: KnowledgeDocument[];
  permissions: PermissionSettings;
  userCount: number;
}

function PageHeading({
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

export function DocumentCard({
  document,
  user,
  permissions,
  onOpenDocument,
}: {
  document: KnowledgeDocument;
  user: DemoUser;
  permissions: PermissionSettings;
  onOpenDocument: (document: KnowledgeDocument) => void;
}) {
  const canOpen = canViewDocumentContent(user, document, permissions);

  return (
    <article className="document-card">
      <div className="document-card-main">
        <span className="document-icon">
          <Icon name="file" />
        </span>
        <div className="document-card-title">
          <h3>{document.title}</h3>
          <span>{document.category}</span>
        </div>
      </div>
      <div className="document-card-meta">
        <span>
          <small>Role access</small>
          <strong>{audienceLabel(document.audience)}</strong>
        </span>
        <span>
          <small>Version</small>
          <strong>{document.version}</strong>
        </span>
        <span>
          <small>Updated</small>
          <strong>{document.lastUpdated}</strong>
        </span>
        <span>
          <small>Status</small>
          <strong className="status-label">{document.status}</strong>
        </span>
      </div>
      {canOpen ? (
        <button
          className="text-button"
          type="button"
          onClick={() => onOpenDocument(document)}
        >
          View
          <Icon name="arrow" width={15} height={15} />
        </button>
      ) : (
        <span className="restricted-label" aria-label="Content access restricted">
          <Icon name="lock" width={15} height={15} />
          Restricted
        </span>
      )}
    </article>
  );
}

function DocumentList({
  documentsToShow,
  user,
  permissions,
  onOpenDocument,
}: {
  documentsToShow: KnowledgeDocument[];
  user: DemoUser;
  permissions: PermissionSettings;
  onOpenDocument: (document: KnowledgeDocument) => void;
}) {
  if (documentsToShow.length === 0) {
    return (
      <div className="empty-state">
        <Icon name="search" />
        <strong>No documents found</strong>
        <span>Try changing your search or category filter.</span>
      </div>
    );
  }

  return (
    <div className="document-list">
      {documentsToShow.map((document) => (
        <DocumentCard
          document={document}
          key={document.id}
          onOpenDocument={onOpenDocument}
          permissions={permissions}
          user={user}
        />
      ))}
    </div>
  );
}

function DocumentSearch({
  query,
  onQueryChange,
  category,
  onCategoryChange,
  categories,
}: {
  query: string;
  onQueryChange: (value: string) => void;
  category: string;
  onCategoryChange: (value: string) => void;
  categories: string[];
}) {
  return (
    <div className="library-toolbar">
      <label className="search-field">
        <Icon name="search" />
        <input
          type="search"
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder="Search documents"
          aria-label="Search documents"
        />
      </label>
      <label className="filter-field">
        <Icon name="filter" />
        <select
          value={category}
          onChange={(event) => onCategoryChange(event.target.value)}
          aria-label="Filter by category"
        >
          <option value="All categories">All categories</option>
          {categories.map((option) => (
            <option value={option} key={option}>
              {option}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

export function DocumentLibraryPage({
  user,
  documents,
  permissions,
  onOpenDocument,
}: {
  user: DemoUser;
  documents: KnowledgeDocument[];
  permissions: PermissionSettings;
  onOpenDocument: (document: KnowledgeDocument) => void;
}) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All categories");
  const availableDocuments = getVisibleDocumentMetadata(user, documents, permissions);
  const categories = [...new Set(availableDocuments.map((document) => document.category))];
  const filteredDocuments = availableDocuments.filter((document) => {
    const matchesQuery = `${document.title} ${document.category} ${document.audience}`
      .toLowerCase()
      .includes(query.toLowerCase());
    return matchesQuery && (category === "All categories" || document.category === category);
  });

  return (
    <div className="workspace-page">
      <PageHeading
        eyebrow="DOCUMENT LIBRARY"
        title="My Documents"
        description={
          user.role === "Admin"
            ? "Browse document metadata. Content previews follow your assigned access permissions."
            : `Browse company and ${user.role} documents available to you.`
        }
      />
      <DocumentSearch
        categories={categories}
        category={category}
        onCategoryChange={setCategory}
        onQueryChange={setQuery}
        query={query}
      />
      <DocumentList
        documentsToShow={filteredDocuments}
        onOpenDocument={onOpenDocument}
        permissions={permissions}
        user={user}
      />
    </div>
  );
}

export function RoleKnowledgePage({
  user,
  role,
  documents,
  permissions,
  onOpenDocument,
}: {
  user: DemoUser;
  role: "HR" | "Finance";
  documents: KnowledgeDocument[];
  permissions: PermissionSettings;
  onOpenDocument: (document: KnowledgeDocument) => void;
}) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All categories");

  if (!canAccessRoleKnowledge(user, role)) {
    return (
      <PageHeading
        eyebrow="RESTRICTED"
        title="Knowledge collection unavailable"
        description="This role knowledge collection is only available to its authorized users."
      />
    );
  }

  const roleDocuments = getAccessibleDocuments(user, documents, permissions).filter(
    (document) => document.audience === role,
  );
  const categories = [...new Set(roleDocuments.map((document) => document.category))];
  const filteredDocuments = roleDocuments.filter((document) => {
    const matchesQuery = `${document.title} ${document.category}`
      .toLowerCase()
      .includes(query.toLowerCase());
    return matchesQuery && (category === "All categories" || document.category === category);
  });

  return (
    <div className="workspace-page">
      <PageHeading
        eyebrow={`${role.toUpperCase()} KNOWLEDGE`}
        title={`${role} Knowledge`}
        description={`Policies, guides and recently updated documents for the ${role} role.`}
      />
      <DocumentSearch
        categories={categories}
        category={category}
        onCategoryChange={setCategory}
        onQueryChange={setQuery}
        query={query}
      />
      <DocumentList
        documentsToShow={filteredDocuments}
        onOpenDocument={onOpenDocument}
        permissions={permissions}
        user={user}
      />
    </div>
  );
}

function MetricCard({
  label,
  value,
  icon,
}: {
  label: string;
  value: string | number;
  icon: "documents" | "users" | "team";
}) {
  return (
    <article className="metric-card">
      <span className="metric-icon">
        <Icon name={icon} />
      </span>
      <div>
        <span>{label}</span>
        <strong>{value}</strong>
      </div>
    </article>
  );
}

function DashboardDocumentSection({
  title,
  items,
  user,
  permissions,
  onOpenDocument,
  onViewAll,
}: {
  title: string;
  items: KnowledgeDocument[];
  user: DemoUser;
  permissions: PermissionSettings;
  onOpenDocument: (document: KnowledgeDocument) => void;
  onViewAll: () => void;
}) {
  return (
    <section className="dashboard-section">
      <div className="section-heading">
        <h2>{title}</h2>
        <button className="quiet-button" type="button" onClick={onViewAll}>
          View all
          <Icon name="arrow" width={14} height={14} />
        </button>
      </div>
      <DocumentList
        documentsToShow={items}
        onOpenDocument={onOpenDocument}
        permissions={permissions}
        user={user}
      />
    </section>
  );
}

function QuestionList({
  questions,
  onSelect,
}: {
  questions: string[];
  onSelect: (question: string) => void;
}) {
  return (
    <div className="question-list">
      {questions.map((question) => (
        <button
          className="question-link"
          type="button"
          key={question}
          onClick={() => onSelect(question)}
        >
          <span>{question}</span>
          <Icon name="arrow" width={15} height={15} />
        </button>
      ))}
    </div>
  );
}

function ActivityPanel() {
  return (
    <section className="dashboard-section">
      <div className="section-heading">
        <h2>Recent user activity</h2>
        <span className="subtle-label">Latest</span>
      </div>
      <div className="activity-list">
        {recentUserActivity.map((activity) => (
          <article className="activity-row" key={activity.name}>
            <span className="avatar">{activity.name.split(" ").map((part) => part[0]).join("")}</span>
            <div>
              <strong>{activity.name}</strong>
              <span>{activity.action}</span>
            </div>
            <time>{activity.time}</time>
          </article>
        ))}
      </div>
    </section>
  );
}

export function DashboardPage({
  user,
  documents,
  permissions,
  userCount,
  onNavigate,
  onOpenDocument,
  onSelectQuestion,
}: PageActions & { user: DemoUser }) {
  const visibleDocuments = getAccessibleDocuments(user, documents, permissions);
  const recentQuestions = recentQuestionsByRole[user.role] ?? [];
  const recentDocuments = visibleDocuments
    .filter(
      (document) =>
        document.audience === user.role || document.audience === "General",
    )
    .slice()
    .sort((a, b) => b.lastUpdated.localeCompare(a.lastUpdated))
    .slice(0, 3);

  if (user.role === "Admin") {
    const allMetadata = getVisibleDocumentMetadata(user, documents, permissions);
    const updatedDocuments = allMetadata
      .slice()
      .sort((a, b) => b.lastUpdated.localeCompare(a.lastUpdated))
      .slice(0, 3);
    const categoryCount = new Set(allMetadata.map((document) => document.category)).size;

    return (
      <div className="workspace-page">
        <PageHeading
          eyebrow="ADMINISTRATION"
          title={`Welcome, ${user.name.split(" ")[0]}`}
          description="Here's an overview of your knowledge workspace."
          action={
            <button
              className="primary-action"
              type="button"
              onClick={() => onNavigate("document-management")}
            >
              <Icon name="documents" />
              Manage documents
            </button>
          }
        />
        <div className="metrics-grid">
          <MetricCard icon="documents" label="Total documents" value={allMetadata.length} />
          <MetricCard icon="users" label="Total users" value={userCount} />
          <MetricCard icon="documents" label="Available categories" value={categoryCount} />
        </div>
        <div className="admin-dashboard-grid">
          <DashboardDocumentSection
            items={updatedDocuments}
            onOpenDocument={onOpenDocument}
            onViewAll={() => onNavigate("documents")}
            permissions={permissions}
            title="Recent document updates"
            user={user}
          />
          <ActivityPanel />
        </div>
        <section className="quick-actions-panel">
          <div className="section-heading">
            <h2>Quick actions</h2>
          </div>
          <div className="quick-action-row">
            <button type="button" onClick={() => onNavigate("document-management")}>
              <Icon name="documents" />
              <span>Document management</span>
              <Icon name="arrow" width={15} height={15} />
            </button>
            <button type="button" onClick={() => onNavigate("users")}>
              <Icon name="users" />
              <span>User management</span>
              <Icon name="arrow" width={15} height={15} />
            </button>
          </div>
        </section>
      </div>
    );
  }

  const roleDocuments = visibleDocuments.filter(
    (document) => document.audience === user.role,
  );
  const heading =
    user.role === "Engineering"
      ? "Your company knowledge, at your fingertips."
      : `Your ${user.role} knowledge, all in one place.`;
  const docTitle =
    user.role === "Engineering"
      ? "Recently available company documents"
      : user.role === "HR"
        ? "Recently updated HR documents"
        : "Recently updated Finance documents";

  return (
    <div className="workspace-page">
      <PageHeading
        eyebrow={`${user.role.toUpperCase()} WORKSPACE`}
        title={`Welcome, ${user.name.split(" ")[0]}`}
        description={heading}
        action={
          <button className="primary-action" type="button" onClick={() => onNavigate("assistant")}>
            <Icon name="chat" />
            Ask Knowledge Assistant
          </button>
        }
      />
      {user.role !== "Engineering" && (
        <div className="team-overview-card">
          <div className="overview-copy">
            <span className="summary-icon">
              <Icon name={user.role === "HR" ? "team" : "finance"} />
            </span>
            <div>
              <span>{user.role} knowledge collection</span>
              <strong>{roleDocuments.length} role documents</strong>
            </div>
          </div>
          <button
            className="quiet-button"
            type="button"
            onClick={() => onNavigate(user.role === "HR" ? "hr" : "finance")}
          >
            Explore knowledge
            <Icon name="arrow" width={14} height={14} />
          </button>
        </div>
      )}
      <div className="employee-dashboard-grid">
        <DashboardDocumentSection
          items={recentDocuments}
          onOpenDocument={onOpenDocument}
          onViewAll={() => onNavigate("documents")}
          permissions={permissions}
          title={docTitle}
          user={user}
        />
        <section className="dashboard-section">
          <div className="section-heading">
            <h2>Recent questions</h2>
            <span className="subtle-label">Your role</span>
          </div>
          {recentQuestions.length > 0 ? (
            <QuestionList questions={recentQuestions} onSelect={onSelectQuestion} />
          ) : (
            <p className="empty-note">Your recent questions will appear here.</p>
          )}
          <div className="suggested-block">
            <h3>Suggested questions</h3>
            <QuestionList
              questions={suggestedQuestions.slice(0, 3)}
              onSelect={onSelectQuestion}
            />
          </div>
        </section>
      </div>
    </div>
  );
}

interface ChatMessageData {
  id: number;
  role: "user" | "assistant";
  text: string;
  source?: {
    document: KnowledgeDocument;
    sectionHeading: string;
  };
}

interface KnowledgeSearchResult {
  documentId: string;
  documentTitle: string;
  category: DocumentCategory;
  audience: UserRole | "General";
  sectionTitle: string;
  content: string;
  version: string;
  date: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isDocumentCategory(value: unknown): value is DocumentCategory {
  return (
    value === "General" ||
    value === "HR" ||
    value === "Finance" ||
    value === "Engineering" ||
    value === "Administration"
  );
}

function isDocumentAudience(value: unknown): value is UserRole | "General" {
  return (
    value === "General" ||
    value === "Admin" ||
    value === "Engineering" ||
    value === "HR" ||
    value === "Finance"
  );
}

function isKnowledgeSearchResponse(
  value: unknown,
): value is { result: KnowledgeSearchResult | null } {
  if (!isRecord(value)) {
    return false;
  }
  if (value.result === null) {
    return true;
  }
  const result = value.result;
  return isRecord(result) &&
    typeof result.documentId === "string" &&
    typeof result.documentTitle === "string" &&
    isDocumentCategory(result.category) &&
    isDocumentAudience(result.audience) &&
    typeof result.sectionTitle === "string" &&
    typeof result.content === "string" &&
    typeof result.version === "string" &&
    typeof result.date === "string";
}

function ChatMessage({
  message,
  user,
  permissions,
  onOpenCitation,
}: {
  message: ChatMessageData;
  user: DemoUser;
  permissions: PermissionSettings;
  onOpenCitation: (
    document: KnowledgeDocument,
    sectionHeading: string,
  ) => void;
}) {
  const messageSource = message.source;
  const sourceDocument = messageSource?.document;
  const accessibleSource =
    sourceDocument && canViewDocumentContent(user, sourceDocument, permissions)
      ? sourceDocument
      : undefined;

  return (
    <article className={`chat-message ${message.role}`}>
      {message.role === "assistant" && (
        <span className="assistant-avatar">
          <Icon name="sparkles" width={17} height={17} />
        </span>
      )}
      <div className="message-content">
        <div className="message-bubble">
          <p>{message.text}</p>
        </div>
        {accessibleSource && messageSource && (
          <div className="citation-block">
            <span className="citation-label">SOURCES</span>
            <button
              className="citation-card"
              type="button"
              onClick={() =>
                onOpenCitation(accessibleSource, messageSource.sectionHeading)
              }
            >
              <Icon name="documents" width={16} height={16} />
              <span>
                <strong>{accessibleSource.title}</strong>
                <small>
                  Section: {messageSource.sectionHeading}
                </small>
              </span>
              <Icon name="arrow" width={14} height={14} />
            </button>
          </div>
        )}
      </div>
      {message.role === "user" && (
        <span className="avatar">{user.initials}</span>
      )}
    </article>
  );
}

function LoadingMessage() {
  return (
    <div className="chat-message assistant" aria-live="polite">
      <span className="assistant-avatar">
        <Icon name="sparkles" width={17} height={17} />
      </span>
      <div className="loading-bubble">
        <span />
        <span />
        <span />
        <small>Preparing a response from your available knowledge...</small>
      </div>
    </div>
  );
}

export function ChatPage({
  user,
  permissions,
  initialQuestion,
  onInitialQuestionConsumed,
  onOpenDocument,
  onQuestionAsked,
}: {
  user: DemoUser;
  permissions: PermissionSettings;
  initialQuestion: string;
  onInitialQuestionConsumed: () => void;
  onOpenDocument: (
    document: KnowledgeDocument,
    sectionHeading?: string,
  ) => void;
  onQuestionAsked: (question: string) => void;
}) {
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [messages, setMessages] = useState<ChatMessageData[]>([
    {
      id: 0,
      role: "assistant",
      text: `Hi ${user.name.split(" ")[0]}, I can help you find information in documents available to your ${user.role} role. Choose a suggested question or ask your own.`,
    },
  ]);
  const nextId = useRef(1);
  const pendingRequest = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!initialQuestion) return;
    setInput(initialQuestion);
    onInitialQuestionConsumed();
  }, [initialQuestion, onInitialQuestionConsumed]);

  useEffect(
    () => () => {
      pendingRequest.current?.abort();
    },
    [],
  );

  const sendQuestion = async (question = input) => {
    const trimmed = question.trim();
    if (!trimmed || isLoading) return;

    onQuestionAsked(trimmed);
    setError("");
    setInput("");
    setMessages((current) => [
      ...current,
      { id: nextId.current++, role: "user", text: trimmed },
    ]);
    setIsLoading(true);
    const request = new AbortController();
    pendingRequest.current = request;
    try {
      const response = await authenticatedApiFetch(
        "/api/v1/ask",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ question: trimmed }),
          cache: "no-store",
          signal: request.signal,
        },
      );
      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        throw new Error("The knowledge search service returned an invalid response.");
      }
      if (!response.ok) {
        throw new Error(
          isRecord(payload) && typeof payload.error === "string"
            ? payload.error
            : "Unable to search document knowledge.",
        );
      }
      if (!isKnowledgeSearchResponse(payload)) {
        throw new Error("The knowledge search service returned an invalid response.");
      }

      const result = payload.result;
      if (!result) {
        setMessages((current) => [
          ...current,
          {
            id: nextId.current++,
            role: "assistant",
            text: "I couldn't find relevant information in the documents available to you.",
          },
        ]);
        return;
      }

      const sourceDocument: KnowledgeDocument = {
        id: result.documentId,
        title: result.documentTitle,
        category: result.category,
        audience: result.audience,
        version: result.version,
        lastUpdated: result.date,
        effectiveDate: result.date,
        status: "Active",
        isApiUploaded: true,
        sections: [],
      };
      if (!canViewDocumentContent(user, sourceDocument, permissions)) {
        setError("No accessible source is available for that result.");
        return;
      }
      setMessages((current) => [
        ...current,
        {
          id: nextId.current++,
          role: "assistant",
          text: result.content,
          source: {
            document: sourceDocument,
            sectionHeading: result.sectionTitle,
          },
        },
      ]);
    } catch (requestError) {
      if (!request.signal.aborted) {
        setError(
          requestError instanceof Error
            ? requestError.message
            : "Unable to search document knowledge.",
        );
      }
    } finally {
      if (pendingRequest.current === request) {
        pendingRequest.current = null;
        setIsLoading(false);
      }
    }
  };

  const clearConversation = () => {
    pendingRequest.current?.abort();
    pendingRequest.current = null;
    setIsLoading(false);
    setError("");
    nextId.current = 1;
    setMessages([
      {
        id: 0,
        role: "assistant",
        text: `Hi ${user.name.split(" ")[0]}, I can help you find information in documents available to your ${user.role} role. Choose a suggested question or ask your own.`,
      },
    ]);
  };

  return (
    <div className="workspace-page chat-workspace">
      <PageHeading
        eyebrow="KNOWLEDGE ASSISTANT"
        title="Ask your knowledge assistant"
        description={`Find the closest matching excerpt in active documents available to your ${user.role} role.`}
        action={
          <button
            className="quiet-button clear-button"
            type="button"
            onClick={clearConversation}
          >
            <Icon name="refresh" />
            Clear conversation
          </button>
        }
      />
      <section className="chat-panel" aria-label="Knowledge assistant conversation">
        <div className="chat-history" aria-live="polite">
          {messages.map((message) => (
            <ChatMessage
              key={message.id}
              message={message}
              onOpenCitation={onOpenDocument}
              permissions={permissions}
              user={user}
            />
          ))}
          {isLoading && <LoadingMessage />}
          {error && <p className="inline-error" role="alert">{error}</p>}
        </div>

        <div className="chat-compose-area">
          {messages.length === 1 && (
            <div className="suggested-questions">
              <span>TRY ASKING</span>
              <div>
                {suggestedQuestions.map((question) => (
                  <button
                    className="suggestion-chip"
                    type="button"
                    key={question}
                    disabled={isLoading}
                    onClick={() => sendQuestion(question)}
                  >
                    {question}
                  </button>
                ))}
              </div>
            </div>
          )}
          <form
            className="chat-input-form"
            onSubmit={(event) => {
              event.preventDefault();
              sendQuestion();
            }}
          >
            <label className="visually-hidden" htmlFor="chat-question">
              Ask a question
            </label>
            <input
              id="chat-question"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="Ask a question about your company knowledge..."
              disabled={isLoading}
            />
            <button
              type="submit"
              disabled={!input.trim() || isLoading}
              aria-label="Send question"
            >
              <Icon name="send" />
            </button>
          </form>
          <p className="chat-disclaimer">
            Results are retrieved from indexed document content; no generated answer is added.
          </p>
        </div>
      </section>
    </div>
  );
}

export function PagePlaceholder({ title }: { title: string }) {
  return (
    <div className="workspace-page">
      <PageHeading
        eyebrow="WORKSPACE"
        title={title}
        description="This workspace area is ready for a future implementation step."
      />
    </div>
  );
}
