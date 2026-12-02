import type { DemoUser, UserRole } from "../auth-context";
import type { IconName } from "../components/icon";
import {
  documents,
  type DocumentCategory,
  type KnowledgeDocument,
} from "../data/mock-data";

export type FeatureKey =
  | "dashboard"
  | "assistant"
  | "documents"
  | "documentManagement"
  | "userManagement"
  | "roles"
  | "auditLogs";

export interface PermissionSettings {
  featureAccess: Record<FeatureKey, Record<UserRole, boolean>>;
  documentAccess: Record<DocumentCategory, UserRole[]>;
}

export const initialPermissionSettings: PermissionSettings = {
  featureAccess: {
    dashboard: { Admin: true, Engineering: true, HR: true, Finance: true },
    assistant: { Admin: true, Engineering: true, HR: true, Finance: true },
    documents: { Admin: true, Engineering: true, HR: true, Finance: true },
    documentManagement: {
      Admin: true,
      Engineering: true,
      HR: true,
      Finance: true,
    },
    userManagement: {
      Admin: true,
      Engineering: false,
      HR: false,
      Finance: false,
    },
    roles: { Admin: true, Engineering: false, HR: false, Finance: false },
    auditLogs: { Admin: true, Engineering: false, HR: false, Finance: false },
  },
  documentAccess: {
    General: ["Admin", "Engineering", "HR", "Finance"],
    HR: ["HR"],
    Finance: ["Finance"],
    Engineering: ["Engineering"],
    Administration: ["Admin"],
  },
};

export const featurePermissionRows: {
  key: FeatureKey;
  label: string;
}[] = [
  { key: "dashboard", label: "Dashboard" },
  { key: "assistant", label: "Chatbot" },
  { key: "documents", label: "My Documents" },
  { key: "documentManagement", label: "Document Management" },
  { key: "userManagement", label: "User Management" },
  { key: "roles", label: "Roles & Permissions" },
  { key: "auditLogs", label: "Audit Logs" },
];

export interface NavigationItem {
  label: string;
  icon: IconName;
  key: string;
  permission?: FeatureKey;
}

export function getNavigation(
  user: DemoUser,
  permissions: PermissionSettings = initialPermissionSettings,
): NavigationItem[] {
  const entries: NavigationItem[] = [
    { label: "Dashboard", icon: "grid", key: "dashboard", permission: "dashboard" },
    {
      label: "Ask Knowledge Assistant",
      icon: "chat",
      key: "assistant",
      permission: "assistant",
    },
    {
      label: "My Documents",
      icon: "documents",
      key: "documents",
      permission: "documents",
    },
  ];

  entries.push(
    {
      label: "Document Management",
      icon: "documents",
      key: "document-management",
      permission: "documentManagement",
    },
    {
      label: "User Management",
      icon: "users",
      key: "users",
      permission: "userManagement",
    },
    {
      label: "Roles & Permissions",
      icon: "shield",
      key: "roles",
      permission: "roles",
    },
    {
      label: "Audit Logs",
      icon: "audit",
      key: "audit",
      permission: "auditLogs",
    },
  );

  if (user.role === "HR") {
    entries.push({ label: "HR Knowledge", icon: "team", key: "hr" });
  } else if (user.role === "Finance") {
    entries.push({ label: "Finance Knowledge", icon: "finance", key: "finance" });
  }

  return entries.filter(
    (entry) =>
      !entry.permission || permissions.featureAccess[entry.permission][user.role],
  );
}

export function canAccessPage(
  user: DemoUser,
  pageKey: string,
  permissions: PermissionSettings,
) {
  return getNavigation(user, permissions).some((item) => item.key === pageKey);
}

export function canAccessRoleKnowledge(user: DemoUser, role: "HR" | "Finance") {
  return user.role === role;
}

export function canViewDocumentContent(
  user: DemoUser,
  document: KnowledgeDocument,
  permissions: PermissionSettings = initialPermissionSettings,
) {
  if (document.isApiUploaded) {
    return true;
  }
  return hasDocumentAccess(user, document, permissions);
}

export function getVisibleDocumentMetadata(
  user: DemoUser,
  userDocuments: KnowledgeDocument[] = documents,
  permissions: PermissionSettings = initialPermissionSettings,
) {
  return userDocuments.filter(
    (document) => hasDocumentAccess(user, document, permissions),
  );
}

function hasDocumentAccess(
  user: DemoUser,
  document: KnowledgeDocument,
  permissions: PermissionSettings,
) {
  if (
    user.role === "Admin" &&
    (document.category === "HR" || document.category === "Finance")
  ) {
    return false;
  }

  return (
    (document.audience === "General" || document.audience === user.role) &&
    permissions.documentAccess[document.category].includes(user.role)
  );
}

export function getAccessibleDocuments(
  user: DemoUser,
  userDocuments: KnowledgeDocument[] = documents,
  permissions: PermissionSettings = initialPermissionSettings,
) {
  return getVisibleDocumentMetadata(user, userDocuments, permissions).filter(
    (document) => canViewDocumentContent(user, document, permissions),
  );
}

export function getDocumentsForRole(
  role: UserRole,
  userDocuments: KnowledgeDocument[] = documents,
) {
  return userDocuments.filter(
    (document) => document.audience === "General" || document.audience === role,
  );
}
