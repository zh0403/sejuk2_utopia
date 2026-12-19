# Sejuk Sejuk Service — Operations System + AI Challenge

An internal field-service operations platform for **Sejuk Sejuk Service Sdn Bhd** (air-conditioner installation, servicing, and repair), digitising the end-to-end workflow from Admin order intake to Technician mobile completion, WhatsApp notifications, Manager KPI & anomaly review, and a controlled Gemini AI Operations Query Assistant.

---

## What Was Built

| Module | Route | Highlights |
| --- | --- | --- |
| **Operations Hub & Role Switcher** | `/` (Global Header) | Live status counts, quick portal entry, and interactive Role Switcher (`Admin`, `Technician` [Ali, John, Bala, Yusoff], `Manager`) passed via `x-actor-role`, `x-actor-name`, and `x-technician-id` headers and validated server-side on every mutation. |
| **Module 1 — Admin Portal (Desktop)** | `/admin` | Full-width Service Orders table with a slide-over **New Service Order** drawer, auto-generated `ORD-YYYYMMDD-XXXX` IDs (MYT), split Date/Clock picker (`+1d/+3d/+1w` shortcuts & customizable preferred time slots), inline technician assignment, 6-field scoped search + status filters, custom reschedule modal, fixed 3-button action row (**WA**, **Reschedule**, **History**), post-submit summary modal, and chronological Order History viewer. |
| **Module 2 — Technician Portal (Mobile-First)** | `/technician` | Thumb-friendly field interface filtered to the active technician's jobs, one-tap status transitions (`Assigned → In Progress → Job Done`), work completion sheet with server-calculated final amount, split uploaders (up to **3** work proofs + **3** payment/parts receipts = **≤ 6** files in Supabase Storage), and optional payment recording (`Cash`, `DuitNow QR`, `Bank Transfer`, `Card`). |
| **Module 3 — WhatsApp Notification Trigger** | `POST /api/orders/[id]/complete` | Automatically generates a pre-filled `https://wa.me/` customer feedback link on `Job Done` and logs a `MANAGER_NOTIFIED` event into `audit_logs` for the Manager review queue. |
| **Manager KPI, Review Queue & AI Workflow Supervisor** | `/manager` | `This Week` / `Last Week` / `All Time` KPI cards (MYT), technician leaderboard, Jobs vs. Revenue Recharts bar chart, full-width review queue (`Job Done → Reviewed → Closed`), and severity-matched anomaly flags (`final_amount > quoted_price * 1.25` or `0` photos uploaded). |
| **AI Operations Query Window** | `/manager` (`POST /api/ai/query`) | Server-side `@google/genai` function calling bound to **5 parameterized, read-only Supabase tools** with UTC+8 date context, chronological chat history, plain-English collapsible **View steps** process checklist, automatic model failover + deterministic Round-2 fallback, graceful `429` handling, and explicit out-of-scope refusal. |

---

## Tech Stack

- **Framework**: Next.js 15 (App Router, TypeScript)
- **Styling & Icons**: Tailwind CSS v4, `lucide-react`
- **Database & Storage**: Supabase (PostgreSQL + Supabase Storage bucket `job-attachments`)
- **AI Integration**: `@google/genai` (server-side only; model configured via `GEMINI_MODEL` env var)
- **Validation & Charts**: `zod`, `recharts`
- **Testing & Deployment**: `vitest`, Vercel

---

## Architecture & Data Model

### 1. Relational Schema (`supabase/migrations/001_initial_schema.sql`)
- `technicians`: Active field technicians (**Ali, John, Bala, Yusoff**), Malaysian phone numbers, and branches.
- `orders`: Core service orders with unique `order_no` (`ORD-YYYYMMDD-XXXX`), `CHECK`-constrained workflow `status`, `is_postponed`, `reschedule_count`, `reschedule_reason`, and lifecycle timestamps (`assigned_at`, `started_at`, `completed_at`, `reviewed_at`, `closed_at`).
- `service_completions`: 1:1 completion record per completed order storing `work_done`, `extra_charges`, server-calculated `final_amount`, payment fields, and generated `whatsapp_feedback_url`.
- `job_attachments`: Metadata + Supabase Storage paths/URLs for uploaded work proofs and receipts, enforced at **≤ 6 files per order** by both API validation and a Postgres `BEFORE INSERT` trigger (`enforce_max_job_attachments`).
- `audit_logs`: Immutable operational timeline capturing every creation, assignment, reassignment, reschedule, status transition, job completion, and manager notification.

### 2. Workflow State Machine & Server-Side Guards (`src/lib/workflow.ts`, `src/lib/auth.ts`)
Orders strictly follow:

```
New → Assigned → In Progress → Job Done → Reviewed → Closed
```

- **Admin**: Can create orders, assign/reassign technicians (`New → Assigned`), and reschedule open orders.
- **Technician**: Only the **assigned technician** can start (`Assigned → In Progress`), upload/remove attachments, and complete (`In Progress → Job Done`) their own job.
- **Manager**: Can review (`Job Done → Reviewed`) and close (`Reviewed → Closed`) completed jobs.
- **Server-Side Calculation (`src/lib/calculations.ts`)**: `final_amount = roundCurrency(quoted_price + extra_charges)` is always computed on the server—client-submitted totals are ignored.
- **Timezone Consistency (`src/lib/datetime.ts`)**: All order numbering (`ORD-YYYYMMDD-XXXX`), KPI windows (`today`, `this_week` Mon–Sun, `last_week` prev Mon–Sun), and AI prompt date references are anchored to `Asia/Kuala_Lumpur` (UTC+8).

---

## AI Integration Details

### Clean Two-Layer Separation: Natural Language vs. Deterministic Retrieval
To guarantee accuracy and prevent hallucinated numbers or raw SQL injection, the AI query stack is split into two decoupled layers:

1. **Deterministic Query Layer (`src/lib/ops-queries.ts` — zero LLM dependency)**:
   Pure TypeScript + Supabase functions that handle all filtering, MYT date windows, aggregations, and row caps (20 rows max):
   - `getTechnicianCompletedJobs(technician_name, time_range)` — Completed jobs for a specific technician in `today`, `this_week`, `last_week`, or `all_time`.
   - `getTechnicianLeaderboard(time_range)` — Ranked technician performance (jobs completed, revenue RM, active open jobs, postponed count, and team average for overload detection).
   - `getDailySummary(date_myt?)` — Daily completed job count, revenue, and order breakdown (defaults to today in UTC+8).
   - `getFlaggedOrders(flag_type?)` — Completed orders flagged by the AI Workflow Supervisor (`HIGH_EXTRA_CHARGES` or `MISSING_PHOTOS`).
   - `getOrdersByStatus(status, postponed_only?)` — Operational queue filtered by status and/or postponement.
2. **Natural-Language Layer (`src/lib/ai/tool-schemas.ts` + `src/lib/ai/query-engine.ts`)**:
   `@google/genai` function calling (`ThinkingLevel.LOW`, `maxOutputTokens: 512`) is used strictly for natural-language intent understanding, parameter extraction, parallel multi-tool routing, out-of-scope refusal, and clear managerial response synthesis. The chat UI translates each tool call into a collapsible, plain-English **View steps** checklist for non-technical managers, and if Round-2 synthesis ever times out or hits a transient API error, the server preserves the fetched Supabase records and returns an instant deterministic summary instead of failing.

### Supported AI Queries
- *"What jobs did technician Ali complete last week?"*
- *"Which technician completed the most jobs this week?"*
- *"How many jobs were completed today?"*
- *"Which completed jobs have supervisor flags?"*
- *"Which technician might be overloaded this week?"*
- *"Show me all postponed Assigned orders."*

### AI Limitations & Guardrails
- **Read-only**: The assistant cannot create, modify, assign, or delete orders.
- **Bounded scope**: Out-of-scope prompts (weather, general trivia, coding, etc.) are explicitly refused with guidance on supported operational queries.
- **Row cap**: Tool responses are capped at 20 rows per call to keep context compact and predictable.
- **Rate limits (`429`)**: Quota or rate-limit responses from the Gemini API are caught cleanly and returned as HTTP `429` with a user-friendly retry notice.
- **Supervisor flags are deterministic**: Price variance (`> 1.25×` quote) and missing photos (`0` attachments) are evaluated deterministically in `src/lib/calculations.ts` so managers get 100% consistent alerts even when LLM quotas are exhausted, while Gemini synthesizes natural-language answers over those flags.

---

## Local Setup & Running

1. **Install dependencies**
   ```bash
   npm install
   ```
2. **Apply database schema**
   Copy and run `supabase/migrations/001_initial_schema.sql` in the **Supabase Dashboard → SQL Editor**.
3. **Configure environment variables**
   Copy `.env.example` to `.env.local` and fill in your credentials:
   ```env
   NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=your_anon_key
   SUPABASE_SERVICE_ROLE_KEY=your_service_role_key
   SUPABASE_STORAGE_BUCKET=job-attachments
   GEMINI_API_KEY=your_gemini_api_key
   GEMINI_MODEL=gemini-helium
   GEMINI_FALLBACK_MODEL=gemini-4-hydrogen
   ```
4. **Seed realistic Malaysian demo data (idempotent)**
   ```bash
   npm run seed
   ```
   Seeds 4 technicians (**Ali, John, Bala, Yusoff**) and 20 orders across last week, this week, and today (MYT), including 2 postponed orders, 2 `Job Done` orders with 0 photos, and 2 `Job Done` orders with high extra charges (`> 1.25×` quote).
5. **Run dev server & checks**
   ```bash
   npm run dev
   npm test
   npm run typecheck
   npm run lint
   npm run build
   ```

---

## What Would Improve in Production

1. **Real Authentication & Row-Level Security**: Replace header-based role switching with Supabase Auth (JWT claims mapped to roles/branches) and fine-grained Postgres RLS policies.
2. **WhatsApp Business Cloud API & Webhooks**: Send automated dispatch and customer feedback messages server-side via Meta WhatsApp Cloud API with delivery receipts and customer reply capture instead of `wa.me` deep links.
3. **Private Storage & Signed URLs**: Keep `job-attachments` private, serve short-lived signed URLs, and add client-side image compression before upload for low-signal field environments.
4. **Concurrency-Safe Order Numbering**: Replace the `MAX(order_no) + 1` lookup with a Postgres sequence or advisory-locked daily counter function to prevent collisions under high concurrent Admin intake.
5. **AI Document Understanding & Async Notifications**: Add Gemini multimodal receipt parsing (extracting vendor, date, and amount from uploaded receipt PDFs/photos) and a background queue for Slack/email/WhatsApp manager escalations.

---

## Self-Assessment

- **Easiest module**: Module 1 (Admin Portal) and the core KPI aggregations—once the relational schema and shared `Order` serializer were in place, the desktop intake form, status filters, and leaderboard fell into place cleanly.
- **Hardest module**: Ensuring timezone accuracy (`Asia/Kuala_Lumpur` UTC+8) across dynamic seed generation, Monday-start weekly KPI boundaries, and Gemini's natural-language date resolution, alongside keeping the AI query layer strictly bounded via parameterized tool schemas without leaking raw database access.
- **How AI tools were used during development**: AI coding assistance was used to accelerate scaffolding, TypeScript type definitions, seed data authoring, and Vitest unit-test generation, while all architecture decisions, database constraints, state-machine guards, and verification gates (`vitest`, `tsc`, `eslint`, `next build`) were reviewed and validated incrementally slice by slice.
