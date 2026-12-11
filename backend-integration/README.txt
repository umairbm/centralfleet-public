Central Fleet mobile backend integration

Base backend commit: b0d588d5 (web main HEAD, 10 December 2026; was 8d43f4d4, before that e2d8c1f3)

Regenerated 11 December 2026 (74 files, git apply --check OK on b0d588d5), admin portal
plan phase 4 (exceptions centre, notifications, text messages):
- GET /api/admin/exceptions: optional support=0 leaves out the web page's form lists (carriers,
  rates, customers, contacts, orders; up to 5,000 rows each). The web never sends it.
- SMS routes (conversations list, conversation GET/PATCH, reply, unread, media): accepted only
  the web session cookie; now requireAdminCookieOrMobile, so the mobile staff token works too.
  The web cookie path is unchanged. Sending still needs SMS_SENDING=on and RingCentral.

Earlier the same day (69 files), admin portal plan phase 3 part 1 (carrier profile):
- PATCH /api/admin/carriers/[id]/status: optional expected_status; the change applies only
  while the carrier still has that status (conditional update), else 409 CARRIER_CHANGED and
  nothing is written. The web does not send it.
- New POST /api/admin/carriers/[id]/notes { content }: saves a carrier note under the
  signed-in staff member's name (the web carrier page's note box never saved its notes).

Earlier the same day (67 files), admin portal plan phase 2 part 2 (new quote, quote editing):
- New GET /api/admin/inquiries/[id]/attachments/[attachmentId]/file: a quote file with the
  staff cookie or phone sign-in (inquiries.view); only that quote's documents, and a note
  file only from the quote's own upload folder.
- POST /api/admin/inquiries/[id]/notes: without "author" the note is saved under the
  signed-in staff member's name instead of the fixed "Admin" (the web sends no author, so
  web notes now show the name too). No schema change.

Earlier the same day (65 files), admin portal plan phase 2 part 1 (quotes):
- PATCH /api/admin/inquiries/[id]: optional expected_status; the status change is a
  conditional update (updateMany on id + status), so a quote someone else moved answers
  409 QUOTE_CHANGED and nothing is written. The web does not send it. No schema change.

Earlier the same day (64 files, git apply --check OK on b0d588d5), admin
portal plan phase 1 (order screen):
- PATCH /api/admin/orders/[id]: optional "expected" values (new src/lib/order-expected.ts,
  unit test order-expected.test.ts) checked under a row lock (SELECT ... FOR UPDATE);
  a difference answers 409 ORDER_CHANGED and writes nothing. The web does not send it.
- accept-carrier-quote: status and carrier re-checked under a row lock inside the
  transaction (fixes a race with a carrier decline, for the web too); optional
  expected_carrier_id; the activity names the staff member (was the fixed "Admin").
- send-invoice: the helper took the staff member from the web cookie only, so the phone
  got 401; the route now passes the signed-in staff id (cookie unchanged for the web).
- No schema change, no migration.

Regenerated 10 December 2026 (59 files, git apply --check OK on b0d588d5), admin
portal plan phase 0:
- Rebased onto web main b0d588d5 (14 web commits: quote exceptions, hatchback/small
  car manual rates, carrier runners/non-runners, call desk, connector). No file
  overlaps the patch; nothing to port. The web's feat/shipment-room branch (118b1ff,
  local only, not on origin) is NOT in the base.
- New src/lib/admin-auth.ts helper requireAdminCookieOrMobile(): the web cookie as
  before, or the mobile staff Bearer with the route's permission and audit. Used by
  6 routes that took only the web cookie: order document file and delete, carrier
  document file, invoice PDF, carrier payment (PO) PDF, customer statement.
  The web's behaviour is unchanged. Permission checks moved into a shared
  authorizeAdminRequest() used by requireAdminAuthOrResponse (same behaviour).
- No schema change, no migration in the patch. The web's own 3 new migrations
  (nullable columns) are part of the base.

10 December 2026: web-parity-2026-12-10.patch (5 files, separate from mobile-backend.patch)
- Made with git diff against e2d8c1f3 in central-fleet-backend-mobile; git apply --check OK
  on web HEAD e1f13035 (check only; nothing applied in the web folder).
- mobile-backend.patch was regenerated afterwards on b0d588d5 (see above), in the checkout
  that has src/lib/order-status-change.ts and the admin/exceptions routes. This 5-file
  patch is still separate. The optional fields below still need to be in mobile-backend.patch
  if that regeneration did not already include them.
- Overlap: invoices, quotes, customer/home and mobile loads are also in mobile-backend.patch
  (this diff includes their earlier mobile changes; the 8 December version passes take: limit
  directly). New in this patch, all optional parameters or extra fields, web unchanged:
  * GET /api/portal/invoices: order_id (one order's invoice), offset (with limit).
  * GET /api/portal/quotes: offset (with limit).
  * GET /api/portal/orders: q, up to 5 words; each must match order number, VIN, year,
    make, model, pickup or delivery city (case-insensitive contains).
  * GET /api/mobile/v1/customer/home: invoices_open, invoices_overdue, balance_owing,
    overdue_owing (sent/overdue invoices; overdue = status overdue or past due date, Toronto).
  * GET /api/mobile/v1/loads: carrier_cost (the carrier's own pay before tax).
- No Prisma schema change, no migration. Read-only queries only.
- tsc: these files show the same 15 type errors with or without this change (the worktree's
  generated Prisma client is out of step with the schema); no new errors.

Source repository: https://github.com/ishwarkumar09/central_fleet_rewamp (local
checkout E:\central-revamp\central_fleet_rewamp; earlier central-fleet/central_fleet)

Regenerated 8 December 2026 (51 files, git apply --check OK on 8d43f4d4):
- The web moved order status changes into src/lib/order-status-change.ts
  (changeOrderStatus, shared with their Claude connector). The mobile stale-screen
  guard moved there too: optional expectedStatus -> 409 ORDER_CHANGED with the
  current status, and a conditional update so two simultaneous changes cannot
  both apply. The route passes expected_status through; web and connector do not
  send it, so their behaviour is unchanged.
- /api/portal/quotes and /api/portal/invoices pass take: limit directly (undefined
  = no limit) instead of a conditional spread.
- No schema change, no migration.
Later on 8 December (53 files, git apply --check OK on 8d43f4d4), exceptions:
- POST /api/admin/exceptions and PATCH /api/admin/exceptions/:id/resolve record the
  signed-in staff member's name for phone sign-ins too (read from the cookie only
  before, so a phone was recorded as "admin").
- Report: unknown type or severity -> 400 (was a database error, 500); description
  at most 5,000 characters.
- Resolve: the exception is claimed (open -> resolved) first inside the
  transaction, so two people resolving at once get one success and one 409
  EXCEPTION_ALREADY_RESOLVED, and none of the loser's side effects (carrier or
  rate change, cancellation) apply. adjustedRate / repairCost / settlementAmount
  must be numbers of 0 or more. Same behaviour for the web otherwise.

mobile-backend.patch contains the current local mobile backend changes, including
new API routes and tests.
Regenerated 4 December 2026 (44 files) after fast-forwarding the worktree to
web HEAD d5f22509 (no overlapping files). New in this version:
/api/mobile/v1/customer/home and /api/mobile/auth/switch-organization.
Mobile login now refuses (403, clear message) a carrier whose company is not
active, using the same rule as the carrier screens (assertCarrierAccessAllowed,
exported from src/lib/carrier-auth.ts). Web sign-in is unchanged.
Heavy-data fixes (4 December, found with 20,000 orders / 50,000 routes, local):
- /api/portal/quote-preview and /api/portal/estimator/rates used to load every
  active route with all carrier options and pricing. Past ~32,000 routes that
  query fails (PostgreSQL bind-variable limit, HTTP 500); before that it grows
  with the route table. New src/lib/portal-lane-routes.ts reads only id and city
  names for all routes, matches with the same city rule (cityKey), then loads
  options and pricing for the matching routes only. Same answers; 50,000 routes:
  500 error -> about 0.6 s (dev server).
- /api/carriers/payments accepts ?limit=N (1-200): every open (pending/disputed)
  payment plus the newest N others, with closed_total / closed_shown. Without
  ?limit (web portal) the answer is unchanged. Carrier with 3,000 loads: 1.4 MB
  -> 54 KB for the app.
The patch has no Prisma schema changes or migrations: it works with the
existing Azure database as it is.
Earlier: /api/mobile/v1/me, /map, /staff, race-safe offer accept/decline and tag
claim, route-quote rate validation, tracking-switch rule, staff Bearer support.
Verified with git apply --check against D:\xamp\htdocs\Central-fleet-final at
e2d8c1f3 (check only; nothing was applied there). 7 December: worktree
fast-forwarded to e2d8c1f3 (release form per vehicle, hatchback/small car);
the patch content did not change and no file overlaps the web changes.
Regenerated 7 December (still 44 files, git apply --check OK on e2d8c1f3):
- POST /api/carriers/loads/:id/respond takes an optional operation_id (UUID).
  The same id sent again answers as the first time (replayed: true) instead of
  409; an id reused for the other decision gets 409. Stored in the activity
  event metadata; no schema change.
- PATCH /api/carriers/loads/:id/eta: a stale request that repeats the date
  already saved answers OK (replayed: true); other stale requests still 409.
- Mobile login: a carrier still in setup (status pending/invited) gets 403
  code CARRIER_SETUP_PENDING pointing to the invitation link; inactive or
  suspended gets CARRIER_NOT_ACTIVE. Web sign-in unchanged.
Regenerated 8 December (50 files, git apply --check OK on e2d8c1f3) for staff
changes from the phone. No schema change, no migration; the web sends none of
the new optional fields, so its behaviour is unchanged:
- POST /api/admin/orders/:id/notes (new): saves an internal staff note (Note
  table, activity event, audit log). The web order page's "Add a note" box only
  adds the note on screen and never saves it; it can call this route too.
- PATCH /api/admin/orders/:id/status and POST .../assign-carrier accept optional
  expected_status (assign also expected_carrier_id). If the order changed since
  the person opened it, nothing is written and 409 code ORDER_CHANGED is
  returned. The status update is conditional on the checked status; assign
  locks the order row. Two simultaneous changes: one applies, one gets 409.
- Messages reply and request-update took the author name from the web cookie
  only, so a phone sign-in was signed "Central Fleet". New src/lib/admin-actor.ts
  uses the signed-in admin user id (cookie or mobile token); same result on web.
The backend remains a separate local worktree; its Git
metadata, credentials, dependencies, private storage and database are excluded.

In a separate authorized backend checkout at the base commit, inspect with:
  git apply --check <path-to-mobile-backend.patch>
Then apply locally with:
  git apply <path-to-mobile-backend.patch>

Follow central-fleet-mobile/START-HERE.txt for isolated local development.
This patch does not deploy anything or initialize a database. All production
database access remains READ-ONLY. Backend integration/deployment and device
validation are still pending. Do not apply or test writes against production.
