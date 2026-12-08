# Central Fleet mobile development

The iPhone and Android app is in `central-fleet-mobile/`. See its
`START-HERE.txt` and `PROGRESS.txt` for setup, completed work and remaining phases.

## How to run the app

**Before you start:** Docker Desktop must be running (it holds the local test
database). Run the commands from this folder (`mobile-app-plan`), in PowerShell
or Windows cmd, or double-click the `.cmd` file in File Explorer.

| What you want | Command | Where it opens |
|---|---|---|
| App in the PC browser, with sign-in | `.\start-local.cmd` | http://localhost:8081 |
| App on your phone (Expo Go), with sign-in | `.\start-phone.cmd` | Scan the QR code in Expo Go. The phone must be on the same Wi-Fi as the PC. |
| Sign in as real carriers/customers/staff (local copy of the real database) | `.\start-real.cmd` (phone: `.\start-real-phone.cmd`) | http://localhost:8081 |
| Speed test with very large data | `.\start-heavy.cmd` | http://localhost:8081 |
| Demo only (sample data, no sign-in) | `cd central-fleet-mobile` then `npx expo start` | Press `w` for the browser |

Each `.cmd` file checks the database, starts the local test server and then the
app, and prints the address to open. Close the window to stop the app.

**"Sign in is off: this app was started without a server address"**
This message means the app was started with plain `npm start` / `npx expo start`.
That way has no server, so only "Explore the demo" works. Close that window and
run `.\start-local.cmd` (browser) or `.\start-phone.cmd` (phone) instead.

**Emails sent by the local test server** (for example update requests) never
leave this PC. They can be read at http://127.0.0.1:8026.

**French:** the app works in English and Canadian French. To test in French,
tap **Français** under the login form (or, once signed in, More > Language).
The choice is remembered on that phone or browser. A phone set to French opens
the app in French the first time. Names, addresses and messages typed by people
stay as they were written.

**First time only:** in `central-fleet-mobile`, run `npm ci` to install the packages.

## Cloudways demo update

After each update, on the PC:

```
cd /d "D:\indego clients\Central-fleet\mobile-app-plan\central-fleet-mobile"
npm run cloudways:branch
git push origin cloudways-demo
```

The Cloudways demo has no server address, so it only shows the demo. Device
testing, release builds and store submission remain pending.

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
- Customer: Today, Orders, Quotes, More: orders, quote accept/decline, request
  transport (booking), order messages and change/cancel requests, invoices with
  PDF, profile and dealership switching. Card payments and statements stay on the
  web for now; device testing pending.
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

## Test with real data (local copy of the Azure database)

To sign in as the real carriers, customers and staff, use a local copy of the
production database made from the latest dump in `..\database-backup`:

```
start-real.cmd          (browser on this PC)
start-real-phone.cmd    (Expo Go on a phone, same trusted Wi-Fi)
```

or from `central-fleet-mobile`: `npm run dev:real` / `npm run dev:real:phone`.

- The first run restores the newest `azure_new_centralfleet_*.sql` into a new
  local database (`central_fleet_realcopy_...`, about 20 seconds). Later runs
  reuse it. To load a newer dump, run `npm run backend:real` (it replaces the old
  copy).
- Sign in with any real email. In this local copy every portal contact and staff
  user has the password `CfTest-2026!`. Real passwords are not known or needed,
  and the live site is not changed.
- Its server runs on port 3041 (the dummy test server stays on 3040).
- Anything you do (accept loads, book, messages) changes only the local copy.
  Emails go to the local Mailpit at http://127.0.0.1:8026, not to real people.
  SMS, Zoho, Stripe and RingCentral are switched off (no keys).
- A carrier can open the app only if their carrier company is **active** in
  admin (the same rule the web uses). Pending or inactive carriers get a clear
  message at sign-in.
- This copy holds real customer data: keep it on this PC, do not take screenshots
  of it into the repository, and do not upload it to another server.

Later, going live needs no data move: the mobile API routes (see
`backend-integration/`) are added to the live website, which already uses the
Azure database, and the app is built with `EXPO_PUBLIC_API_BASE_URL=https://centralfleet.ca`.

## Speed test with heavy data (local, generated)

To see how the app copes with a lot of data, use a generated database with about
10 times the real volume (20,000 orders, 20,000 quotes, 50,000 routes; all
synthetic, example.invalid emails):

```
start-heavy.cmd           (browser on this PC)
```

or from `central-fleet-mobile`: `npm run dev:heavy`. Logins (password
`CfTest-2026!`): `heavy.carrier@example.invalid` (3,000 loads),
`heavy.customer@example.invalid` (5,000 orders), `heavy.admin@example.invalid`.

Speed report for every screen: start the heavy server (`npm run
backend:heavy:serve`), then `npm run test:heavy`; results go to
`docs/heavy-data-performance.json`. `npm run backend:heavy` rebuilds the data.
Server on port 3042. The live database is never used.

## Cloudways demo (Git)

Cloudways shows only the browser demo ("Explore the demo", sample data; choose
Carrier, Customer or Admin above the button). It
pulls the branch `cloudways-demo`, which holds only the built files, never the
source code. Never point Cloudways at the `umair` branch.

```
cd central-fleet-mobile
npm run cloudways:branch
git push origin cloudways-demo
```

Then in Cloudways: Application, Deployment via Git, Pull.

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








## 2. Features still remaining

**Push notifications**
- Why pending: iPhone and Android notifications can only be sent through Apple's and Google's notification services, and the server has no place yet to keep each phone's notification address.
- Required: Apple and Google (Firebase) notification accounts, and a table on the server for phone notification addresses.

**Some staff features** (handling exceptions, accepting a load on behalf of a carrier, the price and finance screens)
- Why pending: not built in the app yet; staff do these on the web admin for now.
- Required: development time only.

**Card payment and statement PDF (if required)**
- Why pending: they could not be tested end to end. The statement comes from Zoho and card payment goes through Stripe, and the only Zoho and Stripe settings available are the live ones. Testing with those would create real invoices and real charges.
- Required: Zoho and Stripe test (sandbox) accounts.

**Google Maps key (Android map)**
- Why pending: the website's Google key cannot be used in the app. It is a server key with no restriction or an IP restriction. Anyone can take a key out of an app file and use it on the client's Google bill, and an IP-restricted key would not work from phones anyway.
- Required: a separate Google key restricted to the Android app, with only "Maps SDK for Android" turned on. iPhone maps need no key.

**French wording check**
- Why pending: the app's French is done, but no native French speaker has read it yet. The staff screens had no French on the website to copy from (the web admin is English only), so those were translated without a reference.
- Required: a French-speaking person on the client's side to go through the app in French and send any wording changes.

**Testing on a real phone**
- Why pending: the app, including French, has only been tested in the PC browser and with build checks. It has not been tried on a real iPhone or Android phone.
- Required: a test build of the app (an Expo/EAS account) and the client's iPhone and Android phones.
