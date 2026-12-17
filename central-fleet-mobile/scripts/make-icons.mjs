// Central Fleet app icons, drawn as SVG from the logo (white ring broken where FLEET crosses it, two green
// inner arcs, #333333 background) and rendered with Chrome to every file app.json uses.
// Usage (from central-fleet-mobile): node scripts/make-icons.mjs            writes ./assets
//                                    node scripts/make-icons.mjs <out dir>  writes elsewhere (to compare)
// Then rebuild the APK (build-apk.cmd); prebuild turns these into the Android launcher icons.
import { createRequire } from 'node:module';
import { existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const mobile = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(process.argv[2] ?? resolve(mobile, 'assets'));
const WORD = 'FLEET', WORD_SIZE = '206';
mkdirSync(out, { recursive: true });
const require = createRequire(resolve(mobile, '../central-fleet-backend-mobile/package.json'));
const puppeteer = require('puppeteer');
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const C = 512;
const pt = (r, deg) => [C + r * Math.cos(deg * Math.PI / 180), C - r * Math.sin(deg * Math.PI / 180)];
// Arc drawn counter-clockwise on screen from angle a to angle b (degrees, maths convention).
const arc = (r, a, b) => { const [x1, y1] = pt(r, a); const [x2, y2] = pt(r, b); const large = Math.abs(b - a) > 180 ? 1 : 0; return `M ${x1} ${y1} A ${r} ${r} 0 ${large} 0 ${x2} ${y2}`; };

const GREEN = '#2bb673';
/** The mark: white ring broken left and right (where the wordmark crosses in the logo), green arcs, CF. */
function mark({ mono = false } = {}) {
  const green = mono ? '#fff' : GREEN;
  return (`
    <path d="${arc(330, 22, 158)}" fill="none" stroke="#fff" stroke-width="62" stroke-linecap="round"/>
    <path d="${arc(330, 202, 338)}" fill="none" stroke="#fff" stroke-width="62" stroke-linecap="round"/>
    <path d="${arc(240, 55, 125)}" fill="none" stroke="${green}" stroke-width="30" stroke-linecap="round"/>
    <path d="${arc(240, 235, 305)}" fill="none" stroke="${green}" stroke-width="30" stroke-linecap="round"/>
    <text id="w" x="512" y="512" dy="0.35em" text-anchor="middle" font-family="'Segoe UI Black','Arial Black',sans-serif" font-weight="900"
      font-size="WORD_SIZE" letter-spacing="-4" fill="#fff" opacity="0.999" style="will-change:transform">WORD</text>`).replace('WORD_SIZE', WORD_SIZE).replace('>WORD<', '>' + WORD + '<');
}
const background = `
  <defs><radialGradient id="bg" cx="30%" cy="22%" r="90%"><stop offset="0" stop-color="#454545"/><stop offset="0.55" stop-color="#333333"/><stop offset="1" stop-color="#262626"/></radialGradient></defs>
  <rect width="1024" height="1024" fill="url(#bg)"/>`;
const svg = (body, { scale = 1, rounded = 0 } = {}) => `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  ${rounded ? `<clipPath id="r"><rect width="1024" height="1024" rx="${rounded}"/></clipPath><g clip-path="url(#r)">` : '<g>'}
  ${body.bg ?? ''}
  <g transform="translate(${C} ${C}) scale(${scale}) translate(${-C} ${-C})">${body.fg}</g></g></svg>`;

const files = [
  // iOS and the default icon: full square, no transparency (the OS rounds the corners).
  { name: 'icon.png', size: 1024, svg: svg({ bg: background, fg: mark() }, { scale: 0.92 }) },
  // Android adaptive icon: mark only, inside the 66/108 safe zone; background colour comes from app.json.
  { name: 'android-icon-foreground.png', size: 1024, transparent: true, svg: svg({ fg: mark() }, { scale: 0.8 }) },
  { name: 'android-icon-background.png', size: 1024, svg: svg({ bg: background, fg: '' }) },
  // Android 13+ themed icons: one colour, the system tints it.
  { name: 'android-icon-monochrome.png', size: 1024, transparent: true, svg: svg({ fg: mark({ mono: true }) }, { scale: 0.8 }) },
  // Splash image (mark on transparent) and the web favicon.
  { name: 'splash-icon.png', size: 1024, transparent: true, svg: svg({ fg: mark() }, { scale: 0.9 }) },
  { name: 'favicon.png', size: 196, svg: svg({ bg: background, fg: mark() }, { scale: 0.95, rounded: 220 }), transparent: true },
];

const browser = await puppeteer.launch({ headless: true, executablePath: existsSync(chrome) ? chrome : puppeteer.executablePath() });
try {
  const page = await browser.newPage();
  for (const file of files) {
    await page.setViewport({ width: file.size, height: file.size, deviceScaleFactor: 1 });
    await page.setContent(`<html><body style="margin:0;background:transparent;-webkit-font-smoothing:antialiased"><div style="will-change:transform;transform:translateZ(0)">${file.svg.replace('width="1024" height="1024"', `width="${file.size}" height="${file.size}"`)}</div></body></html>`);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: resolve(out, file.name), omitBackground: Boolean(file.transparent), clip: { x: 0, y: 0, width: file.size, height: file.size } });
  }
} finally { await browser.close(); }
console.log('rendered', files.map(f => f.name).join(', '));
