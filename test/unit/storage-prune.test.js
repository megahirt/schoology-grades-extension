// Forgetting people not signed in for a while (storage.js, pruneStaleUsers):
// on a shared laptop, one child's grades don't stay forever.
import { describe, it, expect, beforeEach } from 'vitest';
import { storageSet, storageGet, setUser, scopeOf, pruneStaleUsers, __clearMemoryStore } from '../../extension/src/storage.js';

const APP = 'https://app.schoology.com';
const day = (iso) => new Date(`${iso}T12:00:00Z`);

describe('pruneStaleUsers', () => {
  beforeEach(() => __clearMemoryStore());

  it('dates people the first time it sees them, and forgets them after 90 days unless they are the one shown', async () => {
    await storageSet('dashboards', { a: 1 }, scopeOf(APP, '11'));
    await storageSet('records', { r: 1 }, scopeOf(APP, '11'));
    await storageSet('dashboards', { b: 1 }, scopeOf(APP, '22'));
    await storageSet('user', { uid: '22', signedOut: false }, APP);

    // First run: nobody is forgotten, the old user is dated today.
    expect(await pruneStaleUsers({ now: day('2026-01-01') })).toEqual([]);
    expect(await storageGet('usersSeen')).toEqual({ [`${APP}#11`]: '2026-01-01' });

    // 89 days later: still kept.
    expect(await pruneStaleUsers({ now: day('2026-03-31') })).toEqual([]);
    expect(await storageGet('dashboards', null, scopeOf(APP, '11'))).toEqual({ a: 1 });

    // Past 90 days: user 11's keys go; user 22 (shown now) stays.
    expect(await pruneStaleUsers({ now: day('2026-04-05') })).toEqual([`${APP}#11`]);
    expect(await storageGet('dashboards', null, scopeOf(APP, '11'))).toBe(null);
    expect(await storageGet('records', null, scopeOf(APP, '11'))).toBe(null);
    expect(await storageGet('dashboards', null, scopeOf(APP, '22'))).toEqual({ b: 1 });
    expect(await storageGet('usersSeen')).toEqual({});
  });

  it('signing in dates the person, so a returning user is kept', async () => {
    await storageSet('dashboards', { a: 1 }, scopeOf(APP, '11'));
    await setUser({ uid: '11', signedOut: false }, APP);
    const seen = await storageGet('usersSeen');
    expect(Object.keys(seen)).toEqual([`${APP}#11`]);
    await setUser({ uid: '22', signedOut: false }, APP);
    // Someone else is shown now; 11 was seen today, so nothing goes.
    expect(await pruneStaleUsers()).toEqual([]);
    expect(await storageGet('dashboards', null, scopeOf(APP, '11'))).toEqual({ a: 1 });
  });
});
