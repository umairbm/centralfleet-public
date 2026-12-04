Central Fleet mobile backend integration

Base backend commit: d5f22509 (web umair HEAD, 4 December 2026; was e7625098)
Source repository: https://github.com/central-fleet/central_fleet.git

mobile-backend.patch contains the current local mobile backend changes, including
new API routes and tests.
Regenerated 4 December 2026 (40 files) after fast-forwarding the worktree to
web HEAD d5f22509 (no overlapping files). New in this version:
/api/mobile/v1/customer/home and /api/mobile/auth/switch-organization.
Mobile login now refuses (403, clear message) a carrier whose company is not
active, using the same rule as the carrier screens (assertCarrierAccessAllowed,
exported from src/lib/carrier-auth.ts). Web sign-in is unchanged.
The patch has no Prisma schema changes or migrations: it works with the
existing Azure database as it is.
Earlier: /api/mobile/v1/me, /map, /staff, race-safe offer accept/decline and tag
claim, route-quote rate validation, tracking-switch rule, staff Bearer support.
Verified with git apply --check against D:\xamp\htdocs\Central-fleet-final at
d5f22509 (check only; nothing was applied there).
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
