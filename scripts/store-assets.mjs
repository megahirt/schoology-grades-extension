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
// and, in store/safari/mac/ (the Mac App Store takes the screenshots above
// too, after this one):
//   screenshot-hero.png        1280×800: the marquee's look (Snoopy and the
//                              name, over the dashboard on a desktop page) as
//                              a screenshot; Apple refuses the marquee's size
// Colors follow the site brand (site/style.css --brand).
// Never use real student data: the repo is public and these images are
// committed.

import { chromium } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deskBackground, sheet } from './paper-scene.mjs';
import { heroBlock, pawTrail, HERO_CSS } from './hero-banner.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const IMG = path.join(ROOT, 'site/img');
const OUT = path.join(ROOT, 'store/chrome');
const EDGE = path.join(ROOT, 'store/edge');
const MAC = path.join(ROOT, 'store/safari/mac');
for (const dir of [OUT, EDGE, MAC]) mkdirSync(dir, { recursive: true });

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

// Small promo tile: Snoopy big, the name under him.
await render('promo-small-440x280.png', 440, 280, page0(440, 280, `
  <div class="tile">
    <img class="snoopy" src="${dataUrl('snoopy-icon.png')}" alt="">
    <div class="name">Snoopy&#39;s Grades</div>
    <div class="for">for Schoology</div>
  </div>`, `
  body { background: linear-gradient(160deg, #5b8263, #4f7356 45%, #3d5a43); color: #fff; }
  .tile { height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; }
  .snoopy { width: 132px; height: 132px; display: block; border-radius: 28px; box-shadow: 0 0 0 4px rgba(255,255,255,0.95), 0 8px 22px rgba(0,0,0,0.3); }
  .name { font-size: 34px; font-weight: 800; margin-top: 18px; letter-spacing: -0.5px; color: #ffb366; line-height: 1; }
  .for { font-size: 19px; font-weight: 500; opacity: 0.9; margin-top: 4px; }`));

// Marquee tile: Snoopy big with the name beside him (scripts/hero-banner.mjs),
// paw prints walking in, and the phone shot on the right.
await render('promo-marquee-1400x560.png', 1400, 560, page0(1400, 560, `
  ${pawTrail({ x: 480, y: 470, size: 40, steps: 7, rise: 0.08, color: 'rgba(255,255,255,0.13)' })}
  ${heroBlock({ x: 60, y: 0, w: 960, h: 560 }, { icon: 360, name: 60, line: 'Know what’s due, what’s missing, and how grades are going.', small: 'For parents and students · Free · Everything stays on your device' })}
  <img class="phone" src="${dataUrl('phone-parent-sam.png')}">`, `${HERO_CSS}
  body { background: linear-gradient(160deg, #5b8263, #4f7356 45%, #3d5a43); color: #fff; position: relative; --hero-name: #ffb366; }
  .hero-words { width: 520px; }
  .phone { position: absolute; right: 90px; top: 40px; width: 270px; transform: rotate(4deg); filter: drop-shadow(0 20px 40px rgba(0,0,0,0.35)); }`));

// Hero screenshot: the marquee's look (Snoopy big, the name) at 1280×800,
// a screenshot size the Mac App Store accepts (it refuses the 1400×560
// marquee). It shows the
// dashboard on a desktop page, not a phone: Mac screenshots should show
// the app on a Mac.
await render('screenshot-hero.png', 1280, 800, page0(1280, 800, `
  ${pawTrail({ x: 40, y: 560, size: 40, steps: 4, rise: 0.6, color: 'rgba(255,255,255,0.13)' })}
  ${heroBlock({ x: 40, y: 40, w: 1200, h: 330 }, { icon: 300, name: 64, line: 'Know what’s due, what’s missing,<br>and how grades are going.', small: 'For parents and students · Free · Everything stays on your device' })}
  <div class="window"><div class="bar"><i></i><i></i><i></i></div><img src="${dataUrl('desktop-hero.png')}"></div>`, `${HERO_CSS}
  body { background: linear-gradient(160deg, #5b8263, #4f7356 45%, #3d5a43); color: #fff; position: relative; --hero-name: #ffb366; }
  .hero-words { width: 700px; }
  .window { position: absolute; left: 50%; top: 400px; width: 760px; transform: translateX(-50%); border-radius: 12px 12px 0 0; overflow: hidden; background: #fff; box-shadow: 0 24px 60px rgba(0,0,0,0.4); }
  .window .bar { height: 26px; background: #e8e9eb; display: flex; align-items: center; gap: 7px; padding-left: 12px; }
  .window .bar i { width: 11px; height: 11px; border-radius: 50%; background: #ff5f57; }
  .window .bar i + i { background: #febc2e; } .window .bar i + i + i { background: #28c840; }
  .window img { display: block; width: 760px; }`), { dir: MAC });

await browser.close();
