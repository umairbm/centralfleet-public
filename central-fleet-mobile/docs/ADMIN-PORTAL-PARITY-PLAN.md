# Admin portal parity plan (web admin → mobile staff app)

Written 10 December 2026. Branch: `add/admin-portal`.
Compared: web checkout `E:\central-revamp\central_fleet_rewamp` at `118b1ff` (66 admin pages,
~330 admin API routes) against the mobile app in `central-fleet-mobile` (staff screens) and the
mobile backend worktree `central-fleet-backend-mobile` (branch `mobile/native-development`, based
on web `8d43f4d4`).

The live database stays read-only throughout (see `AGENTS.md`). All development and tests use the
local Docker database or synthetic mocks.

---

## 1. Where we are today

What a staff member (admin / dispatcher / sales / accounting) can do in the app now:

| Area | In the app | Notes |
|---|---|---|
| Today | Board counts (unassigned, awaiting pickup, in transit, late, exceptions), first late / unassigned orders | From `/api/admin/counts` and the board. No revenue / KPI tiles. |
| Orders board | List, search, stage filters | Read |
| Order detail | View; assign / change carrier (lane suggestions, rates, margin); status buttons (in transit, delivered, hold, resume, cancel, reopen); dates and carrier notes; request update; internal notes; customer messages with reply; report / resolve exceptions (playbooks, reassign + resolve) | Stale-screen guard (`expected_status`, 409 `ORDER_CHANGED`) |
| Carriers | Search; a carrier's orders (board filtered to that carrier) | No carrier profile |
| More | Account, language, sign out | |

Permissions: the app reads the web's permission list (`/api/mobile/v1/staff`) and hides what the
person may not use; the server re-checks every request.

Backend: `requireAdminAuth` accepts the phone's bearer token, so **most** `/api/admin/*` routes
already work from the phone. These routes still accept **browser cookies only** and need bearer
support before the app can use them:

- Files and PDFs: `orders/[id]/documents/[docId](/file)`, `carriers/[id]/documents/[docId]/file`,
  `invoices/[id]/pdf`, `carrier-payments/[id]/pdf`, `customers/[id]/statement`
  (done in Phase 0, 10 December)
- Email logs and email templates (web only)

(Expenses and reports were listed here at first; on a closer look they already go through
`requireAdminAuth` and accept the phone's sign-in.)

The web has moved on 15 commits since the backend patch was made (`8d43f4d4` → `118b1ff`),
touching the order page, quotes (quote exceptions), carriers, finance groups and a new
**Shipment Room** (client–carrier chat with dispatch review, `orders/[id]/room`).

---

## 2. Gap list: on the web admin, not in the app

Each item is marked with a recommendation for the phone:

- **Phone** – useful on the go, build it.
- **Phone (view)** – read-only on the phone; changes stay on the web.
- **Web only** – desktop work (bulk tables, configuration, long forms); the app links to the web.

### 2.1 Orders (`/admin/orders`, `/admin/orders/[id]`, new, book)

| Gap | Web API | Recommendation |
|---|---|---|
| Prices: customer fee, carrier payable, bonus, tax, margin edit | `PATCH orders/[id]` | Phone |
| Addresses, contacts, vehicles, VIN edit (VIN decode) | `PATCH orders/[id]`, `vin/decode` | Phone |
| Accept a carrier's quote on the carrier's behalf | `orders/[id]/accept-carrier-quote`, `inquiry-carrier-quotes` | Phone |
| Route carrier options panel (ranked carriers for the lane) | `routes/[id]/carrier-options` | Phone (view) |
| Documents and attachments: view, add photo/file, delete | `orders/[id]/attachments`, `documents/*` | Phone (camera upload is a strong phone fit) |
| BOL: view, generate, send | `orders/[id]/bol`, `bol/send` | Phone |
| Invoice / PO on the order: view PDF, send invoice, sync | `orders/[id]/send-invoice`, `invoices/*`, `carrier-payments/*` | Phone (view + send) |
| Live tracking map | `orders/[id]/live-tracking` | Phone (map already exists for carrier/customer) |
| Shipment Room (client–carrier chat, dispatch review) – new on web | `orders/[id]/room`, `room/[messageId]` | Phone |
| Release form reading with AI | `orders/read-release-form` | Phone (photo of the form) – later |
| Create order / Book now | `orders` POST, `orders/book-now` | Phone (simplified form) |
| Order list: full filters (vehicle type, rep, customer, dates), sort | `orders` GET | Phone |
| BOL backfill | `orders/bol-backfill` | Web only |

### 2.2 Quotes / inquiries (`/admin/quotes`, `/admin/quotes/[id]`) – nothing in the app yet

| Gap | Web API | Recommendation |
|---|---|---|
| Quote list with "waiting on a price" badge, stages (New, Shopping, Quoted, Accepted, Converted) | `inquiries` GET | Phone |
| Quote detail: vehicles, lane, notes, attachments | `inquiries/[id]`, `vehicles`, `notes`, `attachments`, `lane` | Phone |
| Pricing: carrier rate quotes, manual rate, select from sourcing, exclude carrier | `rate-quotes/*`, `select-from-sourcing`, `exclude-carrier` | Phone |
| Send quote to the customer | `inquiries/[id]/send-quote` | Phone |
| Convert to order / build route | `convert`, `build-route` | Phone |
| Quote exceptions: report, resolve & reopen (new on web) | `inquiries/[id]/exception(/resolve)` | Phone (reuse order exception screens) |
| New quote (single / multi-vehicle, upload file) | `inquiries` POST | Phone (single and multi-vehicle; file upload later) |
| Price finder (lookup, known price, advice) | `price-finder/*` | Web only (removed from the phone plan, 11 December 2026) |

### 2.3 Carriers (`/admin/carriers`, `/admin/carriers/[id]`, new)

| Gap | Web API | Recommendation |
|---|---|---|
| Carrier profile: overview, status, grades, late cars | `carriers/[id]`, `grades`, `late-cars` | Phone (view) |
| Activate / deactivate / status change | `carriers/[id]/status` | Phone |
| Contacts: list, call, email; add / edit | `carriers/[id]/contacts` | Phone (view + call); edit on phone later |
| Portal access: send invite, reset / set password | `contacts/[id]/send-portal-access`, `reset-password`, `set-password` | Phone: send invite and reset link only. Set password stays web only. |
| Documents (insurance, agreement): view | `carriers/[id]/documents` | Phone (view); upload later |
| Onboarding review of pending carriers | `carriers/[id]/onboarding` | Phone |
| Coverage, locations, routes, requests, notes, activity | `coverage`, `locations`, `routes`, `requests`, `notes`, `activity` | Phone (view) |
| Analytics | `carriers/[id]/analytics(/v2)` | Phone (summary) |
| Payments and mark paid | `carriers/[id]/payments/[orderId]/mark-paid` | Phase 5 (finance) |
| New carrier | `carriers` POST | Web only for now (long form); revisit |
| Delete carrier, linked-carrier reassign | `DELETE carriers/[id]`, `linked-carrier-reassign` | Web only |

### 2.4 Customers (`/admin/customers`) – nothing in the app yet

| Gap | Web API | Recommendation |
|---|---|---|
| Customer list and search | `customers` GET | Phone |
| Customer profile: overview, billing, operations, notification settings, on hold | `customers/[id]` | Phone (view); simple edits later |
| Contacts: call / email, send portal access, reset password | `contacts/*` | Phone (as carriers) |
| Locations | `customers/[id]/locations` | Phone (view) |
| Invoices and statement PDF | `customers/[id]/invoices`, `statement` | Phone (view) |
| Activity, analytics | `activity`, `analytics` | Phone (summary) |
| New customer | `customers` POST | Phone (short form) – later |
| API credentials, partner API clients, delete, reassign | `api-credentials`, `partner-api-clients`, `linked-customer-reassign` | Web only (security sensitive) |

### 2.5 Exceptions, messages, notifications

| Gap | Web API | Recommendation |
|---|---|---|
| Exceptions centre (all open exceptions: orders, carriers, routes; filters) | `exceptions` GET | Phone |
| Notifications inbox | `notifications` | Phone (and the base for push) |
| Messages (SMS inbox, reply, contacts) | `sms/*` | Phone |
| Campaigns (bulk SMS) | `sms/*campaign*` | Web only |

### 2.6 Finance and expenses – not in the app (client decision, 12 December 2026; see `docs/NOT-IN-APP.md`)

| Gap | Web API | Recommendation |
|---|---|---|
| Finance summary: outstanding, past due, owed to carriers, paid this month, margin | `finance`, `finance/summary`, `finance/groups` | Phone (view) |
| Invoices: list, PDF, reminder | `invoices/*` | Phone |
| Carrier payments (POs): detail, PDF, notes, reminder, mark paid | `carrier-payments/*`, `finance/payments/pay-carrier` | Phone (view + reminder); paying stays web until agreed |
| Receive payment, card payments | `finance/payments/receive`, `card-payments/*` | Web only (money movement; needs agreement) |
| Zoho sync / reconcile / retry, data fixes, void cancelled, billing audit | `finance/zoho-*`, `*-fix`, `void-cancelled`, `billing-audit` | Web only |
| Expenses: create, add lines, **receipt photo**, submit | `expenses/*`, `read-receipt` | Phone (strong phone fit) |
| Expense approvals and reimburse | `expenses/[id]/review`, `reimburse` | Phone |

### 2.7 Insights

| Gap | Web API | Recommendation |
|---|---|---|
| Dashboard KPIs: orders today / this week, revenue today / this week, overview | `dashboard/*` | Phone (Today screen tiles) |
| My numbers (rep's own figures, commissions) | `my-numbers` | Phone |
| Analytics | `analytics(/v2)` | Phone (a few key charts) |
| Reports: catalog, run, saved reports, document | `reports/*` | Phone (run saved reports, view results); report builder web only |

### 2.8 Recommended to stay on the web (app shows a "Open on the web" link where useful)

Updated 12 December 2026: the client wants routes and rate database, zones, users and access,
email templates and logs, the audit log and SMS campaigns in the app (Phase 8). The rest of this
list stays on the web and is tracked in `docs/NOT-IN-APP.md`.

Routes management and rate database, zones, tracking-tag management (and standards), users and
access, settings (auto rate requests, carrier agreement, ranking, tax, notifications), email
templates, email logs, audit log, blog, call desk / calls (telephony workspace, its own project
if wanted), SMS campaigns, Zoho / data-fix tools, data cleanup.

---

## 3. Phases

Each phase is shippable on its own, ends with tests passing and `PROGRESS.txt` updated, and
goes in as one or more pull requests into `umair`. Sizes are relative (S/M/L).

### Phase 0 – Foundations (M) – done 10 December 2026 (see `PROGRESS.txt`)

Goal: make the next phases cheap and safe.

1. **Re-sync the backend patch to web `main`** (`b0d588d`, 14 commits: quote exceptions,
   carriers, finance groups). Shipment Room (`118b1ff`) is only on a local web branch
   (`feat/shipment-room`, not pushed), so it is not in the base yet; Phase 1 picks it up once it
   is merged. Regenerate `backend-integration/mobile-backend.patch`, `git apply --check`,
   full typecheck diff against the baseline.
2. **Bearer support for the cookie-only routes** listed in §1 through one shared helper (no
   per-route copies): document files and PDFs, statements. (Expenses and reports turned out to
   accept the Bearer already; email logs and templates stay web only.) Same permission rules
   as the rest of the admin API.
3. **Staff navigation shell**: the More tab becomes a staff hub listing modules by permission
   (Quotes, Customers, Exceptions, Finance, Expenses, Messages, Reports…), so new modules plug in
   without changing the tab bar. Decide the final tab bar (proposal: Today, Orders, Quotes,
   Carriers, More).
4. **Shared building blocks**: permission gate hook, list screen with search/filter/paging,
   detail-section components, file/PDF viewer for bearer-protected files, photo/file picker
   upload, "Open on the web" link, confirm-and-send-once action pattern (already used for order
   actions) extracted for reuse.
5. **Test harness fix**: browser tests timed out because the Next dev server compiles each
   route on first use. A production build was ruled out (the test-only hooks are deliberately
   development-only) and keeping every route compiled was tried and dropped (uploads under
   `public/` then rebuild everything mid-test). Instead `npm run backend:warm` compiles every
   route the app calls once before the tests.
6. Update `docs/MOBILE-API-CONTRACT.txt` with the endpoints each phase uses (contract first).

Done when: patch applies on `118b1ff`, all existing suites pass (unit, `test:staff:local`,
`test:staff:browser`, carrier/customer regressions), and a bearer request to a file route works
locally with the right 401/403s.

### Phase 1 – Finish the order (L) – done 11 December 2026 except Shipment Room (see `PROGRESS.txt`)

As built: prices (customer price, carrier cost, margin preview; "bonus" and "customer fee" on the
web tracking panel are fixed demo text, not fields), lane addresses and VIN (contacts and
year/make/model are not editable on the web order page either), accept for the carrier, files,
BOL (open, make/remake, email), invoice and PO (open, make, send invoice), live tracking, list
filters (no server sort exists: newest first). Shipment Room waits for the web branch to merge.

Order detail parity, the screen dispatchers use most.

- Price editing (customer fee, carrier payable, bonus, tax, margin preview) with stale-screen guard.
- Addresses, contacts, vehicles and VIN editing (VIN decode).
- Accept a carrier's quote on the carrier's behalf.
- Documents: list, open, add photo/file, delete; BOL view / generate / send.
- Invoice and PO on the order: view PDF, send invoice.
- Live tracking map for staff.
- Shipment Room (view thread, post, dispatch review actions).
- Order list: the web's filters and sort.

Backend: stale-screen guard (`expected_*`) on `PATCH orders/[id]` for prices/addresses, same as
status/assign. Tests: unit rules + `test:staff:local` cases per action (allowed, 403 by role,
409 stale, validation 400) + browser walkthrough.

### Phase 2 – Quotes and pricing (L) – done 11 December 2026 (see `PROGRESS.txt`)

Part 1 as built: quotes list and detail, step buttons, manual carrier rate, choose/exclude carrier,
send quote with customer prices, confirm acceptance, convert, cancel/reopen, quote exceptions.
Part 2 as built: new quote (single / multi-vehicle, release per car), editing vehicles and the
lane, notes and files on the quote, delete quote. The price finder is out of this phase and stays on the
web (user decision, 11 December 2026). "Request rates" from many carriers stays web (route sourcing).

- Quote list (stages, "waiting on a price" badge, search) and detail (vehicles, lane, notes,
  attachments).
- Pricing: carrier rate quotes, manual rate, select from sourcing, exclude carrier.
- Send quote; convert to order; build route.
- Quote exceptions (report, resolve & reopen) reusing the order exception screens.
- New quote (single / multi-vehicle).

Permissions: `inquiries.view` / `inquiries.manage`.

### Phase 3 – Carrier and customer profiles (M–L) – done 11 December 2026

Part 1 as built: carrier profile (status and insurance, numbers, summary, favourite, activate /
suspend / reinstate, contacts with call / email / portal invite / reset link, documents, grades and
late cars, notes, recent activity, agreement approval). Coverage, locations, route prices,
requests, analytics and editing company details stay on the web for now (linked from the screen).
Part 2 (customers) done 11 December 2026: list with search and type filter; profile with
account figures, credit hold, contacts (call, email, portal invite, reset link), saved
addresses, recent orders, invoices (PDF), statement of account (PDF, English or French), notes
and activity; short new-customer form (main contact, optional address, terms, portal invite).
Editing details, terms, contacts and addresses, billing and extra contacts on create, API
access and deleting stay on the web.

- Carrier profile: overview, status change, grades, late cars, contacts (call / email / send
  portal invite / reset link), documents (view), onboarding review for pending carriers,
  coverage, locations, routes, requests, notes, activity, analytics summary.
- Customer list and profile: overview, billing, operations, contacts, locations, invoices and
  statement PDF, activity, analytics summary; new customer (short form) at the end of the phase.

Permissions: `carriers.*`, `customers.*`. Set-password, delete, API credentials stay on the web.

### Phase 4 – Exceptions centre, notifications, messages (M) – done 11 December 2026 except push

As built: exceptions centre (web tabs and order / carrier / route split, opens the order to
resolve); notification centre (categories, mark one or all read, opens the app screen or the
web); text messages (filters, search, conversation, mark read, reply with the server's
new-message guard); counts on the staff Today screen. Not built: new conversations, lead
stage / owner / do-not-text, campaigns, photo replies; push (still waiting on APNs/FCM).

- Exceptions centre: all open exceptions with filters, opening the existing resolve flow.
- Notifications inbox (also the in-app target for push later).
- SMS inbox: conversations, reply, contacts.
- Push notifications when the APNs/FCM accounts and the device-token table exist (dependency
  already listed in `PROGRESS.txt`).

### Scope decision, 12 December 2026

The client reviewed what was left and decided:

- **Not in the app:** finance and expenses (all of Phase 5 as first planned), My numbers and
  reports (from Insights), and the web-only items not listed below. Everything left out is
  tracked in `docs/NOT-IN-APP.md`, so nothing is forgotten.
- **Wanted in the app:** the items carried over from Phases 1–3, the carrier-notes fix on the
  website, creating carriers and customers, Today totals and analytics charts, and a set of
  admin tools that were first recommended to stay on the web (routes and rate database, zones,
  users and access, email templates and logs, audit log, SMS campaigns).

The old Phase 7 (review of web-only items) is therefore done. The remaining work is Phases 5–8
below.

### Phase 5 – Create and edit carriers and customers (M–L)

> **Done 12 December 2026** (see PROGRESS.txt). Differences from the outline below: the new-carrier
> form always emails the signup link (as the web does; no opt-out on the server); coverage areas
> stay on the web; customer edits send only the changed fields instead of a version check; customer
> documents and API access stay on the web.

- **Website fix first:** the web carrier page's "Internal notes" box only adds the note on screen
  and never saves it. Point it at the new `POST /api/admin/carriers/[id]/notes` (added in Phase 3)
  so web and phone notes are the same list.
- **New carrier** on the phone: the main fields of the web form (`carriers` POST): company, DOT /
  MC, main contact, insurance expiry, status; optional portal invite.
- **Complete the new-customer form** (short form already built): billing contact and more
  contacts, night drop-off.
- **Customer profile edits** (`PUT customers/[id]`): company name, type, main contact, billing
  email, notes, payment terms. Changing terms also updates Zoho Books on the live server (the
  web does the same); the local test server has no Zoho access, so tests check the refusal path
  only.
- **Customer contacts:** add, edit, remove; language and portal access (`customers/[id]/contacts`).
- **Customer addresses:** add, edit, remove, set default (`customers/[id]/locations`).
- **Carrier contacts:** add, edit, remove (`carriers/[id]/contacts`).
- **Carrier documents:** upload a photo or file (insurance, agreement, W-9…)
  (`carriers/[id]/documents` POST, multipart).

Every edit uses a confirm step where something is removed, a stale-screen guard where two
people could change the same record, and a refused-role test (for example dispatchers cannot
manage customers).

### Phase 6 – Quote and order extras (S–M)

> **Done 12 December 2026** (see PROGRESS.txt): release form read from a file or photo on each car
> of the new-quote form, and other files on that form. The actual reading needs the AI key on live;
> local tests only reach the "not set up" answer. The order page's release hint stays on the web.

- **Attach files on the new-quote form:** pick or photograph files while creating the quote;
  they upload through the existing quote-attachment route right after the quote is created.
- **Read a release form from a photo** (`orders/read-release-form`): take a photo, the server
  reads the vehicle and VIN, and the app fills the form for checking. The server uses an AI
  service; the local test server has none, so the tests check the request and the "not
  available" answer only.

### Phase 7 – Insights (S–M)

- **Today totals:** orders and revenue for today and this week (`dashboard/kpis/*`), shown to
  staff with the dashboard permission.
- **Analytics:** a few key charts – volume, revenue and margin over time – from
  `analytics/v2` (`analytics.view`).

### Phase 8 – Admin tools on the phone (L)

First recommended as web only; the client wants them in the app. Each is a separate slice.

- **Routes and rate database** (`routes/*`, `rate-database`): list and search routes, route
  detail (carrier options and their order, rate quotes, history, recommended carriers), the
  rate database search. Edits: carrier options (add, reorder, remove) and rate quotes.
- **Zones** (`zones`, `zones/cities`): view zones and their cities; add or remove a city.
- **Users and access** (`users/*`): list staff, view a person, invite, change role and
  permissions, deactivate. Security sensitive: changes need `users.manage`, a confirm step and
  the audit log; nobody can remove their own access.
- **Email templates** (`email-templates/*`): view, edit, send a test (to the local Mailpit in
  tests), reset to default.
- **Email logs** (`email-logs/*`): list, search, view, resend.
- **Audit log** (`audit-logs`): who did what, with filters (view only).
- **SMS campaigns** (`sms/campaigns/*`): list, today's campaign, create with preview and the AI
  draft, send. Bulk texts go to real people from the live server, so sending needs a clear
  summary (how many people, which message) and a confirm step; the local test server never
  sends.

Backend work expected: email logs and email templates accept only the web cookie today (bearer
support needed, as in Phase 0); zones, email templates and SMS campaigns have no permission rule
for the phone token yet – match the web page rules before opening them to the phone.

## 4. Engineering practices for every phase

- **Server is the authority.** The app never re-implements business rules it cannot check; it
  calls the same web routes and shows the server's answer. Shared rules (status transitions,
  playbooks) are mirrored only for display and covered by tests against the server.
- **Contract first.** Endpoints, request/response shapes and error codes go into
  `MOBILE-API-CONTRACT.txt` before the screen is built.
- **Small vertical slices.** One feature = backend change (if any) + API client + query hooks +
  screen + demo data + EN/FR texts + tests, in one PR. Feature branches off `umair`.
- **Permissions on both sides.** Hide by permission in the app; the server returns 403 anyway.
  Every write test includes a role that must be refused with nothing written.
- **Safe writes.** Confirm first, send once (no automatic retry of writes), stale-screen guard
  (409 with refresh offer), idempotency where a double tap could duplicate (sends, uploads).
- **Audit trail.** Every staff write from the phone records the staff member's name, as now.
- **Tests per slice.** Unit (rules, mapping, i18n tables), `test:staff:local` API cases,
  browser walkthrough with screenshots in `_review/`, regression suites for carrier/customer,
  typecheck and lint clean. Heavy-data check for new lists.
- **Demo mode.** Each new screen has synthetic demo data; writes in demo are previews only.
- **Language.** Every new text in English and Canadian French; `tests/i18n.test.ts` extended.
- **Accessibility and offline.** Screen-reader labels, large tap targets, last loaded data shown
  offline with a clear notice; writes blocked offline.
- **Data safety.** Live database read-only; no live credentials or customer data in source,
  fixtures, screenshots or logs; emails go to local Mailpit only.
- **Progress log.** `PROGRESS.txt` updated at the end of each slice with what was done, what was
  actually validated, and what is pending. No "installable build" or "100% complete" claims.

## 5. Open questions for the client

Answered 12 December 2026:

1. Money actions on the phone: none – finance and expenses are not in the app.
2. Creating carriers and customers: both on the phone (Phase 5).
3. Call desk: not requested; stays on the web.
4. Staff tab bar: Today, Orders, Quotes, Carriers, More is final (it can change later if needed).

No open questions left.
