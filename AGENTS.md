# Central Fleet development instructions

## User instruction: live database is read-only

- Do not write anything to the live/production Central Fleet database.
- Read/pull operations from live are allowed. Use read-only credentials when available.
- Never run live migrations, schema pushes, seeds, inserts, updates, deletes, restores, or data synchronization that writes to live.
- Treat API calls by their side effects: production login, refresh, logout, uploads and business actions can write database records. Do not exercise these against live during development.
- Perform development and write tests against the local Docker database or isolated synthetic mocks. Verify the destination before every database-writing command.
- Do not copy production credentials or customer records into source, notes, fixtures, screenshots or logs.
- webApp-env/.env is the LIVE website's environment (provided 8 December 2026; git-ignored). Its
  DATABASE_URL is the live Azure database: never connect to it to write, never run Prisma, migrations,
  seeds or test scripts with it. Its Zoho, SMTP, SMS and YGTAG settings are live systems: do not
  use them from the local test server (they would create real invoices, emails or SMS). Never put
  any of its values in the app bundle, source, notes or logs; print variable names only.
- Keep central-fleet-mobile/PROGRESS.txt updated with completed work, validation, pending work and dependencies. Do not describe exports as installable builds or claim the app is 100% complete.
