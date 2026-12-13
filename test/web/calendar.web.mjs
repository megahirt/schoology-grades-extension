// Web feature suite: the calendar page (popup/calendar.html,
// src/calendar-view.js), opened from the dashboard's Open calendar button.
//
// The page is /__ext/popup/calendar.html on the mock's origin, so it shares
// the mock pages' storage (the shim: localStorage, keys sgd:<key>). The
// mock's work is dated October–November 2026, so the test moves the
// calendar there (‹ and the address's date) to see it; custom tasks are
// placed around the real today.
import { test } from 'node:test';
import { BROWSER } from './driver.mjs';
import {
  WAIT_PREFIX, clickDashboard, count, expectDashboard, freshStart, hoverDashboard, inDashboard, realClickDashboard, refreshNow,
  sessionSuite, signIn, skipReason, switchToNewWindow, text, useMock, waitForPanel,
} from './helpers.mjs';

const POPUP = '/__ext/popup/dashboard.html';
const CAL = '/__ext/popup/calendar.html';

// ---- Page-side readers (run by inDashboard as (root, q, ...args)) ----
// The items on one day: [[title, classes]] (classes without "ev").
const onDay = (root, q, key) => q(`.day[data-day="${key}"] .ev`).map((e) => [
  e.querySelector('.ev-title').textContent.trim(),
  [...e.classList].filter((c) => c !== 'ev' && !/^c(\d+|task)$/.test(c)).sort().join(' '),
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

// Gives the student one custom task, every day, added `addedDaysAgo` days
// ago; `doneOn`: days it was ticked off.
async function putTask(browser, name, addedDaysAgo, doneOn = [], copies = 1) {
  const id = await browser.execute((n) => { const d = new Date(); d.setDate(d.getDate() - n); return `t${d.getTime().toString(36)}`; }, addedDaysAgo);
  await browser.execute((taskId, taskName, days, n) => {
    const key = (p) => Object.keys(localStorage).find((k) => k.startsWith(`sgd:${p}@`)) || Object.keys(localStorage).find((k) => k.startsWith('sgd:dashboards@')).replace('dashboards@', `${p}@`);
    localStorage.setItem(key('myTasks'), JSON.stringify({ self: Array.from({ length: n }, (_, i) => ({ id: i ? `t${(parseInt(taskId.slice(1), 36) - i).toString(36)}` : taskId, name: i ? `${taskName} ${i + 1}` : taskName, days: [0, 1, 2, 3, 4, 5, 6] })) }));
    localStorage.setItem(key('markedDone'), JSON.stringify({ self: days.map((y) => `mine:${taskId}:${y}`) }));
  }, id, name, doneOn, copies);
}

async function openCalendar(browser, base, button = '.mini-open') {
  const before = await browser.getWindowHandles();
  await realClickDashboard(browser, button);
  const handle = await switchToNewWindow(browser, before);
  await browser.waitUntil(async () => (await browser.getUrl()).startsWith(`${base}${CAL}?`), {
    timeout: 15_000, interval: 250, timeoutMsg: `${WAIT_PREFIX} Open calendar did not open ${CAL}`,
  });
  await expectDashboard(browser, count, 5, 'a school week of days', { args: ['.cal.week .grid > .day'] });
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
  await see(count, 0, 'no calendar button in the header: Open calendar is in the Calendar section', '.head button[data-act="calendar"]');
  await see(text, 'Open calendar', 'the Calendar section\'s Open calendar button', '.mini-open');

  await openCalendar(browser, base);
  const today = await dayFromToday(browser, 0);
  await see(text, 'My calendar', 'a student\'s heading', '#who');
  // Monday to Friday; the weekend (no work on it this week) isn't shown.
  await see((root, q) => q('.cal.week .grid > .day').map((e) => new Date(`${e.dataset.day}T12:00`).getDay()), [1, 2, 3, 4, 5], 'Monday to Friday');
  await see(count, 0, 'no Weekend strip with nothing on the weekend', '.weekend-strip');
  const weekendToday = await browser.execute(() => new Date().getDay() % 6 === 0);
  await see((root, q, k) => q(`.day.today[data-day="${k}"]`).length, weekendToday ? 0 : 1, weekendToday ? 'today is on the weekend: not shown' : 'today outlined', today);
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
  // November 2026 starts on a Sunday: no row of only October's weekdays.
  await see((root, q) => q('.cal.month .grid > .day').map((e) => e.dataset.day)[0], '2026-11-02', 'the month starts with Nov 2');
  await see((root, q) => q('#close-btn')[0]?.textContent.trim() ?? null, 'Close', 'a Close button, as on Settings');
  await see(onDay, [['Persuasive Essay Draft', 'missing project']], 'the essay (a project) is missing: red', '2026-11-03');
  await see(onDay, (list) => list.some(([t, c]) => t === 'Primary Source Notes' && c === 'overdue'), 'the notes are overdue', '2026-11-11');
  await see(text, /\d+ missing/, 'counts name missing work', '#counts');
  // Missing work has Schoology's Missing icon, overdue work 😬; the key shows both.
  const mark = (root, q, k, title) => q(`.day[data-day="${k}"] .ev`).find((e) => e.textContent.includes(title))?.querySelector('.ev-mark').innerHTML ?? null;
  await see(mark, (h) => /<img class="missing-icon"/.test(h || ''), 'the Missing icon', '2026-11-03', 'Persuasive Essay Draft');
  await see(mark, '😬', 'the overdue emoji', '2026-11-11', 'Primary Source Notes');
  // The key: a color per class, then what the text shows; no icons.
  await see((root, q) => q('#legend .key').map((e) => e.textContent.trim()).slice(-3), ['Missing / Overdue', 'Test', 'Project'], 'the key ends with the fills (no struck-through Done)');
  // Missing and overdue work is filled light red, like its key chip.
  if (BROWSER === 'chrome') {
    await see((root, q) => {
      const red = getComputedStyle(q('#legend .key.missing')[0]).backgroundColor;
      const late = q('.cal .ev.missing, .cal .ev.overdue');
      return late.length > 0 && red === 'rgb(254, 226, 226)' && late.every((e) => getComputedStyle(e).backgroundColor === red);
    }, true, 'missing and overdue filled light red');
  }
  await see((root, q) => q('#legend .key').length, (n) => n > 4, 'a key entry per class');
  await see((root, q) => q('#legend img').length + (/😬|✓/.test(q('#legend')[0].textContent) ? 1 : 0), 0, 'no icons in the key');
  // Every item's color is one of the classes' in the key, and no class name shows on an item.
  await see((root, q) => {
    const keys = new Set(q('#legend .key').map((e) => [...e.classList].find((c) => /^c\d+$/.test(c))).filter(Boolean));
    return q('.cal .ev').every((e) => [...e.classList].some((c) => keys.has(c)));
  }, true, 'items in their class\'s color');
  await see((root, q) => q('.cal .ev-sub').length, 0, 'no class names on items');
  // Items are white with black text, the class's color only the bar on the
  // left (as in the key); tests and projects have their own fill, as in the key.
  if (BROWSER === 'chrome') {
    await see((root, q) => {
      const keyBar = (c) => { const k = q(`#legend .key.${c}`)[0]; return k ? getComputedStyle(k).borderLeftColor : null; };
      const evs = q('.cal.month .ev').filter((e) => !e.matches('.task, .missing, .overdue')); // those are light red
      const big = evs.filter((e) => e.matches('.test, .project'));
      const plain = evs.filter((e) => !e.matches('.test, .project'));
      const cls = (e) => [...e.classList].find((c) => /^c\d+$/.test(c));
      return [
        plain.length > 0 && plain.every((e) => getComputedStyle(e).backgroundColor === 'rgb(255, 255, 255)'),
        big.every((e) => getComputedStyle(e).backgroundColor === getComputedStyle(q(`#legend .key.${e.matches('.test') ? 'test' : 'project'}`)[0]).backgroundColor),
        evs.every((e) => getComputedStyle(e).borderLeftColor === keyBar(cls(e))),
        evs.filter((e) => !e.matches('.missing, .overdue')).every((e) => getComputedStyle(e.querySelector('.ev-title')).color === 'rgb(31, 41, 51)'),
      ];
    }, [true, true, true, true], 'white items with the class bar and black text; tests and projects in the key\'s fill');
  }
  // Print: the month on one landscape page, without the buttons.
  await browser.execute(() => { window.__printed = 0; window.print = () => { window.__printed += 1; }; });
  await see((root, q) => q('#print')[0]?.textContent.trim() ?? null, (t) => /Print/.test(t || ''), 'a Print button');
  await clickDashboard(browser, '#print');
  await see(() => window.__printed, 1, 'Print prints');
  await browser.execute(() => window.dispatchEvent(new Event('beforeprint')));
  await see(() => document.documentElement.classList.contains('printing'), true, 'laid out for printing');
  await see((root, q) => ['#print', '#close-btn', '#prev', '.views'].map((sel) => getComputedStyle(q(sel)[0]).display), ['none', 'none', 'none', 'none'], 'no buttons on paper');
  await see((root, q) => q('.cal .ev').length > 0 && q('#legend .key').length > 0, true, 'the month and its key are on it');
  // A box to tick by pencil before each piece of work not done yet.
  await see((root, q) => {
    const shownBox = (e) => { const b = e.querySelector('.ev-box'); return Boolean(b && getComputedStyle(b).display !== 'none' && b.offsetWidth > 0); };
    const evs = q('.cal .ev');
    return [evs.filter((e) => !e.matches('.done')).every(shownBox), evs.filter((e) => e.matches('.done')).some(shownBox)];
  }, [true, false], 'a tick box on each unfinished item, none on done work');
  await see(() => {
    const z = Number(document.body.style.zoom || 1);
    return Math.round(document.body.scrollWidth * z) <= 980 && Math.round(document.body.scrollHeight * z) <= 690;
  }, true, 'it fits one page');
  await browser.execute(() => window.dispatchEvent(new Event('afterprint')));
  await see(() => [document.documentElement.classList.contains('printing'), document.body.style.zoom], [false, ''], 'back to normal after printing');
  // On a phone the month is dots, each its class's border color (red when
  // missing or overdue), as on the dashboard's small month.
  if (BROWSER === 'iphone') {
    await see((root, q) => {
      const border = (c) => { const k = q(`#legend .key.${c}`)[0]; return k ? getComputedStyle(k).borderLeftColor : null; };
      const dots = q('.cal.month .ev').filter((e) => !e.matches('.missing, .overdue'));
      return dots.length > 0 && dots.every((e) => getComputedStyle(e).backgroundColor === border([...e.classList].find((c) => /^c(\d+|task)$/.test(c))));
    }, true, 'phone dots in their class\'s border color');
  }
  // The address keeps the view: a reload shows the same month.
  await browser.refresh();
  await see(text, 'November 2026', 'November after a reload', '#title');
  await see(count, 1, 'still a month', '.cal.month');
  // October, by the arrow key: the quiz is done, with its percent.
  await browser.execute(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' })));
  await see(text, 'October 2026', 'ArrowLeft goes back a month', '#title');
  await see(onDay, [['Quadratics Quiz', 'done test']], 'the quiz (a test) is done', '2026-10-20');
  await see((root, q) => q('.day[data-day="2026-10-20"] .ev-grade')[0]?.textContent.trim() ?? null, (t) => /(^| )60%$/.test(t || ''), 'its percent');
  // An item links to its page in Schoology.
  await see((root, q) => q('.day[data-day="2026-10-20"] a.ev')[0]?.getAttribute('href') ?? null, (h) => typeof h === 'string' && h.startsWith(base), 'the quiz links to Schoology');

  // Custom tasks: added three days ago, every day, ticked off yesterday.
  const [threeAgo, yesterday, twoAgo] = [await dayFromToday(browser, -3), await dayFromToday(browser, -1), await dayFromToday(browser, -2)];
  await putTask(browser, 'Piano, 15 min', 3, [yesterday]);
  await goTo(browser, base, { uid: 'self', view: 'month', date: yesterday });
  await see(onDay, [['Piano, 15 min', 'done task']], 'ticked off yesterday: done', yesterday);
  await see(onDay, [['Piano, 15 min', 'open task']], 'not ticked off the day before: black, like coming up', twoAgo);
  await see(onDay, [], 'nothing before it was added', await dayFromToday(browser, -4));
  if (threeAgo.slice(0, 7) === yesterday.slice(0, 7)) await see(onDay, [['Piano, 15 min', 'open task']], 'the day it was added', threeAgo);
  await goTo(browser, base, { uid: 'self', view: 'week' });
  await see(onDay, [['Piano, 15 min', 'open task']], 'coming up today', today);
  // The task falls on the weekend too: a narrow Weekend strip after Friday,
  // Saturday over Sunday, about a third of a day wide (on a phone, under Friday).
  await see((root, q) => q('.cal.week .weekend-strip .day').map((e) => new Date(`${e.dataset.day}T12:00`).getDay()), [6, 0], 'a Weekend strip: Saturday, then Sunday');
  if (BROWSER === 'chrome') {
    await see((root, q) => {
      const day = q('.cal.week .grid > .day')[0]; const strip = q('.cal.week .weekend-strip')[0];
      if (!day || !strip) return null;
      const r = strip.offsetWidth / day.offsetWidth;
      return r > 0.2 && r < 0.4;
    }, true, 'the strip is about a third of a day wide');
  }
  await see((root, q, k) => q(`.day[data-day="${k}"] .ev.task`)[0]?.classList.contains('ctask') ?? null, true, 'a custom task in its own color', today);
  await see((root, q) => q('#legend .key.ctask')[0]?.textContent.trim() ?? null, 'Custom tasks', 'custom tasks in the key');
  // A colored left border, but no indent.
  await see((root, q, k) => {
    const e = q(`.day[data-day="${k}"] .ev.task`)[0];
    if (!e) return null;
    const s = getComputedStyle(e);
    return [s.borderLeftWidth, s.borderLeftStyle, s.paddingLeft];
  }, ['4px', 'solid', weekendToday ? '4px' : '6px'], 'a left border, no indent', today);

  // Three tasks a day: a month's weekend cells (half height) show one item
  // and "+2", and the item is never squashed.
  await putTask(browser, 'Piano, 15 min', 3, [], 3);
  await goTo(browser, base, { uid: 'self', view: 'month', date: today });
  await see((root, q) => {
    const evs = q('.cal.month .weekend-strip .ev');
    if (!evs.length || !q('.cal.month .weekend-strip .more').length) return null;
    // Never shorter than its own content (on a phone, a month's items are 9 px dots).
    return evs.every((e) => e.getBoundingClientRect().height + 1 >= e.scrollHeight);
  }, true, 'weekend items in a month at full height');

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

// The dashboard's small month, just above Classes: a dot per item, a day's
// work on hover (or tap), and Open calendar opens the full calendar.
async function dashboardMonth({ browser, base }) {
  const see = (read, expected, message, ...args) => expectDashboard(browser, read, expected, message, { args });
  const main = await browser.getWindowHandle();
  await signIn(browser, base, 'student');
  await useMock(browser, base);
  await browser.url(`${base}/home`);
  await waitForPanel(browser, (t) => t !== null, { message: 'no panel: did the web build load?' });
  await refreshNow(browser, base);
  await browser.url(`${base}${POPUP}`);
  await see(count, (n) => n > 0, 'the dashboard', '.class');
  await putTask(browser, 'Piano, 15 min', 3);
  await browser.refresh();
  const today = await dayFromToday(browser, 0);
  // Monday to Friday only: on a weekend, today isn't in the small month.
  const weekendToday = await browser.execute(() => new Date().getDay() % 6 === 0);
  const workday = weekendToday ? await dayFromToday(browser, new Date(`${today}T12:00`).getDay() === 6 ? -1 : -2) : today; // Friday then
  const todayCell = `.mini-day[data-day="${workday}"]`;

  await see((root, q) => {
    const secs = q('section.sec');
    const cal = secs.findIndex((e) => e.classList.contains('mini-sec'));
    const classes = secs.findIndex((e) => e.querySelector('.class'));
    return cal >= 0 && cal === classes - 1;
  }, true, 'the Calendar section just above Classes');
  await see(text, await browser.execute(() => new Date().toLocaleDateString(undefined, { month: 'long', year: 'numeric' })), 'this month', '.mini-month');
  // Monday to Friday, never the weekend (though the task falls on it too).
  await see(count, 5, 'five weekday heads', '.mini-dow');
  await see((root, q) => q('.mini-day').map((e) => new Date(`${e.dataset.day}T12:00`).getDay()).every((n) => n >= 1 && n <= 5), true, 'only weekdays');
  await see((root, q) => q('.mini-day').length % 5, 0, 'whole weeks');
  // No row that's all another month's days.
  const noGrayRow = (root, q, sel) => { const cells = q(sel); const rows = []; for (let i = 0; i < cells.length; i += 5) rows.push(cells.slice(i, i + 5)); return rows.every((r) => r.some((e) => !e.classList.contains('other'))); };
  for (const delta of [0, 1, 2, 3]) {
    await see(noGrayRow, true, `no all-gray row, ${delta} month(s) on`, '.mini-day');
    await clickDashboard(browser, '.mini-nav [data-act="mini-next"]');
  }
  for (let i = 0; i < 4; i++) await clickDashboard(browser, '.mini-nav [data-act="mini-prev"]');
  await see(count, weekendToday ? 0 : 1, weekendToday ? 'today is on the weekend: not shown' : 'today outlined', `.mini-day.today[data-day="${today}"]`);
  await see(count, 0, 'not links', '.mini-sec a');
  // The task's days: a gray dot each, from the day it was added.
  await see((root, q, k) => q(`.mini-day[data-day="${k}"] .mini-dot`).map((e) => getComputedStyle(e).backgroundColor), ['rgb(156, 163, 175)'], 'a gray dot for the task on a school day', workday);
  await see((root, q) => { const e = q('.mini-dot')[0]; return e ? [e.offsetWidth, e.offsetHeight] : null; }, [7, 7], 'dots are small and round');
  // Nothing to hover or tap on the days: no tooltip, no hover text.
  await see((root, q) => q('.mini-sec [title], .mini-sec [data-tip]').length, 0, 'no hover text');
  await clickDashboard(browser, todayCell);
  await see(count, 0, 'a tap shows nothing', '.mini-tip');
  if (BROWSER === 'chrome') {
    await hoverDashboard(browser, todayCell);
    await see(count, 0, 'hovering shows nothing', '.mini-tip');
  }
  // ‹ › flip the month, at the left of a bold, gray Open calendar button.
  await see((root, q) => q('.mini-nav button').map((b) => b.getAttribute('aria-label') || b.textContent.trim()), ['Earlier month', 'Later month', 'Open calendar'], 'the buttons, in order');
  await see((root, q) => { const b = q('.mini-open')[0]; if (!b) return null; const st = getComputedStyle(b); return [Number(st.fontWeight) >= 700, st.backgroundColor]; }, [true, 'rgb(238, 240, 243)'], 'Open calendar is bold and gray');
  const monthName = (delta) => browser.execute((n) => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth() + n, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }); }, delta);
  await clickDashboard(browser, '.mini-nav [data-act="mini-next"]');
  await see(text, await monthName(1), '› shows next month', '.mini-month');
  await see(count, 0, 'today is not in next month', '.mini-day.today');
  await clickDashboard(browser, '.mini-nav [data-act="mini-prev"]');
  await clickDashboard(browser, '.mini-nav [data-act="mini-prev"]');
  await see(text, await monthName(-1), '‹ ‹ shows last month', '.mini-month');
  await clickDashboard(browser, '.mini-nav [data-act="mini-next"]');
  await see(text, await monthName(0), 'back to this month', '.mini-month');
  await see(count, weekendToday ? 0 : 1, 'today again', `.mini-day.today[data-day="${today}"]`);
  // Open calendar opens the full calendar in its own tab.
  await openCalendar(browser, base, '.mini-open');
  await see(text, 'My calendar', 'the full calendar', '#who');
  await browser.closeWindow();
  await browser.switchToWindow(main);
}

// Settings → Classes: each class's color and icon, a best guess until one
// is picked; the picks show beside each class on the dashboard and on the
// calendar and its key.
async function classLooks({ browser, base }) {
  const see = (read, expected, message, ...args) => expectDashboard(browser, read, expected, message, { args });
  const main = await browser.getWindowHandle();
  await signIn(browser, base, 'student');
  await useMock(browser, base);
  await browser.url(`${base}/home`);
  await waitForPanel(browser, (t) => t !== null, { message: 'no panel: did the web build load?' });
  await refreshNow(browser, base);
  await browser.url(`${base}${POPUP}`);
  // The dashboard: a color bar beside each class, its icon before the name.
  const classLook = (root, q, name) => {
    const c = q('.class', name)[0];
    return c ? [c.querySelector('.class-icon')?.textContent.trim() ?? null, getComputedStyle(c).borderLeftColor, getComputedStyle(c).borderLeftWidth] : null;
  };
  await see(classLook, ['📐', 'rgb(59, 130, 246)', '4px'], 'Algebra 2: the math icon and the first color, guessed', 'Algebra 2');
  await see(classLook, ['🏛️', 'rgb(245, 158, 11)', '4px'], 'US History: the history icon and the third color', 'United States History');

  // Settings shows the guesses.
  const before = await browser.getWindowHandles();
  await realClickDashboard(browser, 'button[data-act="options"]');
  await switchToNewWindow(browser, before);
  await see((root, q) => { const e = q('#class-looks')[0]; return Boolean(e && !e.hidden); }, true, 'the Classes card');
  // A class's row, by its name (the icon menu in every row names many subjects).
  const row = (root, q, name) => {
    const li = q('#look-list li').find((e) => e.querySelector('.look-name')?.textContent.startsWith(name));
    return li ? [li.querySelector('select').value, li.querySelector('.swatches [aria-checked="true"]')?.dataset.color ?? null] : null;
  };
  await see(row, ['math', 'blue'], 'Algebra 2 guessed', 'Algebra 2');
  await see(row, ['english', 'green'], 'American Literature guessed', 'American Literature');
  await see(row, null, 'no Advisory: it has no grades, so Classes leaves it out too', 'Advisory');
  await see((root, q) => q('#look-list li')[0]?.querySelectorAll('.swatches button').length ?? null, 10, 'ten colors');
  await see((root, q) => q('#look-list li')[0]?.querySelectorAll('option').length ?? null, (n) => n >= 30, 'a long list of icons');
  // Pick teal and the calculus icon for Algebra 2 (the first class).
  await see((root, q) => q('#look-list li .look-name')[0]?.textContent ?? null, (t) => /^Algebra 2/.test(t || ''), 'Algebra 2 first');
  await clickDashboard(browser, '#look-list li:first-child .swatches button[data-color="teal"]');
  await see(row, ['math', 'teal'], 'teal picked', 'Algebra 2');
  await inDashboard(browser, (root, q) => {
    const sel = q('#look-list li')[0].querySelector('select');
    sel.value = 'calculus';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await see(row, ['calculus', 'teal'], 'and the calculus icon, kept', 'Algebra 2');
  await see(row, ['english', 'green'], 'the other classes unchanged', 'American Literature');
  await browser.closeWindow();
  await browser.switchToWindow(main);

  // The dashboard follows.
  await see(classLook, ['📈', 'rgb(20, 184, 166)', '4px'], 'Algebra 2 now teal with 📈', 'Algebra 2');
  await see(classLook, ['🏛️', 'rgb(245, 158, 11)', '4px'], 'US History unchanged', 'United States History');
  // And the calendar: its key and Algebra 2's quiz.
  await openCalendar(browser, base);
  await goTo(browser, base, { uid: 'self', view: 'month', date: '2026-10-20' });
  await see((root, q) => { const k = q('#legend .key', 'Algebra 2')[0]; return k ? [k.classList.contains('c6'), k.querySelector('.key-icon')?.textContent ?? null] : null; }, [true, '📈'], 'the key: teal, 📈');
  await see((root, q) => q('.day[data-day="2026-10-20"] .ev')[0]?.classList.contains('c6') ?? null, true, 'the quiz in teal');
  await browser.closeWindow();
  await browser.switchToWindow(main);
}

test('calendar page', { skip: skipReason(), timeout: 360_000 }, async (t) => {
  await sessionSuite(t, [
    ['calendar: a student moves by week and month, sees where work stands, and custom tasks by day', studentCalendar],
    ['calendar: a parent opens it for the child in view and switches children', parentCalendar],
    ['calendar: the dashboard\'s small month above Classes', dashboardMonth],
    ['calendar: each class\'s color and icon, picked in Settings', classLooks],
  ], { before: freshStart });
});
