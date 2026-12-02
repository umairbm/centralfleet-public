Central Fleet mobile backend integration

Base backend commit: e7625098fb2941e6d772020a831894a9641a6c94
Source repository: https://github.com/central-fleet/central_fleet.git

mobile-backend.patch contains the current local mobile backend changes, including
new API routes and tests. The backend remains a separate local worktree; its Git
metadata, credentials, dependencies, private storage and database are excluded.

In a separate authorized backend checkout at the base commit, inspect with:
  git apply --check <path-to-mobile-backend.patch>
Then apply locally with:
  git apply <path-to-mobile-backend.patch>

Follow central-fleet-mobile/START-HERE.txt for isolated local development.
This patch does not deploy anything or initialize a database. All production
database access remains READ-ONLY. Backend integration/deployment and device
validation are still pending. Do not apply or test writes against production.
