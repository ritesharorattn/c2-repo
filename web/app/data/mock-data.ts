import type { UserRole } from "../auth-context";

export type DocumentCategory =
  | "General"
  | "HR"
  | "Finance"
  | "Engineering"
  | "Administration";

export interface DocumentSection {
  heading: string;
  headingPath?: string[];
  page: number | null;
  pageEnd?: number | null;
  content: string;
}

export interface KnowledgeDocument {
  id: string;
  title: string;
  category: DocumentCategory;
  audience: UserRole | "General";
  version: string;
  lastUpdated: string;
  effectiveDate: string;
  status: "Active" | "In review";
  fileName?: string;
  isApiUploaded?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
  sections: DocumentSection[];
}

export const documents: KnowledgeDocument[] = [
  {
    id: "employee-handbook",
    title: "Employee Handbook",
    category: "General",
    audience: "General",
    version: "3.2",
    lastUpdated: "Nov 18, 2026",
    effectiveDate: "Oct 1, 2026",
    status: "Active",
    sections: [
      {
        heading: "Annual Leave",
        page: 12,
        content:
          "Employees should review their current leave balance and submit time-off requests through the company leave process. Managers review requests based on team coverage and applicable policy.",
      },
      {
        heading: "Workplace Guidelines",
        page: 6,
        content:
          "This handbook summarizes shared workplace guidance. Role-specific procedures are available in the relevant knowledge collection.",
      },
    ],
  },
  {
    id: "employee-expense",
    title: "Employee Expense Policy",
    category: "General",
    audience: "General",
    version: "2.4",
    lastUpdated: "Nov 12, 2026",
    effectiveDate: "Sep 1, 2026",
    status: "Active",
    sections: [
      {
        heading: "Submitting Expenses",
        page: 8,
        content:
          "Submit itemized receipts with a business purpose through the expense process. Requests are reviewed by the appropriate manager and finance contact.",
      },
    ],
  },
  {
    id: "it-access",
    title: "Company Systems Access Guide",
    category: "General",
    audience: "General",
    version: "1.8",
    lastUpdated: "Nov 08, 2026",
    effectiveDate: "Aug 15, 2026",
    status: "Active",
    sections: [
      {
        heading: "Requesting Access",
        page: 4,
        content:
          "Request access through the approved access request workflow. Include the system name and business reason; your manager and system owner will review the request.",
      },
    ],
  },
  {
    id: "procurement-guidelines",
    title: "Procurement Guidelines",
    category: "General",
    audience: "General",
    version: "1.3",
    lastUpdated: "Nov 03, 2026",
    effectiveDate: "Jul 1, 2026",
    status: "Active",
    sections: [
      {
        heading: "Purchase Requests",
        page: 5,
        content:
          "Submit purchase requests through the approved procurement workflow. The appropriate team will route each request for review according to its category and applicable approvals.",
      },
    ],
  },
  {
    id: "engineering-runbook",
    title: "Engineering On-call Runbook",
    category: "Engineering",
    audience: "Engineering",
    version: "4.1",
    lastUpdated: "Nov 26, 2026",
    effectiveDate: "Nov 01, 2026",
    status: "Active",
    sections: [
      {
        heading: "Incident Handover",
        page: 9,
        content:
          "Record the current impact, actions taken, and follow-up owner in the incident log before handing over an active incident.",
      },
    ],
  },
  {
    id: "hr-leave",
    title: "HR Leave Administration Guide",
    category: "HR",
    audience: "HR",
    version: "2.1",
    lastUpdated: "Nov 24, 2026",
    effectiveDate: "Oct 15, 2026",
    status: "Active",
    sections: [
      {
        heading: "Leave Requests",
        page: 3,
        content:
          "HR reviews leave policy questions and supports managers with requests that need additional policy guidance.",
      },
    ],
  },
  {
    id: "hr-onboarding",
    title: "Hiring & Onboarding Guide",
    category: "HR",
    audience: "HR",
    version: "1.6",
    lastUpdated: "Nov 20, 2026",
    effectiveDate: "Sep 20, 2026",
    status: "Active",
    sections: [
      {
        heading: "New Hire Onboarding",
        page: 7,
        content:
          "Coordinate the new hire's onboarding checklist with the hiring manager and assigned onboarding partner.",
      },
    ],
  },
  {
    id: "finance-expense",
    title: "Finance Expense Reimbursement Guide",
    category: "Finance",
    audience: "Finance",
    version: "2.0",
    lastUpdated: "Nov 25, 2026",
    effectiveDate: "Nov 01, 2026",
    status: "Active",
    sections: [
      {
        heading: "Reimbursement Review",
        page: 6,
        content:
          "Finance reviews submitted receipts and business purposes against the current reimbursement policy before processing eligible claims.",
      },
    ],
  },
  {
    id: "finance-approval",
    title: "Finance Purchase Approval Matrix",
    category: "Finance",
    audience: "Finance",
    version: "3.0",
    lastUpdated: "Nov 22, 2026",
    effectiveDate: "Oct 01, 2026",
    status: "Active",
    sections: [
      {
        heading: "Approval Routing",
        page: 2,
        content:
          "Purchase requests are routed to the designated approver based on the request category and current approval matrix. Contact Finance for the applicable approval path.",
      },
    ],
  },
  {
    id: "admin-policy",
    title: "Knowledge Workspace Administration",
    category: "Administration",
    audience: "Admin",
    version: "1.1",
    lastUpdated: "Nov 19, 2026",
    effectiveDate: "Oct 20, 2026",
    status: "Active",
    sections: [
      {
        heading: "Content Review",
        page: 3,
        content:
          "Workspace administrators coordinate content review schedules and maintain document ownership records.",
      },
    ],
  },
];

export const suggestedQuestions = [
  "What is the annual leave policy?",
  "What is the employee expense reimbursement process?",
  "What is the purchase approval limit?",
  "How do I request access to company systems?",
];

export interface MockAnswer {
  text: string;
  documentId: string;
  sectionHeading: string;
}

export function getMockAnswer(question: string, role: UserRole): MockAnswer {
  const normalized = question.toLowerCase();

  if (normalized.includes("leave") || normalized.includes("annual")) {
    return {
      text:
        role === "HR"
          ? "The HR leave guide explains how HR supports leave requests and additional policy questions."
          : role === "Engineering"
            ? "The Employee Handbook describes the annual leave process. Coordinate plans with your manager to maintain team coverage."
            : "The Employee Handbook describes the annual leave process. Check your current leave balance and submit requests through the company leave process.",
      documentId: role === "HR" ? "hr-leave" : "employee-handbook",
      sectionHeading: role === "HR" ? "Leave Requests" : "Annual Leave",
    };
  }

  if (normalized.includes("expense") || normalized.includes("reimburse")) {
    return {
      text:
        role === "Finance"
          ? "Finance reviews reimbursement requests with itemized receipts and a business purpose against the current policy."
          : `For the ${role} role, submit itemized receipts with a business purpose. Requests are reviewed by the appropriate manager and finance contact.`,
      documentId: role === "Finance" ? "finance-expense" : "employee-expense",
      sectionHeading:
        role === "Finance" ? "Reimbursement Review" : "Submitting Expenses",
    };
  }

  if (normalized.includes("purchase") || normalized.includes("approval")) {
    return {
      text:
        role === "Finance"
          ? "The Finance approval matrix routes purchase requests to designated approvers based on category. Contact Finance for the current approval path."
          : `Submit purchase requests through the approved workflow. Requests are routed for review according to category and applicable approvals.`,
      documentId: role === "Finance" ? "finance-approval" : "procurement-guidelines",
      sectionHeading:
        role === "Finance" ? "Approval Routing" : "Purchase Requests",
    };
  }

  return {
    text:
      "Request access through the approved workflow with the system name and business reason. Your manager and the system owner will review it.",
    documentId: "it-access",
    sectionHeading: "Requesting Access",
  };
}

export const recentQuestionsByRole: Partial<Record<UserRole, string[]>> = {
  Engineering: [
    "Where can I find the on-call handover steps?",
    "How do I request access to company systems?",
  ],
  HR: [
    "Where can managers find leave guidance?",
    "What should a new hire complete during onboarding?",
  ],
  Finance: [
    "How are expense claims reviewed?",
    "Where can I find the purchase approval workflow?",
  ],
};

export const recentUserActivity = [
  { name: "John Smith", action: "Viewed Engineering On-call Runbook", time: "12 min ago" },
  { name: "Priya Sharma", action: "Viewed HR Leave Administration Guide", time: "34 min ago" },
  { name: "Michael Brown", action: "Viewed Finance Expense Reimbursement Guide", time: "1 hr ago" },
];

export type AuditAction =
  | "User login"
  | "Chatbot question asked"
  | "Document viewed"
  | "Document access denied"
  | "Document metadata updated"
  | "User role changed"
  | "Document uploaded"
  | "Document deleted"
  | "User created"
  | "User metadata updated"
  | "User status changed";

export interface AuditRecord {
  id: string;
  timestamp: string;
  user: string;
  role: UserRole;
  action: AuditAction;
  resource: string;
  outcome: "Success" | "Denied";
}

export const initialAuditRecords: AuditRecord[] = [
  {
    id: "audit-login",
    timestamp: "Nov 30, 2026 · 09:42",
    user: "Alex Morgan",
    role: "Admin",
    action: "User login",
    resource: "Knowledge workspace",
    outcome: "Success",
  },
  {
    id: "audit-chat",
    timestamp: "Nov 30, 2026 · 09:36",
    user: "John Smith",
    role: "Engineering",
    action: "Chatbot question asked",
    resource: "Company systems access",
    outcome: "Success",
  },
  {
    id: "audit-view",
    timestamp: "Nov 30, 2026 · 09:28",
    user: "Priya Sharma",
    role: "HR",
    action: "Document viewed",
    resource: "HR Leave Administration Guide",
    outcome: "Success",
  },
  {
    id: "audit-denied",
    timestamp: "Nov 30, 2026 · 09:19",
    user: "John Smith",
    role: "Engineering",
    action: "Document access denied",
    resource: "Finance Purchase Approval Matrix",
    outcome: "Denied",
  },
  {
    id: "audit-metadata",
    timestamp: "Nov 29, 2026 · 16:54",
    user: "Alex Morgan",
    role: "Admin",
    action: "Document metadata updated",
    resource: "Employee Handbook",
    outcome: "Success",
  },
  {
    id: "audit-role",
    timestamp: "Nov 29, 2026 · 16:21",
    user: "Alex Morgan",
    role: "Admin",
    action: "User role changed",
    resource: "John Smith · Engineering",
    outcome: "Success",
  },
];

export function documentForId(id: string) {
  return documents.find((document) => document.id === id);
}

export function audienceLabel(audience: UserRole | "General") {
  return audience === "General" ? "Company-wide" : audience;
}
