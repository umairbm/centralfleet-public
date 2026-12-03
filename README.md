# Central Fleet mobile development

The iPhone and Android app is in `central-fleet-mobile/`. Start with its
`START-HERE.txt` and `PROGRESS.txt` for setup, completed work and remaining phases.

```powershell
cd central-fleet-mobile
npm ci
npm start
```






cd /d "D:\indego clients\Central-fleet\mobile-app-plan\central-fleet-mobile"
npm ci
npm start

Leave the API URL unset to use the synthetic demo. See the setup notes before
connecting an isolated local backend. This is development code; device testing,
release builds and store submission remain pending.

## Test logins (local test server only)

One app, one login screen. The server recognizes the email and password and
answers whether the person is a carrier, customer or admin (staff); the app then
shows that account's screens.

These dummy accounts exist **only** in the isolated local test database. They do
not exist on the live site and will not work there. Never create them on live.

Password for every account: `CfTest-2026!`

| Account type | Email | What it is for |
|---|---|---|
| Carrier | `mobile.carrier@example.invalid` | Main carrier: loads, map, requests, payments, documents, rates |
| Carrier (second) | `other.carrier@example.invalid` | Another company, to check carriers cannot see each other's loads |
| Customer | `mobile.customer@example.invalid` | Customer of "Synthetic Mobile Customer" |
| Admin (staff) | `mobile.admin@example.invalid` | Administrator, all staff permissions |
| Dispatcher (staff) | `mobile.dispatcher@example.invalid` | Staff with dispatcher permissions only |



If an account gets locked after too many wrong passwords, run npm run backend:accounts. It resets all five to the password above. npm run backend:init now also creates them.




What each account sees today:

- Carrier: Today, Loads, Map, Requests, More (complete; device testing pending).
- Customer: Today, Orders, Quotes, More (phase 1: orders, quote accept/decline,
  invoices, profile).
- Admin and dispatcher (staff): Today, Orders, Carriers, More (phase 1: order
  board, order details, carrier search; viewing only, changes stay on the web
  admin). Each person sees only what their web role allows.

## Run everything with one command

Docker Desktop must be running (local database). Close any other `npm start`
window first. Then, from this folder (cmd or PowerShell):

```
start-local.cmd
```

or from `central-fleet-mobile` in any terminal: `npm run dev:local`

It checks the database, resets the test logins, starts the local test server
(or reuses it if it is already running) and opens the app at
http://localhost:8081 connected to it. Sign in with an account above.
Press Ctrl+C to stop everything.

## Test on your phone with Expo Go

On a phone, `127.0.0.1` means the phone itself, so the phone must use this PC's
Wi-Fi address. One command does that:

```
start-phone.cmd
```

or from `central-fleet-mobile`: `npm run dev:phone`

1. Phone and PC on the same Wi-Fi. Close any other `npm start`, `start-local`
   or `backend:serve` window first.
2. Run the command. It finds this PC's Wi-Fi address, starts the test server
   so the phone can reach it, and starts Expo for Expo Go (first start takes a
   minute because it rebuilds with the new address).
3. Open Expo Go on the phone and scan the QR code. Sign in with an account above.

If Windows asks about the firewall, allow Node.js. If the wrong address is
picked, pass it yourself: `npm run dev:phone -- --ip 192.168.1.20`.
The test server then accepts connections from your Wi-Fi network; it holds
only the dummy test data. Use it on a trusted Wi-Fi, and stop it (Ctrl+C) when
you are done.

Plain `npm start` alone runs the app without the test server: only
"Explore the demo" works there, because it does not know the server address.

If an account gets locked after wrong passwords, run `npm run backend:accounts`
(or simply run the one command again). It resets all five logins to the password
above (local test database only).

Use the `umair` branch of this repository for mobile development. Run Git commands
from this folder or the mobile folder; they now use the same repository.

The backend stays in a separate checkout. `backend-integration/` contains its
mobile source patch and base revision, so those changes can be reviewed and
applied locally without pushing to the production website repository. The
backend checkout, runtime storage, database and credentials are excluded here.

Production database access is strictly read-only. No production writes,
migrations, login tests, uploads or deployments are authorized.


#test