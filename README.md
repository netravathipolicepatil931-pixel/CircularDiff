# CircularDiff

**Every Update. Clearly Understood.**

A university circular management, version comparison, and academic deadline intelligence platform built with React, TypeScript, Express, Gemini AI, and Supabase.

---

## About the Project

Universities frequently publish official circulars as long PDF or Word documents covering examinations, fee deadlines, timetable revisions, and academic regulations. Students often miss important updates, struggle to spot what changed in a revised notice, or lose track of deadlines buried inside multi-page circulars.

**CircularDiff** provides separate **Admin** and **Student** workspaces to solve this workflow end to end: administrators upload and review circulars with AI-assisted extraction, while students receive relevant published notices, side-by-side version comparisons, translated summaries, a citation-grounded Q&A assistant, and a personal task/deadline calendar.

---

## Problem Statement

1. **Scattered & lengthy notices:** Critical dates and action items are buried in dense multi-page PDF/DOCX circulars.
2. **Unclear revisions:** When a circular is updated (`v1.0` → `v2.0`), students have no quick way to see what was added, removed, or changed.
3. **Conflicting circulars:** Separate departments or offices can publish overlapping exam dates or contradictory instructions without automated checks.
4. **Language & accessibility barriers:** Students benefit from clear plain-language explanations and regional language summaries (`English`, `Kannada`, `Hindi`).

---

## Objectives

- Centralize official university circulars with role-based access for **Administrators** and **Students**.
- Extract text from text-selectable `.pdf` and `.docx` documents and use Gemini AI (with human-in-the-loop review) to generate summaries, structured clauses, and calendar events.
- Preserve immutable circular versions and highlight changes clearly between revisions.
- Detect potential rule/date conflicts between circulars for administrator resolution.
- Provide students with a personalized circular feed, citation-grounded AI Q&A, personal task tracking, and `.ics` calendar export.
- Protect student data and unpublished documents using Supabase Authentication, PostgreSQL Row Level Security (RLS), and private Storage buckets.

---

## Technologies Used

### Frontend
- **React 19** & **TypeScript**
- **Vite 8** (development middleware & production bundler)
- **Tailwind CSS v4** (`@tailwindcss/vite`)
- **Lucide React** (icons) & **Motion** (UI transitions)
- **pdfjs-dist** & **JSZip** (client-side `.pdf` and `.docx` text extraction)
- **date-fns** (date formatting and deadline calculations)

### Backend & Services
- **Node.js** & **Express** (`server.ts` serving Vite in dev, static `dist/` in production, and `/api/*` endpoints)
- **Google Gemini API** (`@google/genai` via backend `/api/*` routes and Supabase Edge Functions)
- **Supabase** (`@supabase/supabase-js`):
  - **Authentication** (email/password signup, login, password recovery)
  - **PostgreSQL** with **Row Level Security (RLS)** & triggers (`supabase/schema.sql`)
  - **Private Storage** (`circular-documents` bucket)
  - **Realtime** (`notifications`, `feedback`, `circulars`)
  - **Edge Functions** (`process-circular`, `compare-versions`, `ask-assistant`, `translate-circular`, `send-deadline-reminders`)
- **Resend** *(optional)* — transactional email digest notifications (`RESEND_API_KEY`)

### Testing & Verification
- **Node.js built-in test runner** via `tsx --test` (`tests/backend/api.test.ts`, `tests/e2e/circular-workflow.e2e.ts`, `tests/frontend/ui-and-responsive.test.tsx`)

---

## Key Features

### Implemented in the Application
- **Role-Based Workspaces & Auth:**
  - Email/password sign-up, sign-in, sign-out, and forgot/reset password flows via Supabase Auth (`public.profiles` role gating).
  - Automatic **Local Preview Mode** (mock seed data + browser `localStorage`) when `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are not configured.
- **Administrator Workspace (`/admin/*`):**
  - **Upload & Revision Pipeline:** Upload `.pdf`, `.docx`, or plain-text circulars with SHA-256 duplicate detection and private Supabase Storage upload.
  - **AI Processing & Human Review:** Extract summaries, student explanations, clauses, and deadline events via Gemini AI (or manual/demo fallback if `GEMINI_API_KEY` is unset) before publishing.
  - **Manage Circulars & Version History:** Revise circulars while keeping previous versions immutable, and compare versions side by side.
  - **Conflict Review:** Rule-based and AI-assisted conflict checks across circulars with administrator resolution notes.
  - **Analytics & Feedback Inbox:** Engagement analytics (`get_admin_analytics()` RPC), audit logs, manual reminder trigger, and student clarification replies.
- **Student Workspace (`/student/*`):**
  - **Personalized Circular Feed:** Filters published circulars by department, programme, semester, and academic year, with full-text search and Read/Unread tracking.
  - **Multilingual Translations:** Translate circular summaries into `English`, `Kannada`, or `Hindi`.
  - **Grounded AI Assistant:** Answers questions strictly from published circulars with circular number and page citations.
  - **Tasks, Calendar & Exports:** Convert circular events into personal tasks and export deadlines as RFC 5545 `.ics` calendar files.
  - **Notifications & Bookmarks:** Save circulars and receive Realtime in-app alerts on newly published/revised circulars and feedback replies.

### External Setup Required for Live Cloud Features
- Live database persistence, AI Edge Functions, daily `pg_cron` reminders, and Resend email digests require provisioning a Supabase project, running `supabase/schema.sql`, deploying the functions under `supabase/functions/`, and configuring environment variables/secrets (see [DEPLOYMENT.md](DEPLOYMENT.md) and [PRODUCTION_READINESS.md](PRODUCTION_READINESS.md)).

---

## Project Folder Structure

```text
circulardiff/
├── src/
│   ├── components/
│   │   ├── common/          # DiffViewer, DocumentPreview, ErrorBoundary, Modal, Toasts
│   │   └── layout/          # AppShell, Sidebar, TopBar, navConfig
│   ├── context/             # AppContext (auth, state, Supabase sync, realtime)
│   ├── data/                # Local preview seed data
│   ├── hooks/               # Hash router (useRouter)
│   ├── pages/
│   │   ├── admin/           # Admin dashboard, upload, processing, review, conflicts, analytics, feedback
│   │   ├── shared/          # VersionHistoryPage
│   │   ├── student/         # Student dashboard, feed, details, assistant, tasks, notifications, profile
│   │   ├── ForgotPasswordPage.tsx
│   │   ├── LoginPage.tsx
│   │   └── ResetPasswordPage.tsx
│   ├── services/            # supabaseClient, supabaseDataService, circularService, storageService
│   ├── types/               # TypeScript interfaces & enums
│   └── utils/               # PDF/DOCX parser, diff, duplicate, conflict, .ics export, logger
├── supabase/
│   ├── functions/           # 5 Deno Edge Functions (process, compare, ask, translate, reminders)
│   ├── migrations/          # Incremental SQL migrations (001–006)
│   ├── config.toml          # Edge Function JWT configuration
│   └── schema.sql           # Complete idempotent schema, RLS policies, triggers & seed data
├── tests/
│   ├── backend/             # Express API & validation tests
│   ├── e2e/                 # Document parsing, diff, conflict, feed & .ics workflow tests
│   └── frontend/            # React SSR, ErrorBoundary & logger redaction tests
├── .env.example             # Environment variable template (safe to commit)
├── .gitignore               # Excludes node_modules, dist, .env*, logs, and secret files
├── DEPLOYMENT.md            # Production deployment guide
├── PRODUCTION_READINESS.md  # Production checklist & current limitations
├── package.json             # Project dependencies & npm scripts
├── server.ts                # Express server + Vite middleware + /api/* AI/email routes
└── vite.config.ts           # Vite & Tailwind configuration
```

---

## Prerequisites

- **Node.js** (v20+ recommended) and **npm**
- **Git** (for version control and GitHub upload)
- *(Optional for cloud mode)* A **Supabase** project and a **Google Gemini API key**

---

## Installation Instructions

1. Clone or open the project directory:
   ```bash
   cd circulardiff
   ```
2. Install dependencies:
   ```bash
   npm install --legacy-peer-deps
   ```
   *(Note: `--legacy-peer-deps` is used because `vite@^8.3.0` lists `esbuild@^0.27.0 || ^0.28.0` as an optional peer while `package.json` specifies `esbuild@^0.25.0`.)*

---

## Environment Variable Setup

1. Copy the template file [.env.example](.env.example) to `.env` (never commit `.env` to GitHub):
   ```bash
   cp .env.example .env
   ```
   *(On Windows PowerShell: `Copy-Item .env.example .env`)*
2. Fill in the variables you need in `.env`:

| Variable | Scope | Required | Purpose |
|---|---|---|---|
| `VITE_SUPABASE_URL` | Frontend (public) | Optional (required for Supabase mode) | Your Supabase Project URL (`https://<project-ref>.supabase.co`) |
| `VITE_SUPABASE_ANON_KEY` | Frontend (public) | Optional (required for Supabase mode) | Your Supabase public `anon` / publishable key |
| `GEMINI_API_KEY` | Server-side only | Optional (required for live `/api/*` AI) | Google Gemini API key for document analysis, translation & Q&A |
| `APP_URL` | Server-side only | Optional | Public URL of your app (default `http://localhost:3000`) |
| `RESEND_API_KEY` | Server-side only | Optional | Resend API key for email reminder dispatch |
| `EMAIL_FROM` | Server-side only | Optional | Verified sender email address for Resend |

> **Important:** Never put `GEMINI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, or `RESEND_API_KEY` inside any `VITE_*` variable, and never commit `.env` files.  
> If `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are left blank, the app runs locally in **Local Preview Mode** with built-in demo data.

### Connecting Supabase Database (When Using Supabase Mode)
1. Open your **Supabase Dashboard → SQL Editor**.
2. Run the contents of [`supabase/schema.sql`](supabase/schema.sql) to create all 14 tables, RLS policies, triggers, storage bucket (`circular-documents`), and default departments/programmes.
3. Sign up via the app UI, and to promote an admin account, run in Supabase SQL Editor:
   ```sql
   update public.profiles set role = 'admin' where email = 'your-admin@university.edu';
   ```

---

## How to Run the Project Locally

1. **Start the development server** (Express backend + Vite frontend):
   ```bash
   npm run dev
   ```
2. Open your browser and visit:
   - **Application:** `http://localhost:3000`
   - **Backend health check:** `http://localhost:3000/api/health`

### Additional Verification Commands
- **Type-check TypeScript:**
  ```bash
  npm run lint
  ```
- **Build for production:**
  ```bash
  npm run build
  ```
- **Run automated tests:**
  ```bash
  npm test
  ```

---

## Screenshots

> Add your screenshots to a `docs/screenshots/` folder (or update the paths below) after capturing them.

| Screen | Preview |
|---|---|
| Login & Workspace Selection | `![Login Page](docs/screenshots/login.png)` *(Placeholder)* |
| Admin Dashboard & Review Queue | `![Admin Dashboard](docs/screenshots/admin-dashboard.png)` *(Placeholder)* |
| Student Circular Feed & Diff View | `![Student Feed](docs/screenshots/student-feed.png)` *(Placeholder)* |
| Grounded AI Assistant & Deadlines | `![AI Assistant](docs/screenshots/ai-assistant.png)` *(Placeholder)* |

---

## Future Enhancements

- **OCR for Scanned PDFs:** Add server-side or worker-based OCR support for image-only scanned circular PDFs.
- **Web Push Notifications:** Add VAPID-based browser/mobile push alerts alongside Realtime in-app notifications and email digests.
- **Multi-Institution Support:** Extend the schema beyond a single university pilot to isolate multiple institutions or campuses.
- **External Monitoring & Automated Browser E2E:** Integrate structured log aggregation and headless Playwright/Chromium UI tests in CI.

---

## Author

- **Name:** *[Your Full Name]*
- **Course / Institution:** *[Your Programme / University Name]*
- **GitHub:** *[https://github.com/your-username](https://github.com/your-username)*
