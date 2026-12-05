// store-assets.mjs — `npm run store:assets`
//
// Makes the Chrome Web Store images in store/chrome/ from the promo-site
// screenshots (site/img/, made by `npm run site:screenshots` from made-up
// students) plus two promo tiles drawn here:
//   screenshot-1..5.png        1280×800 (the store's required size)
//   screenshot-6.png           1280×800: the print sheet as paper on a desk
//                              (Chrome takes 5 screenshots; Edge, Firefox
//                              and the Mac App Store take more)
//   store-icon-128.png         store icon: the logo at 96×96 inside 16px of
//                              transparent padding (Chrome's icon guidelines)
//   promo-small-440x280.png    small promo tile (required)
//   promo-marquee-1400x560.png marquee tile (optional)
// and, in store/edge/ (Microsoft Edge Add-ons reuses the screenshots and
// tiles above):
//   logo-300.png               extension logo: 300×300, the logo at 268×268
// Colors follow the site brand (site/style.css --brand).
// Never use real student data: the repo is public and these images are
// committed.

import { chromium } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deskBackground, sheet } from './paper-scene.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const IMG = path.join(ROOT, 'site/img');
const OUT = path.join(ROOT, 'store/chrome');
const EDGE = path.join(ROOT, 'store/edge');
mkdirSync(OUT, { recursive: true });
mkdirSync(EDGE, { recursive: true });

const SHOTS = ['desktop-hero', 'parent-jamie', 'student-sam', 'grade-chart', 'records'];
const dataUrl = (file) => `data:image/png;base64,${readFileSync(path.join(IMG, file)).toString('base64')}`;
const icon = readFileSync(path.join(IMG, 'icon.svg'), 'utf8');
const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
const page0 = (w, h, body, css = '') => `<!doctype html><html><head><meta charset="utf-8"><style>
  html, body { margin: 0; width: ${w}px; height: ${h}px; overflow: hidden; font-family: ${FONT}; }
  ${css}</style></head><body>${body}</body></html>`;

const browser = await chromium.launch({ channel: 'chromium' });

// A fresh page at the exact size for each image (resizing one page between
// captures can leave stale paint in the shot).
async function render(name, w, h, html, { transparent = false, dir = OUT } = {}) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  await page.setContent(html);
  await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode())));
  await page.screenshot({ path: path.join(dir, name), omitBackground: transparent });
  await page.close();
  console.log(path.relative(ROOT, path.join(dir, name)));
}

// Screenshots: the 16:10 site shots, scaled down to exactly 1280×800.
for (const [i, name] of SHOTS.entries()) {
  await render(`screenshot-${i + 1}.png`, 1280, 800,
    page0(1280, 800, `<img src="${dataUrl(`${name}.png`)}" style="display:block;width:1280px;height:800px">`));
}

// Screenshot 6: the print sheet as paper on a desk, with a short caption.
{
  const W = 1280, H = 800, SW = 560;
  await render('screenshot-6.png', W, H, page0(W, H, `
    <div class="words">
      <div class="head">Print it, check it off</div>
      <div class="sub">Missing work and what's due, each with a box to tick. One sheet, for the fridge or a binder.</div>
    </div>
    ${sheet(dataUrl('print-sheet.png'), SW, { angle: 2, style: 'right:110px;top:38px' })}`, `
    body { background: ${deskBackground()}; position: relative; }
    .words { position: absolute; left: 70px; top: 0; bottom: 0; width: 470px; display: flex; flex-direction: column; justify-content: center; color: #2b1d0e; }
    .head { font-size: 50px; font-weight: 700; letter-spacing: -1px; line-height: 1.1; }
    .sub { font-size: 23px; line-height: 1.4; margin-top: 20px; color: #4a3520; }`));
}

// Store icon: the logo at 96×96, centred, on a transparent 128×128.
await render('store-icon-128.png', 128, 128, page0(128, 128,
  `<div style="padding:16px">${icon.replace('<svg ', '<svg width="96" height="96" style="display:block" ')}</div>`,
  'body { background: transparent; }'), { transparent: true });

// Edge extension logo: the logo at 268×268, centred, on a transparent 300×300.
await render('logo-300.png', 300, 300, page0(300, 300,
  `<div style="padding:16px">${icon.replace('<svg ', '<svg width="268" height="268" style="display:block" ')}</div>`,
  'body { background: transparent; }'), { transparent: true, dir: EDGE });

// Small promo tile: icon, name, one line.
await render('promo-small-440x280.png', 440, 280, page0(440, 280, `
  <div class="tile">
    <div class="icon">${icon}</div>
    <div class="name">Snoopy&#39;s Grades</div>
    <div class="for">for Schoology</div>
    <div class="line">What's due, what's missing, how it's going</div>
  </div>`, `
  body { background: #4f7356; color: #fff; }
  .tile { height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; }
  .icon svg { width: 64px; height: 64px; display: block; border-radius: 14px; box-shadow: 0 0 0 3px rgba(255,255,255,0.9); }
  .name { font-size: 36px; font-weight: 700; margin-top: 18px; letter-spacing: -0.5px; }
  .for { font-size: 20px; font-weight: 500; opacity: 0.9; margin-top: 2px; }
  .line { font-size: 15px; opacity: 0.85; margin-top: 14px; }`));

// Marquee tile: words on the left, the phone shot on the right.
await render('promo-marquee-1400x560.png', 1400, 560, page0(1400, 560, `
  <div class="words">
    <div class="icon">${icon}</div>
    <div class="name">Snoopy&#39;s Grades <span>for Schoology</span></div>
    <div class="line">Know what's due, what's missing, and how grades are going.</div>
    <div class="small">For parents and students · Free · Everything stays on your device</div>
  </div>
  <img class="phone" src="${dataUrl('phone-parent-sam.png')}">`, `
  body { background: linear-gradient(120deg, #4f7356, #3d5a43); color: #fff; position: relative; }
  .words { position: absolute; left: 90px; top: 0; bottom: 0; width: 860px; display: flex; flex-direction: column; justify-content: center; }
  .icon svg { width: 72px; height: 72px; display: block; border-radius: 16px; box-shadow: 0 0 0 3px rgba(255,255,255,0.9); }
  .name { font-size: 52px; font-weight: 700; letter-spacing: -1px; margin-top: 26px; white-space: nowrap; }
  .name span { font-weight: 500; opacity: 0.9; }
  .line { font-size: 26px; margin-top: 14px; opacity: 0.95; }
  .small { font-size: 18px; margin-top: 22px; opacity: 0.8; }
  .phone { position: absolute; right: 110px; top: 40px; width: 300px; filter: drop-shadow(0 20px 40px rgba(0,0,0,0.35)); }`));

await browser.close();
