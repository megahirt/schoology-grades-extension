// calendar-view.js — the calendar page (popup/calendar.html): one child's
// work laid out by due date, a week or a month at a time, to see what got
// done and what's coming. Pure: builds HTML from the saved dashboard data,
// no browser APIs. Each item's state comes from rewards.js weekState (the
// same as the week's bar), and tests and projects are tagged (big-work.js).
// Custom tasks (my-tasks.js) show on their days too: done on the days they
// were ticked off, faint on past days that weren't, and coming up ahead.

import { escapeHtml, safeUrl } from './html.js';
import { assignmentPercent } from './rules.js';
import { weekStart, weekState } from './rewards.js';
import { bigKind, categoryTitle } from './big-work.js';
import { cleanCourseNames } from './names.js';

const MONTH_MAX = 3; // items a month cell shows before "+N more"

const pad = (n) => String(n).padStart(2, '0');
// dayKey(t) -> 'YYYY-MM-DD' in local time.
export function dayKey(t) {
  const d = new Date(t);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
const addDays = (t, n) => { const d = new Date(t); d.setDate(d.getDate() + n); return d.getTime(); };

// calendarDays(view, anchor) -> local midnights: the week (Monday to Sunday)
// holding `anchor`, or for 'month' whole weeks from the Monday on or before
// the 1st to the Sunday on or after the month's last day.
export function calendarDays(view, anchor) {
  if (view !== 'month') {
    const from = weekStart(anchor);
    return Array.from({ length: 7 }, (_, i) => addDays(from, i));
  }
  const a = new Date(anchor);
  const first = new Date(a.getFullYear(), a.getMonth(), 1).getTime();
  const last = new Date(a.getFullYear(), a.getMonth() + 1, 0).getTime();
  const days = [];
  for (let t = weekStart(first); t <= last || new Date(t).getDay() !== 1; t = addDays(t, 1)) days.push(t);
  return days;
}

// shiftAnchor(view, anchor, step) -> a day `step` weeks or months away
// (a month away keeps the day, or the month's last day when it's shorter).
export function shiftAnchor(view, anchor, step) {
  if (view !== 'month') return addDays(anchor, 7 * step);
  const a = new Date(anchor);
  const last = new Date(a.getFullYear(), a.getMonth() + step + 1, 0).getDate();
  return new Date(a.getFullYear(), a.getMonth() + step, Math.min(a.getDate(), last), 12).getTime();
}

// The day a custom task was added, from its id ('t' + the time in base 36),
// or null for an id made some other way.
function addedDay(task) {
  const m = /^t([0-9a-z]+)$/.exec(String(task.id || ''));
  const t = m ? parseInt(m[1], 36) : NaN;
  return Number.isFinite(t) && t > 0 ? dayKey(t) : null;
}

// A custom task's items on the days shown: every day it was ticked off
// (done), and the days it falls on now (not turned off, not past its end
// date, not before it was added): past ones 'skipped', the rest 'open'.
function taskItems(tasks, done, now, days) {
  const ticked = new Set((done || []).map(String));
  const today = dayKey(now);
  const out = [];
  for (const task of tasks || []) {
    if (!task || !task.id) continue;
    const added = addedDay(task);
    for (const t of days) {
      const k = dayKey(t);
      const marked = ticked.has(`mine:${task.id}:${k}`);
      const due = !task.off && Array.isArray(task.days) && task.days.includes(new Date(t).getDay())
        && (!task.until || k <= task.until) && (!added || k >= added);
      if (!marked && !due) continue;
      const state = marked ? 'done' : k < today ? 'skipped' : 'open';
      out.push([k, { a: { id: `mine:${task.id}:${k}`, title: task.name, due: `${k}T${task.time || '23:59'}:00` }, course: { name: '' }, state, kind: null, task: true }]);
    }
  }
  return out;
}

// calendarItems(courses, marks, now, days, { tasks, done }) -> Map dayKey ->
// [{ a, course, state, kind, task? }]: work due on those days (excused work
// left out) and custom tasks (taskItems), each day's by due time, then title.
export function calendarItems(courses, marks, now, days, { tasks = [], done = [] } = {}) {
  const keys = new Set(days.map(dayKey));
  const map = new Map();
  for (const course of courses || []) {
    for (const a of course.assignments || []) {
      if (!a || a.status === 'excused') continue;
      const t = Date.parse(a.due || '');
      if (Number.isNaN(t)) continue;
      const k = dayKey(t);
      if (!keys.has(k)) continue;
      const item = { a, course, state: weekState(a, marks || {}, now), kind: bigKind(a.title, categoryTitle(a, course)) };
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(item);
    }
  }
  for (const [k, item] of taskItems(tasks, done, now, days)) {
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(item);
  }
  for (const list of map.values()) {
    list.sort((x, y) => (Date.parse(x.a.due) - Date.parse(y.a.due)) || String(x.a.title).localeCompare(String(y.a.title)));
  }
  return map;
}

// The color an item is drawn in: done (graded, turned in, marked done, or
// paper work whose day has passed), missing, overdue, or still to come.
// A custom task's past day that wasn't ticked off is 'skipped': faint, and
// not counted.
const TONE = { graded: 'done', submitted: 'done', turnedIn: 'done', done: 'done', passed: 'done', missing: 'missing', overdue: 'overdue', open: 'open', skipped: 'skipped' };
const MARK = { done: '✓', missing: '!', overdue: '•', open: '', skipped: '' };
const STATE_TEXT = { graded: 'Graded', submitted: 'Turned in', turnedIn: 'Marked turned in', done: 'Marked done', passed: 'Done (nothing to turn in online)', missing: 'Missing', overdue: 'Overdue', open: 'Coming up', skipped: 'Not ticked off' };

function eventHtml({ a, course, state, kind, task }, { showGrades, compact }) {
  const tone = TONE[state] || 'open';
  const cls = `ev ${tone}${kind ? ' big' : ''}${task ? ' task' : ''}`;
  const pct = showGrades && state === 'graded' ? assignmentPercent(a) : null;
  const tip = [a.title, task ? 'Custom task' : course.name, STATE_TEXT[state], pct !== null ? `${Math.round(pct)}%` : ''].filter(Boolean).join(' · ');
  const url = safeUrl(a.url);
  const title = `<span class="ev-title">${escapeHtml(a.title)}</span>`;
  const tag = kind && kind !== 'review' ? `<span class="tag ${kind}">${kind}</span>` : '';
  const inner = `<span class="ev-mark" aria-hidden="true">${MARK[tone]}</span>${title}${tag}` +
    (compact ? '' : `<span class="ev-sub">${escapeHtml(task ? 'Custom task' : course.name || '')}</span>`) +
    (pct !== null ? `<span class="ev-pct">${Math.round(pct)}%</span>` : '');
  return url
    ? `<a class="${cls}" href="${escapeHtml(url)}" target="_blank" rel="noopener" title="${escapeHtml(tip)}">${inner}</a>`
    : `<div class="${cls}" title="${escapeHtml(tip)}">${inner}</div>`;
}

// The heading: "Dec 7 – 13, 2026" for a week, "December 2026" for a month.
export function calendarTitle(view, anchor) {
  const days = calendarDays(view, anchor);
  if (view === 'month') return new Date(anchor).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const a = new Date(days[0]);
  const b = new Date(days[6]);
  const sameMonth = a.getMonth() === b.getMonth();
  const left = a.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const right = sameMonth ? String(b.getDate()) : b.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  return `${left} – ${right}, ${b.getFullYear()}`;
}

// renderCalendar({ d, marks, now, view, anchor, showGrades, tasks, taskDone })
// -> the grid's HTML. tasks: the child's custom tasks; taskDone: the done
// marks that tick them off ('mine:<task>:<date>').
export function renderCalendar({ d, marks = {}, now = Date.now(), view = 'week', anchor = now, showGrades = true, tasks = [], taskDone = [] }) {
  const courses = cleanCourseNames((d && d.courses) || []);
  const days = calendarDays(view, anchor);
  const items = calendarItems(courses, marks, now, days, { tasks, done: taskDone });
  const today = dayKey(now);
  const month = new Date(anchor).getMonth();
  const heads = days.slice(0, 7).map((t) => `<div class="dow">${new Date(t).toLocaleDateString(undefined, { weekday: 'short' })}</div>`).join('');
  const cells = days.map((t) => {
    const k = dayKey(t);
    const list = items.get(k) || [];
    const date = new Date(t);
    const cls = ['day', k === today ? 'today' : '', k < today ? 'past' : '', view === 'month' && date.getMonth() !== month ? 'other' : '', date.getDay() % 6 === 0 ? 'weekend' : ''].filter(Boolean).join(' ');
    const shown = view === 'month' ? list.slice(0, MONTH_MAX) : list;
    const more = list.length - shown.length;
    const num = view === 'month' ? date.getDate() : date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
    return `<div class="${cls}" data-day="${k}"><div class="day-num">${escapeHtml(String(num))}</div>` +
      shown.map((i) => eventHtml(i, { showGrades, compact: view === 'month' })).join('') +
      (more > 0 ? `<div class="more">+${more} more</div>` : '') +
      (view === 'week' && !list.length ? '<div class="none">Nothing due</div>' : '') + '</div>';
  }).join('');
  return `<div class="cal ${view === 'month' ? 'month' : 'week'}">${view === 'month' ? `<div class="dows">${heads}</div>` : ''}<div class="grid">${cells}</div></div>`;
}

// The counts under the heading: what's done, missing, overdue and coming in
// the days shown.
export function calendarCounts(d, marks, now, view, anchor, own = {}) {
  const map = calendarItems(cleanCourseNames((d && d.courses) || []), marks, now, calendarDays(view, anchor), own);
  const out = { done: 0, missing: 0, overdue: 0, open: 0 };
  for (const list of map.values()) {
    for (const i of list) {
      const tone = TONE[i.state] || 'open';
      if (tone in out) out[tone] += 1;
    }
  }
  return out;
}

// The page's look (popup/calendar.js adds it).
export const CALENDAR_CSS = `
:root { --ink: #1f2933; --muted: #6b7280; --line: #e5e7eb; --blue: #1d4ed8; }
* { box-sizing: border-box; }
body { margin: 0; font: 14px/1.35 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: var(--ink); background: #f6f7f9; }
button { font: inherit; cursor: pointer; }
.top { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; padding: 14px 24px; background: #fff; border-bottom: 1px solid var(--line); }
.brand { display: flex; align-items: center; gap: 10px; flex: 1 1 auto; }
.brand img { border-radius: 8px; }
.brand h1 { margin: 0; font-size: 20px; }
.kids, .views { display: inline-flex; border: 1px solid #d3d7dc; border-radius: 9px; overflow: hidden; }
.kids button, .views button { border: none; background: #fff; padding: 6px 14px; font-weight: 600; color: #4b5563; }
.kids button + button, .views button + button { border-left: 1px solid #d3d7dc; }
.kids button[aria-pressed="true"], .views button[aria-pressed="true"] { background: var(--blue); color: #fff; }
.kids:empty { display: none; }
.nav { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 14px 24px 8px; }
.nav button { height: 32px; min-width: 32px; padding: 0 10px; border: 1px solid #d3d7dc; border-radius: 8px; background: #fff; font-weight: 600; }
.nav h2 { margin: 0 12px 0 6px; font-size: 18px; }
.counts { display: flex; gap: 12px; color: var(--muted); font-size: 13px; }
.counts b { color: var(--ink); }
.counts .c-missing b { color: #b42318; }
.counts .c-overdue b { color: #92400e; }
main { padding: 4px 24px 8px; }
.cal .grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 6px; }
.cal .dows { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 6px; margin-bottom: 4px; }
.dow { font-size: 12px; font-weight: 700; color: var(--muted); text-transform: uppercase; letter-spacing: .04em; padding-left: 6px; }
.day { background: #fff; border: 1px solid var(--line); border-radius: 10px; padding: 8px; display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.week .day { min-height: 340px; }
.month .day { min-height: 118px; }
.day.weekend { background: #fafafa; }
.day.other { opacity: .45; }
.day.today { border: 2px solid var(--blue); box-shadow: 0 0 0 3px #dbeafe; }
.day-num { font-size: 12px; font-weight: 700; color: var(--muted); margin-bottom: 2px; }
.day.today .day-num { color: var(--blue); }
.none { color: #9ca3af; font-size: 12px; font-style: italic; }
.more { color: var(--muted); font-size: 12px; padding-left: 4px; }
.ev { position: relative; display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 6px; padding: 5px 7px 5px 22px; border-radius: 7px; border-left: 4px solid; text-decoration: none; color: var(--ink); font-size: 13px; }
.month .ev { padding: 2px 6px 2px 20px; font-size: 12px; flex-wrap: nowrap; overflow: hidden; }
.month .ev .ev-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; flex: 1 1 auto; }
a.ev:hover .ev-title { text-decoration: underline; }
.ev.done { background: #ecfdf3; border-color: #16a34a; }
.ev.done .ev-title { color: #3f4b57; }
.ev.missing { background: #fef2f2; border-color: #dc2626; }
.ev.overdue { background: #fffbeb; border-color: #d97706; }
.ev.open { background: #eff6ff; border-color: #3b82f6; }
.ev.skipped { background: #f6f7f9; border-color: #d3d7dc; }
.ev.skipped .ev-title { color: var(--muted); font-weight: 500; }
.ev.big .ev-title { font-weight: 700; }
.ev-mark { position: absolute; left: 6px; top: 5px; font-weight: 800; width: 10px; text-align: center; }
.month .ev-mark { top: 2px; }
.ev.done .ev-mark { color: #16a34a; }
.ev.missing .ev-mark { color: #dc2626; }
.ev.overdue .ev-mark { color: #d97706; }
.ev-title { font-weight: 600; }
.ev-sub { flex: 1 1 auto; color: var(--muted); font-size: 12px; }
.ev-pct { margin-left: auto; font-weight: 700; color: #15803d; font-size: 12px; }
.tag { display: inline-block; padding: 0 5px; border-radius: 5px; font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: .03em; flex: 0 0 auto; }
.tag.test { background: #ede9fe; color: #5b21b6; }
.tag.project { background: #fce7f3; color: #9d174d; }
.legend { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; padding: 4px 24px 24px; margin: 0; color: var(--muted); font-size: 12px; }
.legend .ev { font-size: 12px; padding: 2px 8px 2px 22px; }
.legend .ev.open { padding-left: 8px; }
.legend .ev-mark { top: 2px; }
@media (max-width: 760px) {
  .top, .nav, main, .legend { padding-left: 12px; padding-right: 12px; }
  .week .grid { grid-template-columns: 1fr; }
  .week .day { min-height: 0; }
  .month .day { min-height: 64px; padding: 4px; }
  .month .ev .ev-title, .month .ev .tag { display: none; }
  .month .ev { padding: 0; border-left-width: 0; background: none; }
  .month .ev-mark { position: static; width: 8px; height: 8px; border-radius: 50%; font-size: 0; background: currentColor; }
  .month .ev.open .ev-mark { color: #3b82f6; }
  .month .ev.skipped .ev-mark { color: #c9ced5; }
  .month .day { flex-direction: row; flex-wrap: wrap; align-content: flex-start; gap: 4px; }
  .month .day-num { flex-basis: 100%; }
  .month .day > .ev { display: inline-flex; }
  .month .ev-pct { display: none; }
  .month .more { font-size: 10px; padding: 0; line-height: 8px; }
}
`;
