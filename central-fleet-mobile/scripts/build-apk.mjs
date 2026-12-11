// Builds an Android test APK on this PC (no Expo account, nothing uploaded) and copies it to builds/.
// Usage:
//   npm run build:apk                                  demo build: sample data only, no server calls
//   npm run build:apk -- --api https://staging.example.com   signs in to that HTTPS test server
// The live Central Fleet servers are refused: signing in writes records to the live database.
// See guide.md. A test APK is signed with the debug key: fine for testers, not for Google Play.
import { spawnSync } from 'node:child_process';
import { closeSync, copyFileSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const apiIndex = args.indexOf('--api');
const api = apiIndex >= 0 ? args[apiIndex + 1] : '';
const clean = args.includes('--clean');

function fail(message) { console.error('\n' + message); process.exit(1); }
process.on('uncaughtException', error => fail(error.message));
function run(command, commandArgs, options) {
  console.log(`\n> ${command} ${commandArgs.join(' ')}`);
  // Windows needs a shell for npx/.bat; pass one command line (the arguments here are fixed, never user text).
  const result = process.platform === 'win32'
    ? spawnSync([command, ...commandArgs].join(' '), { stdio: 'inherit', shell: true, ...options })
    : spawnSync(command, commandArgs, { stdio: 'inherit', ...options });
  if (result.status !== 0) throw new Error(`Failed: ${command} ${commandArgs.join(' ')} (exit ${result.status}).`);
}

let mode = 'demo';
if (api) {
  let url;
  try { url = new URL(api); } catch { fail('--api must be a full address such as https://staging.example.com'); }
  if (url.protocol !== 'https:') fail('--api must use HTTPS: an installed (release) app refuses plain HTTP. Use npm run dev:phone for the local test server.');
  if (url.pathname !== '/' || url.search || url.hash || url.username) fail('--api must be the server origin only, for example https://staging.example.com');
  if (/(^|\.)centralfleet\.ca$/i.test(url.hostname)) fail('Refused: that is the LIVE Central Fleet server. Test builds must not sign in to live (sign-in writes to the live database).');
  mode = url.hostname.replace(/[^a-z0-9.-]/gi, '');
}

const env = { ...process.env, NODE_ENV: 'production' };
delete env.EXPO_PUBLIC_API_BASE_URL;
if (api) env.EXPO_PUBLIC_API_BASE_URL = new URL(api).origin;
if (!env.ANDROID_HOME && !env.ANDROID_SDK_ROOT) fail('ANDROID_HOME is not set. Install Android Studio (SDK) and set ANDROID_HOME.');
// .env files are NOT read for this build (EXPO_NO_DOTENV): only this script decides the server address.
// A Google Maps key for Android maps must be passed in the environment: GOOGLE_MAPS_ANDROID_API_KEY.
env.EXPO_NO_DOTENV = '1';

// One build at a time: two builds share android/ and break each other (EBUSY, missing files).
mkdirSync(resolve(root, 'builds'), { recursive: true });
const lock = resolve(root, 'builds', '.build.lock');
function alive(pid) { try { process.kill(pid, 0); return true; } catch (error) { return error.code === 'EPERM'; } }
if (existsSync(lock)) {
  const pid = Number(readFileSync(lock, 'utf8'));
  if (pid && alive(pid)) fail(`Another APK build is still running (process ${pid}). Wait for it to finish, then try again.`);
  rmSync(lock, { force: true }); // left over from a build that was closed
}
closeSync(openSync(lock, 'wx')); writeFileSync(lock, String(process.pid));
process.on('exit', () => { try { if (readFileSync(lock, 'utf8') === String(process.pid)) rmSync(lock, { force: true }); } catch { /* already gone */ } });
process.on('SIGINT', () => process.exit(130));

console.log(`Building the Android test APK (${api ? 'server ' + new URL(api).origin : 'demo only, no server'}).`);
// Prebuild rewrites the "android"/"ios" scripts in package.json: keep the project's own file.
const packageFile = resolve(root, 'package.json'); const packageText = readFileSync(packageFile, 'utf8');
try { run('npx', ['expo', 'prebuild', '--platform', 'android', '--no-install', ...(clean ? ['--clean'] : [])], { cwd: root, env: { ...env, CI: '1' } }); }
finally { if (readFileSync(packageFile, 'utf8') !== packageText) writeFileSync(packageFile, packageText); }
const gradlewPath = resolve(root, 'android', process.platform === 'win32' ? 'gradlew.bat' : 'gradlew');
const gradlew = process.platform === 'win32' ? `"${gradlewPath}"` : gradlewPath; // quoted: the folder may contain spaces
// Windows: the SDK's default CMake 3.22 ships ninja 1.10, which fails on paths over 260 characters
// (this project's folder is long). A CMake 3.30+ from the SDK has ninja 1.12, which handles them.
const sdk = env.ANDROID_HOME || env.ANDROID_SDK_ROOT;
const versionKey = name => name.split('.').map(part => part.padStart(6, '0')).join('.');
const cmake = existsSync(resolve(sdk, 'cmake')) ? readdirSync(resolve(sdk, 'cmake')).filter(name => /^3\.(3\d)\./.test(name)).sort((a, b) => versionKey(a).localeCompare(versionKey(b))).pop() : undefined;
const properties = [`sdk.dir=${sdk.replace(/\\/g, '/')}`];
if (cmake) properties.push(`cmake.dir=${resolve(sdk, 'cmake', cmake).replace(/\\/g, '/')}`);
else if (process.platform === 'win32') console.warn('\nNote: no CMake 3.30+ in the Android SDK. If the build fails with "ninja: error: mkdir", install one:\n  sdkmanager "cmake;3.31.6"');
writeFileSync(resolve(root, 'android', 'local.properties'), properties.join('\n') + '\n');
// Real phones only (armeabi-v7a, arm64-v8a): the x86 builds are for emulators and double the build time.
run(gradlew, ['assembleRelease', '--no-daemon', '-PreactNativeArchitectures=armeabi-v7a,arm64-v8a'], { cwd: resolve(root, 'android'), env });

const built = resolve(root, 'android/app/build/outputs/apk/release/app-release.apk');
if (!existsSync(built)) fail('The build finished but no APK was found at ' + built);
const version = JSON.parse(readFileSync(resolve(root, 'app.json'), 'utf8')).expo.version;
const now = new Date(); const two = n => String(n).padStart(2, '0'); // local time, as on the PC clock
const stamp = `${now.getFullYear()}${two(now.getMonth() + 1)}${two(now.getDate())}-${two(now.getHours())}${two(now.getMinutes())}`;
const target = resolve(root, 'builds', `central-fleet-${version}-${mode}-${stamp}.apk`);
copyFileSync(built, target);
console.log(`\nAPK ready (${(statSync(target).size / 1024 / 1024).toFixed(1)} MB):\n  ${target}\nInstall: adb install -r "${target}"  (or copy it to the phone and open it).`);
