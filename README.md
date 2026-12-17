# Central Fleet mobile development

The iPhone and Android app is in `central-fleet-mobile/`. See its
`START-HERE.txt` and `PROGRESS.txt` for setup, completed work and remaining phases.

## How to run the app

Do these four steps in order, every time.

**Step 1. Start Docker Desktop and wait.**
Open Docker Desktop from the Start menu and wait until it shows **Engine running**
(about 30 seconds). The local test database (container
`central-fleet-local-postgres-1`) starts by itself with Docker. If Docker is
closed, nothing else works.

**Step 2. Close any old app window.**
If a terminal still runs `npm start`, `npx expo start` or an earlier
`start-*.cmd`, click into it and press Ctrl+C, or close it. Otherwise the new
start stops with "Port 8081 is already in use".

**Step 3. Run the command.**
Easiest: in File Explorer, open the folder you cloned this repository into (the
folder that holds `start-local.cmd`) and double-click `start-local.cmd`. Or in a
terminal. In the commands below, replace `C:\path\to\centralfleet-public` with
that folder:

PowerShell (the VS Code terminal is PowerShell):

```
cd "C:\path\to\centralfleet-public"
.\start-local.cmd
```

Windows cmd:

```
cd /d "C:\path\to\centralfleet-public"
start-local.cmd
```

In PowerShell the `.\` in front is required; without it you get "not recognized".

**Step 4. Wait for the box, then open the browser.**
The first start takes 1 to 2 minutes. The window shows, in this order:

```
> Checking the local Docker database (port 55432)
> Preparing the local test database and test logins
Test logins ready ...
> Checking the test server on http://127.0.0.1:3040
  Starting (the first start can take a minute)..... ready.
  ==============================================================
   Central Fleet - local test (this PC only, never the live site)
   App:      http://localhost:8081   (opens in your browser)
  ...
Waiting on http://localhost:8081
```

Then open http://localhost:8081 and sign in, for example with
`mobile.carrier@example.invalid` and password `CfTest-2026!` (all accounts are
listed under "Test logins" below). The first page load takes about 30 seconds
more while the app is built. Keep the window open: closing it or Ctrl+C stops
the app and the test server.

**If it stops with a message**

| Message in the window | What to do |
|---|---|
| `Docker database is not running` | Docker Desktop is closed or still starting. Do step 1, wait for "Engine running", run again. |
| `Port 8081 is already in use` | An old app window is still open. Do step 2. Or, from `central-fleet-mobile`, run `npm run dev:local -- --port 8084` and open http://localhost:8084. |
| `Something else is using port 3040` | Another program holds the test server's port. Close it (or restart the PC) and run again. |
| `Packages are missing: run "npm ci" first` | `cd central-fleet-mobile`, run `npm ci`, then run the command again. |
| `'start-local.cmd' is not recognized` | Wrong folder, or `.\` missing in PowerShell. See step 3. |
| An error naming `central-fleet-backend-mobile` or `D:/xamp/htdocs/Central-fleet-final` | This setup only works on the development PC, which has the web checkout and its Docker database in those folders. |
| App opens but says "Sign in is off" | That is an old plain `npm start` window, not this one. See below. |

**Other ways to run it** (same four steps, different command):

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
cd /d "C:\path\to\centralfleet-public\central-fleet-mobile"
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



## 1. Mobile App Update

**Push notifications**
- Why pending: iPhone and Android notifications can only be sent through Apple's and Google's notification services, and the server has no place yet to keep each phone's notification address.
- Required: Apple and Google (Firebase) notification accounts, and a table on the server for phone notification addresses.

**Some staff features** (handling exceptions, accepting a load on behalf of a carrier, changing prices and addresses on an order, pricing quotes, and the finance screens)
- Why pending: not built in the app yet; staff do these on the web admin for now.
- Required: development time only.

**Card payment and statement PDF (if required)**
- Why pending: both are built in the app but could not be tested end to end. The statement comes from Zoho Books, and the only Zoho settings we have are the live ones; using them from a test server would touch the client's real accounting data. Card payment goes through Stripe, and no Stripe settings were provided (the website settings file we received has none).
- Required: a Zoho test (sandbox) account and Stripe test keys.

**Google Maps key (Android map)**
- Why pending: the website's Google key cannot be used in the app. It is meant for the server (the website's code expects it to have no restriction or an IP restriction). Anyone can take a key out of an app file and use it on the client's Google bill, and an IP-restricted key would not work from phones anyway.
- Required: a separate Google key restricted to the Android app, with only "Maps SDK for Android" turned on. iPhone maps need no key.

**French wording check**
- Why pending: the app's French is done, but no native French speaker has read it yet. The staff screens had no French on the website to copy from (the web admin is English only), so those were translated without a reference.
- Required: a French-speaking person on the client's side to go through the app in French and send any wording changes.

**Testing on a real phone**
- Why pending: the app, including French, has only been tested in the PC browser and with build checks. It has not been tried on a real iPhone or Android phone.
- Required: a test build of the app (an Expo/EAS account) and the client's iPhone and Android phones.

## Build an Android test APK

From this folder: `build-apk.cmd` (cmd) or `.\build-apk.cmd` (PowerShell). The APK is saved in
`central-fleet-mobile\builds\`. Details, options and installing on a phone: `central-fleet-mobile\guide.md`.
