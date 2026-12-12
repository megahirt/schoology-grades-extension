// site-screenshots.mjs — `npm run site:screenshots`
//
// Regenerates every screenshot on the promo site (site/img/). Run it on a
// Mac, so the Share button shows Apple's share icon like most NPC families
// will see.
//
// 1. Starts the mock Schoology server with the made-up "showcase" data
//    (test/mock-server/showcase.js: the Rivera family, 8 classes each).
// 2. Builds the DEV extension with its clock pinned to SHOWCASE_NOW, loads it
//    into Chromium, logs
//    in as the parent, seeds two months of the daily log so Records has a
//    "nothing missing" run, and refreshes for real against the mock server.
// 3. Saves the home page hero (1440×900: the panel open beside a made-up
//    Schoology course page, scripts/schoology-backdrop.mjs), then desktop
//    shots (1280×800) of the panel, Overdue and Due soon with their badges
//    (real-overdue), Missing work, the
//    grade chart, Records, the popup, the print sheet (flat, and as paper
//    on a desk: print-paper, scripts/paper-scene.mjs) and the settings page; then phone
//    shots (390×844), each also placed in a drawn phone frame.
// 4. Does the same as the student (Sam), in a fresh profile.
//
// Pinned date: everything (the showcase data, the extension's clock and the
// daily log) uses SHOWCASE_NOW, so "Due today", this week's progress bar and Records
// look the same on every run. It's a Sunday afternoon, so the week is nearly
// done. Override with SHOWCASE_NOW=2026-11-08T16:42:00 (local time).
//
// Never point this at real Schoology or use real student data: the repo
// is public and these images are committed.

import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from '../test/mock-server/server.js';
import { buildShowcase } from '../test/mock-server/showcase.js';
import { schoologyGradesPage } from './schoology-backdrop.mjs';
import { deskBackground, sheet } from './paper-scene.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
// scripts/appstore-assets.mjs reuses this run at 3x, into its own folder,
// keeping the unframed phone shots (SITE_SHOTS_OUT, _SCALE, _KEEP_RAW).
const OUT = process.env.SITE_SHOTS_OUT || path.join(ROOT, 'site/img');
const SCALE = Number(process.env.SITE_SHOTS_SCALE) || 2;
const KEEP_RAW = !!process.env.SITE_SHOTS_KEEP_RAW;
const DAY = 24 * 60 * 60 * 1000;
const SHOWCASE_NOW_TEXT = process.env.SHOWCASE_NOW || '2026-11-08T16:42:00';
const NOW = new Date(SHOWCASE_NOW_TEXT).getTime();
if (Number.isNaN(NOW)) {
  console.error(`SHOWCASE_NOW "${SHOWCASE_NOW_TEXT}" is not a date.`);
  process.exit(1);
}

// A dev build whose clock starts at SHOWCASE_NOW.
execFileSync('node', [path.join(ROOT, 'scripts/build.mjs'), '--dev', `--fake-now=${SHOWCASE_NOW_TEXT}`], { stdio: 'inherit' });
if (!existsSync(path.join(DIST, 'manifest.json'))) {
  console.error('The dev build did not produce dist/.');
  process.exit(1);
}
const manifest = JSON.parse(readFileSync(path.join(DIST, 'manifest.json'), 'utf8'));
if (!(manifest.host_permissions || []).some((h) => h.includes('localhost'))) {
  console.error('dist/ is a production build. Run `npm run build:dev` first (the mock server is on localhost).');
  process.exit(1);
}
if (process.platform !== 'darwin') {
  console.warn('Note: not on a Mac, so the Share button will show the three-dots icon instead of Apple\'s.');
}
mkdirSync(OUT, { recursive: true });

// A plain, neutral page behind the panel (no Schoology or school branding).
const BACKDROP = '<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Grades</title></head>' +
  '<body style="margin:0;font-family:-apple-system,system-ui,sans-serif;background:#f4f5f7;color:#3e4c59">' +
  '<div style="height:52px;background:#dfe3e8"></div><div style="padding:28px 40px"><div style="width:180px;height:22px;background:#d3d8de;border-radius:4px;margin-bottom:18px"></div>' +
  '<div style="background:#fff;margin:10px 0;height:44px;border-radius:6px"></div>'.repeat(10) + '</div></body></html>';

const DESKTOP = { width: 1280, height: 800 };
const HERO = { width: 1440, height: 900 }; // the home page's big picture
// The dashboard fills a phone's screen, so the frame draws a status bar
// (54 px) above it to keep the header clear of the camera island.
const PHONE_STATUS = 54;
const PHONE = { width: 390, height: 844 - PHONE_STATUS };
const saved = [];

const mock = await startServer(0, { dataset: 'showcase', now: NOW });
const base = mock.url.replace('127.0.0.1', 'localhost'); // the dev build allows localhost, not 127.0.0.1

async function launch() {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'sgd-site-'));
  const ctx = await chromium.launchPersistentContext(dir, {
    channel: 'chromium', // full Chromium: the headless shell ignores --load-extension
    headless: true,
    viewport: DESKTOP,
    deviceScaleFactor: SCALE,
    args: [`--disable-extensions-except=${DIST}`, `--load-extension=${DIST}`],
  });
  let worker = ctx.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
  if (!worker) worker = await ctx.waitForEvent('serviceworker', { timeout: 15000 });
  const extId = new URL(worker.url()).hostname;
  await ctx.route(`${base}/showcase`, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: BACKDROP }));
  // The hero shot: a made-up Schoology course page (Sam's Biology) behind the panel.
  await ctx.route(`${base}/showcase-grades`, (r) => {
    const sam = buildShowcase(NOW).parent.children[0]; // same pinned date as the panel
    r.fulfill({ status: 200, contentType: 'text/html', body: schoologyGradesPage(sam.courses[0], sam.name, 'SR') });
  });
  // Profile pictures the mock server links to: plain initials.
  await ctx.route('https://mock.schoology.test/pictures/**', (r) => {
    const uid = r.request().url().match(/(\d+)\.png/)?.[1];
    const [text, color] = { 2000001: ['SR', '#2f6f4e'], 2000002: ['JR', '#7a4fa0'] }[uid] || ['?', '#667'];
    r.fulfill({ status: 200, contentType: 'image/svg+xml', body: `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" fill="${color}"/><text x="48" y="60" font-family="-apple-system,Helvetica,Arial" font-size="38" font-weight="600" fill="#fff" text-anchor="middle">${text}</text></svg>` });
  });
  return { ctx, dir, worker, extId };
}

// The extension writes its default settings on first run, which can land
// after ours; write until the mock server's address sticks.
async function setStorage(worker, values) {
  for (let i = 0; i < 20; i++) {
    try {
      await worker.evaluate(async (v) => {
        // Account data is kept per Schoology site ("<key>@<origin>").
        const site = new URL(v.settings.schoologyBase).origin;
        const scoped = Object.fromEntries(Object.entries(v).map(([k, val]) => [k === 'settings' ? k : `${k}@${site}`, val]));
        const { settings = {} } = await chrome.storage.local.get('settings');
        await chrome.storage.local.set({ ...scoped, settings: { ...settings, ...v.settings } });
      }, values);
      await new Promise((r) => setTimeout(r, 500));
      const { settings = {} } = await worker.evaluate(() => chrome.storage.local.get('settings'));
      if (settings.schoologyBase === values.settings.schoologyBase) return;
    } catch (e) {
      if (i === 19) throw e;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('Could not point the extension at the mock server');
}

async function login(ctx, persona) {
  const page = await ctx.newPage();
  await page.goto(`${base}/login?as=${persona}`);
  await page.fill('#username', 'showcase');
  await page.fill('#password', 'showcase');
  await page.click('#login-submit');
  await page.waitForURL(`${base}/home`);
  await page.close();
}

// User data (the daily log) is kept per signed-in user
// ("dailyLog@<origin>#<uid>"), and the uid is only known once the extension
// has seen who is signed in. So this runs after the first refresh: it adds
// the made-up past days to the log the refresh started (today's entry stays),
// and a second refresh then works out Records from it.
async function seedUserData(worker, values) {
  await worker.evaluate(async ({ site, values }) => {
    const { [`user@${site}`]: user } = await chrome.storage.local.get(`user@${site}`);
    if (!user || !user.uid) throw new Error(`no signed-in user recorded for ${site}`);
    const scope = `${site}#${user.uid}`;
    const keys = Object.keys(values).map((k) => `${k}@${scope}`);
    const current = await chrome.storage.local.get(keys);
    const next = {};
    for (const [k, seeded] of Object.entries(values)) {
      const have = current[`${k}@${scope}`] || {};
      const merged = { ...have };
      // '*' = every child the refresh already logged (the student's own
      // dashboard is keyed by its uid or 'self').
      const ids = (id) => (id === '*' ? Object.keys(have) : [id]);
      for (const [id, log] of Object.entries(seeded)) {
        for (const one of ids(id)) merged[one] = { ...log, ...(have[one] || {}) };
      }
      next[`${k}@${scope}`] = merged;
    }
    await chrome.storage.local.set(next);
  }, { site: new URL(base).origin, values });
}

// One user key (e.g. myTasks) for whoever is signed in, as the extension
// keeps it ("<key>@<origin>#<uid>"). Run after the first refresh.
async function setUserKey(worker, key, value) {
  await worker.evaluate(async ({ site, key, value }) => {
    const { [`user@${site}`]: user } = await chrome.storage.local.get(`user@${site}`);
    if (!user || !user.uid) throw new Error(`no signed-in user recorded for ${site}`);
    await chrome.storage.local.set({ [`${key}@${site}#${user.uid}`]: value });
  }, { site: new URL(base).origin, key, value });
}

// Daily log: one entry per day. `missingOn(daysAgo)` says how many items
// were teacher-marked Missing that day.
function dailyLog(missingOn, days = 60) {
  const out = {};
  for (let ago = days; ago >= 1; ago--) {
    const d = new Date(NOW - ago * DAY);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    out[key] = { v: 1, at: d.toISOString(), teacherMissing: missingOn(ago) };
  }
  return out;
}

async function refresh(ctx, extId, worker, expected) {
  const read = () => worker.evaluate(async () => {
    const all = await chrome.storage.local.get(null);
    const pick = (k) => Object.entries(all).find(([key]) => key.startsWith(`${k}@`))?.[1];
    return { dashboards: pick('dashboards') || {}, refreshState: pick('refreshState') || {} };
  });
  const before = (await read()).refreshState.finishedAt || null;
  const page = await ctx.newPage();
  await page.goto(`chrome-extension://${extId}/popup/dashboard.html`);
  await page.evaluate(() => chrome.runtime.sendMessage({ type: 'refresh-now' }));
  for (let i = 0; i < 60; i++) {
    const { dashboards = {}, refreshState = {} } = await read();
    // Done once this refresh has finished (not an earlier one).
    const finished = !refreshState.running && refreshState.finishedAt && refreshState.finishedAt !== before;
    if (Object.keys(dashboards).length >= expected && finished) break;
    await page.waitForTimeout(500);
  }
  await page.close();
}

async function save(target, name, opts = {}) {
  const file = path.join(OUT, `${name}.png`);
  await target.screenshot({ path: file, ...opts });
  saved.push(file);
  return file;
}

async function openPanel(ctx, where = '/showcase', viewport = DESKTOP) {
  const page = await ctx.newPage();
  await page.setViewportSize(viewport);
  // No "new" fade-ins or celebrations mid-shot: the dashboard skips them
  // when motion is reduced, so every run comes out the same.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`${base}${where}`);
  const sheet = page.locator('#sgd-panel-host aside.sheet');
  const tab = page.locator('#sgd-panel-host button.edge-tab');
  await tab.waitFor();
  await waitIdle(sheet);
  if ((await tab.getAttribute('aria-expanded')) !== 'true') await tab.click();
  await sheet.locator('.card').first().waitFor();
  await hideDev(page);
  await page.waitForTimeout(500);
  return { page, sheet, body: sheet.locator('.body') };
}

// The panel redraws when storage changes, which can detach an element
// between finding it and scrolling to it: retry.
async function scrollTo(locator) {
  for (let i = 0; i < 10; i++) {
    try {
      await locator.evaluate((el) => el.scrollIntoView({ block: 'start' }));
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 300));
    }
  }
  await locator.scrollIntoViewIfNeeded();
}

// Hide what only the dev build shows (the "DEV · Data: …" bar and the
// settings page's Developer section): the site shows the real product.
// Also hide the parent's "Message the teacher" envelope on Missing items:
// that feature is deliberately not promoted on the site.
const HIDE_DEV = '.dev-foot, .dev-row, .dev-only, a.dev-only, [data-act="email-teacher"] { display: none !important; }';
async function hideDev(page) {
  await page.evaluate((css) => {
    const add = (root) => {
      if (!root || root.querySelector('style[data-site-shots]')) return;
      const st = document.createElement('style');
      st.dataset.siteShots = '1';
      st.textContent = css;
      (root.head || root).appendChild(st);
    };
    add(document);
    add(document.querySelector('#sgd-panel-host')?.shadowRoot);
  }, HIDE_DEV);
}

async function waitIdle(sheet) {
  await sheet.getByText('Refreshing grades…').waitFor({ state: 'hidden', timeout: 30000 }).catch(() => {});
  await sheet.page().waitForTimeout(300);
}

// Phone frame: the screenshot inside a drawn phone (CSS only, no Apple
// artwork), saved with a transparent background.
let framer;
async function frame(file, name) {
  if (!framer) {
    framer = await chromium.launch({ channel: 'chromium' });
  }
  const page = await framer.newPage({ deviceScaleFactor: 1, viewport: { width: 1000, height: 1900 } });
  const src = `data:image/png;base64,${readFileSync(file).toString('base64')}`;
  await page.setContent(`<!doctype html><html><body style="margin:0;background:transparent">
    <div id="phone" style="display:inline-block;padding:28px;border-radius:118px;background:#1b1d22;box-shadow:inset 0 0 0 4px #3a3d44">
      <div style="position:relative;border-radius:92px;overflow:hidden;width:780px;height:1688px;background:#fff">
        <div style="height:${PHONE_STATUS * 2}px;background:#fff;font:600 30px -apple-system,system-ui,sans-serif;color:#111;display:flex;align-items:center;padding:14px 0 0 96px;box-sizing:border-box">4:42</div>
        <img src="${src}" style="display:block;width:780px;height:${1688 - PHONE_STATUS * 2}px">
        <div style="position:absolute;top:22px;left:50%;transform:translateX(-50%);width:250px;height:72px;border-radius:40px;background:#000"></div>
      </div>
    </div></body></html>`);
  await page.locator('img').evaluate((img) => img.decode());
  await save(page.locator('#phone'), name, { omitBackground: true });
  await page.close();
}

// The print sheet as a real sheet of paper, turned a little, on a desk
// (scripts/paper-scene.mjs).
async function paperShot(file, name) {
  if (!framer) framer = await chromium.launch({ channel: 'chromium' });
  const W = 900, H = 1040, SW = 700, SH = Math.round((SW * 11) / 8.5);
  const page = await framer.newPage({ deviceScaleFactor: SCALE, viewport: { width: W, height: H } });
  const src = `data:image/png;base64,${readFileSync(file).toString('base64')}`;
  await page.setContent(`<!doctype html><html><body style="margin:0;width:${W}px;height:${H}px;overflow:hidden;position:relative;background:${deskBackground()}">
    ${sheet(src, SW, { style: `left:${(W - SW) / 2}px;top:${(H - SH) / 2}px` })}</body></html>`);
  await page.locator('img').evaluate((img) => img.decode());
  await save(page, name);
  await page.close();
}

async function phoneShots(page, sheet, body, shots) {
  await page.setViewportSize(PHONE);
  await page.waitForTimeout(400);
  for (const [name, before] of shots) {
    if (before) await before();
    await body.evaluate((el) => { el.scrollTop = 0; });
    await page.waitForTimeout(250);
    const file = await save(page, `${name}-raw`);
    await frame(file, name);
  }
  await page.setViewportSize(DESKTOP);
  await page.waitForTimeout(300);
}

try {
  // ---------------- Parent ----------------
  {
    const { ctx, dir, worker, extId } = await launch();
    try {
      await setStorage(worker, {
        settings: { schoologyBase: base, showGoNoGo: true },
      });
      await login(ctx, 'parent');
      await refresh(ctx, extId, worker, 2);
      await seedUserData(worker, {
        // Sam: nothing missing for weeks until 11 days ago. Jamie: a shorter run earlier.
        dailyLog: {
          2000001: dailyLog((ago) => (ago <= 11 ? 1 : 0)),
          2000002: dailyLog((ago) => (ago >= 30 && ago <= 42 ? 0 : 2)),
        },
      });
      await refresh(ctx, extId, worker, 2); // records are worked out when a refresh saves

      // Hero: the dashboard open beside a Schoology course page.
      {
        const hero = await openPanel(ctx, '/showcase-grades', HERO);
        await waitIdle(hero.sheet);
        await hero.sheet.getByRole('tab', { name: 'Sam' }).click();
        await hero.sheet.locator('.card', { hasText: 'Sam Rivera' }).waitFor();
        await hero.page.waitForTimeout(400);
        await save(hero.page, 'desktop-hero');
        await hero.page.close();
      }

      const { page, sheet, body } = await openPanel(ctx);
      await waitIdle(sheet);

      // Sam: GO, with lots of good work.
      await sheet.getByRole('tab', { name: 'Sam' }).click();
      await sheet.locator('.card', { hasText: 'Sam Rivera' }).waitFor();
      await page.waitForTimeout(300);
      await save(page, 'parent-sam');

      // "Only what you can still turn in": Sam's name card (this week's bar,
      // pointing at its "done offline" part) down through Overdue and Due
      // soon, with the badges saying where each is turned in.
      {
        const card = sheet.locator('.card', { hasText: 'Sam Rivera' });
        const dueSec = sheet.locator('section.sec').filter({ has: page.locator('h2', { hasText: 'Due soon' }) });
        // A taller window, so Due soon fits without scrolling the panel.
        await page.setViewportSize({ width: DESKTOP.width, height: 1300 });
        await body.evaluate((el) => { el.scrollTop = 0; });
        await page.waitForTimeout(400);
        const passed = card.locator('.wk-part.passed');
        if (await passed.count()) await passed.hover();
        await page.waitForTimeout(300);
        const top = await card.boundingBox();
        const bottom = await dueSec.boundingBox();
        const pad = 12;
        await save(page, 'real-overdue', { clip: { x: top.x - pad, y: top.y - pad, width: top.width + 2 * pad, height: bottom.y + bottom.height - top.y + 2 * pad } });
        await page.mouse.move(0, 0);
        await page.setViewportSize(DESKTOP);
        await page.waitForTimeout(300);
      }

      // Buttons pictured in RELEASE_NOTES.md (docs/release-notes/), with a
      // little of the header around each.
      for (const [act, name] of [['print', 'print-button']]) {
        const b = await sheet.locator(`.head [data-act="${act}"]`).boundingBox();
        const pad = 5;
        const file = path.join(ROOT, 'docs', 'release-notes', `${name}.png`);
        mkdirSync(path.dirname(file), { recursive: true });
        await page.screenshot({ path: file, clip: { x: b.x - pad, y: b.y - pad, width: b.width + 2 * pad, height: b.height + 2 * pad } });
        saved.push(file);
      }

      // Sam's Records, further down.
      await scrollTo(sheet.locator('h2', { hasText: 'Records' }));
      await page.waitForTimeout(300);
      await save(page, 'records');


      // Grade chart for a class that went up since Q1.
      await body.evaluate((el) => { el.scrollTop = 0; });
      const bio = sheet.locator('.class', { hasText: 'Biology' });
      await bio.locator('button.class-toggle').click();
      await bio.locator('svg.gchart').waitFor();
      await scrollTo(bio);
      const hit = await bio.locator('svg.gchart .gc-hit').boundingBox();
      if (hit) await page.mouse.move(hit.x + hit.width * 0.8, hit.y + hit.height / 2);
      await page.waitForTimeout(300);
      await save(page, 'grade-chart');
      await bio.locator('button.class-toggle').click();

      // Jamie: NO-GO with Missing work.
      await body.evaluate((el) => { el.scrollTop = 0; });
      await sheet.getByRole('tab', { name: 'Jamie' }).click();
      await sheet.locator('.card', { hasText: 'Jamie Rivera' }).waitFor();
      await body.evaluate((el) => { el.scrollTop = 0; });
      await page.waitForTimeout(300);
      await save(page, 'parent-jamie');

      // Just Jamie's Hot off the press section (the past week's grades: 🔥,
      // green titles and a 😮 low grade), for the features page.
      // A taller window, and the section scrolled to just below the sticky
      // tabs, so none of it is covered.
      const hot = sheet.locator('section.sec').filter({ has: page.locator('h2', { hasText: 'Hot off the press' }) });
      await page.setViewportSize({ width: DESKTOP.width, height: 1300 });
      await scrollTo(hot);
      await body.evaluate((el) => { el.scrollTop -= 160; });
      await page.waitForTimeout(400);
      {
        const b = await hot.boundingBox();
        const pad = 12;
        await save(page, 'hot-off-the-press', { clip: { x: b.x - pad, y: b.y - pad, width: b.width + 2 * pad, height: b.height + 2 * pad } });
      }
      await page.setViewportSize(DESKTOP);
      await page.waitForTimeout(300);

      // Submitted, not graded yet: earlier work that was turned in and is
      // waiting for a grade. (Work marked turned in this week counts in the
      // week's bar instead, so nothing is ticked here.) Without that section
      // in the showcase data this shot is skipped and the old image stays.
      const waitingH = sheet.locator('h2', { hasText: 'Submitted, not graded yet' });
      if (await waitingH.count()) {
        for (let i = 0; i < 5; i++) {
          await scrollTo(waitingH);
          await page.waitForTimeout(400);
          if (await body.evaluate((el) => el.scrollTop > 0)) break;
        }
        await save(page, 'waiting-on-teacher');
      } else {
        console.warn('  ! skipped waiting-on-teacher.png: no "Submitted, not graded yet" section in the showcase data');
      }

      // Closed: just the tab at the page's edge, with each child's counts.
      // On a desktop-wide page the panel closes from that tab (the × shows
      // only on phones and narrow windows).
      await page.locator('#sgd-panel-host button.edge-tab').click();
      await page.waitForTimeout(500);
      await save(page, 'closed-tab');
      await page.locator('#sgd-panel-host button.edge-tab').click();
      await sheet.locator('.card').first().waitFor();
      await page.waitForTimeout(400);

      // Phone: Jamie then Sam.
      await phoneShots(page, sheet, body, [
        ['phone-parent-jamie', null],
        ['phone-parent-sam', async () => {
          await sheet.getByRole('tab', { name: 'Sam' }).click();
          await sheet.locator('.card', { hasText: 'Sam Rivera' }).waitFor();
        }],
      ]);
      await page.close();

      // Popup.
      const popup = await ctx.newPage();
      await popup.emulateMedia({ reducedMotion: 'reduce' });
      await popup.setViewportSize({ width: 400, height: 640 });
      await popup.goto(`chrome-extension://${extId}/popup/dashboard.html`);
      await popup.locator('.card').first().waitFor();
      await hideDev(popup);
      await popup.waitForTimeout(400);
      await save(popup, 'popup', { fullPage: true });
      await popup.close();

      // The print sheet for Jamie (Missing work, boxes to tick off): the
      // page the dashboard's Print button opens, without the print dialog.
      const jamieUid = await worker.evaluate(async () => {
        const all = await chrome.storage.local.get(null);
        const [, dashboards] = Object.entries(all).find(([k]) => k.startsWith('dashboards@')) || [null, {}];
        return Object.keys(dashboards).find((uid) => /^Jamie\b/.test(dashboards[uid].studentName || '')) || '';
      });
      const print = await ctx.newPage();
      await print.setViewportSize({ width: 900, height: 1200 });
      const q = new URLSearchParams({ site: new URL(base).origin, uid: jamieUid, auto: '0' });
      await print.goto(`chrome-extension://${extId}/popup/print.html?${q}`);
      await print.locator('.p-name').waitFor();
      await hideDev(print);
      await print.waitForTimeout(400);
      const flat = await save(print.locator('.paper'), 'print-sheet');
      await print.close();
      await paperShot(flat, 'print-paper');

      // New in 2.1. Sam gets a custom task (piano practice on Tuesdays and
      // Thursdays, the past ones ticked off), added only now so the shots
      // above stay as they were.
      await setUserKey(worker, 'myTasks', { 2000001: [{ id: 'piano', name: 'Piano practice', days: [2, 4], time: '19:00' }] });
      await setUserKey(worker, 'markedDone', { 2000001: ['mine:piano:2026-11-03', 'mine:piano:2026-11-05'] });
      {
        const { page: p2, sheet: s2, body: b2 } = await openPanel(ctx, '/showcase', { width: DESKTOP.width, height: 1500 });
        await waitIdle(s2);
        await s2.getByRole('tab', { name: 'Sam' }).click();
        await s2.locator('.card', { hasText: 'Sam Rivera' }).waitFor();
        await s2.locator('h2', { hasText: 'Due soon' }).waitFor();
        await p2.waitForTimeout(400);
        const crop = async (title, name) => {
          const sec = s2.locator('section.sec').filter({ has: p2.locator('h2', { hasText: title }) });
          await scrollTo(sec);
          await b2.evaluate((el) => { el.scrollTop -= 160; });
          await p2.waitForTimeout(400);
          const b = await sec.boundingBox();
          const pad = 12;
          await save(p2, name, { clip: { x: b.x - pad, y: b.y - pad, width: b.width + 2 * pad, height: b.height + 2 * pad } });
        };
        // Due soon with the custom task in it, and the Tests & projects section.
        await crop('Due soon', 'custom-task');
        await crop('Tests & projects', 'tests-projects');
        await p2.close();
      }

      // The calendar page: Sam's month.
      {
        const cal = await ctx.newPage();
        await cal.emulateMedia({ reducedMotion: 'reduce' });
        await cal.setViewportSize({ width: 1280, height: 900 });
        const cq = new URLSearchParams({ site: new URL(base).origin, uid: '2000001', view: 'month' });
        await cal.goto(`chrome-extension://${extId}/popup/calendar.html?${cq}`);
        await cal.locator('#cal .ev').first().waitFor();
        await hideDev(cal);
        await cal.waitForTimeout(400);
        await save(cal, 'calendar', { fullPage: true });
        await cal.close();
      }

      // Both kids printed on one sheet, as strips with a cut line.
      {
        const fam = await ctx.newPage();
        await fam.setViewportSize({ width: 900, height: 1200 });
        const fq = new URLSearchParams({ site: new URL(base).origin, uid: jamieUid, uids: `2000001,${jamieUid}`, auto: '0' });
        await fam.goto(`chrome-extension://${extId}/popup/print.html?${fq}`);
        await fam.locator('.paper').first().waitFor();
        await hideDev(fam);
        await fam.waitForTimeout(400);
        const strips = await save(fam.locator('.paper').first(), 'print-family-raw');
        await fam.close();
        await paperShot(strips, 'print-family');
      }

      // Settings page.
      const opts = await ctx.newPage();
      await opts.setViewportSize({ width: 1100, height: 900 });
      await opts.goto(`chrome-extension://${extId}/options/options.html`);
      await opts.locator('#grade-threshold').waitFor();
      await hideDev(opts);
      // Show the address families will see, not the mock server's.
      await opts.evaluate((host) => {
        const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let n = walk.nextNode(); n; n = walk.nextNode()) if (n.nodeValue.includes(host)) n.nodeValue = n.nodeValue.replace(host, 'app.schoology.com');
      }, new URL(base).host);
      await opts.waitForTimeout(500);
      await save(opts, 'settings', { fullPage: true });
      await opts.close();
    } finally {
      await ctx.close();
      rmSync(dir, { recursive: true, force: true });
    }
  }

  // ---------------- Student (Sam) ----------------
  {
    const { ctx, dir, worker, extId } = await launch();
    try {
      await setStorage(worker, {
        settings: { schoologyBase: base },
      });
      await login(ctx, 'student');
      await refresh(ctx, extId, worker, 1);
      await seedUserData(worker, { dailyLog: { '*': dailyLog((ago) => (ago <= 11 ? 1 : 0)) } });
      await refresh(ctx, extId, worker, 1);
      const { page, sheet, body } = await openPanel(ctx);
      await waitIdle(sheet);
      await save(page, 'student-sam');
      await phoneShots(page, sheet, body, [['phone-student-sam', null]]);
      await page.close();
    } finally {
      await ctx.close();
      rmSync(dir, { recursive: true, force: true });
    }
  }

  console.log(`Saved ${saved.length} images to ${path.relative(ROOT, OUT)}/:\n${saved.map((f) => `  ${path.basename(f)}`).join('\n')}`);
} finally {
  if (framer) await framer.close();
  await mock.close();
}

// Keep the raw (unframed) phone shots out of the published site.
if (!KEEP_RAW) for (const f of saved.filter((f) => f.endsWith('-raw.png'))) rmSync(f, { force: true });
writeFileSync(path.join(OUT, 'README.md'), '# Site screenshots\n\nGenerated by `npm run site:screenshots` (scripts/site-screenshots.mjs) from the made-up showcase data, with the date pinned (SHOWCASE_NOW). Do not edit by hand; never add real student data.\n');

// Don't leave a fake-clock build in dist/: rebuild the normal dev build.
execFileSync('node', [path.join(ROOT, 'scripts/build.mjs'), '--dev'], { stdio: 'ignore' });
