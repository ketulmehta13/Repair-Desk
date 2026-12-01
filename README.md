# RepairDesk

**A CRM for phone, laptop and appliance repair shops**: it replaces the paper register.

A shop owner creates a job card when a customer drops off a device and assigns it to a technician. The technician diagnoses and repairs it, the customer approves the quote, pays online and collects the device. The customer gets WhatsApp updates at every step and can follow the repair from a private tracking link.

**Live demo:** https://repairdesk-platform.vercel.app · see [Demo logins](#demo-logins)

[![CI](https://github.com/ketulmehta13/Repair-Desk/actions/workflows/ci.yml/badge.svg)](https://github.com/ketulmehta13/Repair-Desk/actions/workflows/ci.yml)

---

## Features

| Who | What they can do |
|---|---|
| **Admin** (shop owner) | Dashboard with KPIs, charts and an overdue list · jobs table with tabs, filters, search, bulk assign and CSV export · create/edit jobs (customer found by phone) · job detail with timeline, photos, quote, payments and WhatsApp log · printable job slip with a tracking QR code · customers and technicians management · revenue and technician reports (CSV) · audit log |
| **Technician** | "My jobs" kanban board (only their own jobs) · diagnose, quote, start repair, upload before/after photos, mark ready |
| **Customer** (no account) | Mobile tracking page via a private link · approve/decline the quote and pay online after a WhatsApp OTP · invoice after payment |
| **System** | WhatsApp at every step · Razorpay payment links + verified webhook · daily reminders (48h quotes, 7-day pickups) · OTP cleanup |

Production standards: server-side permission checks everywhere, Zod validation on every input, rate limiting, staff session timeouts (30 min idle with a 2-min warning, 12 h max), security headers/CSP, structured JSON logs, audit trail, soft deletes, money as integer paise, India-time (IST) day boundaries.

## Screenshots

Add screenshots to `docs/screenshots/` with these names and they'll show here:

| Dashboard | Jobs | Job detail |
|---|---|---|
| ![Dashboard](docs/screenshots/dashboard.png) | ![Jobs](docs/screenshots/jobs.png) | ![Job detail](docs/screenshots/job-detail.png) |

| Technician board | Customer tracking (mobile) | Job slip |
|---|---|---|
| ![Technician board](docs/screenshots/tech-board.png) | ![Tracking](docs/screenshots/tracking.png) | ![Job slip](docs/screenshots/job-slip.png) |

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    A[Admin UI]:::ui
    T[Technician UI]:::ui
    C[Customer tracking page]:::ui
  end

  subgraph Next.js on Vercel
    P[proxy.ts<br/>role gate]
    SA[Server actions<br/>Zod + requireRole]
    RH[Route handlers<br/>webhook · cron · CSV]
    subgraph Services
      JS[job.service<br/>transitionJob]
      SM[(transitions.ts<br/>state machine rules)]
      OS[otp / tracking / payment<br/>reminder / report services]
    end
    subgraph Adapters [lib/integrations — mock when keys absent]
      W[WhatsApp · Twilio]
      R[Payments · Razorpay]
      U[Uploads · Cloudinary]
      L[Rate limit · Postgres / optional Upstash]
    end
  end

  DB[(PostgreSQL<br/>Prisma)]

  A & T --> P --> SA
  C --> SA
  SA --> JS & OS
  RH --> JS & OS
  JS --> SM
  JS & OS --> DB
  JS -. after commit .-> W
  OS --> R & W & L
  SA --> U
  Razorpay((Razorpay)) -- signed webhook --> RH
  Cron((Vercel Cron)) -- Bearer CRON_SECRET --> RH

  classDef ui fill:#EEF2FF,stroke:#6366F1,color:#4338CA
```

Key decisions:

- **One way to change a job's status.** Pages, actions, the webhook and crons all call `transitionJob()` in [`lib/services/job.service.ts`](lib/services/job.service.ts). The rules are data in [`lib/jobs/transitions.ts`](lib/jobs/transitions.ts). Each change runs in one DB transaction (status + timeline event + audit row + payment) with an optimistic lock, and WhatsApp is sent only after commit; a failed message never undoes the change.
- **Permissions on the server.** `proxy.ts` is only the first gate; every server action and route handler re-checks the role, and technicians get a 404 for jobs that aren't theirs.
- **Every external service behind an adapter** with a mock fallback, so the whole app runs locally with only Postgres.
- **Rate limiting without an extra service.** Login (5/min per IP) and OTP sends (3/10 min per phone) are counted in Postgres with an atomic upsert and a sliding window ([`rate-limit.postgres.ts`](lib/integrations/rate-limit.postgres.ts)), so limits hold across all serverless instances. Upstash Redis is an optional drop-in.

## Job status state machine

```mermaid
stateDiagram-v2
  [*] --> RECEIVED
  RECEIVED --> DIAGNOSED: Technician / Admin
  DIAGNOSED --> QUOTE_SENT: Technician / Admin (amount required)
  QUOTE_SENT --> APPROVED: Customer (OTP) / Admin
  QUOTE_SENT --> REJECTED: Customer (OTP) / Admin
  APPROVED --> IN_REPAIR: Technician
  IN_REPAIR --> READY: Technician (after photo required)
  READY --> PAID: System (verified Razorpay webhook) / Admin (cash)
  PAID --> DELIVERED: Admin
  REJECTED --> RETURNED: Admin (optional diagnosis fee)
  RECEIVED --> CANCELLED: Admin
  DIAGNOSED --> CANCELLED: Admin
  QUOTE_SENT --> CANCELLED: Admin
  DELIVERED --> [*]
  RETURNED --> [*]
  CANCELLED --> [*]
```

## Tech stack

Next.js 16 (App Router, Turbopack) · TypeScript (strict) · Tailwind CSS 4 + shadcn/ui + lucide-react · PostgreSQL + Prisma 7 · Auth.js v5 (credentials, bcrypt) · Zod · Razorpay · Twilio WhatsApp · Cloudinary · Recharts · Vitest · Playwright · GitHub Actions · Vercel.

## Getting started

**Prerequisites:** Node.js 20.9+ (24 recommended), Docker Desktop.

```bash
git clone https://github.com/ketulmehta13/Repair-Desk.git
cd Repair-Desk
npm install

cp .env.example .env          # then set AUTH_SECRET and CRON_SECRET (see below)
npm run db:up                 # Postgres in Docker on port 5433
npm run db:reset              # migrate + load demo data
npm run dev                   # http://localhost:3000
```

Generate secrets with:

```bash
node -e "console.log(require('crypto').randomBytes(33).toString('base64'))"
```

Without any integration keys, WhatsApp messages are printed to the server console, payments use a built-in test checkout, and photos are stored in your OS temp folder.

## Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | ✅ | Postgres connection (pooled URL on hosted providers) |
| `DIRECT_DATABASE_URL` | hosted DBs | Direct (unpooled) URL used only by Prisma migrations |
| `AUTH_SECRET` | ✅ | Signs sessions; also the root for derived keys (OTP hashing, customer cookies). 16+ chars |
| `AUTH_TRUST_HOST` | non-Vercel | `true` when not on Vercel (Render, Docker, `next start`) |
| `APP_URL` | ✅ | Public URL, used in WhatsApp tracking links (`https://…`, no trailing slash) |
| `SHOP_NAME` | | Shown on messages, slips and invoices |
| `CRON_SECRET` | ✅ | Bearer token Vercel Cron sends to `/api/cron/*` |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | optional | Razorpay payment links (test or live) |
| `RAZORPAY_WEBHOOK_SECRET` | with Razorpay | Verifies webhook signatures |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_WHATSAPP_FROM` | optional | WhatsApp via Twilio (sandbox or approved sender) |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | optional | Signed photo uploads |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | optional | Only if you prefer Redis for rate limits. By default they're stored in Postgres (`rate_limits` table), shared by every server instance |
| `TEST_DATABASE_URL`, `E2E_DATABASE_URL` | optional | Override the auto-derived `*_test` / `*_e2e` databases |
| `WHATSAPP_MOCK_OUTBOX` | dev/test | Mock WhatsApp also appends messages to this file (E2E reads OTPs from it) |

## Demo logins

Created by `npm run db:seed` (also part of `npm run db:reset`):

| Role | Email | Password |
|---|---|---|
| Admin | `admin@repairdesk.test` | `Admin@123` |
| Technician | `arjun@repairdesk.test` | `Tech@123` |
| Technician | `priya@repairdesk.test` | `Tech@123` |
| Technician | `rahul@repairdesk.test` | `Tech@123` |

The seed creates 15 customers and 40 jobs spread across every status. **Change these passwords on any public deployment.** ⚠ The seed deletes all existing data first.

## Testing

| Command | What it runs |
|---|---|
| `npm test` | Unit tests (no database), incl. all 440 state-machine transitions |
| `npm run test:integration` | Integration tests on real Postgres (auto-creates `repairdesk_test`) |
| `npm run test:e2e` | Playwright: admin → technician → customer (OTP) → payment → delivery, on a production build (auto-creates `repairdesk_e2e`; run `npx playwright install chromium` once) |
| `npm run lint` / `npm run typecheck` | ESLint / TypeScript |

Test cases are listed in [docs/TEST_PLAN.md](docs/TEST_PLAN.md). CI ([.github/workflows/ci.yml](.github/workflows/ci.yml)) runs lint → typecheck → unit → build on every pull request, plus integration and E2E jobs.

## Deployment

### Vercel (recommended)

1. Import the repo at [vercel.com/new](https://vercel.com/new). Set **Build Command** to `npm run vercel-build` (runs `prisma generate && prisma migrate deploy && next build`).
2. Create a Postgres database (Neon via **Storage**, or neon.tech directly). Set `DATABASE_URL` (pooled) and `DIRECT_DATABASE_URL` (direct).
3. Add `AUTH_SECRET`, `CRON_SECRET`, `APP_URL`, `SHOP_NAME`, and any integration keys. (Rate limits need no extra service: they're kept in Postgres.)
4. **Settings → Functions → Region**: pick the region of your database (e.g. Mumbai `bom1` / Singapore `sin1`).
5. Deploy. Crons in [`vercel.json`](vercel.json) are registered automatically (daily; Hobby plans allow daily schedules).
6. Optional demo data: run `npm run db:seed` locally with `DATABASE_URL` pointing at the new database (it wipes data first).
7. **Razorpay webhook:** in the Razorpay dashboard add `https://<your-domain>/api/webhooks/razorpay` with the event `payment_link.paid`, and put its secret in `RAZORPAY_WEBHOOK_SECRET`.
8. **Twilio:** join the WhatsApp sandbox and set `TWILIO_WHATSAPP_FROM` (e.g. `whatsapp:+14155238886`).

### Render

Web service: build `npm ci && npx prisma migrate deploy && npm run build`, start `npm run start`, plus `AUTH_TRUST_HOST=true`. Use Render Postgres's internal URL as `DATABASE_URL`, and a Render Cron Job that calls the `/api/cron/*` URLs with `Authorization: Bearer $CRON_SECRET`.

## Project structure

```
app/(auth)/login          Login
app/(admin)/admin/...     Admin screens (dashboard, jobs, customers, technicians, reports, audit log)
app/(tech)/tech/...       Technician board and job pages
app/track/[token]         Public customer tracking + invoice
app/pay/mock/[linkId]     Test checkout (only without Razorpay keys)
app/api/webhooks/razorpay Razorpay webhook
app/api/cron/*            Scheduled jobs
app/api/{jobs,reports}    CSV exports
components/{ui,layout,common,jobs,tracking,dashboard,people}
lib/services              Business logic (job.service = the state machine entry point)
lib/integrations          Twilio, Razorpay, Cloudinary adapters (+ mocks), rate limiter (Postgres, optional Upstash)
lib/validations           Zod schemas
lib/auth.ts, lib/authz.ts Auth.js config and server-side guards
prisma/                   Schema, migrations, seed
tests/{unit,integration,e2e}
docs/                     Test plan
```

## Design credit

UI inspired by 'CRM Dashboard' by Maietry on Figma Community, licensed under CC BY 4.0.
