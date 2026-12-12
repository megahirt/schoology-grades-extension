// Web feature suite: custom tasks (src/my-tasks.js), on the settings page's
// "Custom tasks" card and in Due soon, for a student and for a parent.
//
// The settings page is /__ext/options/options.html and the dashboard page
// /__ext/popup/dashboard.html on the mock's origin, so both share the mock
// pages' storage (the shim: localStorage, keys sgd:<chrome.storage key>,
// JSON values; myTasks and markedDone are kept per user: myTasks@<site>#<uid>).
// The mock's work is all in the past, so Due soon is empty until a task
// that repeats every day is added: that's what brings Due soon, and its +,
// onto the dashboard.
/* global shown */ // in page-side readers: see inDashboard (helpers.mjs)
import { test } from 'node:test';
import {
  WAIT_PREFIX, clickDashboard, count, expectDashboard, freshStart, inDashboard, realClickDashboard, refreshNow,
  sessionSuite, signIn, skipReason, switchToNewWindow, text, useMock, waitForPanel,
} from './helpers.mjs';

const OPTIONS = '/__ext/options/options.html';
const POPUP = '/__ext/popup/dashboard.html';
const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];

// ---- Page-side readers (run by inDashboard as (root, q, ...args)) ----
// The task rows on the card, in order: [name, label, switch on, greyed out].
const rows = (root, q) => q('#task-list li[data-id]').map((li) => [
  li.querySelector('.strong').textContent.trim(),
  li.querySelector('.muted').textContent.trim(),
  li.querySelector('[data-toggle]').getAttribute('aria-checked') === 'true',
  li.classList.contains('off'),
]);
const isShown = (root, q, sel) => shown(q(sel)[0]);
// Due soon's rows: [title, has a mark button, marked].
const dueRows = (root, q) => q('.due-row').map((r) => [
  r.querySelector('.due-title').textContent.trim(),
  Boolean(r.querySelector('[data-act="done"], [data-act="undo"]')),
  r.classList.contains('marked'),
]);

// Storage: the one key starting with `prefix` (per user), parsed.
const storedFor = (browser, prefix) => browser.execute((p) => {
  const k = Object.keys(localStorage).find((x) => x.startsWith(`sgd:${p}@`));
  try {
    return k ? JSON.parse(localStorage.getItem(k)) : null;
  } catch {
    return null;
  }
}, prefix);
// Today on the page's clock, as custom task marks name it (YYYY-MM-DD).
const today = (browser) => browser.execute(() => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
});

// Type `value` into the task form's name field (every driver can run a script).
const setName = (browser, value) => browser.execute((v) => {
  const el = document.getElementById('task-name');
  el.value = v;
  el.dispatchEvent(new Event('input', { bubbles: true }));
}, value);

async function waitFor(browser, fn, check, message, timeout = 15_000) {
  let last;
  await browser.waitUntil(async () => {
    last = await fn();
    return typeof check === 'function' ? Boolean(check(last)) : JSON.stringify(last) === JSON.stringify(check);
  }, { timeout, interval: 250, timeoutMsg: () => `${WAIT_PREFIX} ${message}: got ${JSON.stringify(last)}` });
  return last;
}

// Add a task on the open settings page: name, then the days that differ
// from the default Mon–Fri, then Add.
async function addTask(browser, name, { days = EVERY_DAY } = {}) {
  const see = (read, expected, message, ...args) => expectDashboard(browser, read, expected, message, { args });
  await setName(browser, name);
  for (const d of [0, 6]) {
    const want = days.includes(d);
    const pressed = await inDashboard(browser, (root, q, n) => q(`#task-form .days button[data-day="${n}"]`)[0].getAttribute('aria-pressed') === 'true', d);
    if (pressed !== want) await clickDashboard(browser, `#task-form .days button[data-day="${d}"]`);
  }
  await clickDashboard(browser, '#task-add');
  await see((root, q, n) => q('#task-list li[data-id] .strong').some((e) => e.textContent.trim() === n), true, `"${name}" listed`, name);
}

// Open the settings page from the dashboard's Settings button, at the card.
async function openSettings(browser, base) {
  const before = await browser.getWindowHandles();
  await realClickDashboard(browser, 'button[data-act="options"]');
  const handle = await switchToNewWindow(browser, before);
  await browser.waitUntil(async () => (await browser.getUrl()).startsWith(`${base}${OPTIONS}`), {
    timeout: 15_000, interval: 250, timeoutMsg: `${WAIT_PREFIX} Settings did not open`,
  });
  await expectDashboard(browser, isShown, true, 'Custom tasks card shown', { args: ['#my-tasks'] });
  return handle;
}

async function studentTasks({ browser, base }) {
  const see = (read, expected, message, ...args) => expectDashboard(browser, read, expected, message, { args });
  const main = await browser.getWindowHandle();
  await signIn(browser, base, 'student');
  await useMock(browser, base);
  await browser.url(`${base}/home`);
  await waitForPanel(browser, (t) => t !== null, { message: 'no panel: did the web build load?' });
  await refreshNow(browser, base);
  await browser.url(`${base}${POPUP}`);
  // Nothing due soon in the mock's data, so no Due soon yet.
  await see(count, 0, 'no Due soon rows yet', '.due-row');

  const opts = await openSettings(browser, base);
  await see(text, 'Custom tasks', 'card heading', '#my-tasks h2');
  await see(text, 'Custom tasks', 'menu link', '#my-tasks-link');
  await see(isShown, false, 'no kid picker for a student', '#task-kids');
  await see(text, 'No tasks yet. Add one below.', 'empty list', '#task-list li');
  // Mon–Fri are picked by default.
  await see((root, q) => q('#task-form .days button').map((b) => b.getAttribute('aria-pressed') === 'true'), [false, true, true, true, true, true, false], 'Mon–Fri picked');

  // Add two tasks, every day.
  await addTask(browser, 'Piano, 15 min');
  await addTask(browser, 'Vocab review');
  let saved = await storedFor(browser, 'myTasks');
  await waitFor(browser, () => storedFor(browser, 'myTasks'), (v) => v && v.self && v.self.length === 2, 'two tasks saved under self');
  saved = await storedFor(browser, 'myTasks');
  const [piano, vocab] = saved.self;
  await see(rows, [['Piano, 15 min', 'Every day', true, false], ['Vocab review', 'Every day', true, false]], 'two rows');
  // The form is empty again, with Mon–Fri picked.
  await see((root, q) => q('#task-name')[0].value, '', 'name cleared');

  // Edit: the form fills in and says Save; saving keeps the id and place.
  await clickDashboard(browser, `li[data-id="${piano.id}"] [data-edit]`);
  await see((root, q) => q('#task-name')[0].value, 'Piano, 15 min', 'form filled for editing');
  await see(text, 'Save', 'Add becomes Save', '#task-add');
  await see(isShown, true, 'Cancel shown', '#task-cancel');
  await setName(browser, 'Piano, 20 min');
  await clickDashboard(browser, '#task-add');
  await waitFor(browser, async () => (await storedFor(browser, 'myTasks'))?.self?.map((t) => [t.id, t.name]), [[piano.id, 'Piano, 20 min'], [vocab.id, 'Vocab review']], 'renamed in place');
  await see(text, 'Add', 'Save back to Add', '#task-add');
  await see(isShown, false, 'Cancel hidden', '#task-cancel');

  // Reorder: the first can't go up, the last can't go down.
  await see((root, q, id) => q(`li[data-id="${id}"] [data-move="-1"]`)[0].disabled, true, 'first up disabled', piano.id);
  await see((root, q, id) => q(`li[data-id="${id}"] [data-move="1"]`)[0].disabled, true, 'last down disabled', vocab.id);
  await clickDashboard(browser, `li[data-id="${vocab.id}"] [data-move="-1"]`);
  await waitFor(browser, async () => (await storedFor(browser, 'myTasks'))?.self?.map((t) => t.id), [vocab.id, piano.id], 'moved up');
  await see((root, q) => q('#task-list li[data-id] .strong').map((e) => e.textContent.trim()), ['Vocab review', 'Piano, 20 min'], 'rows in the new order');

  // Turn Piano off: greyed, "off", saved.
  await clickDashboard(browser, `li[data-id="${piano.id}"] [data-toggle]`);
  await waitFor(browser, async () => (await storedFor(browser, 'myTasks'))?.self?.find((t) => t.id === piano.id)?.off, true, 'Piano saved off');
  await see((root, q, id) => { const li = q(`li[data-id="${id}"]`)[0]; return li && li.classList.contains('off') && /off$/.test(li.querySelector('.muted').textContent.trim()); }, true, 'Piano greyed and says off', piano.id);

  // The dashboard: Vocab in Due soon (in order, tickable), Piano not (off).
  await browser.switchToWindow(main);
  await see((root, q) => q('.due-row .due-title').map((e) => e.textContent.trim()), ['Vocab review'], 'only Vocab in Due soon');
  await see(text, /Due soon · 1$/, 'Due soon count', '.sec-h-add');
  await see(count, 0, 'no "mine" tag', '.big-tag.mine');
  // The + by the heading says what it does.
  await see((root, q) => q('.sec-h-add .sec-add')[0]?.getAttribute('title') ?? null, 'Add your own task', '+ hover text');
  // Tick Vocab off: the mark is stored for today; untick removes it.
  const day = await today(browser);
  await clickDashboard(browser, '.due-row button[data-act="done"]');
  await clickDashboard(browser, 'button', { hasText: 'I understand' });
  await see(dueRows, [['Vocab review', true, true]], 'Vocab struck through');
  await see(text, /Due soon · 0$/, 'nothing left', '.sec-h-add');
  await waitFor(browser, async () => (await storedFor(browser, 'markedDone'))?.self, [`mine:${vocab.id}:${day}`], 'mark stored for today');
  await clickDashboard(browser, '.due-row button[data-act="undo"]');
  await see(dueRows, [['Vocab review', true, false]], 'Vocab unticked');
  await waitFor(browser, async () => (await storedFor(browser, 'markedDone'))?.self, [], 'mark removed when unticked');

  // The + opens Settings at the card for this person (?kid=self#my-tasks).
  const before = await browser.getWindowHandles();
  await realClickDashboard(browser, '.sec-add');
  await switchToNewWindow(browser, before);
  await waitFor(browser, () => browser.getUrl(), (u) => u === `${base}${OPTIONS}?kid=self#my-tasks`, 'the + opened the card');
  await expectDashboard(browser, isShown, true, 'card shown from the +', { args: ['#my-tasks'] });
  await browser.closeWindow();

  // An expired task stays listed, off, "ended …"; turning it on clears the date.
  await browser.switchToWindow(opts);
  await browser.execute(() => {
    const k = Object.keys(localStorage).find((x) => x.startsWith('sgd:myTasks@'));
    const all = JSON.parse(localStorage.getItem(k));
    all.self.push({ id: 'old1', name: 'Science fair journal', days: [1, 2, 3, 4, 5], until: '2020-01-31' });
    localStorage.setItem(k, JSON.stringify(all));
  });
  await browser.refresh();
  await see((root, q) => q('#task-list li[data-id="old1"]').map((li) => [li.classList.contains('off'), li.querySelector('.muted').textContent.trim(), li.querySelector('[data-toggle]').getAttribute('aria-checked')])[0] ?? null,
    [true, 'School days · ended Jan 31', 'false'], 'expired task listed, off');
  await clickDashboard(browser, 'li[data-id="old1"] [data-toggle]');
  await waitFor(browser, async () => (await storedFor(browser, 'myTasks'))?.self?.find((t) => t.id === 'old1'), (t) => t && !('until' in t) && !t.off && t.name === 'Science fair journal', 'turned on: end date cleared');

  // Trash removes a task.
  await clickDashboard(browser, 'li[data-id="old1"] [data-remove]');
  await waitFor(browser, async () => (await storedFor(browser, 'myTasks'))?.self?.map((t) => t.id), [vocab.id, piano.id], 'removed');
  await see(count, 0, 'row gone', 'li[data-id="old1"]');
  await browser.closeWindow();
  await browser.switchToWindow(main);
}

async function parentTasks({ browser, base }) {
  const see = (read, expected, message, ...args) => expectDashboard(browser, read, expected, message, { args });
  const main = await browser.getWindowHandle();
  await signIn(browser, base, 'parent');
  await useMock(browser, base);
  await browser.url(`${base}/home`);
  await waitForPanel(browser, (t) => t !== null, { message: 'no panel: did the web build load?' });
  await refreshNow(browser, base);
  await browser.url(`${base}${POPUP}`);
  const kids = await waitFor(browser, async () => {
    const d = await storedFor(browser, 'dashboards');
    return d ? Object.fromEntries(Object.entries(d).map(([uid, x]) => [x.studentName.split(' ')[0], uid])) : null;
  }, (v) => v && v.Sam && v.Jamie, 'both children refreshed');

  // Settings: a picker for each child; a task for Jamie is Jamie's only.
  await openSettings(browser, base);
  await see(text, 'Custom tasks', 'card heading', '#my-tasks h2');
  await see(isShown, true, 'kid picker shown', '#task-kids');
  await see((root, q) => q('#task-kids [data-kid]').map((b) => [b.textContent.trim(), b.getAttribute('aria-checked')]), [['Sam', 'true'], ['Jamie', 'false']], 'Sam picked first');
  await clickDashboard(browser, '#task-kids [data-kid]', { hasText: 'Jamie' });
  await see((root, q) => q('#task-kids [aria-checked="true"]')[0]?.textContent.trim() ?? null, 'Jamie', 'Jamie picked');
  await addTask(browser, 'Read 20 minutes');
  const saved = await waitFor(browser, () => storedFor(browser, 'myTasks'), (v) => v && v[kids.Jamie]?.length === 1, 'saved under Jamie');
  if (saved[kids.Sam]?.length) throw new Error(`${WAIT_PREFIX} Sam got Jamie's task: ${JSON.stringify(saved)}`);
  await clickDashboard(browser, '#task-kids [data-kid]', { hasText: 'Sam' });
  await see(text, 'No tasks yet. Add one below.', "Sam's list is empty", '#task-list li');
  await browser.closeWindow();

  // The dashboard: Jamie's Due soon has the task; a parent can tick it.
  await browser.switchToWindow(main);
  await clickDashboard(browser, '[role="tab"]', { hasText: 'Jamie' });
  await see((root, q) => q('.due-row .due-title').map((e) => e.textContent.trim()), ['Read 20 minutes'], "Jamie's task in Due soon");
  await see((root, q) => q('.sec-h-add .sec-add')[0]?.getAttribute('title') ?? null, 'Add a task for Jamie', '+ names the child');
  const day = await today(browser);
  await clickDashboard(browser, '.due-row button[data-act="done"]');
  await see(dueRows, [['Read 20 minutes', true, true]], 'ticked by the parent');
  await waitFor(browser, async () => (await storedFor(browser, 'markedDone'))?.[kids.Jamie], [`mine:${saved[kids.Jamie][0].id}:${day}`], "the parent's mark stored for Jamie");
  // Sam has no custom task, so no Due soon at all.
  await clickDashboard(browser, '[role="tab"]', { hasText: 'Sam' });
  await see(count, 0, 'no Due soon for Sam', '.due-row');

  // The + opens the card with Jamie picked.
  await clickDashboard(browser, '[role="tab"]', { hasText: 'Jamie' });
  const before = await browser.getWindowHandles();
  await realClickDashboard(browser, '.sec-add');
  await switchToNewWindow(browser, before);
  await waitFor(browser, () => browser.getUrl(), (u) => u === `${base}${OPTIONS}?kid=${kids.Jamie}#my-tasks`, 'the + opened the card for Jamie');
  await see((root, q) => q('#task-kids [aria-checked="true"]')[0]?.textContent.trim() ?? null, 'Jamie', 'Jamie picked from the +');
  await see((root, q) => q('#task-list li[data-id] .strong').map((e) => e.textContent.trim()), ['Read 20 minutes'], "Jamie's task listed");
  await browser.closeWindow();
  await browser.switchToWindow(main);
}

test('custom tasks', { skip: skipReason(), timeout: 360_000 }, async (t) => {
  await sessionSuite(t, [
    ['custom tasks: a student adds, edits, orders, turns off, ticks off and removes them', studentTasks],
    ['custom tasks: a parent keeps them per child and ticks them off; the + opens that child', parentTasks],
  ], { before: freshStart });
});
