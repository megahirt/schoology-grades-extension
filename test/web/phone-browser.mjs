// BROWSER=iphone: the feature suite on an iPhone, in Playwright's WebKit
// (Mobile Safari's engine) with Playwright's iPhone profile: the iPhone's
// screen, touch, user agent and zoom, so a page without a mobile layout
// (Schoology) is laid out 980 px wide and zoomed out, as on a real iPhone.
//
// safaridriver can't drive Safari in the iOS Simulator here (no session
// host is offered), so this is the iPhone run. It is WebKit, not Safari
// itself: Safari's own UI (the address bar, the extension) isn't in it.
//
// The suite is written for webdriverio. phoneBrowser() returns an object with
// the part of webdriverio's browser API the suite uses, run by Playwright, so
// the test files are the same for every browser.
import { devices, webkit } from '@playwright/test';

// The newest iPhone in Playwright's device list (or PHONE=… to pick one).
export const PHONE = process.env.PHONE || 'iPhone 17';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Source for running a webdriverio-style script in the page: a function is
// called with the args (as webdriverio does); a string is a function body
// that reads them from `arguments`. A returned Promise is awaited.
function script(fn) {
  return typeof fn === 'function' ? `return (${fn}).apply(null, arguments);` : String(fn);
}

export async function phoneBrowser() {
  const profile = devices[PHONE];
  if (!profile) throw new Error(`no Playwright device "${PHONE}"`);
  const pw = await webkit.launch();
  const context = await pw.newContext({ ...profile });
  // Window handles: one per page, in the order they opened.
  const handles = new Map();
  let next = 1;
  const track = (page) => {
    const id = `phone-${next++}`;
    handles.set(id, page);
    page.on('close', () => handles.delete(id));
    return id;
  };
  context.on('page', (page) => { if (![...handles.values()].includes(page)) track(page); });
  let current = await context.newPage();
  if (![...handles.values()].includes(current)) track(current);
  const handleOf = (page) => [...handles].find(([, p]) => p === page)?.[0] ?? null;

  // A pointer action chain (only what the suite uses: move to a viewport
  // point, then optionally press and release). On a phone a press and
  // release is a tap.
  function action() {
    const steps = [];
    const chain = {
      move({ x, y }) { steps.push(['move', x, y]); return chain; },
      down() { steps.push(['down']); return chain; },
      up() { steps.push(['up']); return chain; },
      async perform() {
        let at = null;
        const taps = steps.some(([s]) => s === 'down');
        for (const [s, x, y] of steps) {
          if (s === 'move') {
            at = { x, y };
            if (!taps) await current.mouse.move(x, y);
          }
        }
        if (taps && at) {
          // The suite's points are the page's (getBoundingClientRect); a tap's
          // are the screen's. On a zoomed-out page (Schoology, about 0.4) they
          // differ: measured, a tap at screen point p lands at page point
          // p / scale + the visual viewport's offset.
          const { scale, left, top } = await current.evaluate(() => ({
            scale: visualViewport.scale, left: visualViewport.offsetLeft, top: visualViewport.offsetTop,
          }));
          await current.touchscreen.tap((at.x - left) * scale, (at.y - top) * scale);
        }
      },
    };
    return chain;
  }

  const browser = {
    isPhone: true,
    async url(u) { await current.goto(u); },
    async getUrl() { return current.url(); },
    async refresh() { await current.reload(); },
    async execute(fn, ...args) {
      return current.evaluate(([src, a]) => new Function(src).apply(null, a), [script(fn), args]);
    },
    async executeAsync(fn, ...args) {
      return current.evaluate(([src, a]) => new Promise((done) => new Function(src).apply(null, [...a, done])), [script(fn), args]);
    },
    // webdriverio's waitUntil: poll until the condition is truthy. An error in
    // the condition fails the wait at once (so a [web-wait] error stays one),
    // except a page navigating away mid-script, which is asked again.
    async waitUntil(cond, { timeout = 5_000, interval = 100, timeoutMsg } = {}) {
      const until = Date.now() + timeout;
      for (;;) {
        let v;
        try {
          v = await cond();
        } catch (err) {
          // The page navigated mid-script: not an answer yet, ask again.
          if (!/Execution context was destroyed|navigation/i.test(String(err?.message))) throw err;
        }
        if (v) return v;
        if (Date.now() >= until) {
          const msg = typeof timeoutMsg === 'function' ? timeoutMsg() : timeoutMsg;
          throw new Error(msg || `waitUntil condition timed out after ${timeout}ms`);
        }
        await sleep(interval);
      }
    },
    async deleteCookies() { await context.clearCookies(); },
    async keys(key) { await current.keyboard.press(key); },
    action,
    async getWindowHandles() { return [...handles.keys()]; },
    async getWindowHandle() { return handleOf(current); },
    async switchToWindow(h) {
      const page = handles.get(h);
      if (!page) throw new Error(`no such window: ${h}`);
      current = page;
      await page.bringToFront();
    },
    async createWindow() {
      const page = await context.newPage();
      return { handle: handleOf(page) || track(page), type: 'window' };
    },
    async closeWindow() {
      await current.close();
      return [...handles.keys()];
    },
    async getWindowRect() {
      const v = current.viewportSize();
      return { x: 0, y: 0, width: v?.width ?? 0, height: v?.height ?? 0 };
    },
    async setWindowSize() {
      throw new Error('a phone has no window size to set (BROWSER=iphone): skip this test on a phone');
    },
    async deleteSession() { await pw.close(); },
  };
  return browser;
}
