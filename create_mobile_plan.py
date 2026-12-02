import sys, json, pathlib, csv, collections, re, zipfile
BASE = pathlib.Path(__file__).parent
sys.path.insert(0, str(BASE / 'tools'))
from docx import Document
from docx.shared import Inches, Pt, RGBColor
from docx.oxml import OxmlElement
from docx.oxml.ns import qn

audit = json.loads((BASE / 'project-review-inventory.json').read_text(encoding='utf8'))
doc = Document()
sec = doc.sections[0]
sec.top_margin = Inches(.72); sec.bottom_margin = Inches(.65)
sec.left_margin = Inches(.72); sec.right_margin = Inches(.72)
sec.page_width = Inches(8.27); sec.page_height = Inches(11.69)
styles = doc.styles
for name in ['Normal', 'Body Text', 'List Bullet', 'List Number']:
    styles[name].font.name = 'Calibri'; styles[name].font.size = Pt(10)
    styles[name].paragraph_format.space_after = Pt(6)
    styles[name].paragraph_format.line_spacing = 1.08
for name, size in [('Title',32),('Subtitle',14),('Heading 1',20),('Heading 2',14),('Heading 3',11)]:
    styles[name].font.name = 'Calibri'; styles[name].font.size=Pt(size)
    styles[name].font.color.rgb = RGBColor.from_string('155B45')
    styles[name].paragraph_format.keep_with_next=True
styles['Caption'].font.size=Pt(9)
header=sec.header.paragraphs[0]
header.text='CENTRAL FLEET  |  MOBILE PRODUCT & ENGINEERING PLAN'
header.style='Caption'
footer=sec.footer.paragraphs[0]; footer.alignment=2
footer.add_run('Planning baseline: 1 December 2026  |  Page ')
fld=OxmlElement('w:fldSimple'); fld.set(qn('w:instr'),'PAGE'); footer._p.append(fld)

def p(text='',style=None):
    return doc.add_paragraph(text,style)
def h(text,level=1): doc.add_heading(text,level)
def bullets(items):
    for item in items:p(item,'List Bullet')
def table(headers,rows,widths=None,small=False):
    t=doc.add_table(rows=1,cols=len(headers));t.style='Light Shading Accent 1'
    for cell,text in zip(t.rows[0].cells,headers):cell.text=str(text)
    repeat=OxmlElement('w:tblHeader');t.rows[0]._tr.get_or_add_trPr().append(repeat)
    for row in rows:
        cells=t.add_row().cells
        for cell,text in zip(cells,row):
            cell.text=str(text)
            for para in cell.paragraphs:
                para.paragraph_format.space_after=Pt(3)
                if small:
                    for run in para.runs:run.font.size=Pt(8)
        # Permit long endpoint rows to wrap, but keep a normal row on one page.
        cant=OxmlElement('w:cantSplit');t.rows[-1]._tr.get_or_add_trPr().append(cant)
    if widths:
        for row in t.rows:
            for cell,w in zip(row.cells,widths):cell.width=Inches(w)
    p()
    return t
def page():doc.add_page_break()
def source(text):p('Repository evidence: '+text,'Caption')
def block(text):
    for para in text.strip().split('\n\n'):p(para.strip())
def link(label,url):
    para=p(); rel=para.part.relate_to(url,'http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink',is_external=True)
    hl=OxmlElement('w:hyperlink');hl.set(qn('r:id'),rel)
    run=OxmlElement('w:r');pr=OxmlElement('w:rPr');c=OxmlElement('w:color');c.set(qn('w:val'),'155B45');pr.append(c);run.append(pr)
    txt=OxmlElement('w:t');txt.text=label+' — '+url;run.append(txt);hl.append(run);para._p.append(hl)

doc.add_heading('Central Fleet\nMobile App Development',0)
p('iPhone + Android | React Native | Project review, architecture and phased build prompts','Subtitle')
p('Prepared for the Central Fleet team • 1 December 2026')
p('Web project reviewed: D:\\xamp\\htdocs\\Central-fleet-final')
p('Purpose: guide a separate native mobile application that reuses Central Fleet’s existing business backend and Azure PostgreSQL data, with fast field workflows and dependable use on unstable mobile networks.')
table(['Decision','Recommended direction'],[
('Mobile app','One React Native + Expo + TypeScript codebase for iOS and Android; role-based experiences.'),
('Project location','Separate Git repository, suggested D:\\Projects\\CentralFleetMobile. XAMPP is not needed to run the mobile app.'),
('Connection','Mobile app → HTTPS REST APIs → existing server services/Prisma → Azure PostgreSQL. Never connect phones directly to PostgreSQL.'),
('Architecture','Reusable UI components plus feature services/repositories. Keep the backend a modular monolith initially.'),
('Styling','Native StyleSheet + shared design tokens and a small accessible component system. Benchmark optional styling libraries before adopting.'),
('API choice','REST first. Do not introduce GraphQL unless a later measured requirement justifies its extra operational cost.'),
('First useful release','Carrier field operations: assigned loads, pickup/delivery evidence, resilient uploads and offline read/draft support.'),
('Moving vehicles','Passenger/co-driver interaction; parked-only capture, signatures and complex work. Do not design for a driver operating the phone while driving.')
],[1.25,5.4])
p('How to use this file: read the decisions and project findings, then give the master prompt and one phase prompt to the implementation team or coding agent. The appendices preserve the reviewed web/API scope so features are not silently forgotten.')

page();h('1. Review coverage and confidence')
files=audit['files'];routes=audit['routes'];pages=audit['pages'];models=audit['models']
table(['Inventory item','Observed in the local checkout'],[
('First-party text files scanned',len(files)),('Lines included in the static scan',f"{sum(x['lines'] for x in files):,}"),('Next.js page files',len(pages)),('API route files',len(routes)),('Detected exported HTTP handlers',sum(len(x['methods']) for x in routes)),('Prisma models / enums',f"{len(models)} / {len(audit['enums'])}"),('Test files detected',sum('.test.' in x['path'] for x in files))],[3.5,3])
block('''The inventory reads first-party source, UI, API routes, shared libraries, styles, schema, tests, documentation, scripts and mock data. It excludes node_modules, generated builds, secrets/environment values, uploaded customer files and binary assets. Every detected page and API route is listed in the appendices. A companion source-coverage CSV records every scanned file, line count and content hash.

This is a static planning review with focused inspection of authentication, permissions, mobile tokens, portal hydration, load APIs, lifecycle transitions, storage, integrations and background jobs. It is not a claim that every line has passed a runtime, security or correctness audit. No mobile build or production load test was run. Existing tests were inventoried, not executed as part of this document task.

The checkout is the source baseline, not proof of the exact deployed application. The current schema has 88 models; the Azure backup earlier in this conversation had 83 tables. Those are different observations at different times, not proof of a migration failure. Verify deployed schema, migration history and API behavior in Phase 0. The laptop’s local database is not a live Azure replica.

The installed node_modules/next/dist/docs directory requested by AGENTS.md was absent when checked earlier in this session. This task changes no Next.js code. Before backend implementation, use the installed version’s documentation when available and the matching official Next.js documentation as a fallback; do not guess newer APIs.''')
source('AGENTS.md; package.json; prisma/schema.prisma; src/app; src/components; src/cf; src/lib; docs; scripts; tests; mock-data.')
h('1.1 Existing application shape',2)
block('''Central Fleet is a Next.js 15.5.x application using React 19, TypeScript and Prisma 6 against PostgreSQL. UI components, HTTP handlers, domain helpers and integrations live in one repository. Services exist under src/lib and src/lib/services; this is a modular application rather than independently deployed microservices.

The three product surfaces are staff/admin, carrier, and customer portal. Other surfaces include public onboarding, quote/payment/share links, marketing/blog pages, partner APIs and integration webhooks. Mobile should preserve the business workflows, not reproduce desktop tables or import the browser UI wholesale.''')
h('1.2 Roles and access boundaries',2)
table(['Audience','Current evidence','Mobile treatment'],[
('Carriers / field operators','Carrier contacts, membership and active carrier scope. No separate driver identity/assignment model was found in the reviewed schema.','First release. If individual drivers need restricted assigned-load access, add the driver/assignment capability server-side before granting it.'),
('Customers','Customer contacts, organization memberships, organization roles and location access.','Customer phases; isolate each organization’s cached data and permissions.'),
('Staff','Admin, management, dispatcher, accounting, sales and blog roles; fine-grained permissions and owner-only commission controls.','Use permission-aware screens. Staff bearer authentication must be added through shared server authorization.'),
('Developers','Developer impersonation and diagnostic hub are web tools; mobile login explicitly rejects developer accounts.','Keep web-only; never bypass the restriction or ship impersonation in the mobile app.'),
('Public / partners','Tokenized invitations and approvals; separately scoped partner API credentials.','Deep-link supported actions; keep public tokens, partner credentials and mobile login tokens distinct.')
],[1.05,2.7,2.9],True)
source('src/lib/staff-roles.ts; permissions.ts; carrier-auth.ts; portal-auth.ts; src/app/api/mobile/auth/login/route.ts; prisma/schema.prisma.')

page();h('2. Architecture and project setup')
h('2.1 Where to create the app',2)
block('''Create a new mobile repository outside the existing web repository, preferably D:\\Projects\\CentralFleetMobile. It can technically sit anywhere on disk, including an htdocs folder, but Apache/XAMPP provides no benefit to React Native. The mobile development server is Metro, not Apache. Keep web and mobile package files, native configuration and release pipelines separate. Do not scaffold an app during this planning task.

Windows is suitable for Android development and shared React Native work. Use Android Studio/emulators and physical Android devices. For iPhone testing, use a physical iPhone with an Expo development build produced by cloud build or a macOS build runner. Local iOS compilation and the iOS Simulator require macOS/Xcode. Expo Go is useful for an early UI experiment; production features must be tested in your own development/release builds. Select the current stable Expo SDK and its compatible React Native version when implementation begins; do not independently mix latest package versions. [S1, S2]

The phone connects to a deployed HTTPS backend. For development, use a staging backend backed by a staging database. A physical phone’s localhost is the phone itself. Local backend access needs a reachable LAN address or a controlled HTTPS tunnel, proper firewall settings and a running backend; development origin settings are not authentication. Do not use the unsynchronized laptop database as evidence that production mobile data is correct.''')
h('2.2 Connection and ownership',2)
table(['Layer','Owns'],[
('Native UI','Screen layout, accessible controls, local drafts, camera/document interactions and connection state.'),
('Query/cache and sync layer','Request deduplication, pagination, caching, app focus handling, durable outbox and upload progress.'),
('HTTPS backend','Authentication, active account scope, permissions, validation, pricing, status transitions, audit logs and integration side effects.'),
('Prisma / Azure PostgreSQL','Authoritative records and transactions; accessible only from trusted backend services.'),
('Server integrations / storage','Zoho, Stripe, RingCentral, email, maps/geocoding, YG tracking and optional AI document processing; secrets stay server-side.')
],[1.65,5])
p('Data path: iPhone / Android → HTTPS REST endpoint → authorization → domain service → Prisma → Azure PostgreSQL. Document bytes use authorized storage endpoints; event notifications tell clients what to refresh.')
h('2.3 Components and services are complementary',2)
block('''Use components to build the interface and services/repositories to organize behavior. A component-only app with network, token, database and business rules mixed into screens will be hard to test. Microservices are not required to fix that. Start with a feature-based mobile app and the existing backend, extracting server business functions from oversized handlers only where the mobile work needs it.

Suggested mobile structure: app/ for Expo Router screens; src/features/auth, loads, pickup-delivery, rates, documents, tracking, customers, staff, finance and notifications; src/components for shared UI; src/design for tokens; src/api for typed contracts/client; src/storage for cache/outbox; src/platform for permissions, maps and notifications; tests/ for integration and end-to-end scenarios. Keep route files thin.

Share pure TypeScript DTOs, validation and domain constants only after removing server and browser dependencies. Do not import Prisma, next/headers, Node fs, Puppeteer, desktop CSS, DOM components, browser stores or privileged pricing data into the mobile bundle. Use an OpenAPI contract and a generated typed client to prevent the two repositories drifting.''')
h('2.4 Recommended stack',2)
table(['Concern','Default decision','Reason / constraint'],[
('Framework / navigation','React Native + Expo + TypeScript; Expo Router','One iOS/Android codebase; native screens and controlled deep links. Pin compatible versions.'),
('Server state','TanStack Query','Use mobile focus and online managers; cache keys include role, subject and active organization/carrier. [S5]'),
('UI state','React state/context initially','Add a small state library only if needed; do not duplicate server data in a global store.'),
('Styling','StyleSheet + typed design tokens','Native styling; no browser CSS or Bootstrap. StyleSheet is a maintainability/type-safety choice, not a guarantee of speed. [S3]'),
('Forms / contracts','Typed form validation; shared request schemas where suitable','Server remains authoritative; choose compatible supported packages in Phase 0.'),
('Lists','FlatList initially; benchmark FlashList for heavy lists','Virtualize long lists; keep stable keys and bounded pages. FlashList compatibility is version-specific. [S4, S10]'),
('Secrets','SecureStore for refresh credentials; access token in memory','Do not put tokens in plain AsyncStorage or logs. Handle secure-storage read/write failures. [S6]'),
('Offline','SQLite for selected cache, drafts and a durable outbox','SQLite persistence is not automatic encryption. Minimize data; encrypt sensitive content and manage keys separately. [S7]'),
('Push / location','Expo-compatible native notification/location modules as needed','Use development builds; device permissions and OS background behavior must be tested. [S8, S9]'),
('Observability / CI','Native crash/performance telemetry, API metrics and signed build pipeline','Select providers based on privacy/retention and operating budget; no sensitive payload capture.')
],[1.15,2.2,3.3],True)
h('2.5 UI library decision',2)
block('''Build a compact Central Fleet design system on native primitives first: AppText, Button, TextField, Card, StatusChip, Screen, ListRow, BottomSheet, EmptyState and ErrorState. Extract brand color/spacing values from cf-theme.css and cf/ui/tokens.ts, then adapt them to native layout and larger field-use typography. NativeWind is a reasonable optional authoring choice if the team prefers utilities, but adopt one styling approach after a small release-build prototype. Do not add multiple UI kits or claim any CSS library makes the backend faster.''')
source('src/app/cf-theme.css; src/cf/ui/tokens.ts; src/types/ui.tsx; src/lib/services; src/lib/upload-storage.ts.')

page();h('3. API strategy and backend readiness')
h('3.1 REST first',2)
block('''Keep REST for mobile. Existing carrier, customer, mobile-auth and staff routes already represent the required business operations. GraphQL is not inherently faster and would introduce another schema, resolver authorization, caching and operational surface. If a future screen still needs many requests after sensible REST aggregation and payload trimming, measure that problem before considering GraphQL. Supporting both protocols from day one is unnecessary.

Retain /api/mobile/auth/login, /refresh and /logout for the current authentication contract. Add a documented, versioned mobile facade such as /api/mobile/v1 for new mobile-specific aggregation and semantics. That prefix is a proposal, not an existing API. Wrappers must reuse existing domain services rather than duplicate pricing, delivery, permissions or finance logic. Existing /api/carriers and /api/portal endpoints may be reused after contract tests confirm mobile compatibility.

The existing /api/v1 routes are customer partner APIs, with client credentials and their own token audience/scopes. Do not treat them as the mobile API simply because they contain v1. The mobile login token is not a partner token.''')
h('3.2 Confirmed foundation and gaps',2)
table(['Finding','Code evidence','Required action'],[
('Mobile auth already exists','src/app/api/mobile/auth/{login,refresh,logout}; mobile-token.ts; mobile-refresh-token-store.ts','Reuse and test login, expiry, device sessions, refresh rotation, logout and revocation. Defaults are 15-minute access / 30-day refresh; runtime config can differ.'),
('Carrier/customer bearer auth exists','carrier-auth.ts; portal-auth.ts; middleware.ts','Test every exposed operation for object ownership and current membership; a role in a token alone is insufficient.'),
('Staff API remains cookie-based','middleware.ts rejects /api/admin without an admin session cookie; admin-auth.ts uses getSessionFromCookie','Add bearer-aware staff authentication and the same permission/audit checks. Do not merely allow bearer headers through middleware.'),
('Organization switching needs work','/api/portal/switch-organization authenticates a bearer, then requires a session cookie to persist scope','Design token-aware scope switching with membership checks, refreshed claims and cache isolation. Never let the UI alone change account scope.'),
('Load API can be unbounded','/api/carriers/loads reads matching loads without take/skip; /api/portal/orders only paginates for certain query modes','Add backward-compatible pagination/mobile facade; request summary DTOs and fetch detail only when opened.'),
('Load responses can geocode','Carrier load list and portal orders call coordinate fallback; portal has map_coords flag','Keep lists independent of geocoding; persist coordinates, fetch map data separately and bound third-party fan-out.'),
('Polling is built into web stores','src/cf/carrier/live-store.tsx and portal/live-store.tsx refresh visible tabs every 30 seconds','Use targeted cache invalidation, focus/reconnect refresh and bounded fallback polling on mobile; never copy whole-store hydration.'),
('Retries are only partly protected','Carrier status route has same-status no-op; Stripe helper supports its own idempotency key','Add durable idempotency contracts for upload/status/acceptance workflows. A same-status check alone does not cover races or all side effects.'),
('Jobs and rate limits are process-local','instrumentation.ts starts interval jobs; rate-limit.ts uses an in-memory map','Before scaling instances, use a dedicated scheduler/queue or leader locking and a shared limiter; avoid duplicate email/Zoho sync work.'),
('Build ignores errors','next.config.ts sets ignoreBuildErrors and ignoreDuringBuilds','Run explicit type, lint and contract checks in CI; inventory existing failures and prevent regressions.'),
('Files use server filesystem','upload-storage.ts; onboarding/delivery/PDF helpers','Test permissions, durability and multi-instance behavior. Plan private object storage where needed; do not assume a SQL backup includes uploaded files.'),
('Native push/outbox not found','No APNs/FCM device-registration flow or general durable mobile outbox found in the reviewed source','Build these as new capabilities; do not call existing email/admin notifications push-ready.')
],[1.45,2.45,2.75],True)
h('3.3 Contract requirements',2)
bullets([
'Publish OpenAPI schemas with role/scope, pagination, input validation, limits, error codes and examples. Keep existing web clients compatible; do not silently change their response shapes.',
'New lists default to about 25 summary records with a bounded maximum. Cursor pagination is preferred for frequently changing feeds; retain existing page pagination where that is the safest compatible option.',
'Use stable machine-readable error codes, field errors and request IDs. Standardize 401, 403, 404, 409, 422 and 429 behavior; honor Retry-After where sent.',
'Define idempotency-key scope (actor + account + operation), request hash, retention and replay response. Commit the business mutation and deduplication record atomically; deliver external effects through an outbox/job.',
'Add an optimistic version or equivalent conflict guard for mutable records. Do not silently overwrite a dispatcher’s newer state with an offline mobile write.',
'Money uses an agreed decimal-string or minor-unit contract; preserve current server tax and finance rules. Dates distinguish calendar dates from instants; preserve Toronto business-day logic and device display timezone.',
'A proposed /api/mobile/v1/me or bootstrap endpoint returns allowed contexts, permissions, app feature flags and minimum supported versions, not the whole database. Server checks remain mandatory.',
'Treat new sync, push-device and batch-upload endpoints as proposed work. Choose REST aggregation first; use optional SSE/WebSocket only after defining infrastructure, reconnect and authorization behavior.'
])
h('3.4 Authentication hardening',2)
block('''Use one in-flight refresh operation on the client; waiting requests reuse its result and replay at most once. Never put tokens in URLs. Validate account suspension and membership when refreshing and on protected requests. Existing refresh rotation creates a replacement then revokes the old token in a transaction, but the initial valid-token lookup is outside that transaction; add a conditional single-use consume and concurrent-refresh tests to prevent two replacements being accepted. Define the recovery policy for a lost refresh response, refresh-token reuse and device logout. Logout must clear account caches, pending credentials and notification registration; define whether lost-device revocation invalidates access immediately or within the documented short access-token lifetime.''')

page();h('4. Mobile experience for field use')
block('''Design for a passenger or co-driver in a moving vehicle and for a parked operator at pickup/delivery. Do not make driving the moment when someone must type, photograph damage or sign documents. A speed reading cannot reliably identify the driver; do not automatically block passengers based only on GPS speed. Avoid claiming a passenger mode guarantees safety.''')
table(['Design rule','Implementation expectation'],[
('Glanceable information','Show current load, next stop, status, route and ETA first. One clear primary action; put secondary details behind progressive disclosure.'),
('Large controls','Use 56–64 dp primary actions as a product target, with at least 48 × 48 dp interactive areas. Leave clear spacing; no tiny checkbox-only targets. [S11]'),
('Readable layout','Approximately 16–18 sp body text as a starting point; support OS text scaling, high contrast, dark/light mode and screen readers. Do not shrink desktop tables onto the phone.'),
('Low visual effort','Short labels, stable card positions, no autoplay animation, no map as the only way to find a load and no color-only status communication.'),
('Input reduction','VIN scanning plus manual fallback; address selection; saved drafts; appropriate keyboards; remember permitted defaults without silently submitting.'),
('Parked-only tasks','Capture damage photos, odometer readings, signatures and detailed reports while stopped. Preserve progress across interruption, backgrounding and app restart.'),
('Navigation / calls','Open an approved navigation or dialer app through native intents. Do not build turn-by-turn navigation, auto-dialing or call recording into the first release.'),
('Honest state','Always distinguish Saved on device, Waiting to sync, Uploading, Confirmed by server, Conflict and Failed. Display freshness timestamps.'),
('Taps and confirmations','Prevent duplicate submissions. Confirm money, quote acceptance, dispatch changes and completed pickup/delivery where needed; avoid repeated low-value dialogs.'),
('Permissions','Request camera/photos/location only when the related task starts. Handle denial and limited photo access. Never ask for every permission during login.')
],[1.35,5.3])
h('4.1 Role-based navigation',2)
bullets([
'Carrier: Today / Loads / Requests / Documents / More. Pickup and delivery are task flows from a load, not extra competing top-level menus.',
'Customer: Home / Orders / Quotes / Billing / More. Keep booking and estimate entry prominent without loading every invoice/order on startup.',
'Staff: Home / Work queue / Search / Notifications / More. Visible modules depend on server permissions; sales, dispatch and accounting do not receive identical screens.',
'Start with phone layouts; test both iOS and Android, smaller screens, larger text, keyboard overlap, camera return, low-battery state and poor connectivity. Tablet optimizations can follow evidence of demand.'
])
h('4.2 Tracking is not the same as phone GPS',2)
block('''Existing live tracking uses YG tracking tags, not continuous phone location. Reuse tag association, readiness checks, inventory and the authorized live-tracking endpoints. Display location age and gaps; never label an old coordinate as live. If phone GPS is requested later, treat it as a separate scoped feature with consent, start/stop controls, battery tests, native permissions and platform review. Background updates are OS-controlled and cannot be promised continuously. [S9]''')
source('src/lib/order-live-tracking.ts; ygtag-api.ts; tracking-tag-standards.ts; src/app/api/carriers/loads/[id]/live-tracking/route.ts.')

page();h('5. Offline behavior, synchronization and uploads')
table(['Operation','Offline policy','Server reconciliation'],[
('Read assigned loads / stop details','Cache a bounded, account-scoped subset; show last refreshed time.','Revalidate on focus/reconnect; evict inaccessible or reassigned loads.'),
('Notes and pickup/delivery drafts','Persist local drafts and evidence references; show pending state.','Replay only approved operations with idempotency and current permissions.'),
('Photos and signatures','Save protected local files, checksum and progress; survive process death.','Upload evidence first, link it to the correct load, then perform the final state change.'),
('Pickup / delivered transition','Allow a pending request only if the agreed workflow supports it; do not show delivered as server-confirmed before acknowledgment.','Enforce transition, ownership, tag checks and evidence requirements transactionally; return conflict details.'),
('Rate / quote acceptance and dispatch assignment','Online confirmation by default; stale offers/assignments are not silently accepted offline.','Validate expiry, price/version and current availability.'),
('Payments, refunds, permissions and financial approvals','Online-only mutations. Cache minimal read-only summaries where allowed.','Reconcile using authoritative backend/provider events; never trust a local success flag.')
],[1.35,2.35,2.95],True)
block('''Use a durable per-account outbox with operation ID, idempotency key, payload version, aggregate/load ID, local creation time, dependency IDs, attempt count and state. Preserve ordering for the same load. Back off with jitter; retry transient network/5xx failures within a policy, pause on expired auth or 429, and surface validation/permission/conflict errors instead of endlessly retrying. A timeout after submission may mean the server committed; query/replay using the same operation ID.

Do not replay one account’s drafts after switching to another account. Decide whether unsynced drafts are retained securely or removed at logout and explain the choice before losing user work. Minimize cached PII and retention, encrypt sensitive offline storage/files, exclude appropriate content from backups, and keep encryption keys in secure storage. Offline access after server revocation is inherently stale until reconnection; define a bounded offline session policy.

Uploads must validate MIME, size, ownership and load association on the server; sanitize filenames and use private storage. Compress/downsize images with a tested quality threshold, preserve evidentiary originals when required, generate thumbnails, and avoid base64 payloads for large files. Add resumable/chunked or signed-object upload only when backed by a concrete contract. Tune foreground upload concurrency (initially 2–3) and test OS suspension. Never promise a JavaScript upload continues after the OS kills the app.

Sync checks must cover airplane mode, a tunnel, network switching, duplicate taps, partial upload, reassigned loads, revoked users, out-of-order replies, clock skew, restart during upload and server response loss. Capture local event time separately from authoritative server time. Retain server rules for signatures, tag attachment/detachment and Toronto business dates.''')
source('src/lib/order-status-transitions.ts; src/app/api/carriers/loads/[id]/status/route.ts; delivery-report.ts; upload-access.ts; upload-storage.ts; finance-sync.ts.')

page();h('6. Performance and scaling plan')
p('These are proposed acceptance budgets, not measured results or guarantees. Establish a baseline in Phase 0 and adjust only with recorded device/network evidence.')
table(['Metric','Initial target','How to verify'],[
('Cold start to usable cached home','p95 ≤ 3 seconds','Release build on named midrange Android and supported iPhone; authenticated startup; at least 30 repetitions per baseline.'),
('Warm navigation to cached detail','p95 ≤ 500 ms','Same test devices with a populated bounded cache; measure tap to usable content.'),
('Online primary content','p95 ≤ 2 seconds on the agreed reference network','Reference example: 5 Mbps down, 1 Mbps up, 150 ms RTT. Report network and server portions separately.'),
('Read API latency','p95 ≤ 500 ms for primary bounded reads','Measure at staged concurrency; exclude large exports and provider jobs, which get separate SLAs.'),
('List payload / startup requests','About ≤ 100 KB compressed per summary page; ≤ 3 critical startup calls','Track real transferred bytes; thumbnails/map/trails load separately. Validate the budget against actual fields.'),
('Interaction smoothness','Target 60 fps on primary lists; no repeated visible stalls','Profile release UI/JS frames, memory and image decoding. Styling choice alone does not meet this target. [S4]'),
('Reliability','Zero duplicate business effects in replay tests; crash-free sessions target ≥ 99.8% in pilot','Use deterministic retry tests and a disclosed sample window; this is a release target, not a current statistic.'),
('Capacity','Staged tests at 50, 200 and 500 concurrent active users, then expected peak × 2','Use a realistic mix of reads, writes, uploads and reconnect bursts on staging; report achieved throughput/error/latency.')
],[1.4,2.1,3.15],True)
bullets([
'Render cached essentials first. Do not block home on full-history hydration, invoices, documents, geocoding, tracking trails, fonts from remote URLs or analytics initialization.',
'Paginate and virtualize lists; fetch detail on demand; cancel abandoned requests; deduplicate queries; prefetch only likely next screens. Keep images appropriately sized.',
'Use account-safe caches with explicit invalidation and freshness. Push is a hint to refresh, not guaranteed delivery or a source of truth. Provide focus/reconnect refresh and a conservative fallback interval.',
'Avoid a separate 30-second full refresh per visible widget. Model request volume: 500 users × 6 calls every 30 seconds is 100 requests/second before manual activity; this is an illustrative calculation, not measured traffic.',
'Profile database query plans and slow queries before adding indexes. Test indexes supporting common ownership/status/date filters; avoid N+1 lookups, oversized includes and per-row geocoding.',
'Keep server and Azure database geographically close where appropriate. Budget database connections across instance count × per-instance pool; configure limits from measurements and Azure capacity, not arbitrary large defaults.',
'Move PDF generation, AI extraction, bulk email/SMS and finance synchronization off interactive request paths where compatible. Use durable jobs, retries and idempotent external effects.',
'Current Prisma client reuse is already implemented. Do not claim there is no pooling merely because the code lacks a connection_limit string. Inspect the runtime pool and deployment before tuning.',
'Report/analytics readers load broad datasets and cache facts for 60 seconds in one process. Measure memory, cache misses and multi-instance duplication; use server aggregation or shared cache/jobs where justified.',
'Scale web/API instances only after checking process-local schedules, filesystem storage, rate limits and cache correctness. Add metrics first; a faster native UI does not repair a saturated backend.'
])
source('src/lib/prisma.ts; src/lib/reports/load-facts.ts; src/app/api/admin/dashboard/overview/route.ts; src/lib/map-coords.ts; src/instrumentation.ts; src/lib/rate-limit.ts.')

page();h('7. Whole-project feature map and release scope')
p('P0–P7 refer to the phase prompts below. A web-first decision is explicit deferral, not an omitted feature. Native work must preserve the permission and business-rule behavior of the corresponding domain.')
modules=[
('Identity / account context','Login, register/invite, reset password, access/refresh/logout, memberships, roles, scoped files','P0–P1; account administration P5','mobile auth routes; account-auth.ts; auth.ts; permissions.ts; staff-access.ts'),
('Carrier assigned loads','Today/loads, pickup/transit/delivery queues, acceptance/decline, VIN search, ETA, order detail','P2','/api/carriers/loads/**; carrier-mappers.ts; order-status-transitions.ts'),
('Pickup / delivery proof','Odometer/unit, no-damage/damage photos, signatures, receiver name, reports and BOL links','P2; advanced import P6','/api/carriers/loads/[id]/{photos,status,documents,invoice,issues}; delivery-report.ts'),
('Carrier rates / sourcing','Lane catalog, rate submission/unavailable, quote request accept/decline and pricing','P3','/api/carriers/rates/**; /rate-requests/**; rate-request-send.ts'),
('Tracking tags / live maps','Readiness/standards, attach/pause/detach, inventory, battery alerts, authorized trails','P2 basic; P3 full','/api/carriers/tracking-*; order-live-tracking.ts; ygtag-api.ts'),
('Carrier documents / payments','Onboarding identity/insurance/agreements, private documents, statements, invoice upload and payment PDFs','P3; onboarding deep links P1','/api/carrier/**; /api/carriers/{onboarding,documents,payments,profile,coverage,preferences}'),
('Customer dashboard / orders','Scoped KPIs, orders/history, detail, activity, messages, issues, documents and live tracking','P4','/api/portal/{dashboard,orders,me,organizations}; portal dashboard/mappers'),
('Customer quote / booking','VIN, estimator, quote preview, inquiries called Quotes in UI, approvals, vehicle detail, quote attachments','P4','/api/portal/{quotes,inquiries,quote-preview,estimator,vin,quote-approval}; inquiries-api.ts'),
('Customer billing / profile','Invoices/PDFs, statement, card payments, locations, multi-org profile/preferences','P4; complex finance P6','/api/portal/{invoices,statement,card-payments,locations,preferences,switch-organization}'),
('Staff dashboard / queues','Operational KPIs, exceptions, notifications, search, assigned work','P5','/api/admin/{dashboard,counts,exceptions,notifications,search}; AdminSidebar.tsx'),
('Staff quotes / dispatch','Quote pricing/manual rates, carrier requests, route carrier options, conversion to orders, booking and status transitions','P5','/api/admin/{inquiries,orders,routes,price-finder}; RouteRateSourcingRequestModal.tsx'),
('Customers / carriers / territory','Contacts, locations, membership, onboard, assignments, carrier grades, zones and lane pricing','P5 core; advanced setup P6/web','/api/admin/{customers,carriers,carrier-grades,zones,zone-lanes}; assignment helpers'),
('Finance / accounting','Invoices, payables, POs, receipts, credits, taxes, ledger, Zoho reconciliation and card requests','P6; summaries P3/P4','/api/admin/{finance,invoices,carrier-payments,card-payments}; finance-sync.ts; services/zoho-*'),
('Staff expenses / commissions','Monthly own report, receipts, signature, submit, approve/return; own/all commissions and owner-only payouts','P5 own expenses; P6 reviews/commissions','/api/admin/expenses/**; docs/expenses.md; permissions.ts; finance routes'),
('Sales / call desk / CRM','Prospects, task queues, call attempts/events, territories, scripts, discovery, prices, history, leaderboard and my numbers','P6 scoped native workflow; bulk tools web-first','/api/admin/{call-desk,tasks,my-numbers,rep-form,sales-rep}; docs/call-desk-handoff.md'),
('SMS / telephony','Conversations/contacts, campaigns, RingCentral sync/webhooks, line activity and call recording references','P6 feasibility gate; campaign builder web-first','/api/admin/sms/**; /api/ringcentral/**; sms-*.ts; ringcentral-*.ts'),
('Reports / analytics','Saved/custom reports, documents, filters, exports, settings and broad report source facts','P6 summary/read-only; heavy builders web-first','/api/admin/{reports,analytics}; src/lib/reports; ReportView.tsx'),
('BOL / PDF / AI processing','Carrier import/review, signature crops, generated BOL/release/invoices, file downloads','P2/P3 view/capture; P6 review','carrier-bol-*.ts; docs/carrier-bol-import.md; document/PDF handlers'),
('Integrations / webhooks','Zoho finance, Stripe payment state, YG tags, maps, email, RingCentral, AI reader, old-app bridges','Server-only across phases; integration work P0/P6','/api/webhook/**; services; src/lib/*-webhook; lifecycle-emails.ts'),
('System / people / content','Users/access, audit log, templates, email logs, business settings, data cleanup and blog management','P6 limited views; sensitive setup/cleanup web-first','/api/admin/{users,audit-logs,email-logs,email-templates,settings,cleanup,blog}'),
('Public / legal / deep links','Marketing, blog, FAQ, privacy/terms; invite, quote approval, load acceptance/update, pay and share links','P1 link handling; web public content retained','src/app/{register,carrier,pay,share,blog,privacy,terms,faq}; /api/share; /api/pay'),
('Partner API / developer hub','Customer client credentials, partner tokens, releases; developer enter/exit/impersonation','Server/web-only; integration contract tests P0','/api/v1/**; partner-route.ts; src/app/dev; /api/dev/**'),
('Data / local tooling / tests','Prisma models/migrations/seeds, mocks, maintenance scripts and existing regression tests','P0 inventory; staging fixtures and CI all phases','prisma/**; mock-data/**; tests/**; scripts/**; compose.local.yaml')
]
table(['Area','Existing scope','Native phase / disposition','Evidence'],modules,[1.05,2.15,1.3,2.15],True)
h('7.1 Preserve these business details',2)
bullets([
'The UI calls inquiries “Quotes”; /api/admin/inquiries and Inquiry models still exist. Preserve identifiers and routing compatibility rather than renaming database entities for mobile.',
'Request rates must open with recommended carriers unselected in the normal quote flow; require deliberate selection. Verify this preference in the current branch because earlier edits may not be present in a later checkout.',
'Carrier acceptance, pickup and delivery must follow the server’s current transition map. The source supports carrier_pending_acceptance → dispatched or needs_carrier, dispatched → in_transit, and in_transit → delivered; do not rely on the older contract’s narrower wording.',
'Never expose internal carrier cost/margin to customers through a shared DTO. Preserve soft-deletion, contact/organization membership, document ownership and staff owner-only controls.',
'PDF import/AI extraction suggests values for review; it must not invent odometers/signatures or silently alter recorded delivery state. Keep sensitive documents and all AI provider keys on the server.',
'Staff task/call/commission details vary by permission. Mobile token role admin is an account category; retrieve the staff user’s real permissions rather than treating every staff token as an unrestricted administrator.'
])

page();h('8. Delivery phases and acceptance gates')
p('Order is based on field value and dependencies. Backend security, accessibility, telemetry and performance checks begin in P0/P1 and continue through every phase. P7 is final verification, not the first time these concerns are addressed. Durations are intentionally not invented; estimate after the API audit, prototype and team capacity are known.')
phases=[
dict(n=0,title='Validate the baseline and freeze contracts',goal='Turn the existing code into a verified mobile API and scope baseline before building screens.',scope=[
'Reconcile local checkout with deployed backend/schema in a controlled staging environment. Map all appendix pages/routes to permissions, business rules and native/web-first disposition.',
'Exercise login/refresh/logout and representative carrier/customer APIs without browser cookies. Confirm staff API and organization-switching gaps; inspect file authorization and third-party side effects.',
'Choose stable compatible Expo/React Native versions and target devices/OS versions. Agree active-user/load/upload assumptions and record existing API latency/payload/query baselines.',
'Draft OpenAPI contracts and architecture decisions for auth, staff bearer, pagination, offline/idempotency, upload storage, notifications, account switching and backward compatibility. Reconcile old Flutter references and outdated status docs.'
],gate='A reproducible staging contract suite covers positive and negative roles; all 120 pages and 387 route files have a disposition; measured baseline and migration/API backlog are recorded; no production data mutation or secret copying is needed.',prompt='Review the existing Central Fleet checkout and deployed-contract evidence in staging. Produce the role/permission matrix, route-to-feature map, OpenAPI baseline, risk register and prioritized backend gap list. Verify mobile token behavior, cookie-only admin access, token-aware organization switching, unbounded carrier loads and portal pagination defaults. Treat source inventory as a starting point, not proof of deployed behavior. Do not scaffold screens until the contracts and environment are reproducible.'),
dict(n=1,title='Native foundation, design system and authentication',goal='Produce installable iOS/Android development builds with a real, secure role-aware shell.',scope=[
'Create the separate Expo/TypeScript repository. Add typed API client, routing, shared design tokens, accessible native components, loading/empty/error states and environment selection.',
'Implement login, secure refresh storage, single-flight refresh, expiry/logout, limited biometric unlock if desired, account context and approved deep links. Developer accounts stay web-only.',
'Build carrier/customer navigation shells and permission-aware staff shell only after backend authorization is ready. Add account-keyed Query cache, SQLite draft/outbox schema and safe logout cleanup.',
'Instrument startup, request IDs, errors and crashes without PII/token capture. CI runs lint/types/component/auth tests and builds both platforms. Use representative staged accounts, not permanent production fixtures.'
],gate='Both platform builds install on physical devices. Login/refresh/logout, role isolation, denied permissions, secure-storage errors, app restart and malicious deep links are tested. Empty shell meets baseline startup targets; no database or integration secret is in the bundle.',prompt='Implement only the mobile foundation in the separate repository using the approved contracts. Build native components and role-aware navigation, typed networking, SecureStore refresh credentials, single-flight refresh, account-scoped caching and draft persistence. Support approved HTTPS deep links with authorization before showing data. Produce physical-device iOS and Android development builds and report startup/auth tests, changed files and any backend gaps.'),
dict(n=2,title='Carrier field MVP: loads, pickup and delivery',goal='Let a carrier operator complete the most important load workflow reliably.',scope=[
'Implement Today/assigned loads with bounded pagination, search/VIN fallback, detail, stops, acceptance/decline, ETA, contact/navigation intents and current status.',
'Implement parked pickup/delivery steps: odometer/unit, condition/damage evidence, photos, receiver name/signature and authorized reports/documents. Reuse server transition/tag readiness rules.',
'Implement durable offline read/drafts, evidence upload, dependencies, idempotent final transitions, duplicate-tap prevention and conflict recovery. Never show a queued delivery as confirmed.',
'Add basic tracking/tag attachment where required by pickup; expose source age and clear unavailable tracking states. Avoid background phone GPS and heavy reports.'
],gate='Pilot users complete dispatched → pickup/in_transit → delivery with realistic evidence on both platforms. Airplane mode, response loss, restart mid-upload, two devices, reassignment, declined permissions and duplicate retries preserve exactly one intended state change and correct files.',prompt='Implement the carrier field MVP against the approved mobile/carrier contracts. Keep screen components thin and lifecycle rules on the server. Implement paginated assigned loads, detail, acceptance, parked pickup/delivery evidence and a durable per-load upload/outbox dependency chain. Validate current permissions on replay. Show pending versus server-confirmed state explicitly. Add end-to-end tests for weak networks, retries, conflicts and cross-carrier access, and record release-build performance.'),
dict(n=3,title='Complete the carrier experience and notifications',goal='Cover the carrier portal’s remaining practical work without slowing the field home screen.',scope=[
'Add rate requests, route quotes, rates/catalog/unavailable actions, coverage/profile/preferences, document management and payment/PDF views.',
'Add onboarding/invitation continuation through approved links and native forms where useful. Preserve private identity/insurance/agreement handling.',
'Complete tracking inventory/readiness/alerts/live-tracking views and map-on-demand behavior. Keep YG calls behind backend authorization.',
'Implement device token registration, notification preferences, delivery handling and deep-link navigation. Add server notification jobs and invalid-token cleanup; retain refresh-on-focus when push is delayed or absent.'
],gate='Carrier scope in the coverage map is implemented or explicitly retained as web-first. Rate submissions, documents, payments, tag flows and notification authorization are tested. Main home startup still avoids loading these histories.',prompt='Extend the approved carrier MVP with rate requests, lane pricing, document/payment views, profile/coverage and tracking workflows. Add a server-backed push registration and delivery flow with scoped deep links; push only invalidates/refetches authoritative data. Keep provider secrets and external calls server-side. Test missing notifications, expired offers, token removal at logout, private-file access and map performance.'),
dict(n=4,title='Customer portal on mobile',goal='Give customer organizations native booking, quote, order and billing access.',scope=[
'Implement dashboard summaries, scoped orders/history/detail, tracking, activity/messages/issues and authorized document sharing.',
'Implement estimate/VIN lookup, booking/inquiry creation, quote preview/decision and attachments; follow existing quote/order conversion logic.',
'Add invoices/statements/PDFs, locations, profile/preferences and server-supported organization switching with renewed claims and isolated caches.',
'Use existing server-mediated Stripe payment flows only after confirming native/web return handling. Financial mutations require online confirmation; do not process card numbers through custom app/server forms.'
],gate='Two different organizations cannot access each other’s records or cached files. Quote/booking/billing flows work on both platforms; account switching, stale quotes, partial submissions and payment webhooks/returns are reconciled without duplicate orders or payments.',prompt='Implement the customer experience using portal APIs and the approved mobile scope-switch contract. Build bounded home/orders/quotes/billing screens and task-oriented booking and quote decisions. Preserve membership/location restrictions and server pricing. Switch account context atomically, cancel prior queries and isolate caches. Test cross-organization access, repeated decisions, payment return versus webhook timing, offline reads and large customer histories.'),
dict(n=5,title='Staff operations, sales and own expenses',goal='Bring frequent staff tasks to mobile with the existing permission model.',scope=[
'Finish bearer-aware staff authorization, shared permissions, audit behavior and device session controls before enabling protected staff screens.',
'Build operational dashboard/work queue, search, quote detail/pricing, deliberate carrier selection for rate requests, order booking/dispatch/status changes, exceptions and notifications.',
'Add core customer/carrier/contact/location lookup and permitted edits; sales assigned work and own-number summaries; staff own expenses with receipt capture, drafts/signature and submission.',
'Keep desktop-density operations as task flows and progressive detail. Preserve owner-only access and ensure fine-grained permissions are enforced in every endpoint, not only navigation.'
],gate='Sales, dispatch, accounting and management accounts see only permitted actions/data. Staff API requests work with validated mobile bearer tokens and create correct audit records. Quote/rate/order actions and expense submission are idempotent and business-rule compatible with the web app.',prompt='Implement permission-scoped staff operations only after the shared staff bearer gate and audit checks pass. Build dashboard/queue/search, quote/rate/order tasks, customer/carrier lookup and own expense capture. Request rates opens with zero recommended carriers selected in the normal quote flow. Do not infer administrator privilege from the generic mobile account type. Exercise restricted users, owner-only controls, concurrency and duplicated operations.'),
dict(n=6,title='Advanced business modules and explicit web-first coverage',goal='Complete justified mobile work across accounting, CRM and administration while documenting retained web tools.',scope=[
'Add role-appropriate finance/payable/invoice/credit/commission views and approval tasks; expenses review/return/approve; advanced customer/carrier/zone workflows if field demand justifies them.',
'Add focused reports/analytics summaries and downloads. Keep large exports, report builders, bulk cleanup, global settings, campaign builders and blog authoring web-first unless approved product value supports native scope.',
'Assess RingCentral mobile calling/messaging against supported SDK/native behavior and accounts. Start with dialer/deep-link handoff; do not assume browser WebRTC code or desktop call recording ports directly.',
'Cover CRM/call desk tasks/history/territories/prices, SMS conversations where justified, document/BOL import review, audit/read-only system views and ongoing Zoho/Stripe/YG/email/AI integration jobs. Keep developer hub and partner credential management web-first.'
],gate='Every inventory module has implemented coverage or an explicit web-first decision. Financial approvals have permission/audit/concurrency tests. Integration latency does not block basic loads. Native telephony feasibility and retained web workflows are recorded without unsupported promises.',prompt='Implement only the agreed advanced mobile tasks from the full-project map. Reuse server finance/reporting/CRM services and preserve owner-only commission controls. Provide mobile summaries and asynchronous document/export status. Validate native RingCentral feasibility before adding calling; retain unsupported desktop workflows on the web. Update the page/API disposition matrix so nothing is silently omitted.'),
dict(n=7,title='Production hardening, stores and staged rollout',goal='Release a measured and recoverable iPhone/Android product.',scope=[
'Run the complete role/tenant/file/security suite, offline torture tests, upgrade/migration tests, device accessibility checks and release-build profiling against the agreed budgets.',
'Load-test realistic staged concurrency and uploads; tune API/database/pools/jobs/storage based on evidence. Verify that multiple backend instances do not duplicate schedules or expose files.',
'Prepare signed build channels, APNs/FCM credentials, app identifiers, privacy disclosures, permission explanations, deep links and store review materials using current platform requirements.',
'Pilot with a small carrier group, then customer/staff cohorts. Use feature flags, compatible API versions, safe local-database migrations, telemetry thresholds, rollback procedures and an incident runbook.'
],gate='Both production builds pass the agreed physical-device, contract, reliability and performance gates; store submissions are ready; pilot monitoring and rollback are rehearsed. Deployment or store publication occurs only within the owner’s release authorization.',prompt='Prepare a release candidate and evidence pack for both platforms. Run measured performance/capacity, offline reliability, tenant authorization, accessibility, token/session, file security and upgrade tests. Produce signed artifacts, store-readiness materials, monitoring dashboards and rollout/rollback instructions. Fix material failures before declaring the release ready, and report actual measurements and remaining limits.')
]
for ph in phases:
    h(f"Phase {ph['n']} — {ph['title']}",2)
    p('Outcome: '+ph['goal'])
    bullets(ph['scope'])
    p('Completion gate: '+ph['gate'])
    p('Copy-ready phase prompt','Heading 3')
    p(ph['prompt'])

page();h('9. Copy-ready master implementation prompt')
p('Use the entire master prompt below with the chosen phase prompt. It is a project-specific brief; the implementation agent must inspect the current checkout again because this inventory is a snapshot.')
master='''You are the senior React Native engineer and backend collaborator for Central Fleet. Build an iPhone and Android mobile application in phases, using the existing Central Fleet web backend and Azure PostgreSQL data. Read the supplied project review, feature coverage and API inventory before implementation. The existing web project is D:\\xamp\\htdocs\\Central-fleet-final. The proposed mobile repository is D:\\Projects\\CentralFleetMobile; do not place mobile scaffolding inside the web application or modify its package files just to bootstrap mobile.

For this run, implement only the explicitly requested phase and its necessary prerequisites. If no phase was specified, begin with Phase 0 planning/contract validation. Do not jump to full implementation, deploy production changes, apply production migrations or publish to stores merely because the overall roadmap includes them. Continue through authorized reversible implementation and validation work without asking about routine choices.

First inspect AGENTS.md and relevant project instructions, current package versions, actual source paths and deployed-contract evidence. This Next.js project instructs you to use node_modules/next/dist/docs before changing Next.js code; if unavailable, report that and use the official documentation matching the installed version. Do not guess APIs from another version. Treat repository docs as helpful but verify them against code: an older carrier contract mentions Flutter and omits newer carrier acceptance transitions; the product choice is React Native.

Use one React Native + Expo + TypeScript app with role-specific navigation for carrier, customer and authorized staff. Use the stable Expo SDK and compatible native dependencies available when you start, pin versions and test real iOS/Android development builds. Expo Go is not production-feature validation. Windows supports shared/Android work; use a physical iPhone/cloud build or macOS runner for iOS, and macOS/Xcode for the local iOS Simulator.

All business data flows through authenticated HTTPS APIs. Never connect the app to PostgreSQL, embed DATABASE_URL, JWT signing keys, server API credentials or privileged database clients, or ship provider secrets. The database and integrations stay on the server. The laptop local database is not synchronized Azure production; validate through a staging backend with a staging database. Do not restore production data onto a developer device without the required handling plan.

Use REST first and reuse server domain services. Existing /api/mobile/auth login/refresh/logout are the authentication foundation; carrier and customer APIs already support bearer tokens. Staff /api/admin routes are currently cookie-gated and need secure bearer-aware authorization preserving fine-grained permissions and audit behavior. The existing /api/v1 API is for partner customers, not a generic mobile API. New /api/mobile/v1 facade endpoints are a proposal and must be designed and implemented before using them. Add GraphQL only after a measured need and recorded architecture decision.

Organize the app by feature. Screens compose reusable native components and feature hooks; services/repositories own typed networking and storage; the server owns business rules. Share pure contracts/validation/constants only after checking dependencies. Never import Prisma, Next.js server APIs, DOM UI, desktop CSS, Node filesystem modules, Puppeteer or browser live stores into the app. Keep mock-data and test fixtures out of production mobile flows; verify real staged API responses. Avoid microservices until team/operational requirements justify them.

Use StyleSheet with typed brand tokens and a compact accessible native component library by default. A utility styling solution is optional after a release-build prototype; do not mix multiple styling systems or claim CSS improves database speed. Use TanStack Query for server state, secure refresh-token storage, in-memory access credentials and SQLite for bounded offline cache/drafts/outbox. Keep cache keys scoped to role, subject and active carrier/organization. Encrypt sensitive offline files/cache, minimize retained PII and keep keys separate.

Build for a passenger/co-driver in a moving vehicle and a parked operator at stops. Provide large spaced controls, readable scalable text, high contrast, stable layouts and one clear primary action. Use approximately 56–64 dp primary actions and at least 48 dp touch targets as the product baseline. Put camera, signatures, odometer input and complex forms into parked workflows. Do not rely on GPS speed to determine who is driving. Navigation/calling should hand off to appropriate native apps initially; do not add auto-dial or in-motion interaction prompts.

Make load/home screens fast: bounded summary lists, on-demand detail, virtualized rows, cached essential content, appropriately sized images, deferred maps/trails/PDFs and limited startup requests. Do not copy 30-second whole-portal hydration. Revalidate on focus/reconnect and targeted events; treat push as a best-effort hint. Define a fallback refresh policy without per-widget polling storms. Record performance on release builds, named devices and explicit network conditions; budgets in the plan are targets, not existing measurements.

For offline support, implement a durable account-scoped outbox with operation IDs, idempotency keys, dependency ordering, retry/backoff, upload checksums and visible states. Upload evidence before final pickup/delivery confirmation. Distinguish local draft, queued, uploading, server-confirmed, conflict and failed. Retain work through app restart and network loss. Do not replay across account scopes. A timeout may follow a committed server mutation, so replay or look up the same operation rather than submit a new business action.

Enforce ownership, membership and permissions on every server request and sync replay. Add server idempotency records and conditional concurrency checks where needed; same-status no-op behavior does not cover every operation. Make refresh rotation single-use under concurrency, validate account status and test lost refresh responses. Use one client refresh request at a time. Switching organizations must update server-authorized context/claims and clear or isolate prior data. The existing switch-organization endpoint is cookie-dependent after authentication; do not assume it works with bearer alone.

Preserve business semantics. Inquiries are labeled Quotes in the UI; retain existing identifiers and API compatibility. Carrier acceptance/pickup/delivery use the current transition map and required tag/evidence rules. Request rates in a normal quote flow must start with all recommended carriers unselected. Keep internal margins/carrier cost hidden from customer DTOs; retain Toronto calendar-day logic, agreed money units, soft deletion, contact memberships, expense ownership and owner-only commission controls. Do not invent a separate driver identity or unrestricted driver access where no driver-assignment model exists.

Keep Zoho, Stripe, RingCentral, email, YG tracking, maps/geocoding and optional AI processing server-side. Use existing YG tag tracking as the initial location source; phone background GPS is a separate scoped feature. No continuous-background guarantee is allowed. Keep financial mutations online-confirmed, provider events authoritative and external effects idempotent. Public token links, partner credentials and mobile login tokens are different security contexts. Validate deep links and authorization before opening private data.

Use permission-aware native workflows, not a pixel copy of every desktop page. Cover carrier loads/rates/documents/payments/tracking first, then customer orders/quotes/booking/billing, then staff operations/expenses, then justified finance/CRM/reports. Track all other modules explicitly as web-first where appropriate: large builders, bulk cleanup, global administration, blog authoring, campaign composition, partner credential management and the developer hub. Never silently omit an inventoried area or expose developer impersonation in mobile.

Preserve the working web application. Add backward-compatible routes or adapters where mobile semantics differ. Before scaling backend instances, address process-local scheduled jobs, rate limiting, filesystem durability and per-instance caches. Do not claim pooling is missing; inspect actual Prisma pools and Azure limits. Move heavy PDFs/AI/export/sync tasks to durable jobs when necessary, with permission-controlled progress/results.

For every phase deliver: implemented behavior; changed mobile and backend files; contract/migration changes with compatibility notes; meaningful automated tests; real-device verification; measured performance; privacy/security handling; and updated feature disposition. Run explicit type/lint/contract checks because the existing Next.js build can ignore errors. Use synthetic/staged data and mocked third parties in tests. Cover cross-account denial, stale permissions, duplicate requests, offline replay, interrupted uploads, two-device conflicts, app upgrades and provider failures. Do not say complete until the phase acceptance gate is satisfied, or clearly identify the unresolved dependency.

Start by stating the chosen phase, verified existing capabilities, essential backend gaps and a short implementation sequence. Then execute the authorized phase work and report concise evidence. Keep all credentials and real customer data out of code, documentation, screenshots, logs and prompts.'''
block(master)

page();h('10. Test matrix and implementation deliverables')
table(['Area','Required scenarios'],[
('Authentication','Valid/invalid login, expired token, single-flight refresh, concurrent refresh replay, lost refresh response, revoked device, suspension, logout, secure-store failure and deep-link auth.'),
('Authorization','Cross-carrier/organization object IDs, private-file reads, switched scopes, stale permissions, staff role boundaries, owner-only commissions and developer exclusion.'),
('Carrier business flows','Acceptance/decline, pickup/delivery transition rules, tag readiness, odometer units, damage photos, receiver signature, duplicate taps and conflicting staff edits.'),
('Offline / upload','Airplane mode, tunnel, network change, process death, interrupted file, out-of-order replay, response loss after commit, cleared local storage, expired auth and account switching.'),
('Customer / finance','Repeated quote decisions and booking, stale prices, multi-org location constraints, payment redirect before/after webhook, duplicate webhook and online-only approval actions.'),
('Integrations / jobs','Zoho/RingCentral/YG/maps/AI timeouts, provider throttling, scheduled jobs on multiple instances, idempotent retry and absent integration configuration.'),
('UX / accessibility','Large fonts, VoiceOver/TalkBack, contrast, touch targets, small screens, keyboards, camera return, orientation, low memory and low battery.'),
('Performance / release','Cold/warm launch, long paginated lists, maps deferred, API/request counts, upload concurrency, staged user load, database saturation and cache isolation.'),
('Upgrade / operations','SQLite migrations without draft loss, minimum supported API/app version, notification registration cleanup, safe rollout/rollback and privacy disclosures.')
],[1.3,5.35])
h('10.1 Decisions to settle during Phase 0',2)
bullets([
'Confirm launch audience and pilot order. This document assumes carrier-first, then customer, then staff, with one role-aware app.',
'Decide whether a carrier operator is a company dispatcher, an individual driver or both. Individual driver-only assignments need an explicit authorization/data model.',
'Confirm staging hosting/database, expected peak active users, load counts per account, photo volume/quality, retained offline data and supported devices/OS versions.',
'Choose whether customer card payment uses an authorized hosted web flow or an approved native provider integration. Agree callback/webhook reconciliation before native payment UI.',
'Agree language needs (English first; French/localization where required), brand assets, app ownership/accounts and support procedures.',
'Confirm which advanced staff/CRM/report modules deserve native screens. Keep the complete disposition map even when features remain on the web.'
])
p('These decisions refine scope; they do not require delaying the repository/API audit. No mobile repository, dependency upgrade, backend change, production migration or store publication has been performed by this document task.')

page();h('11. Official references')
p('Reviewed for platform facts on 1 December 2026. Library recommendations, phased scope and budgets are project-specific engineering judgments. Verify compatible versions and store requirements again when implementation starts.')
refs=[
('S1 — Expo project creation and supported development hosts','https://docs.expo.dev/get-started/create-a-project/'),
('S2 — Expo development builds','https://docs.expo.dev/develop/development-builds/introduction/'),
('S3 — React Native StyleSheet','https://reactnative.dev/docs/stylesheet'),
('S4 — React Native performance overview','https://reactnative.dev/docs/performance'),
('S5 — TanStack Query on React Native','https://tanstack.com/query/latest/docs/framework/react/react-native'),
('S6 — Expo SecureStore','https://docs.expo.dev/versions/latest/sdk/securestore/'),
('S7 — Expo SQLite','https://docs.expo.dev/versions/latest/sdk/sqlite/'),
('S8 — Expo push notifications','https://docs.expo.dev/push-notifications/overview/'),
('S9 — Expo location','https://docs.expo.dev/versions/latest/sdk/location/'),
('S10 — FlashList documentation','https://shopify.github.io/flash-list/docs/'),
('S11 — Android accessible text and touch controls','https://developer.android.com/guide/topics/ui/accessibility/apps')]
for title,url in refs:link(title,url)

page();h('Appendix A. Complete detected page inventory')
p('Each entry is a source page in this checkout, not proof that the corresponding screen is production-ready. Public redirects and token pages may be retained on the web. Use this list as the screen disposition checklist.')
def page_phase(s):
    if s.startswith('/carriers'):return 'P2–P3; public invite/link P1'
    if s.startswith('/carrier/'):return 'P1/P3 onboarding'
    if s.startswith('/portal'):return 'P4; auth shell P1'
    if s.startswith('/dev'):return 'Web-only developer tools'
    if s.startswith('/admin'):
        if any(k in s for k in ['/blog','/settings','/templates','/email-logs']):return 'P6 limited / web-first'
        if any(k in s for k in ['/call','/messages','/finance','/reports','/analytics','/audit-log','/users']):return 'P6; summaries as permitted'
        return 'P5; advanced P6'
    if s.startswith(('/share','/pay')):return 'P1 deep links; task in P2–P6'
    return 'P1 auth/link or retained public web'
page_rows=[]
for s in pages:
    if s=='/page.tsx':s='/'
    page_rows.append((s,page_phase(s)))
table(['Web page path','Mobile phase / disposition'],page_rows,[4.2,2.45],True)

page();h('Appendix B. Complete detected API route inventory')
p('All 387 route files are listed below. HTTP methods were detected from exported function declarations. “Shared auth” is a static hint from source imports/calls, not a certification that a route is correctly protected. Middleware and downstream helpers may add checks. Verify every endpoint used by mobile with contract/authorization tests. Paths with [id] or [token] are parameterized.')
def route_disposition(r):
    s=r['path']
    if s.startswith('/api/mobile/'):return 'P0/P1 auth'
    if s.startswith('/api/carriers/'):return 'P2/P3'
    if s.startswith('/api/carrier/'):return 'P1/P3'
    if s.startswith('/api/portal/'):return 'P4'
    if s.startswith('/api/admin/'):
        return 'P5/P6; staff bearer gap'
    if s.startswith('/api/dev/'):return 'Web-only'
    if s.startswith('/api/v1/'):return 'Partner API; server integration'
    if s.startswith(('/api/webhook/','/api/ringcentral/')):return 'Server integration only'
    if s.startswith('/api/uploads'):return 'Authorized file reuse'
    return 'P0 contract / scoped reuse'
for group in sorted(set(r['path'].split('/')[2] for r in routes)):
    group_routes=[r for r in routes if r['path'].split('/')[2]==group]
    h(f'/api/{group} — {len(group_routes)} route files',2)
    rows=[]
    for r in group_routes:
        auth=', '.join(r['auth']) or 'Check middleware/helpers'
        rows.append((', '.join(r['methods']) or 'Inspect exports',r['path'],route_disposition(r)+'\n'+auth))
    table(['Method(s)','Route','Disposition / shared auth hint'],rows,[.7,3.5,2.45],True)

page();h('Appendix C. Schema coverage and compatibility')
p('All 88 Prisma models in the reviewed schema are included here. The app consumes DTOs, not the raw database schema. Mobile should never download all records from all models. Shared backend authorization and services decide which fields each role may receive.')
table(['Prisma model','Mapped table','Declared @@index / @@unique entries'],[(m['name'],m['table'],len(m['indexes'])) for m in models],[2.3,2.8,1.55],True)
h('Enums included in the schema',2)
p(', '.join(audit['enums']))
p('Use the current schema and transition helpers as the authoritative implementation starting point; do not copy enum lists from outdated documentation. Do not perform schema changes from a phone. Apply reviewed backward-compatible migrations through backend deployment tooling.')

page();h('Appendix D. Evidence files and handoff artifacts')
bullets([
'project-review-inventory.json: machine-readable static inventory, pages, routes, model fields/index declarations, import/export hints and source hashes. No environment files were included.',
'Central-Fleet-Source-Coverage.csv: one row for each scanned first-party text file; useful for review traceability and later change detection.',
'Central-Fleet-Mobile-Development-Plan.docx: this Word document, including the master prompt and all phase prompts.',
'Generator and inventory helper files remain in this external planning folder. They are not application runtime dependencies and do not change the web repository.'
])
table(['Key evidence area','Read paths'],[
('Runtime / build','package.json; AGENTS.md; next.config.ts; src/middleware.ts; src/instrumentation.ts'),
('Identity / scopes','src/lib/account-auth.ts; auth.ts; admin-auth.ts; carrier-auth.ts; portal-auth.ts; permissions.ts; staff-roles.ts; staff-access.ts'),
('Mobile / partner auth','src/app/api/mobile/auth/**; src/lib/mobile-token.ts; mobile-refresh-token-store.ts; partner-route.ts; src/app/api/v1/**'),
('Native workflow reuse','src/app/api/carriers/loads/**; order-status-transitions.ts; delivery-report.ts; order-live-tracking.ts; tracking-tag-standards.ts'),
('Data access / performance','src/lib/prisma.ts; reports/load-facts.ts; map-coords.ts; portal-dashboard-api.ts; src/cf/{portal,carrier}/live-store.tsx'),
('Storage / providers','src/lib/upload-storage.ts; upload-access.ts; carrier-onboarding-storage.ts; services/zoho-*; stripe.ts; ygtag-api.ts; ringcentral-*'),
('UI / domain coverage','src/app/admin/**; src/app/carriers/**; src/app/portal/**; src/components/**; src/cf/**; src/types/**'),
('Docs / schema / tests','prisma/schema.prisma and migrations; docs/Setup.md; carrier-portal-api-contract.md; expenses.md; call-desk-handoff.md; carrier-bol-import.md; tests and *.test.*')
],[1.35,5.3],True)
p('End of planning document. Start implementation with the master prompt plus the selected phase prompt, using the current repository and verified staging contracts.')

with (BASE/'Central-Fleet-Source-Coverage.csv').open('w',newline='',encoding='utf-8-sig') as f:
    writer=csv.writer(f);writer.writerow(['File','Lines','SHA256','Static flags'])
    for r in files:writer.writerow([r['path'],r['lines'],r['sha256'],'; '.join(r['flags'])])

dest=BASE/'Central-Fleet-Mobile-Development-Plan.docx'
doc.core_properties.title='Central Fleet Mobile App — Project Review and Phased Development Prompts'
doc.core_properties.subject='React Native iOS/Android architecture, project scope and implementation prompts'
doc.core_properties.author='Central Fleet planning'
doc.core_properties.keywords='React Native, Expo, REST, Azure PostgreSQL, offline, phased delivery'
doc.save(dest)
print(json.dumps({'document':str(dest),'bytes':dest.stat().st_size,'paragraphs':len(doc.paragraphs),'tables':len(doc.tables),'inventory_files':len(files),'routes':len(routes),'pages':len(pages),'models':len(models)},indent=2))
