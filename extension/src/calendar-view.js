// calendar-view.js — the calendar page (popup/calendar.html): one child's
// work laid out by due date, a week or a month at a time, to see what got
// done and what's coming. Pure: builds HTML from the saved dashboard data,
// no browser APIs. Each item's state comes from rewards.js weekState (the
// same as the week's bar), and tests and projects are tagged (big-work.js).
// Custom tasks (my-tasks.js) show on their days too: done on the days they
// were ticked off, faint on past days that weren't, and coming up ahead.

import { escapeHtml, safeUrl } from './html.js';
import missingIcon from '../icons/schoology-missing.png';
import { assignmentPercent, isBonus } from './rules.js';
import { LOW_ICON, gradeTier, isTopA } from './dashboard-format.js';
import { weekStart, weekState } from './rewards.js';
import { bigKind, categoryTitle } from './big-work.js';
import { cleanCourseNames } from './names.js';
import { PALETTE, classLooks, visibleCourses } from './class-look.js';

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

// Where an item stands: done (graded, turned in, marked done, or paper work
// whose day has passed: struck through), missing (red text, Schoology's
// Missing icon), overdue (red text, 😬, as on the dashboard), or still to
// come. Each item has its class's color (classColors) as a left bar; tests
// and projects have their own fill. A custom task's past day that wasn't
// ticked off is 'skipped': drawn like one still to come, not counted.
const TONE = { graded: 'done', submitted: 'done', turnedIn: 'done', done: 'done', passed: 'done', missing: 'missing', overdue: 'overdue', open: 'open', skipped: 'skipped' };
const MARK = { missing: `<img class="missing-icon" src="${missingIcon}" alt="" width="14" height="12">`, overdue: '😬' };

// Each class's color (class-look.js: picked in Settings, or in turn): the
// CSS below has c0…c9, one per palette color, and ctask for custom tasks.
// Tests (light purple) and projects (light blue) fill their items.
const TEST_FILL = '#e9d5ff';
const PROJECT_FILL = '#bfdbfe';
// The left border of each item: a darker shade of its class color, same order.
const CLASS_BORDERS = PALETTE.map((p) => p.bar);
const TASK_BORDER = '#9ca3af';
// classColors(courses, looks) -> Map course id -> 'c<N>' (N: palette index).
// `courses` as Schoology names them: classLooks tidies them (only once, as
// tidying again can drop more, e.g. a shared "PE").
export function classColors(courses, looks = {}) {
  return new Map([...classLooks(courses, looks)].map(([id, l]) => [id, `c${l.color}`]));
}
const LOOK = { skipped: 'open' };
const STATE_TEXT = { graded: 'Graded', submitted: 'Turned in', turnedIn: 'Marked turned in', done: 'Marked done', passed: 'Done (nothing to turn in online)', missing: 'Missing', overdue: 'Overdue', open: 'Coming up', skipped: 'Not ticked off' };

// The emoji Hot off the press gives a grade: 🚀 extra credit, and when
// grades are shown 😮 below the passing grade or 🔥 for an A.
function gradeEmoji(a, { showGrades, settings }) {
  const out = [];
  if (isBonus(a)) out.push('🚀');
  if (showGrades) {
    if (gradeTier(a, settings) === 'low') out.push(LOW_ICON.icon);
    else if (isTopA(a)) out.push('🔥');
  }
  return out.join(' ');
}

function eventHtml({ a, course, state, kind, task }, { showGrades, settings, colors }) {
  const tone = TONE[state] || 'open';
  const look = LOOK[tone] || tone;
  const big = kind === 'test' || kind === 'project' ? ` ${kind}` : '';
  const color = task ? 'ctask' : colors.get(String(course.id)) || 'c0';
  const cls = `ev ${look}${big}${task ? ' task' : ''} ${color}`;
  const pct = showGrades && state === 'graded' ? assignmentPercent(a) : null;
  const emoji = state === 'graded' ? gradeEmoji(a, { showGrades, settings }) : '';
  const tip = [a.title, task ? 'Custom task' : course.name, STATE_TEXT[state], pct !== null ? `${Math.round(pct)}%` : ''].filter(Boolean).join(' · ');
  const url = safeUrl(a.url);
  const title = `<span class="ev-title">${escapeHtml(a.title)}</span>`;
  // A box to tick by pencil, on paper, before work not done yet.
  const inner = (tone === 'done' ? '' : '<span class="ev-box" aria-hidden="true"></span>') +
    (MARK[tone] ? `<span class="ev-mark" aria-hidden="true">${MARK[tone]}</span>` : '') + title +
    // The grade, with its emoji next to it as in Hot off the press.
    (emoji || pct !== null ? `<span class="ev-grade">${[emoji, pct !== null ? `${Math.round(pct)}%` : ''].filter(Boolean).join(' ')}</span>` : '');
  return url
    ? `<a class="${cls}" href="${escapeHtml(url)}" target="_blank" rel="noopener" title="${escapeHtml(tip)}">${inner}</a>`
    : `<div class="${cls}" title="${escapeHtml(tip)}">${inner}</div>`;
}

// The classes to show: as in the dashboard's Classes (tidied names, only
// those with grade data), so the key and the colors match it.
const shownCourses = (d) => visibleCourses(cleanCourseNames((d && d.courses) || []));

// A month's weeks, leaving off a week whose Monday to Friday are all another
// month (the 1st on a weekend): unless, with `weekends`, its Saturday or
// Sunday is this month's and has work (the Weekend strip shows it).
export function monthWeeks(days, anchor, items, { weekends = true } = {}) {
  const month = new Date(anchor).getMonth();
  const mine = (t) => new Date(t).getMonth() === month;
  const out = [];
  for (let w = 0; w < days.length; w += 7) {
    const week = days.slice(w, w + 7);
    const keep = week.slice(0, 5).some(mine) ||
      (weekends && week.slice(5).some((t) => mine(t) && (items.get(dayKey(t)) || []).length));
    if (keep) out.push(...week);
  }
  return out;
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

// renderCalendar({ d, marks, now, view, anchor, showGrades, settings, tasks,
// taskDone }) -> the grid's HTML. settings: for 😮 (gradeThreshold). tasks: the child's custom tasks; taskDone: the done
// marks that tick them off ('mine:<task>:<date>').
export function renderCalendar({ d, marks = {}, now = Date.now(), view = 'week', anchor = now, showGrades = true, settings = {}, tasks = [], taskDone = [], looks = {} }) {
  const courses = shownCourses(d);
  const all = calendarDays(view, anchor);
  const items = calendarItems(courses, marks, now, all, { tasks, done: taskDone });
  const days = view === 'month' ? monthWeeks(all, anchor, items) : all;
  const colors = classColors((d && d.courses) || [], looks); // raw: classLooks tidies the names once
  const today = dayKey(now);
  const month = new Date(anchor).getMonth();
  // Monday to Friday; Saturday and Sunday share a narrow Weekend strip
  // after Friday, only when a weekend shown has work on it (for a month, the
  // column is in every week then, so the weeks line up).
  const isWeekend = (t) => new Date(t).getDay() % 6 === 0;
  const weekend = days.some((t) => isWeekend(t) && (items.get(dayKey(t)) || []).length);
  const heads = days.slice(0, 5).map((t) => `<div class="dow">${new Date(t).toLocaleDateString(undefined, { weekday: 'short' })}</div>`).join('') +
    (weekend ? '<div class="dow dow-weekend">Weekend</div>' : '');
  const cell = (t) => {
    const k = dayKey(t);
    const list = items.get(k) || [];
    const date = new Date(t);
    const off = isWeekend(t);
    const cls = ['day', off ? 'weekend' : '', k === today ? 'today' : '', k < today ? 'past' : '', view === 'month' && date.getMonth() !== month ? 'other' : ''].filter(Boolean).join(' ');
    const shown = view === 'month' ? list.slice(0, off ? 1 : MONTH_MAX) : list;
    const more = list.length - shown.length;
    const num = view === 'month' && !off ? date.getDate() : date.toLocaleDateString(undefined, off ? { weekday: 'short', day: 'numeric' } : { weekday: 'short', month: 'short', day: 'numeric' });
    return `<div class="${cls}" data-day="${k}"><div class="day-num">${escapeHtml(String(num))}</div>` +
      shown.map((i) => eventHtml(i, { showGrades, settings, colors })).join('') +
      (more > 0 ? `<div class="more">+${more}${off ? '' : ' more'}</div>` : '') +
      (view === 'week' && !off && !list.length ? '<div class="none">Nothing due</div>' : '') + '</div>';
  };
  let cells = '';
  for (let w = 0; w < days.length; w += 7) {
    cells += days.slice(w, w + 5).map(cell).join('');
    if (weekend) cells += `<div class="weekend-strip"><div class="weekend-head">Weekend</div>${days.slice(w + 5, w + 7).map(cell).join('')}</div>`;
  }
  const grid = weekend ? 'grid with-weekend' : 'grid';
  return `<div class="cal ${view === 'month' ? 'month' : 'week'}">${view === 'month' ? `<div class="dows${weekend ? ' with-weekend' : ''}">${heads}</div>` : ''}<div class="${grid}">${cells}</div></div>`;
}

// The dashboard's small month (dashboard-sections.js, above Classes): the
// month holding `anchor` (‹ › flip it) in weeks of Monday to Friday, each day's number and a
// dot per item, in its class's border shade (red when missing or overdue;
// gray for custom tasks), at most MINI_MAX, then "+N". Nothing to hover or
// click on the days (a screen reader hears each day's work); the Open
// calendar button above opens the full calendar. looks: classLook.
const MINI_MAX = 4;
const MINI_RED = '#dc2626';
export function miniMonth({ d, marks = {}, now = Date.now(), anchor = now, tasks = [], taskDone = [], looks = {} }) {
  const courses = shownCourses(d);
  const all = calendarDays('month', anchor);
  const items = calendarItems(courses, marks, now, all, { tasks, done: taskDone });
  const days = monthWeeks(all, anchor, items, { weekends: false });
  const colors = classColors((d && d.courses) || [], looks); // raw: classLooks tidies the names once
  const today = dayKey(now);
  const month = new Date(anchor).getMonth();
  const dotColor = ({ course, state, task }) => {
    if (state === 'missing' || state === 'overdue') return MINI_RED;
    if (task) return TASK_BORDER;
    return CLASS_BORDERS[Number((colors.get(String(course.id)) || 'c0').slice(1))];
  };
  // Monday to Friday only: the weekend isn't shown, even when it has work
  // (the calendar page shows it).
  const heads = days.slice(0, 5).map((t) => `<div class="mini-dow">${escapeHtml(new Date(t).toLocaleDateString(undefined, { weekday: 'narrow' }))}</div>`).join('');
  const cells = days.filter((t) => new Date(t).getDay() % 6 !== 0).map((t) => {
    const k = dayKey(t);
    const list = items.get(k) || [];
    const date = new Date(t);
    const cls = ['mini-day', k === today ? 'today' : '', k < today ? 'past' : '', date.getMonth() !== month ? 'other' : ''].filter(Boolean).join(' ');
    const said = list.length
      ? `<span class="mini-sr">${escapeHtml(`${date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}: ${list.map((i) => `${i.task ? 'Custom task' : i.course.name}: ${i.a.title} (${STATE_TEXT[i.state] || 'Coming up'})`).join('; ')}`)}</span>`
      : '';
    const dots = list.slice(0, MINI_MAX).map((i) => `<span class="mini-dot" style="background:${dotColor(i)}"></span>`).join('') +
      (list.length > MINI_MAX ? `<span class="mini-more">+${list.length - MINI_MAX}</span>` : '');
    return `<div class="${cls}" data-day="${k}"><span class="mini-num">${date.getDate()}</span><span class="mini-dots" aria-hidden="true">${dots}</span>${said}</div>`;
  }).join('');
  return `<div class="mini-cal">${heads}${cells}</div>`;
}

// The counts under the heading: what's done, missing, overdue and coming in
// the days shown.
export function calendarCounts(d, marks, now, view, anchor, own = {}) {
  const all = calendarDays(view, anchor);
  const map = calendarItems(shownCourses(d), marks, now, all, own);
  // Only the days shown: a month leaves off an all-other-month week.
  const shown = new Set((view === 'month' ? monthWeeks(all, anchor, map) : all).map(dayKey));
  const out = { done: 0, missing: 0, overdue: 0, open: 0 };
  for (const [k, list] of map) {
    if (!shown.has(k)) continue;
    for (const i of list) {
      const tone = TONE[i.state] || 'open';
      if (tone in out) out[tone] += 1;
    }
  }
  return out;
}

// The key under the calendar: each class in its color with its icon (and
// custom tasks, when the child has some), then what the text shows.
// looks: classLook (colors and icons picked in Settings).
export function calendarLegend(d, tasks = [], looks = {}) {
  const courses = shownCourses(d);
  const byClass = classLooks((d && d.courses) || [], looks); // raw: tidied once, as in Settings
  const key = (cls, text, icon = '') => `<span class="key ${cls}">${icon ? `<span class="key-icon" aria-hidden="true">${icon}</span>` : ''}${escapeHtml(text)}</span>`;
  return courses.map((c) => { const l = byClass.get(String(c.id ?? c.name)); return key(`c${l.color}`, c.name || 'Class', l.icon); }).join('') +
    ((tasks || []).length ? key('ctask', 'Custom tasks') : '') +
    key('missing', 'Missing / Overdue') + key('test', 'Test') + key('project', 'Project');
}

// The printable part of a landscape page (Letter or A4, 10 mm margins), in
// CSS pixels, a little under, so nothing spills onto a second page.
export const PRINT_PAGE = { width: 980, height: 690 };
// printScale({ width, height }) -> the zoom that fits the laid-out page on
// one printed page: 1 when it fits, smaller when it doesn't.
export function printScale({ width, height }) {
  const fit = Math.min(width > 0 ? PRINT_PAGE.width / width : 1, height > 0 ? PRINT_PAGE.height / height : 1);
  return Math.min(1, fit);
}

// The print layout's rules, each selector under `pre` ('' on paper,
// 'html.printing ' while measuring before printing).
function printRules(pre) {
  const rule = (sels, body) => `${sels.split(', ').map((x) => pre + x).join(', ')} { ${body} }`;
  return [
    rule('body', 'background: #fff;'),
    rule('.kids, .views, .nav button, #print, #close-btn', 'display: none;'),
    rule('.top, .nav, main, .legend', 'padding-left: 0; padding-right: 0;'),
    rule('.top', 'border-bottom: none; padding-top: 0; padding-bottom: 2px;'),
    rule('.nav', 'padding-top: 4px;'),
    rule('.legend', 'padding-bottom: 0;'),
    rule('.week .day', 'min-height: 470px;'),
    rule('.month .day', 'min-height: 84px;'),
    rule('.day.today', 'box-shadow: none;'),
    rule('.cal, .day, .ev', 'break-inside: avoid;'),
    rule('.ev-box', 'display: inline-block; width: 11px; height: 11px; border: 1.5px solid #374151; border-radius: 2px; background: #fff; align-self: center;'),
  ].join('\n');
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
/* Close, as on Settings: gray, with an ✕. */
#close-btn { display: inline-flex; align-items: center; gap: 6px; border: 1px solid #6b7785; border-radius: 9px; background: #6b7785; color: #fff; padding: 6px 14px; font-weight: 600; }
#close-btn:hover { background: #4b5563; border-color: #4b5563; }
#print { border: 1px solid #d3d7dc; border-radius: 9px; background: #fff; padding: 6px 14px; font-weight: 600; color: #4b5563; }
.counts { display: flex; gap: 12px; color: var(--muted); font-size: 13px; }
.counts b { color: var(--ink); }
.counts .c-missing b { color: #b42318; }
.counts .c-overdue b { color: #b42318; }
main { padding: 4px 24px 8px; }
.cal .grid, .cal .dows { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 6px; }
.cal .dows { margin-bottom: 4px; }
/* Saturday and Sunday: one narrow strip after Friday, about a third of a day. */
.cal .with-weekend { grid-template-columns: repeat(5, minmax(0, 1fr)) minmax(0, 0.3fr); }
.weekend-strip { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.weekend-head { font-size: 11px; font-weight: 700; color: var(--muted); text-transform: uppercase; letter-spacing: .04em; text-align: center; }
.month .weekend-head { display: none; }
.cal .weekend-strip .day { flex: 1 1 0; min-height: min-content; padding: 4px; }
.cal .weekend-strip .day > * { flex-shrink: 0; } /* a short cell never squashes its item */
.weekend-strip .day-num { font-size: 11px; }
.weekend-strip .ev { padding: 2px 4px; font-size: 11px; }
.weekend-strip .ev-grade { display: none; }
.dow-weekend { padding-left: 0; text-align: center; }
.dow { font-size: 12px; font-weight: 700; color: var(--muted); text-transform: uppercase; letter-spacing: .04em; padding-left: 6px; }
.day { background: #fff; border: 1px solid var(--line); border-radius: 10px; padding: 8px; display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.week .day { min-height: 340px; }
.month .day { min-height: 118px; }
.day.weekend { background: #fafafa; }
.weekend-strip .ev .ev-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.day.other { opacity: .45; }
.day.today { border: 2px solid var(--blue); box-shadow: 0 0 0 3px #dbeafe; }
.day-num { font-size: 12px; font-weight: 700; color: var(--muted); margin-bottom: 2px; }
.day.today .day-num { color: var(--blue); }
.none { color: #9ca3af; font-size: 12px; font-style: italic; }
.more { color: var(--muted); font-size: 12px; padding-left: 4px; }
.ev { display: flex; align-items: baseline; gap: 2px 6px; padding: 4px 6px; border-radius: 6px; text-decoration: none; color: var(--ink); font-size: 13px; }
.month .ev { padding: 2px 5px; font-size: 12px; overflow: hidden; }
.ev-title { font-weight: 600; min-width: 0; }
.month .ev .ev-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1 1 auto; }
a.ev:hover .ev-title { text-decoration: underline; }
.ev.done .ev-title { text-decoration: line-through; font-weight: 500; }
/* Each item: white, black text, its class's color as the bar on the left.
   Tests and projects have their own fill (the same in the key), bold, so
   they stand out whatever the class. */
${CLASS_BORDERS.map((c, i) => `.c${i} { background: #fff; border-left: 4px solid ${c}; }`).join('\n')}
.ctask { background: #fff; border-left: 4px solid ${TASK_BORDER}; }
.ev.test, .key.test { background: ${TEST_FILL}; }
.ev.project, .key.project { background: ${PROJECT_FILL}; }
.ev.test .ev-title, .ev.project .ev-title, .key.test, .key.project { font-weight: 800; }
/* Missing and overdue: filled light red, red text, whatever the class or
   kind: last, so it wins over a test's or project's fill. */
.ev.missing, .ev.overdue, .key.missing { background: #fee2e2; }
.ev.missing .ev-title, .ev.overdue .ev-title, .key.missing { color: #b42318; }
/* The box to tick by pencil: on paper only (printRules). */
.ev-box { display: none; flex: 0 0 auto; }
.ev-mark { flex: 0 0 auto; font-size: 12px; }
.missing-icon { display: inline-block; vertical-align: -1px; }
.ev-grade { margin-left: auto; font-weight: 700; color: #15803d; font-size: 12px; white-space: nowrap; }
.key { padding: 2px 8px; border-radius: 6px; }
.key-icon { margin-right: 4px; }
.legend { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; padding: 4px 24px 24px; margin: 0; color: var(--muted); font-size: 12px; }
/* Phones (screens only: paper always gets the wide calendar). */
@media screen and (max-width: 760px) {
  /* Not while measuring for print (html.printing): paper gets the wide calendar. */
  html:not(.printing) .top, html:not(.printing) .nav, html:not(.printing) main, html:not(.printing) .legend { padding-left: 12px; padding-right: 12px; }
  html:not(.printing) .week .grid { grid-template-columns: 1fr; }
  html:not(.printing) .week .day { min-height: 0; }
  html:not(.printing) .month .day { min-height: 64px; padding: 4px; }
  html:not(.printing) .month .ev { width: 9px; height: 9px; padding: 0; border-left-width: 0; border-radius: 50%; font-size: 0; }
  html:not(.printing) .month .ev > * { display: none; }
  html:not(.printing) .month .day > .ev { display: inline-block; margin: 1px; }
  /* Dots in the class's border color, as on the dashboard's small month. */
${CLASS_BORDERS.map((c, i) => `  html:not(.printing) .month .ev.c${i} { background: ${c}; }`).join('\n')}
  html:not(.printing) .month .ev.ctask { background: ${TASK_BORDER}; }
  html:not(.printing) .month .ev.missing, html:not(.printing) .month .ev.overdue { background: #dc2626; }
  html:not(.printing) .month .ev-grade { display: none; }
  html:not(.printing) .month .more { font-size: 10px; padding: 0; line-height: 8px; }
}
/* Printing (the Print button, or the browser's own Print): the calendar as
   on a wide screen, on one landscape page, without the buttons. The same
   rules apply on paper (@media print) and under html.printing, which
   calendar.js adds before printing to measure the page and shrink it to fit
   (printScale) when it's too tall. */
html.printing body { width: ${PRINT_PAGE.width}px; }
${printRules('html.printing ')}
@page { size: landscape; margin: 10mm; }
@media print {
  body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
${printRules('')}
}
`;

