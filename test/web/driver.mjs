// driver.mjs — starting and keeping a browser session for the web feature
// suite (test/web/*.web.mjs): which browser (BROWSER), its capabilities,
// retrying a session/driver error once in a fresh session, and the mock
// server each session talks to. Page helpers (signing in, reading and
// clicking the dashboard) are in helpers.mjs, which exports these too.
//
//
// The suite runs the extension's real code as a web app (npm run build:web →
// dist-web/, served by the mock server at /__ext/ and added to every mock
// page) in a real browser driven by webdriverio:
//   npm run test:web            Chrome (headless)
//   npm run test:web:firefox    Firefox (headless)
//   npm run test:safari         Safari (macOS; safaridriver)
//   npm run test:iphone         an iPhone: Playwright's WebKit with its
//                               iPhone profile, through the small webdriverio
//                               stand-in in phone-browser.mjs
// One browser session per test file. A session/driver error (never a failed
// assertion) is retried once in a fresh session, and the retry is logged.
import { execFile } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { startServer } from '../mock-server/server.js';

const run = promisify(execFile);
const WEB_EXT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../dist-web');

export const BROWSER = process.env.BROWSER || 'chrome';
// BROWSER_VERSION=stable (optional): webdriverio downloads that browser
// instead of using the installed one, e.g. when the installed Firefox has a
// half-applied update and hangs at start under geckodriver.
const BROWSER_VERSION = process.env.BROWSER_VERSION || '';
export const HAS_WEB_BUILD = existsSync(path.join(WEB_EXT, 'background.js'));
const HAS_PLAYWRIGHT_WEBKIT = BROWSER !== 'iphone' || await import('@playwright/test').then(({ webkit }) => existsSync(webkit.executablePath())).catch(() => false);

// The DEV footer's build stamp of dist-web/ ("11/21 19:48", formatted as
// dashboard-view.js does). A panel with another stamp is a real extension
// loaded in the browser (e.g. a Safari temporary extension), whose content
// script also runs on localhost and replaces the web build's panel.
function webBuildStamp() {
  try {
    const v = JSON.parse(readFileSync(path.join(WEB_EXT, 'manifest.json'), 'utf8')).version_name || '';
    return v.includes('-dev.') ? v.split('-dev.')[1].replace(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2}).*$/, '$2/$3 $4:$5') : '';
  } catch {
    return '';
  }
}
export const WEB_STAMP = HAS_WEB_BUILD ? webBuildStamp() : '';

// false, or why this suite can't run here (for node:test's `skip`).
export function skipReason() {
  if (!HAS_WEB_BUILD) return 'no dist-web/: run npm run build:web first';
  if (BROWSER === 'safari' && process.platform !== 'darwin') return 'Safari runs only on macOS';
  if (BROWSER === 'iphone' && !HAS_PLAYWRIGHT_WEBKIT) return 'no Playwright WebKit: run npx playwright install webkit';
  return false;
}

// Tests that need a desktop window (its size set, docking beside the page)
// skip on a phone with this reason.
export const NOT_ON_PHONE = BROWSER === 'iphone' ? 'needs a desktop window, which a phone does not have' : false;
// Tests of the phone layout run only on BROWSER=iphone.
export const ONLY_ON_PHONE = BROWSER === 'iphone' ? false : 'phone layout: runs with BROWSER=iphone (npm run test:iphone)';

export function capabilitiesFor(browser) {
  switch (browser) {
    case 'chrome':
      // Headless Chrome's screen is 800×600 unless told otherwise: the panel
      // would take it for a phone (short side ≤ 600) and draw its phone sheet.
      return { browserName: 'chrome', 'goog:chromeOptions': { args: ['--headless=new', '--window-size=1280,900', '--screen-info={1920x1080}'] } };
    case 'firefox':
      return { browserName: 'firefox', 'moz:firefoxOptions': { args: ['-headless', '-width=1280', '-height=900'] } };
    case 'safari':
      return { browserName: 'safari' };
    default:
      throw new Error(`unknown BROWSER ${browser} (chrome, firefox, safari or iphone)`);
  }
}

// Every wait in this suite puts this prefix on its timeout message, so its
// timeouts are never mistaken for driver errors (the message may quote panel
// text, which could contain anything).
export const WAIT_PREFIX = '[web-wait]';

// A driver/session problem (worth one retry in a fresh session), as opposed
// to a failed assertion or a waitUntil timeout (a real failure: retrying it
// would hide a browser bug).
const SESSION_ERROR = [
  /session not created/i,
  /could not create a session/i,
  /timed out while connecting to a Safari instance/i,
  /invalid session id/i,
  /\bECONNREFUSED\b/,
  /\bECONNRESET\b/,
  // A WebDriver command that got no answer within connectionRetryTimeout.
  /\bETIMEDOUT\b/,
  /Request timed out!/,
];
export function isSessionError(err) {
  if (!err || typeof err !== 'object') return false;
  if (err.name === 'AssertionError' || err.code === 'ERR_ASSERTION') return false;
  const message = String(err.message || '');
  if (message.includes(WAIT_PREFIX) || /waitUntil condition timed out/i.test(message)) return false;
  if (/^(SessionNotCreatedError|InvalidSessionIdError)$/.test(err.name || '')) return true;
  const text = `${err.message || ''} ${err.code || ''} ${err.cause?.message || ''} ${err.cause?.code || ''}`;
  return SESSION_ERROR.some((re) => re.test(text));
}

async function safariRunning() {
  try {
    await run('pgrep', ['-x', 'Safari']);
    return true;
  } catch {
    return false;
  }
}

// safaridriver can't attach to a Safari the user started: new sessions time
// out while connecting to it. Only that error, with a Safari running, is a
// reason to quit Safari; any other session error just retries.
const SAFARI_CONNECT_TIMEOUT = [/timed out while connecting to a Safari instance/i, /Request timed out!/i];
export function shouldQuitSafari(err, safariIsRunning) {
  if (!safariIsRunning || !isSessionError(err)) return false;
  const text = `${err.message || ''} ${err.cause?.message || ''}`;
  return SAFARI_CONNECT_TIMEOUT.some((re) => re.test(text));
}

// Quit Safari and wait (up to 20 s) for it to exit.
async function quitSafari() {
  await run('osascript', ['-e', 'quit app "Safari"'], { timeout: 10_000 }).catch(() => {});
  const until = Date.now() + 20_000;
  while (Date.now() < until && (await safariRunning())) await new Promise((r) => setTimeout(r, 500));
  if (await safariRunning()) console.log('[web] WARNING: asked Safari to quit, but it is still running after 20 s; retrying anyway');
  else console.log('[web] quit Safari so safaridriver can start its own');
}

// A new session's window, made current and answering. Safari has been seen
// to start a session whose current window is gone ("no such window" on the
// first command, the previous session's windows still closing): attempt()
// counts any failure here as a failed session start, so it gets the one
// logged retry. (A "no such window" later in a test is never retried: it
// may be a real bug, such as closing the wrong window.)
export async function readyWindow(browser) {
  const [handle] = await browser.getWindowHandles();
  if (!handle) throw new Error('the new session has no window');
  await browser.switchToWindow(handle);
  await browser.getUrl();
  return handle;
}

// A browser session: webdriverio's, or on BROWSER=iphone the stand-in in
// phone-browser.mjs.
async function startBrowser() {
  if (BROWSER === 'iphone') {
    const { phoneBrowser } = await import('./phone-browser.mjs');
    return phoneBrowser();
  }
  const { remote } = await import('webdriverio');
  // WebDriver classic in every browser (Safari has nothing else): with
  // WebDriver BiDi, webdriverio's execute never answers in a window the page
  // opened (window.open, as the print page is), seen in Chrome.
  const capabilities = { 'wdio:enforceWebDriverClassic': true, ...capabilitiesFor(BROWSER), ...(BROWSER_VERSION && { browserVersion: BROWSER_VERSION }) };
  // No retries inside webdriverio: withSession's one logged retry is the
  // only one, and a hung session start fails within a minute. Note that
  // connectionRetryTimeout also caps EVERY WebDriver command at 60 s.
  return remote({
    logLevel: 'error',
    connectionRetryCount: 0,
    connectionRetryTimeout: 60_000,
    capabilities,
  });
}

async function attempt(fn, opts, n) {
  const mock = await startServer(0, { webExt: WEB_EXT, delayMs: opts.delayMs || 0 });
  // Use localhost (not 127.0.0.1): the DEV build's host permission and
  // content-script match are for localhost.
  const base = `http://localhost:${mock.port}`;
  let browser;
  try {
    try {
      browser = await startBrowser();
      await readyWindow(browser);
    } catch (e) {
      // webdriver rewrites session-start failures into plain Errors ("Unable
      // to connect…", "Request timed out!…"); any of them is a session error.
      throw Object.assign(new Error(`Could not create a session: ${e.message}`), { name: 'SessionNotCreatedError', cause: e });
    }
    await fn({ browser, base, mock, attempt: n });
  } finally {
    if (browser) await browser.deleteSession().catch(() => {});
    await mock.close();
  }
}

// The GitHub Actions annotation for a rerun (shown on the PR's checks page,
// so a rerun is visible on a green check), or null outside Actions.
export function rerunWarning(inActions, file, message) {
  if (!inActions) return null;
  const esc = (s) => String(s).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
  return `::warning title=web suite rerun::${esc(`${path.basename(file || 'web suite')}: ${message}`)}`;
}

// Start the mock (serving dist-web/), open a browser session, run
// fn({ browser, base, mock, attempt }), and always close both. attempt is 1,
// or 2 on the one retry. opts.delayMs delays the mock's grade answers.
export async function withSession(fn, opts = {}) {
  try {
    await attempt(fn, opts, 1);
  } catch (err) {
    if (!isSessionError(err)) throw err;
    console.log(`[web] session error, retrying once: ${err.message}`);
    const warning = rerunWarning(process.env.GITHUB_ACTIONS, process.argv[1], err.message);
    if (warning) console.log(warning);
    if (BROWSER === 'safari' && shouldQuitSafari(err, await safariRunning())) await quitSafari();
    await attempt(fn, opts, 2);
  }
}

// Start a scenario signed out, with empty storage (sessionSuite's before).
export async function freshStart({ browser, base }) {
  await browser.url(`${base}/login`);
  await browser.deleteCookies();
  await browser.execute(() => localStorage.clear());
}

// What a scenario's error means: 'rerun' (a session/driver error on the
// first attempt: the whole file runs again in a fresh session) or 'fail'
// (a failed assertion or wait, or any error on the retry).
export function scenarioOutcome(err, attemptNo) {
  return attemptNo === 1 && isSessionError(err) ? 'rerun' : 'fail';
}

// Run a file's scenarios as node:test subtests of `t`, all in one browser
// session (Safari allows one at a time). scenarios: [[name, fn(session)]].
// before(session) runs at the start of each one. A session/driver error in
// any scenario marks that subtest skipped ("rerun"), stops this attempt and
// reruns every scenario once in a fresh session (withSession logs it); a
// failed assertion or [web-wait] fails its subtest as usual, never rerun.
// opts.withSession is for unit tests.
export async function sessionSuite(t, scenarios, { before = async () => {}, withSession: run = withSession, ...opts } = {}) {
  await run(async (session) => {
    let rerun = null;
    for (const [name, fn] of scenarios) {
      await t.test(name, async (st) => {
        try {
          await before(session);
          await fn(session);
        } catch (err) {
          if (scenarioOutcome(err, session.attempt) !== 'rerun') throw err;
          rerun = err;
          st.skip(`session error, rerunning the file in a fresh session: ${err.message}`);
        }
      });
      if (rerun) throw rerun;
    }
  }, opts);
}
