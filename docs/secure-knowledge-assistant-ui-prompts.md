# Secure Knowledge Assistant — Frontend UI Prompts

## Project context

Build the UI first, with no backend work.

- Frontend: Next.js + TypeScript.
- Single monolithic application.
- Frontend-only implementation using local mock data and React state.
- No backend, database, REST APIs, MCP, real authentication, or LLM integration.
- No automated test cases or testing framework at this stage.
- Execute one prompt at a time. After each step, report all files created/modified and wait for approval.

### Demo users

| User | Application role | Team |
|---|---|---|
| Alex Morgan | Admin | Administration |
| John Smith | Employee | Engineering |
| Priya Sharma | Employee | HR |
| Michael Brown | Employee | Finance |

**Important:** Application role controls administrative capabilities. Team membership controls access to team-specific documents. HR and Finance are teams, not application roles.

---

# Prompt 1 — Login UI and Role-Based Application Shell

Build the frontend login experience and initial application layout.

## Login page

Create a professional company login page showing four demo user cards:

| User | Role | Team | Email |
|---|---|---|---|
| Alex Morgan | Admin | Administration | alex.admin@company.com |
| John Smith | Employee | Engineering | john.employee@company.com |
| Priya Sharma | Employee | HR | priya.hr@company.com |
| Michael Brown | Employee | Finance | michael.finance@company.com |

Each card must show the name, email, role badge, team and Login button. No password is required. Clicking Login simulates a successful login.

## Login behavior

- Set the selected user as the current user in frontend application state.
- Navigate to the dashboard.
- Show name, role and team in the application header.
- Provide Logout, returning to the login page.
- Use a simple frontend-only state/context solution.
- Do not implement real authentication or local-storage persistence.

## Application shell

After login, create:
- Left sidebar navigation
- Top header
- Main content area
- User profile section
- Logout action

Create a dashboard placeholder for each user type.

## Role/team-based navigation

### Employee in Engineering
- Dashboard
- Ask Knowledge Assistant
- My Documents

### Employee in HR
- Dashboard
- Ask Knowledge Assistant
- My Documents
- HR Knowledge

### Employee in Finance
- Dashboard
- Ask Knowledge Assistant
- My Documents
- Finance Knowledge

### Admin
- Dashboard
- Ask Knowledge Assistant
- Document Management
- User Management
- Roles & Permissions
- Audit Logs

All users can access the chatbot. HR users must not see Finance navigation; Finance users must not see HR navigation. Only Admin sees administration navigation.

## UI requirements

- Modern enterprise SaaS style.
- Consistent typography, spacing, colors and icons.
- Responsive layout and reusable components.
- Active navigation states.
- Avatar or initials in the header.
- Clearly display the current role and team.
- Avoid unnecessary animations and dependencies.

## Restrictions

Frontend only. No API calls, database, backend, real authentication, test framework or automated test cases. Do not implement the full pages belonging to the next steps.

## Completion report

Report:
1. What was implemented.
2. Files created.
3. Files modified.
4. Dependencies added.
5. How to run the application.
6. Manual instructions to log in as all four demo users and verify navigation.

**STOP after Step 1. Wait for my approval.**

---

# Prompt 2 — Dashboards, Chatbot and Document Pages

Continue from the existing implementation. Do not rebuild the login page or application shell.

## 1. Role/team-specific dashboards

### Engineering employee
- Welcome message
- Ask Knowledge Assistant quick action
- Recently available company documents
- Recent questions
- Suggested questions

### HR team member
- Welcome message
- HR knowledge assistant quick action
- HR document overview
- Recently updated HR documents
- Recent questions

### Finance team member
- Welcome message
- Finance knowledge assistant quick action
- Finance document overview
- Recently updated Finance documents
- Recent questions

### Admin
- Total documents
- Total users
- Number of teams
- Recent document updates
- Recent user activity
- Quick actions for document and user management

Use realistic frontend mock data.

## 2. Ask Knowledge Assistant — chatbot

Create a complete chatbot page accessible to all users.

Include:
- Chat message history
- User and assistant message bubbles
- Message input and send button
- Loading indicator
- Suggested questions
- Clear conversation action
- Source citations below assistant responses

Suggested questions:
- What is the annual leave policy?
- What is the employee expense reimbursement process?
- What is the purchase approval limit?
- How do I request access to company systems?

Use predefined mock responses based on the current user's team.

Example response:

> The Employee Handbook describes the annual leave entitlement in the applicable leave policy.

Sources:
- Employee Handbook
- Section: Annual Leave
- Page: 12

Clicking a citation should open an authorized document/section preview.

This is a UI demonstration only:
- Do not integrate an LLM or AI provider.
- Use mock responses.
- Do not imply a real AI request is happening.
- A brief loading state may precede the mock response.
- Never show confidential mock content to an unauthorized user.

## 3. My Documents

Create a document listing page for all users. Each document card or row should show:
- Document title
- Category
- Team
- Version
- Last updated date
- Status
- View action

Categories: General, HR, Finance and Engineering.

Mock visibility:
- Engineering employee: General and Engineering documents.
- HR team member: General and HR documents.
- Finance team member: General and Finance documents.
- Admin: All document metadata, but document content remains subject to explicit access permissions.

Do not show restricted document content to unauthorized users.

## 4. Team knowledge pages

Create:
- HR Knowledge — HR team only.
- Finance Knowledge — Finance team only.

Each page should include a title, description, relevant document cards, recently updated documents, search/filter UI and document preview action.

## 5. Document viewer

Create a reusable document preview displaying:
- Document title and version
- Effective date
- Section headings and content
- Page/section information
- Close/back navigation

Use sample document sections and content.

## 6. Frontend architecture

Create reusable components for dashboards, chat interface, chat messages, citations, document cards/lists, document viewer and role-aware navigation.

Keep mock data separate from UI components. Use a centralized frontend permission/visibility helper rather than scattering role checks throughout the application.

## Restrictions

No backend, database, REST API, MCP, real AI, automated test cases or test framework. Reuse the existing login and layout. Do not modify unrelated functionality.

## Completion report

Report files created/modified, pages implemented, role visibility rules and manual verification instructions.

**STOP after Step 2. Wait for approval.**

---

# Prompt 3 — Admin Management UI and Final UI Refinement

Continue from the existing implementation. Do not rebuild previously completed pages.

## 1. User Management

Create an Admin-only page with a user table containing:
- Name
- Email
- Application role
- Team
- Status
- Created date
- Actions

Use mock users. Add frontend-only interactions:
- Add and edit user
- Activate/deactivate user
- Assign application role
- Assign team
- Search and filter users

Use a modal or side panel for Add/Edit. Changes update local frontend state only.

## 2. Roles & Permissions

Create an Admin-only page.

Show application roles separately from team memberships.

Application roles:
- Admin
- Employee

Teams:
- HR
- Finance
- Engineering
- Administration

Application role controls administrative capabilities. Team membership controls access to team-specific documents.

Show this permissions matrix:

| Feature | Admin | Employee |
|---|---|---|
| Dashboard | Yes | Yes |
| Chatbot | Yes | Yes |
| My Documents | Yes | Yes |
| Document Management | Yes | No |
| User Management | Yes | No |
| Roles & Permissions | Yes | No |
| Audit Logs | Yes | No |

Also show document access:
- General documents: all teams
- HR documents: HR team
- Finance documents: Finance team
- Engineering documents: Engineering team

Provide UI to view and edit mock permissions.

Do not grant Admin automatic access to confidential document contents. Document content access must be separately controlled.

## 3. Document Management

Create an Admin-only page with:
- Document listing
- Frontend-only upload simulation
- Document title
- Category
- Team access
- Version
- Effective date
- Status
- Edit and delete actions
- Search and filtering

Upload modal fields:
- Document name
- Category
- Team access
- Version
- Effective date
- Local file selection

Simulate adding the document to the mock document list. Do not upload it to a server or persistent storage.

## 4. Audit Logs

Create an Admin-only page with mock activity records:
- User login
- Chatbot question asked
- Document viewed
- Document access denied
- Document metadata updated
- User role changed

Columns: Timestamp, User, Team, Action, Resource and Outcome.

Include search and filters. Clearly label these as demonstration records.

## 5. Permission behavior

Ensure the entire UI consistently respects the selected user's role and team.

Examples:
- Employee cannot open Admin pages by manually entering their URLs.
- HR cannot open Finance Knowledge.
- Finance cannot open HR Knowledge.
- Admin can access management pages.
- Admin can manage document metadata and access settings.
- Document content is visible only when the current user's explicit document access permits it.

For restricted routes, show an Access Denied page or redirect to the user's dashboard. Do not rely only on hiding sidebar links.

## 6. Final UI refinement

Review:
- Login
- Dashboard
- Chatbot
- My Documents
- HR Knowledge
- Finance Knowledge
- Document Viewer
- User Management
- Roles & Permissions
- Document Management
- Audit Logs

Ensure consistent design, responsive layout, working navigation, functional mock interactions, search/filter behavior where implemented, empty states, loading states and access-denied states.

## Restrictions

Frontend only. No backend, database, APIs, authentication integration, MCP, LLM or automated test cases/testing framework. Do not install unnecessary dependencies or refactor unrelated code.

## Completion report

Provide:
1. All completed pages.
2. Role-wise page visibility.
3. Team-wise document access behavior.
4. Files created and modified.
5. Dependencies added.
6. Manual instructions to verify each user.
7. Known limitations of the frontend-only implementation.

**STOP after Step 3. Wait for approval.**

---

## Expected navigation by demo user

| Page | Engineering employee | HR team member | Finance team member | Admin |
|---|:---:|:---:|:---:|:---:|
| Dashboard | Yes | Yes | Yes | Yes |
| Ask Knowledge Assistant | Yes | Yes | Yes | Yes |
| My Documents | Yes | Yes | Yes | Yes |
| HR Knowledge | No | Yes | No | No by default |
| Finance Knowledge | No | No | Yes | No by default |
| Document Management | No | No | No | Yes |
| User Management | No | No | No | Yes |
| Roles & Permissions | No | No | No | Yes |
| Audit Logs | No | No | No | Yes |

Admin access to confidential document content must be separately controlled through explicit document permissions. The Admin role alone does not grant access to HR or Finance content.

## Execution instructions

1. Open the existing project in Cursor.
2. Use Agent mode.
3. Paste Prompt 1 only.
4. Review the implementation and changed files.
5. Manually log in as each demo user and inspect navigation.
6. Approve Prompt 2 only after Prompt 1 is satisfactory.
7. Repeat the review-and-approval process for Prompt 3.

Do not ask Cursor to execute all three prompts together.
