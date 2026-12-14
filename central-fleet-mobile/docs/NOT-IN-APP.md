# Not in the staff app – tracking list

Started 12 December 2026, from the client's scope decision on the admin portal plan
(`docs/ADMIN-PORTAL-PARITY-PLAN.md`). Everything the web admin can do that the phone app
does **not** do is listed here, with the reason, so it can be picked up later if needed.

How to use this file:

- When something here is scheduled, move it into a phase of the parity plan and remove it from
  this list (or mark it "moved to Phase N").
- When a new web admin feature is left out of the app, add it here.
- Where useful, the app shows "Open on the web admin" for these areas.

Status keys: **Decided** – the client chose to leave it out. **Web only** – recommended to stay
on the web and the client did not ask for it. **Waiting** – wanted or useful, but blocked by
something outside the app. **Not scheduled** – a smaller piece left out of a finished phase; not
requested yet.

---

## 1. Finance (Decided, 12 December 2026)

| Web feature | Web page / API | Status |
|---|---|---|
| Finance summary: outstanding, past due, owed to carriers, paid this month, margin | `/admin/finance`; `finance`, `finance/summary`, `finance/groups` | Decided |
| Invoices list, reminders | `invoices/*` | Decided |
| Carrier payments (purchase orders): detail, PDF, notes, reminder | `carrier-payments/*` | Decided |
| Mark a carrier paid | `finance/payments/pay-carrier` | Decided |
| Receive a customer payment, card payments | `finance/payments/receive`, `card-payments/*` | Decided |
| Zoho Books sync, reconcile, retry; data fixes; void cancelled; billing audit | `finance/zoho-*`, `*-fix`, `void-cancelled`, `billing-audit` | Decided |

Note: the staff hub under More still lists Finance, Expenses, Expense approvals, My numbers and
Reports as links that open the web admin. They can be removed from the app if wanted.

Note: the customer profile (Phase 3) still lists that customer's invoices with their PDFs and
the statement of account, as part of the profile. Tell us if those should be removed too.

## 2. Expenses (Decided, 12 December 2026)

| Web feature | Web page / API | Status |
|---|---|---|
| Expense reports: create, lines, receipt photo and reading, submit | `/admin/expenses`; `expenses/*`, `read-receipt` | Decided |
| Expense approvals and reimbursement | `/admin/expenses/approvals`; `expenses/[id]/review`, `reimburse` | Decided |

## 3. Insights (Decided, 12 December 2026)

| Web feature | Web page / API | Status |
|---|---|---|
| My numbers (a rep's own results and commissions) | `/admin/my-numbers`; `my-numbers` | Decided |
| Reports: catalog, run, saved reports, report builder | `/admin/reports`; `reports/*` | Decided |
| Dashboard overview beyond the Today totals | `/admin`; `dashboard/overview` | Web only |

## 4. Admin and system tools (Web only)

The client asked for routes and rate database, zones, users and access, email templates and
logs, the audit log and SMS campaigns (Phase 8). These stay on the web:

| Web feature | Web page / API | Status |
|---|---|---|
| Tracking-tag management and tag standards | `/admin/tracking-tags`; `tracking-tags/*`, `tracking-tag-standards` | Web only |
| Settings (auto rate requests, carrier agreement, ranking, tax, notifications) | `/admin/settings`; `settings/*` | Web only |
| Blog | `/admin/blog`; `blog/*` | Web only |
| Call desk and calls (telephony workspace) | `/admin/call-desk`, `/admin/calls`; `call-desk/*` | Web only |
| Route clean-up and data clean-up tools | `routes/cleanup`, data clean-up pages | Web only |
| Price finder (lane lookup, known price, advice) | `/admin/price-finder`; `price-finder/*` | Decided (removed from the plan, 11 December 2026) |
| BOL backfill | `orders/bol-backfill` | Web only |

## 5. Security-sensitive account actions (Web only)

| Web feature | Web page / API | Status |
|---|---|---|
| Set a contact's password directly (carrier or customer) | `contacts/[id]/set-password` | Web only (the phone sends an invite or reset link instead) |
| Customer API credentials and partner API clients | `customers/[id]/api-credentials`, `partner-api-clients/*` | Web only |
| Delete a carrier; linked-carrier reassign | `DELETE carriers/[id]`, `linked-carrier-reassign` | Web only |
| Delete a customer; linked-customer reassign | `DELETE customers/[id]`, `linked-customer-reassign` | Web only |

## 6. Waiting on something outside the app

| Feature | Waiting for | Status |
|---|---|---|
| Shipment Room (client–carrier chat with dispatch review, `orders/[id]/room`) | The web branch with it (`118b1ff`) to be merged into the website, then the backend patch re-synced | Waiting |
| Push notifications (new quotes, exceptions, texts…) | Apple (APNs) and Google (FCM) push accounts, and a device-token table on the server | Waiting |

## 7. Smaller pieces left out of finished phases (Not scheduled)

| Area | Left out | Status |
|---|---|---|
| Carrier profile (Phase 3) | Coverage, locations, route list, requests and analytics tabs; editing company details; route pricing; payments | Not scheduled (web link on the profile) |
| Customer profile (Phase 3) | Customer analytics tab; notification settings per contact; customer documents; API access | Not scheduled |
| New carrier (Phase 5) | Coverage areas and the insurance file on the form itself (added from the profile after); a choice to skip the signup email (the server always sends it, as on the web) | Not scheduled |
| Text messages (Phase 4) | Starting a new conversation; lead stage, owner and do-not-text; sending photos | Not scheduled |
| Notifications (Phase 4) | "Everyone's notifications" switch (`notifications.view_all`); French titles (the server sends English, as on the web) | Not scheduled |
| Order (Phase 6) | Reading a release form uploaded on an order (the web shows what it read as a hint) | Not scheduled |
| Order (Phase 1) | Anything in the web order page not listed in Phase 1 of the plan | Not scheduled |
