# Central Fleet mobile: building a test APK

This page explains how to build an Android **test APK**: an app file you can install directly on an Android phone to try the app. It also says where the file is saved.

> **Live database rule:** test builds never sign in to the live Central Fleet server (`centralfleet.ca`). Signing in writes records to the live database. The build script refuses live addresses.

## 1. What you need (once per PC)

| Tool | Check | Notes |
|---|---|---|
| Node.js 20+ | `node -v` | Already used by the project |
| Java 17 (JDK) | `java -version` | Comes with Android Studio |
| Android SDK | `echo %ANDROID_HOME%` | Install Android Studio. `ANDROID_HOME` must point to the SDK, e.g. `C:\Users\<you>\AppData\Local\Android\Sdk` |
| Project packages | `npm install` | Run inside `central-fleet-mobile` |
| CMake 3.31 (Android SDK) | folder `%ANDROID_HOME%\cmake\3.31.6` | Needed on Windows because of long paths. Install once: `"%ANDROID_HOME%\cmdline-tools\latest\bin\sdkmanager.bat" "cmake;3.31.6"` (already installed on this PC) |

You don't need an Expo account for a local build.

## 2. Build the APK

**Easiest way:** run `build-apk.cmd` from the repository's top folder (the folder you cloned, which holds `build-apk.cmd`). It switches to the right folder itself. In the commands below, replace `C:\path\to\centralfleet-public` with that folder.

Windows cmd:

```
cd /d "C:\path\to\centralfleet-public"
build-apk.cmd
```

PowerShell (the VS Code terminal):

```
cd "C:\path\to\centralfleet-public"
.\build-apk.cmd
```

To use a staging server: `build-apk.cmd --api https://staging.example.com`.

**Or use npm directly**, inside the `central-fleet-mobile` folder. The top folder has no `package.json`, so `npm` fails there with `ENOENT ... package.json`. In cmd, `cd` to another drive needs `/d`; without it, cmd stays on `C:`.

```
cd /d "C:\path\to\centralfleet-public\central-fleet-mobile"
```

Then run one of these:

**Demo build** (sample data only; makes no server calls):

```
npm run build:apk
```

**Build that signs in to an HTTPS test (staging) server:**

```
npm run build:apk -- --api https://staging.example.com
```

- The address must be HTTPS. An installed app refuses plain HTTP.
- Live `centralfleet.ca` addresses are refused.
- To test against the local test server on your PC (`http://...:3040`), don't build an APK. Use `npm run dev:phone` and Expo Go instead (see START-HERE.txt).

**Optional extras:**

- `--clean`: regenerates the `android/` folder from scratch. Use it after changing `app.json`, plugins or native packages.
- Android maps need a Google Maps key at build time. Pass it in the terminal, never in a file in Git:
  - cmd: `set GOOGLE_MAPS_ANDROID_API_KEY=...`
  - PowerShell: `$env:GOOGLE_MAPS_ANDROID_API_KEY="..."`

  Without the key, the Map tab and tracking screens show "The map is not available in this test build."
  and everything else works. (Before 11 December 7 pm, opening a map without a key closed the app.)
- `.env` files are **not** read by this build. Only the command line decides the server address.

The first build downloads Gradle and its libraries, which takes about 10–20 minutes. Later builds take a few minutes.

## 3. Where the APK is saved

Every successful build is copied to:

```
central-fleet-mobile/builds/central-fleet-<version>-<server>-<date>-<time>.apk
```

For example: `builds/central-fleet-0.1.0-demo-20261210-1430.apk`.

- `<server>` is `demo` for a demo build. Otherwise it is the server's host name.
- Gradle's own copy is in `android/app/build/outputs/apk/release/app-release.apk`. It is overwritten on every build.
- `builds/` and `android/` are git-ignored: APKs are never committed.

## 4. Install it on a phone

- **With a USB cable:** turn on USB debugging on the phone, then run:
  ```
  adb install -r "builds\<file>.apk"
  ```
- **Without a cable:** send the APK to the phone (Drive, WhatsApp, email), open it, and allow "Install unknown apps" when Android asks.

If an older test build was signed with a different key, uninstall it first.

## 5. Things to know

- A test APK is signed with the **debug key**. That's fine for testers, but it can't go on Google Play. A store release needs a real upload key and the `production` profile in `eas.json`.
- A demo build shows sample loads, orders and invoices. Nothing you do in it is sent anywhere.
- The version shown comes from `app.json` (`expo.version`). Raise it when you share a new test build, so testers can tell builds apart.
- The build script is `scripts/build-apk.mjs`. It runs `expo prebuild` and then `gradlew assembleRelease`, and keeps `package.json` unchanged.

## 6. Cloud build (alternative, needs an Expo account)

`eas.json` has a `preview` profile that makes an APK on Expo's servers:

```
npx eas login
npx eas build --platform android --profile preview
```

- This uploads the project source to Expo.
- The APK is then downloaded from the link EAS prints, or from expo.dev under the project's builds. It is **not** saved in `builds/`.
- Set `EXPO_PUBLIC_API_BASE_URL` (HTTPS staging only) and `GOOGLE_MAPS_ANDROID_API_KEY` as EAS environment variables or secrets, never in Git.

## 7. Troubleshooting

| Problem | Fix |
|---|---|
| `ANDROID_HOME is not set` | Install the Android SDK and set `ANDROID_HOME`, then open a new terminal |
| `SDK location not found` | Same as above, or create `android/local.properties` with `sdk.dir=C:\\Users\\<you>\\AppData\\Local\\Android\\Sdk` |
| `ninja: error: mkdir(...): No such file or directory` (react-native-screens) | Windows path too long for the old ninja in CMake 3.22. Install a newer CMake once: `"%ANDROID_HOME%\cmdline-tools\latest\bin\sdkmanager.bat" "cmake;3.31.6"`. The build script then uses it automatically. Windows long paths must also be on (they are on this PC) |
| Java version error | Use JDK 17 (`JAVA_HOME` should point to it) |
| `EBUSY: resource busy or locked ... android` or "Another APK build is still running" | Another build is still running, or Android Studio has the `android` folder open. Wait for it to finish, or close Android Studio, and run again. Only one build at a time |
| `'.\build-apk.cmd' is not recognized` in cmd | You are still on another drive. Use `cd /d "C:\path\to\centralfleet-public"` (with `/d`), then `build-apk.cmd` |
| Build fails after native changes | `npm run build:apk -- --clean` |
| "App not installed" on the phone | Uninstall the old Central Fleet test app, then install again |
| Sign-in says it is not configured | That's a demo build. Rebuild with `--api https://...` for a staging server |
