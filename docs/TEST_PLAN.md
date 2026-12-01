# RepairDesk — Test Plan

How RepairDesk is tested, and every test case with where it is automated.

## Test levels

| Level | Tool | Command | Needs | What it proves |
|---|---|---|---|---|
| Unit | Vitest | `npm test` | nothing | Pure rules: state machine, money, time zones, OTP, signatures, CSV, validation |
| Integration | Vitest + real Postgres | `npm run test:integration` | Postgres (`npm run db:up`) | Transactions, locking, idempotency, permissions against a real database (`*_test` DB, auto-created) |
| End-to-end | Playwright | `npm run test:e2e` | Postgres + Chromium | The whole product through the browser, on a production build (`*_e2e` DB, auto-seeded) |
| Manual | Human | — | running app | Look & feel, responsiveness, print layouts |

All external services (Twilio, Razorpay, Cloudinary) run as **mock adapters** in every automated level, so no test sends a message or moves money. Rate limits run on the real Postgres limiter.

Every pull request runs lint → typecheck → unit → build, plus integration and E2E jobs (`.github/workflows/ci.yml`).

## Test cases

Legend: **U** = unit (`tests/unit`), **I** = integration (`tests/integration`), **E** = E2E (`tests/e2e`), **M** = manual.

### Authentication & roles

| ID | Scenario | Steps | Expected result | Level / file |
|---|---|---|---|---|
| AUTH-01 | Admin signs in | Log in with admin demo credentials | Lands on `/admin` dashboard | E `repair-flow.spec.ts` |
| AUTH-02 | Wrong password | Log in with a wrong password | "Incorrect email or password"; no session | M |
| AUTH-03 | Login rate limit | 6 wrong logins within a minute from one IP | 6th returns "Too many login attempts" | U `rate-limit.test.ts`, I `rate-limit.int.test.ts`, M |
| AUTH-08 | Rate limit holds across servers and concurrency | 20 simultaneous attempts; two limiter instances sharing a key; requests just after a window boundary | Exactly 5 pass; instances share the count; no double burst at the boundary | I `rate-limit.int.test.ts` |
| AUTH-04 | Anonymous access to admin | Open `/admin` logged out | 307 redirect to `/login?callbackUrl=/admin` | U `access.test.ts`, E |
| AUTH-05 | Technician opens admin area | As technician, open `/admin/jobs` | Redirected to `/tech` | U `access.test.ts` |
| AUTH-06 | Open-redirect attempt | `callbackUrl=https://evil.com` on login | Ignored; user goes to their own home | U `access.test.ts` |
| AUTH-07 | Deactivated technician | Deactivate a technician, then they sign in / refresh | Login refused; existing session loses access on next request | I `admin-services.int.test.ts`, M |
| AUTH-09 | Idle sign-out | Signed in as staff, leave the tab untouched 28 min, then 30 min | Warning toast with "Stay signed in" at 28 min; signed out to `/login?reason=idle` with an explanation at 30 min; a request after 30 idle minutes is also refused server-side | U `session-policy.test.ts`, M |
| AUTH-10 | Maximum session length | Stay active for 12 hours after signing in | Session ends at 12h regardless of activity; must sign in again | U `session-policy.test.ts` |
| AUTH-11 | Activity in another tab | Two staff tabs open; work in one, leave the other idle | Neither tab warns or signs out while one is in use | M |

### Job state machine (`lib/jobs/transitions.ts`, `lib/services/job.service.ts`)

| ID | Scenario | Steps | Expected result | Level / file |
|---|---|---|---|---|
| SM-01 | Every allowed and forbidden transition | All 11 × 10 statuses × 4 actor types (440 cases) against an independent copy of the spec table | Allowed → ok; no rule → `INVALID_TRANSITION`; wrong actor → `FORBIDDEN` | U `job-transitions.test.ts` |
| SM-02 | Quote needs an amount | Move to QUOTE_SENT without / with invalid amount | `VALIDATION`; nothing written | U, I |
| SM-03 | READY needs an after photo | Mark ready with no AFTER photo | `VALIDATION`; button disabled in UI | U, E |
| SM-04 | Cash vs online payment | Admin marks PAID with a payment reference | `FORBIDDEN` (online only via webhook) | U |
| SM-05 | Atomic write | Force the audit insert to fail | Status, event, audit and payment all rolled back | I `job.repository.int.test.ts` |
| SM-06 | Concurrent identical requests | Two "mark paid" at once | Exactly one succeeds, one `CONFLICT`; one payment row | U `job.service.test.ts`, I |
| SM-07 | Notification failure | WhatsApp adapter throws | Status change still committed; Notification row FAILED | U `job.service.test.ts`, `notifications.test.ts` |
| SM-08 | getJobProgress | Each status | RECEIVED 10% … DELIVERED 100%, strictly increasing on the main path | U `job-status.test.ts` |
| SM-09 | Unknown input keys | Send `{status: "PAID"}` inside the transition input | `VALIDATION` (strict schema) | U |

### Admin screens

| ID | Scenario | Steps | Expected result | Level / file |
|---|---|---|---|---|
| ADM-01 | Create job | Fill New job form, assign technician | RD number issued, RECEIVED event + audit row, WhatsApp queued | I, E |
| ADM-02 | Returning customer | Enter an existing phone | "Returning customer · N previous jobs", name/email prefilled; no duplicate customer | I, M |
| ADM-03 | Sequential job numbers under load | 6 concurrent creates | RD-1001…RD-1006, no duplicates | I `admin-services.int.test.ts` |
| ADM-04 | Form keeps input on error | Submit with Brand empty | Field error shown; all other fields (incl. selects) keep their values | M |
| ADM-05 | Filters & search | Tabs, technician/date filters, search by phone/RD number | Results and tab counts match; chips removable | M |
| ADM-06 | Bulk assign | Select jobs incl. a closed one, assign | Open jobs assigned; closed one skipped and reported | I |
| ADM-07 | Customer totals | Customer with paid and unpaid payments | Total spent counts PAID only | I |
| ADM-08 | Technician soft delete | Deactivate technician with open jobs | Inactive, jobs stay assigned, audit row; warning about reassigning | I, M |
| ADM-09 | Job slip | Open slip, print | QR opens the tracking link; sidebar hidden in print | M |
| ADM-10 | Responsive layout | 360px, 1024px, 1440px widths | No page-level horizontal scroll; sidebar becomes a drawer on mobile | M |

### Technician

| ID | Scenario | Steps | Expected result | Level / file |
|---|---|---|---|---|
| TECH-01 | Board shows only own jobs | Log in as technician | Kanban columns contain only jobs assigned to them | M |
| TECH-02 | Another technician's job by URL | Priya opens Arjun's `/tech/jobs/[id]` | 404 "Page not found"; job number not in title | I `admin-services.int.test.ts`, E |
| TECH-03 | Diagnose → quote → repair → ready | Run the actions in order | Each step allowed only at its stage; timeline updated | E |
| TECH-04 | Photo picker after starting repair | Start repair, then add a photo without reloading | Picker defaults to "After repair" | E (regression) |

### Uploads

| ID | Scenario | Steps | Expected result | Level / file |
|---|---|---|---|---|
| UP-01 | Fake image | Upload an executable renamed `.png` | Rejected by magic-byte check ("Only JPG, PNG and WebP") | U `uploads.test.ts`, M |
| UP-02 | Over 5 MB | Upload a 6 MB JPG | Rejected | M |
| UP-03 | Tampered ticket | Reuse a ticket for another job / after expiry | 403 | U `uploads.test.ts` |
| UP-04 | Cloudinary signature | Sign documented example params | Matches Cloudinary's published signature | U `uploads.test.ts` |

### Customer tracking & OTP

| ID | Scenario | Steps | Expected result | Level / file |
|---|---|---|---|---|
| CUST-01 | Public tracking page | Open `/track/[token]` | Status, steps, timeline, photos; no staff names or internal notes | E, M |
| CUST-02 | Bad token | Open `/track/xyz` | 404 | M |
| OTP-01 | Code delivery | Request a code | 6-digit code on WhatsApp; only an HMAC stored | I `payments-otp.int.test.ts` |
| OTP-02 | Expiry | Use code after 5 minutes | "This code has expired" | U `otp-and-signatures.test.ts` |
| OTP-03 | Attempt limit | 5 wrong codes, then the right one | Locked; even the right code refused | U, I |
| OTP-04 | Parallel guessing | 20 guesses at once | Attempts capped at exactly 5 | I |
| OTP-05 | Send rate limit | 4 code requests in 10 minutes | 4th refused | I |
| OTP-06 | Approve via OTP | Verify, approve quote | Job APPROVED by CUSTOMER actor | E |
| OTP-07 | Forged session cookie | Edit cookie payload to another job | Rejected | U |

### Payments (Razorpay)

| ID | Scenario | Steps | Expected result | Level / file |
|---|---|---|---|---|
| PAY-01 | Link created once | READY job, "Pay now" twice / concurrently | One payment link reused | I |
| PAY-02 | Valid webhook | Signed `payment_link.paid` | Job PAID by SYSTEM; payment settled with Razorpay id | I, E |
| PAY-03 | Bad signature | Wrong `x-razorpay-signature` | 401, nothing changes, no event stored | I, E |
| PAY-04 | Duplicate webhook | Same event delivered 3× concurrently | Processed exactly once | I |
| PAY-05 | Amount mismatch | Paid amount ≠ bill | Ignored and logged; job stays READY | I |
| PAY-06 | Mock checkout | Pay on `/pay/mock/...` | Signed webhook → PAID → invoice available | E |

### Scheduled jobs & reports

| ID | Scenario | Steps | Expected result | Level / file |
|---|---|---|---|---|
| CRON-01 | Auth | Call a cron route without / with wrong / with correct Bearer secret | 401 / 401 / 200; 503 if secret unset | U `csv-and-cron.test.ts`, E |
| CRON-02 | Quote reminder | Quote unanswered 48h+ | One reminder; never repeated | I `reminders-reports.int.test.ts` |
| CRON-03 | Overlapping runs | Two runs at once | Customer messaged once | I |
| CRON-04 | Send failure | WhatsApp fails | Claim released; next run retries | I |
| CRON-05 | Pickup reminder | READY/PAID 7+ days | One reminder each; also on dashboard "Needs attention" | I, M |
| RPT-01 | Revenue by IST day | Payments either side of IST midnight | Counted on the correct shop day; cash/online split | I |
| RPT-02 | CSV export safety | Customer named `=HYPERLINK(...)` | Cell neutralised with a leading `'` | U |

## Running everything locally

```bash
npm run db:up            # Postgres in Docker (port 5433)
npm test                 # unit
npm run test:integration # integration (creates repairdesk_test)
npx playwright install chromium   # first time only
npm run test:e2e         # E2E (builds the app, creates repairdesk_e2e)
```
