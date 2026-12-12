// Web feature suite: the calendar page (popup/calendar.html,
// src/calendar-view.js), opened from the dashboard's calendar button.
//
// The page is /__ext/popup/calendar.html on the mock's origin, so it shares
// the mock pages' storage (the shim: localStorage, keys sgd:<key>). The
// mock's work is dated October–November 2026, so the test moves the
// calendar there (‹ and the address's date) to see it; custom tasks are
// placed around the real today.
import { test } from 'node:test';
import {
  WAIT_PREFIX, clickDashboard, count, expectDashboard, freshStart, inDashboard, realClickDashboard, refreshNow,
  sessionSuite, signIn, skipReason, switchToNewWindow, text, useMock, waitForPanel,
} from './helpers.mjs';

const POPUP = '/__ext/popup/dashboard.html';
const CAL = '/__ext/popup/calendar.html';

// ---- Page-side readers (run by inDashboard as (root, q, ...args)) ----
// The items on one day: [[title, classes]] (classes without "ev").
const onDay = (root, q, key) => q(`.day[data-day="${key}"] .ev`).map((e) => [
  e.querySelector('.ev-title').textContent.trim(),
  [...e.classList].filter((c) => c !== 'ev').sort().join(' '),
]);
const pressed = (root, q, sel) => q(`${sel} [aria-pressed="true"]`).map((b) => b.textContent.trim());
const param = (root, q, name) => new URLSearchParams(location.search).get(name);
// The calendar at `query` (uid, view, date), keeping the page's own site.
async function goTo(browser, base, query) {
  const site = await browser.execute(() => new URLSearchParams(location.search).get('site'));
  await browser.url(`${base}${CAL}?${new URLSearchParams({ site, ...query })}`);
}

// Local YYYY-MM-DD, `delta` days from the page's today.
const dayFromToday = (browser, delta) => browser.execute((n) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}, delta);

async function openCalendar(browser, base) {
  const before = await browser.getWindowHandles();
  await realClickDashboard(browser, 'button[data-act="calendar"]');
  const handle = await switchToNewWindow(browser, before);
  await browser.waitUntil(async () => (await browser.getUrl()).startsWith(`${base}${CAL}?`), {
    timeout: 15_000, interval: 250, timeoutMsg: `${WAIT_PREFIX} the calendar button did not open ${CAL}`,
  });
  await expectDashboard(browser, count, 7, 'a week of days', { args: ['.cal.week .day'] });
  return handle;
}

async function studentCalendar({ browser, base }) {
  const see = (read, expected, message, ...args) => expectDashboard(browser, read, expected, message, { args });
  const main = await browser.getWindowHandle();
  await signIn(browser, base, 'student');
  await useMock(browser, base);
  await browser.url(`${base}/home`);
  await waitForPanel(browser, (t) => t !== null, { message: 'no panel: did the web build load?' });
  await refreshNow(browser, base);
  await browser.url(`${base}${POPUP}`);
  await see((root, q) => q('button[data-act="calendar"]')[0]?.getAttribute('aria-label') ?? null, (v) => /calendar/i.test(v || ''), 'calendar button in the header');

  await openCalendar(browser, base);
  const today = await dayFromToday(browser, 0);
  await see(text, 'My calendar', 'a student\'s heading', '#who');
  await see((root, q, k) => q(`.day.today[data-day="${k}"]`).length, 1, 'today outlined', today);
  await see(param, 'week', 'week in the address', 'view');
  await see(param, 'self', 'the student in the address', 'uid');
  await see(pressed, ['Week'], 'Week pressed', '.views');
  await see(count, 0, 'no kid tabs for a student', '.kids button');

  // Month: whole weeks; ‹ goes back a month; the address keeps it.
  await clickDashboard(browser, '.views button[data-view="month"]');
  await see(count, 1, 'month grid', '.cal.month');
  await see(param, 'month', 'month in the address', 'view');
  const monthTitle = await inDashboard(browser, text, '#title');
  await clickDashboard(browser, '#prev');
  await see(text, (t) => t && t !== monthTitle, 'a month back', '#title');
  await clickDashboard(browser, '#today');
  await see(text, monthTitle, 'Today comes back', '#title');

  // November 2026 (the mock's work): the missing essay, the overdue notes,
  // graded work with its percent; work turned in counts as done.
  await goTo(browser, base, { uid: 'self', view: 'month', date: '2026-11-03' });
  await see(text, 'November 2026', 'November', '#title');
  await see(onDay, [['Persuasive Essay Draft', 'big missing']], 'the essay is missing (and big work)', '2026-11-03');
  await see(onDay, (list) => list.some(([t, c]) => t === 'Primary Source Notes' && c === 'overdue'), 'the notes are overdue', '2026-11-11');
  await see(text, /\d+ missing/, 'counts name missing work', '#counts');
  // The address keeps the view: a reload shows the same month.
  await browser.refresh();
  await see(text, 'November 2026', 'November after a reload', '#title');
  await see(count, 1, 'still a month', '.cal.month');
  // October, by the arrow key: the quiz is done, with its percent.
  await browser.execute(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' })));
  await see(text, 'October 2026', 'ArrowLeft goes back a month', '#title');
  await see(onDay, [['Quadratics Quiz', 'big done']], 'the quiz is done (a test: big work)', '2026-10-20');
  await see((root, q) => q('.day[data-day="2026-10-20"] .ev-pct')[0]?.textContent.trim() ?? null, '60%', 'its percent');
  // An item links to its page in Schoology.
  await see((root, q) => q('.day[data-day="2026-10-20"] a.ev')[0]?.getAttribute('href') ?? null, (h) => typeof h === 'string' && h.startsWith(base), 'the quiz links to Schoology');

  // Custom tasks: added three days ago, every day, ticked off yesterday.
  const [threeAgo, yesterday, twoAgo] = [await dayFromToday(browser, -3), await dayFromToday(browser, -1), await dayFromToday(browser, -2)];
  const added = await browser.execute(() => { const d = new Date(); d.setDate(d.getDate() - 3); return `t${d.getTime().toString(36)}`; });
  await browser.execute((id, y) => {
    const key = (p) => Object.keys(localStorage).find((k) => k.startsWith(`sgd:${p}@`)) || Object.keys(localStorage).find((k) => k.startsWith('sgd:dashboards@')).replace('dashboards@', `${p}@`);
    localStorage.setItem(key('myTasks'), JSON.stringify({ self: [{ id, name: 'Piano, 15 min', days: [0, 1, 2, 3, 4, 5, 6] }] }));
    localStorage.setItem(key('markedDone'), JSON.stringify({ self: [`mine:${id}:${y}`] }));
  }, added, yesterday);
  await goTo(browser, base, { uid: 'self', view: 'month', date: yesterday });
  await see(onDay, [['Piano, 15 min', 'done task']], 'ticked off yesterday: done', yesterday);
  await see(onDay, [['Piano, 15 min', 'skipped task']], 'not ticked off the day before: faint', twoAgo);
  await see(onDay, [], 'nothing before it was added', await dayFromToday(browser, -4));
  if (threeAgo.slice(0, 7) === yesterday.slice(0, 7)) await see(onDay, [['Piano, 15 min', 'skipped task']], 'the day it was added', threeAgo);
  await goTo(browser, base, { uid: 'self', view: 'week' });
  await see(onDay, [['Piano, 15 min', 'open task']], 'coming up today', today);
  await see((root, q, k) => q(`.day[data-day="${k}"] .ev .ev-sub`)[0]?.textContent.trim() ?? null, 'Custom task', 'named a custom task', today);

  await browser.closeWindow();
  await browser.switchToWindow(main);
}

async function parentCalendar({ browser, base }) {
  const see = (read, expected, message, ...args) => expectDashboard(browser, read, expected, message, { args });
  const main = await browser.getWindowHandle();
  await signIn(browser, base, 'parent');
  await useMock(browser, base);
  await browser.url(`${base}/home`);
  await waitForPanel(browser, (t) => t !== null, { message: 'no panel: did the web build load?' });
  await refreshNow(browser, base);
  await browser.url(`${base}${POPUP}`);
  await clickDashboard(browser, '[role="tab"]', { hasText: 'Jamie' });
  await see((root, q) => q('[role="tab"][aria-selected="true"]')[0]?.textContent.trim() ?? null, (t) => /Jamie/.test(t || ''), 'Jamie picked');

  // The calendar opens for the child in view, with a tab per child.
  await openCalendar(browser, base);
  await see(text, "Jamie's calendar", "Jamie's calendar", '#who');
  await see((root, q) => q('.kids button').map((b) => b.textContent.trim()), ['Sam', 'Jamie'], 'a tab per child');
  await see(pressed, ['Jamie'], 'Jamie pressed', '.kids');
  const jamie = await inDashboard(browser, param, 'uid');
  await clickDashboard(browser, '.kids button', { hasText: 'Sam' });
  await see(text, "Sam's calendar", "Sam's calendar", '#who');
  await see(param, (u) => u && u !== jamie, 'Sam in the address', 'uid');
  // Sam's essay, in November: turned in (waiting on the teacher), so done.
  await goTo(browser, base, { uid: await inDashboard(browser, param, 'uid'), view: 'month', date: '2026-11-03' });
  await see(onDay, (list) => list.some(([t, c]) => t === 'Persuasive Essay Draft' && /\bdone\b/.test(c)), "Sam's essay turned in: done", '2026-11-03');
  await browser.closeWindow();
  await browser.switchToWindow(main);
}

test('calendar page', { skip: skipReason(), timeout: 360_000 }, async (t) => {
  await sessionSuite(t, [
    ['calendar: a student moves by week and month, sees where work stands, and custom tasks by day', studentCalendar],
    ['calendar: a parent opens it for the child in view and switches children', parentCalendar],
  ], { before: freshStart });
});
