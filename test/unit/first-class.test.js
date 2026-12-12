// first-class.test.js — the first class opens once per browser session
// (src/first-class.js, asked by the dashboard through the background).
import { describe, it, expect } from 'vitest';
import { firstClassOnce } from '../../extension/src/first-class.js';

// A stand-in for browser.storage.session: one browser session's storage.
function sessionArea() {
  const data = {};
  return {
    data,
    get: async (key) => (key in data ? { [key]: data[key] } : {}),
    set: async (items) => { Object.assign(data, items); },
  };
}

describe('firstClassOnce', () => {
  it('yes the first time in a browser session, then no', async () => {
    const take = firstClassOnce(sessionArea());
    expect(await take()).toBe(true);
    expect(await take()).toBe(false);
    expect(await take()).toBe(false);
  });
  it('the background waking up again in the same session still says no (it is kept in the session area)', async () => {
    const area = sessionArea();
    expect(await firstClassOnce(area)()).toBe(true);
    expect(await firstClassOnce(area)()).toBe(false);
  });
  it('a new browser session (or an update, which empties the session area) says yes again', async () => {
    expect(await firstClassOnce(sessionArea())()).toBe(true);
    expect(await firstClassOnce(sessionArea())()).toBe(true);
  });
  it('dashboards asking at once (tabs coming back after a restart): only one gets yes', async () => {
    const take = firstClassOnce(sessionArea());
    const answers = await Promise.all([take(), take(), take(), take()]);
    expect(answers.filter(Boolean)).toHaveLength(1);
  });
  it('no session area (older Safari): remembered while the background runs', async () => {
    const take = firstClassOnce(undefined);
    expect(await take()).toBe(true);
    expect(await take()).toBe(false);
  });
  it('a storage error says no, and later questions still get answers', async () => {
    let fail = true;
    const area = sessionArea();
    const flaky = { get: async (k) => { if (fail) throw new Error('boom'); return area.get(k); }, set: area.set };
    const take = firstClassOnce(flaky);
    expect(await take()).toBe(false);
    fail = false;
    expect(await take()).toBe(true);
  });
});
