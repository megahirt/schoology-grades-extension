// dashboard-sections.js — the dashboard's markup, one section at a time
// (Missing, Overdue, Due soon, Classes, Hot, Waiting, Records), and one
// student's whole body (renderStudentBody). Pure functions of the data:
// mountDashboard (dashboard-view.js) puts their HTML on the page. Every
// value from Schoology goes through escapeHtml, and links through safeUrl
// (html.js).

import appLogo from '../icons/icon128.png';
import missingIcon from '../icons/schoology-missing.png';
import { VIA, ICON, aheadLabel, byPointsDesc, daysAgoLabel, dueDayLabel, dueLabel, dueSoonByDay, dueSoonOrder, fullGradeText, gradeColumns, gradeText, gradeTier, initials, isPartial, pctText, ptsText, quarterDatesLine, shortDate, shortHead } from './dashboard-format.js';
import { ICON_SCALE } from './holidays.js';
import { WEEK_DONE, classHighScore, classWeek, dueThisWeek, isNewRecord, quarterChange, weekRange } from './rewards.js';
import { cleanCourseNames } from './names.js';
import { dueSoonEnd, isBonus, summarizeStudent } from './rules.js';
import { withMyTasks } from './my-tasks.js';
import { miniMonth } from './calendar-view.js';
import { classLooks, visibleCourses } from './class-look.js';
import { escapeHtml, safeUrl } from './html.js';
import { gradeHistory } from './grade-history.js';
import { linePoints, renderGradeChart, smoothPath } from './grade-chart.js';

export const MISSING_IMG = `<img class="missing-icon" src="${missingIcon}" alt="" width="14" height="12">`;

// Section headings carry an emoji; sections with no items are left out.
export const SHARE_LABEL = 'Share a picture of the dashboard';
export const PRINT_LABEL = 'Print on one page';
export const SECTION_EMOJI = {
  missing: MISSING_IMG, // Schoology's Missing icon rather than an emoji
  overdue: '😬',
  due: '⌛',
  tests: '🗓️',
  classes: '🏛️',
  notSoGood: '📉',
  doingWell: '🎉',
  hot: '🌶️🏋️',
  waiting: '📬',
  records: '🏆',
  calendar: '📅',
};

// Demo mode's banner, at the very bottom of every dashboard.
export const DEMO_BANNER = '<div class="demo-banner"><button type="button" class="demo-exit" data-act="exit-demo">Exit demo mode</button></div>';

export function sectionHeading(title, emoji, extraClass = '') {
  // `emoji` is trusted markup from SECTION_EMOJI (an emoji, or the icon <img>).
  return `<h2 class="sec-h${extraClass}"><span class="sec-emoji" aria-hidden="true">${emoji}</span>${escapeHtml(title)}</h2>`;
}

export function section(title, inner, emoji) {
  return `<section class="sec">${sectionHeading(title, emoji)}${inner}</section>`;
}

// Snoopy's paw print, toes pointing right (the way the bar fills): the
// marker on the week's progress bar.
const PAW = '<ellipse cx="12" cy="15.5" rx="5" ry="4.3"/><ellipse cx="5.6" cy="9.6" rx="2.1" ry="2.5" transform="rotate(-25 5.6 9.6)"/>' +
  '<ellipse cx="9.8" cy="6" rx="2.2" ry="2.6" transform="rotate(-8 9.8 6)"/><ellipse cx="14.2" cy="6" rx="2.2" ry="2.6" transform="rotate(8 14.2 6)"/>' +
  '<ellipse cx="18.4" cy="9.6" rx="2.1" ry="2.5" transform="rotate(25 18.4 9.6)"/>';
const PAW_SVG = '<svg viewBox="0 0 24 24" width="32" height="32" aria-hidden="true">' +
  `<g transform="rotate(90 12 12)">${PAW}</g></svg>`;

// "New since you last looked" (see mountDashboard's showNew): an item that
// can be new carries data-new="<kind>:<id…>", and good news also carries
// data-cue (which small celebration plays): star, tada or rocket.
export function newAttr(kind, parts, cue = '') {
  const key = [kind, ...parts].map((p) => String(p ?? '')).join(':');
  return ` data-new="${escapeHtml(key)}"${cue ? ` data-cue="${cue}"` : ''}`;
}

export function titleLink(a, cls = 'item-title') {
  const url = safeUrl(a.url);
  return url
    ? `<a class="${cls}" href="${escapeHtml(url)}">${escapeHtml(a.title)}</a>`
    : `<span class="${cls}">${escapeHtml(a.title)}</span>`;
}

// Marking work done is a student's own note (parents can't). A marked item
// stays where it is, struck through, with Undo in place of the mark button.
// `full` is the list as Schoology has it; `marked` the ids marked here.
export function markButton(a, uid, { marked, act, verb }) {
  const aid = escapeHtml(a.id ?? '');
  return marked
    ? `<button class="check-btn undo" type="button" data-act="undo" data-reason="${act === 'done' ? 'done' : 'turnedIn'}" data-uid="${escapeHtml(uid)}" data-aid="${aid}" aria-label="Undo: ${escapeHtml(a.title)}" title="Undo">${ICON.undo}</button>`
    : `<button class="check-btn" type="button" data-act="${act}" data-uid="${escapeHtml(uid)}" data-aid="${aid}" aria-label="Mark ${escapeHtml(a.title)} as ${verb}" title="Mark as ${verb}">${ICON.docCheck}</button>`;
}

export function renderMissing(full, uid, { isParentView = false, marked = new Set() } = {}) {
  if (!full.missingItems.length) return '';
  let left = 0;
  const rows = byPointsDesc(full.missingItems).map((a) => {
    const isMarked = !isParentView && marked.has(String(a.id));
    if (!isMarked) left += 1;
    const sub = [a.courseName, dueLabel(a), ptsText(a)].filter(Boolean).map(escapeHtml).join(' · ');
    const note = a.submitted ? '<span class="note">Submitted, not graded yet</span>' : '';
    // Emailing the teacher is for parents only; marking is for students only.
    const mail = isParentView
      ? `<button class="check-btn mail-btn" type="button" data-act="email-teacher" data-uid="${escapeHtml(uid)}" data-cid="${escapeHtml(a.courseId ?? '')}" data-aid="${escapeHtml(a.id ?? '')}" aria-label="Message the ${escapeHtml(a.courseName || 'class')} teacher about ${escapeHtml(a.title)}" title="Message the teacher">${ICON.mail}</button>`
      : '';
    return `<div class="missing-card${isMarked ? ' marked' : ''}" data-aid="${escapeHtml(a.id ?? '')}"${newAttr('missing', [a.id ?? a.title])}><div class="grow">${titleLink(a)}<div class="sub">${sub}</div>${note}</div>` +
      mail + (isParentView ? '' : markButton(a, uid, { marked: isMarked, act: 'turned-in', verb: 'turned in' })) + '</div>';
  });
  return section(`Missing · ${left}`, rows.join(''), SECTION_EMOJI.missing);
}

// Overdue: past due, no grade, nothing turned in and no Missing mark
// (rules.js overdueItems). Often it's paper or in-class work Schoology never
// shows as submitted, so a parent or the student can mark it turned in; a
// marked item stays here struck through, with Undo. One tight line each:
// the title, the class in small muted text, and how many days late it is
// ("5 days"). When the panel is narrow the class is cut short with … first,
// then the title; the days always show.
export function overdueAge(a, now) {
  const due = new Date(a.due);
  if (Number.isNaN(due.getTime())) return '';
  const day = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x.getTime(); };
  const days = Math.round((day(now) - day(due)) / 86400000);
  return days <= 0 ? 'Today' : days === 1 ? '1 day' : `${days} days`;
}
export function renderOverdue(full, uid, { marked = new Set(), now = Date.now() } = {}) {
  if (!full.overdueItems || !full.overdueItems.length) return '';
  let left = 0;
  // Oldest first (by due date); undated work last.
  const due = (a) => { const t = Date.parse(a.due || ''); return Number.isNaN(t) ? Infinity : t; };
  const rows = [...full.overdueItems].sort((x, y) => due(x) - due(y)).map((a) => {
    const isMarked = marked.has(String(a.id));
    if (!isMarked) left += 1;
    const age = overdueAge(a, now);
    const when = dueLabel(a);
    return `<div class="overdue-row${isMarked ? ' marked' : ''}" data-aid="${escapeHtml(a.id ?? '')}"${newAttr('overdue', [a.id ?? a.title])}>` +
      `<div class="grow overdue-line">${titleLink(a, 'item-title overdue-title')}` +
      (a.courseName ? `<span class="overdue-class">${escapeHtml(a.courseName)}</span>` : '') +
      `${age ? `<span class="overdue-age"${when ? ` title="${escapeHtml(when)}"` : ''}>${escapeHtml(age)}</span>` : ''}</div>` +
      viaSlot(a) + markButton(a, uid, { marked: isMarked, act: 'turned-in', verb: 'turned in' }) + '</div>';
  });
  return section(`Overdue · ${left}`, `<div class="overdue-list">${rows.join('')}</div>`, SECTION_EMOJI.overdue);
}

// Due soon's label: "45 min" when it's due within the hour, "3 hours"
// within 6 hours, else "Today", "Tomorrow" or the short weekday ("Tue": on a
// weekend Due soon reaches Tuesday). Hours and minutes need a due time;
// work with only a due date keeps the day.
export function dueSoonWhen(a, day, now = Date.now()) {
  const fallback = day === 'today' ? 'Today' : dueDayLabel(a && a.due, now);
  if (!a || !a.due || !/T/.test(String(a.due))) return fallback;
  const left = Date.parse(a.due) - now;
  if (Number.isNaN(left) || left <= 0) return fallback;
  const HOUR = 60 * 60 * 1000;
  if (left < HOUR) return `${Math.max(1, Math.ceil(left / 60000))} min`;
  if (left < 6 * HOUR) {
    const h = Math.floor(left / HOUR);
    return h === 1 ? '1 hour' : `${h} hours`;
  }
  return fallback;
}

export const timed = (a) => Boolean(a && a.due && /T/.test(String(a.due)));

// Keep Due soon's labels in step with the clock: each chip with a due time
// carries data-due and data-day, and this rewrites its label ("45 min",
// "3 hours", "Today"). Returns true when something's due time has passed,
// so the caller can redraw (it moves to Overdue).
export function tickDueSoon(root, now = Date.now()) {
  let passed = false;
  for (const chip of root.querySelectorAll('.chip[data-due]')) {
    const a = { due: chip.dataset.due };
    if (Date.parse(a.due) <= now) passed = true;
    const when = dueSoonWhen(a, chip.dataset.day, now);
    if (chip.textContent !== when) chip.textContent = when;
    chip.classList.toggle('soon', /min|hour/.test(when));
  }
  return passed;
}

// Due soon: one tight line each, like Overdue: the title, the class in
// small muted text (cut short with … first, then the title), then when it's
// due. The points move to the title's tooltip.
export function renderDue(full, uid, { isParentView = false, marked = new Set(), now = Date.now(), name = '' } = {}) {
  const items = [
    // Within a day: online work first, then largest point value first.
    ...dueSoonOrder(full.dueToday).map((a) => ({ a, cls: 'today' })),
    ...dueSoonByDay(full.dueTomorrow).map((a) => ({ a, cls: 'tomorrow' })),
  ];
  if (!items.length) return '';
  let left = 0;
  const rows = items.map(({ a, cls }) => {
    // A parent ticks off only the child's own tasks (my-tasks.js), not school work.
    const canTick = !isParentView || Boolean(a.mine);
    const isMarked = canTick && marked.has(String(a.id));
    if (!isMarked) left += 1;
    const when = dueSoonWhen(a, cls, now);
    const soon = /min|hour/.test(when) ? ' soon' : '';
    const tip = [a.title, ptsText(a)].filter(Boolean).join(' · ');
    return `<div class="row due-row${isMarked ? ' marked' : ''}"${newAttr('due', [a.id ?? a.title])} title="${escapeHtml(tip)}">` +
      `<div class="grow due-line">${titleLink(a, 'row-title due-title')}` + bigTag(a) +
      (a.courseName ? `<span class="due-class">${escapeHtml(a.courseName)}</span>` : '') + '</div>' +
      viaSlot(a) + `<span class="chip ${cls}${soon}"${timed(a) ? ` data-due="${escapeHtml(a.due)}" data-day="${cls}"` : ''}>${escapeHtml(when)}</span>` +
      (canTick ? markButton(a, uid, { marked: isMarked, act: 'done', verb: 'done' }) : '') + '</div>';
  });
  // A + by the heading adds an own task (the settings page, my-tasks.js).
  const first = String(name || '').trim().split(/\s+/)[0] || 'this child';
  const addTip = isParentView ? `Add a task for ${first}` : 'Add your own task';
  const add = `<button type="button" class="sec-add" data-act="my-tasks" data-uid="${escapeHtml(uid)}" aria-label="${escapeHtml(addTip)}" title="${escapeHtml(addTip)}">${ICON.plus}</button>`;
  return `<section class="sec"><h2 class="sec-h sec-h-add"><span class="sec-emoji" aria-hidden="true">${SECTION_EMOJI.due}</span>${escapeHtml(`Due soon · ${left}`)}${add}</h2>${rows.join('')}</section>`;
}

// The small "test" / "project" / "review" tag on Due soon's big work.
function bigTag(a) {
  const kind = a && a.bigKind;
  return kind === 'test' || kind === 'project' || kind === 'review' ? `<span class="big-tag ${kind}">${kind}</span>` : '';
}

// Tests & projects: tests, projects and test reviews due after Due soon's
// span, through next week, by due date (summarizeStudent sorts them). One
// line each like Due soon (no mark button). Hidden when empty.
export function renderTestsAhead(full) {
  if (!full) return '';
  const dates = [...(full.dueToday || []), ...(full.dueTomorrow || []), ...(full.testsAhead || [])].map((a) => a.due);
  const rows = (full.testsAhead || []).map((a) => {
    const tip = [a.title, ptsText(a)].filter(Boolean).join(' · ');
    return `<div class="row ahead-row" title="${escapeHtml(tip)}">` +
      `<div class="grow due-line">${titleLink(a, 'row-title due-title')}` +
      (a.courseName ? `<span class="due-class">${escapeHtml(a.courseName)}</span>` : '') + '</div>' +
      `<span class="chip ahead">${escapeHtml(aheadLabel(a.due, dates))}</span></div>`;
  });
  if (!rows.length) return '';
  return section(`Tests & projects · ${rows.length}`, rows.join(''), SECTION_EMOJI.tests);
}

// Classes: only real classes, i.e. ones with grade data. Sections with no
// grades posted (advisory, house group) are left out.
export { visibleCourses }; // from class-look.js: the calendar shows the same classes
// The key of the first class the Classes section shows (the key its toggle
// uses), or null. The first dashboard of a browser session opens it, so
// people see that a class opens (dashboard-view.js, firstClassShown).
export function firstClassKey(courses, uid) {
  const c = visibleCourses(courses)[0];
  return c ? `${uid}:${c.id || c.name}` : null;
}

// Grade histories of the charts currently drawn, for hover:
// key -> { history, gradeDisplay }.
export const drawnCharts = new Map();
export const CHEVRON = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><g stroke-width="2.5"><path d="M9 6l6 6-6 6"/></g></svg>';

// "▲ 6% vs Q1" for a class whose quarter grade is up on last quarter.
export function upPill(course) {
  const ch = quarterChange(course);
  if (!ch) return '';
  const title = `Up ${ch.delta}% from ${ch.prevTitle} (${pctText(ch.prevGrade)})`;
  return `<span class="up-pill"${newAttr('up', [course.id ?? course.name, ch.prevShort, ch.delta], 'rocket')} title="${escapeHtml(title)}"><span aria-hidden="true">▲ ${ch.delta}% vs ${escapeHtml(ch.prevShort)}</span><span class="sr-only">${escapeHtml(title)}</span></span>`;
}

// A class's trend line: the same running grade as the grade chart, since
// school started, 60×20 px, with an amber band below the passing grade.
// Needs 5 graded items; before that the spot stays empty. It shares the
// spot left of the quarter grade with "▲ 6% vs Q1", so a class shows one or
// the other. Clicking it opens the grade chart.
export const TREND_MIN_GRADES = 5;
export function trendLine(history, threshold) {
  const W = 60;
  const H = 20;
  const lo = 40;
  const hi = 100;
  const span = Math.max(1, history.end - history.start);
  const x = (t) => ((Math.min(Math.max(t, history.start), history.end) - history.start) / span) * W;
  const y = (v) => H - 1 - ((Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo)) * (H - 2);
  const passY = y(threshold);
  // One smooth, connected stroke through every point (as in the chart).
  const all = linePoints(history);
  const lines = all.length > 1
    ? `<path d="${smoothPath(all.map((p) => [x(p.t), y(p.grade)]))}" fill="none" stroke="#4f6a9a" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/>`
    : '';
  const last = all[all.length - 1];
  return `<svg class="trend-svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true">` +
    `<rect x="0" y="${passY.toFixed(1)}" width="${W}" height="${(H - passY).toFixed(1)}" fill="#fdf1d8"/>` +
    `<line x1="0" x2="${W}" y1="${passY.toFixed(1)}" y2="${passY.toFixed(1)}" stroke="#b9c0ca" stroke-width="1" stroke-dasharray="2 2"/>` +
    lines + (last ? `<circle cx="${x(last.t).toFixed(1)}" cy="${y(last.grade).toFixed(1)}" r="2.4" fill="#4f6a9a"/>` : '') + '</svg>';
}

export const GLOBE = '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" aria-hidden="true"><g stroke-width="2.4"><circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z"/></g></svg>';
export function viaBadge(a) {
  const v = a && VIA[a.via];
  if (!v) return '';
  return `<span class="via via-${a.via}" role="img" aria-label="${v.label}" title="${v.label}">${v.letter ? escapeHtml(v.letter) : GLOBE}</span>`;
}
// The same badge in a fixed-width slot (empty when there's none).
export function viaSlot(a) {
  return `<span class="via-slot">${viaBadge(a)}</span>`;
}

// This week's assignments for one class, shown when the class is opened:
// one compact line each, with a check button (mark done or turned in, or
// undo the family's own mark), the title, a Missing or Submitted icon, the
// day it's due and, once graded, the grade. Work Schoology shows as graded or
// submitted is already checked; past-due work with nothing turned in shows
// 😬 (it's in Overdue too).
export const WEEK_ICON_TITLE = {
  submitted: 'Submitted, not graded yet',
  turnedIn: 'Marked turned in, not graded yet',
  done: 'Marked done, not graded yet',
};
export function weekSpan(now) {
  const { from, to } = weekRange(now);
  const a = new Date(from);
  const b = new Date(to - 1);
  const m = (d) => d.toLocaleDateString(undefined, { month: 'short' });
  return a.getMonth() === b.getMonth() ? `${m(a)} ${a.getDate()} to ${b.getDate()}` : `${m(a)} ${a.getDate()} to ${m(b)} ${b.getDate()}`;
}
export function weekListHtml(wk, uid, settings, showGrades, now, canMark = true) {
  const items = wk.items;
  if (!items.length) return '<div class="week-list"><p class="empty">Nothing due in this class this week.</p></div>';
  const rows = items.map(({ a, state }) => {
    const done = WEEK_DONE.has(state);
    const hasId = a.id !== undefined && a.id !== null;
    const marked = state === 'turnedIn' || state === 'done';
    // Only students mark work; for a parent every row just shows its state.
    const locked = !canMark || !hasId || state === 'graded' || state === 'submitted' || state === 'passed';
    const title = a.title || 'Assignment';
    let btn;
    if (locked) {
      const why = state === 'graded' ? 'graded' : state === 'submitted' ? 'submitted in Schoology' : state === 'passed' ? 'nothing to turn in online, counted as done' : done ? 'counted as turned in' : 'not done yet';
      btn = `<button class="wk-check${done ? ' on' : ''}" type="button" disabled aria-label="${escapeHtml(`${title}: ${why}`)}">${ICON.check}</button>`;
    } else if (marked) {
      btn = `<button class="wk-check undo" type="button" data-act="undo" data-reason="${state}" data-uid="${escapeHtml(uid)}" data-aid="${escapeHtml(a.id)}" aria-pressed="true" aria-label="${escapeHtml(`Undo: ${title}`)}" title="Undo">${ICON.undo}</button>`;
    } else {
      // Missing and Overdue work is marked turned in (as in those sections),
      // other work done (as in Due soon).
      const late = state === 'missing' || state === 'overdue';
      const act = late ? 'turned-in' : 'done';
      const verb = late ? 'turned in' : 'done';
      btn = `<button class="wk-check" type="button" data-act="${act}" data-uid="${escapeHtml(uid)}" data-aid="${escapeHtml(a.id)}" aria-pressed="false" aria-label="${escapeHtml(`Mark ${title} as ${verb}`)}" title="Mark as ${verb}">${ICON.docCheck}</button>`;
    }
    // The Missing icon stays until the work is graded (the teacher's mark is
    // still on it), beside the Submitted icon once it's in.
    let icon = '';
    if (isCarried(a) && state !== 'graded') icon += `<span class="wk-icon" role="img" aria-label="Missing" title="Missing">${MISSING_IMG}</span>`;
    if (state === 'overdue') icon += `<span class="wk-icon wk-overdue" role="img" aria-label="Overdue" title="Overdue">${SECTION_EMOJI.overdue}</span>`;
    icon += viaBadge(a);
    if (WEEK_ICON_TITLE[state]) icon += `<span class="wk-icon wk-sub" role="img" aria-label="${WEEK_ICON_TITLE[state]}" title="${WEEK_ICON_TITLE[state]}">${ICON.tray}</span>`;
    // This week: the weekday ("Fri"); earlier Missing work: the date ("Nov 3").
    const t = new Date(a.due);
    const day = Number.isNaN(t.getTime()) ? ''
      : dueThisWeek(a, now) ? t.toLocaleDateString(undefined, { weekday: 'short' }) : t.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    const grade = state === 'graded' && showGrades ? gradeText(a, settings) : '';
    return `<li class="wk">${btn}${titleLink(a, `wk-title${done ? ' done' : ''}`)}${icon}<span class="wk-due">${escapeHtml(day)}</span>` +
      `<span class="wk-grade">${escapeHtml(grade)}</span></li>`;
  });
  return `<div class="week-list"><ul class="wk-rows">${rows.join('')}</ul></div>`;
}

// Earlier weeks' work the teacher marked Missing, for one class: still
// Missing, or submitted / marked turned in since (but not graded yet). It
// counts as this week's work: in the class's bar and list, and the progress bar.
export function carriedMissing(summary, course, now) {
  if (!summary) return [];
  const cid = String(course.id ?? course.name);
  return [...summary.missingItems, ...summary.waiting.filter(isCarried)]
    .filter((a) => String(a.courseId ?? a.courseName) === cid && !dueThisWeek(a, now));
}
// Earlier work carried into this week, for one class: Missing work (above)
// and this quarter's Overdue work. `full` is the Overdue list before marks,
// so work marked turned in stays, checked off.
export function carriedWork(summary, full, course, now) {
  const cid = String(course.id ?? course.name);
  const overdue = ((full && full.overdueItems) || []).filter((a) => String(a.courseId ?? a.courseName) === cid && !dueThisWeek(a, now));
  return [...carriedMissing(summary, course, now), ...overdue];
}
export function isCarried(a) {
  return a.status === 'missing' || a.status === 'incomplete';
}

// The small calendar just above Classes: a month with a dot for each item
// (calendar-view.js, miniMonth), this month unless ‹ › flipped it
// (`anchor`, kept by dashboard-view.js). Nothing to hover. The Open
// calendar button opens the full calendar in its own tab (the only way
// to it from the dashboard). Marks as on the calendar page: a parent's view
// counts only what's marked turned in. looks: classLook.
export function renderMiniCalendar(d, { isParentView, marks = {}, now = Date.now(), anchor = now, myTasks = [], looks = {} }) {
  const done = marks.done || [];
  const shown = isParentView ? { turnedIn: marks.turnedIn || [] } : { turnedIn: marks.turnedIn || [], done };
  const month = new Date(anchor).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  return '<section class="sec mini-sec"><div class="mini-head">' + sectionHeading('Calendar', SECTION_EMOJI.calendar) +
    '<div class="mini-nav">' +
    '<button type="button" class="btn mini-flip" data-act="mini-prev" aria-label="Earlier month">‹</button>' +
    '<button type="button" class="btn mini-flip" data-act="mini-next" aria-label="Later month">›</button>' +
    '<button type="button" class="btn mini-open" data-act="calendar">Open calendar</button></div></div>' +
    `<div class="mini-month">${escapeHtml(month)}</div>` +
    miniMonth({ d, marks: shown, now, anchor, tasks: myTasks, taskDone: done.filter((id) => String(id).startsWith('mine:')), looks }) +
    '</section>';
}

export function renderClasses(courses, settings, showGrades, uid, openClass = null, { marks = {}, summary = null, full = null, now = Date.now(), canMark = true, byClass = classLooks(courses) } = {}) {
  const list = visibleCourses(courses);
  if (!list.length) return '';
  const t = settings.gradeThreshold;
  const cols = gradeColumns(list);
  const qHead = cols.quarter || 'Grade';
  const oHead = cols.overall;
  // "Nov 9 to 15": the week the class bars count, right after the heading.
  const weekHead = `<span class="col-h col-w">${escapeHtml(weekSpan(now))}</span>`;
  const head = `<div class="class-cols">${sectionHeading('Classes', SECTION_EMOJI.classes)}${weekHead}` +
    (showGrades
      ? `<span class="col-h col-q" title="${escapeHtml(qHead)}">${escapeHtml(shortHead(qHead))}</span>` + (oHead ? `<span class="col-h col-o" title="${escapeHtml(oHead)}">${escapeHtml(shortHead(oHead))}</span>` : '')
      : '') + '</div>';
  const rows = list.map((c) => {
    const grade = typeof c.grade === 'number' ? c.grade : null;
    // With quarters, the first column is the quarter grade, or a dash while
    // the quarter has no grades (the semester grade then stands).
    const first = cols.quarter ? (typeof c.quarterGrade === 'number' ? c.quarterGrade : null) : grade;
    const firstLow = first !== null && first < t;
    const overallIsVerdict = cols.quarter && first === null && grade !== null;
    const overallLow = overallIsVerdict && grade < t;
    // Clicking anywhere on the class's row opens the grade chart; again
    // closes it.
    const key = `${uid}:${c.id || c.name}`;
    // Every class opens (its week list), grades hidden or not; the chart
    // inside is only there when grades are shown.
    const open = openClass === key;
    const toggle = (inner, cls, label) => `<button type="button" class="${cls}" data-act="toggle-chart" data-key="${escapeHtml(key)}" aria-expanded="${open}"${label ? ` aria-label="${escapeHtml(label)}"` : ''}>${inner}</button>`;
    const history = showGrades ? gradeHistory(c) : null;
    let trend = '';
    if (history) {
      const n = history.points.length;
      if (n >= TREND_MIN_GRADES && history.segments.length) {
        const first0 = history.segments[0].line[0].grade;
        const lastSeg = history.segments[history.segments.length - 1];
        const lastG = lastSeg.line[lastSeg.line.length - 1].grade;
        trend = `<span class="trend-line" role="img" aria-label="${escapeHtml(`${c.name} trend: from ${Math.round(first0)}% to ${Math.round(lastG)}% over ${n} grades`)}">${trendLine(history, t)}</span>`;
      }
    }
    const grades = showGrades
      // "▲ 6% vs Q1" sits just left of the quarter grade, so the grades
      // stay lined up in their columns.
      // The up pill sits left of the trend line, so the trend lines line up.
      ? `${(cols.quarter && upPill(c)) || ''}${trend}<span class="class-grade col-q${firstLow ? ' low' : ''}">${pctText(first, '')}</span>` +
        (oHead ? `<span class="class-overall col-o${overallLow ? ' low' : ''}">${pctText(c.overallGrade, '')}</span>` : '')
      : '';
    // The bar is this week's work in the class: graded or turned in, out of
    // everything due Monday to Sunday (the same count as this week's progress bar).
    // A low grade shows as the red pill on the grade itself.
    const wk = classWeek(c, marks, now, carriedWork(summary, full, c, now));
    // One segment per assignment due this week, filled left to right as
    // work is done. Nothing due: one grey bar and "No HW".
    const weekLabel = wk.total ? `${wk.done} of ${wk.total}` : '';
    // The Missing count: work the teacher marked Missing, still marked so
    // until it's graded, even once submitted or marked turned in or done.
    const missingN = wk.items.filter((i) => isCarried(i.a) && i.state !== 'graded').length;
    const missingTag = missingN
      ? `<span class="class-missing" role="img" aria-label="${missingN} missing" title="${missingN} missing">${MISSING_IMG}${missingN}</span>`
      : '';
    const bar = wk.total
      ? `<div class="week-row"><div class="seg-bar" role="img" aria-label="${escapeHtml(`${c.name}: ${wk.done} of ${wk.total} done this week`)}">` +
        Array.from({ length: wk.total }, (_, i) => `<i class="seg${i < wk.done ? ' on' : ''}"></i>`).join('') + '</div>' +
        `${missingTag}<span class="week-label">${escapeHtml(weekLabel)}</span></div>`
      : `<div class="week-row none"><div class="seg-bar" role="img" aria-label="${escapeHtml(`${c.name}: nothing due this week`)}"><i class="seg"></i></div>` +
        `${missingTag}<span class="week-label">No HW</span></div>`;
    // Its icon before its name, its color in the bar beside it: as on the
    // calendar (class-look.js; picked in Settings, or a best guess).
    const look = byClass.get(String(c.id ?? c.name));
    const icon = look ? `<span class="class-icon" aria-hidden="true">${look.icon}</span>` : '';
    const name = toggle(`<span class="chev${open ? ' open' : ''}">${CHEVRON}</span>${icon}<span class="class-name">${escapeHtml(c.name)}</span>`, 'class-toggle');

    let chart = '';
    if (open && showGrades) {
      const svg = renderGradeChart(history, { threshold: t, name: c.name });
      if (svg) drawnCharts.set(key, { history, gradeDisplay: settings.gradeDisplay });
      const classUrl = safeUrl(c.url);
      const link = classUrl ? `<a class="chart-link" href="${escapeHtml(classUrl)}">Open ${escapeHtml(c.name)} in Schoology</a>` : '';
      chart = `<div class="chart-box" data-key="${escapeHtml(key)}">` +
        (svg || '<p class="empty">No graded assignments with dates yet.</p>') +
        (svg ? `<div class="chart-legend"><span><i class="lg-dot ok"></i>${t}% or above</span><span><i class="lg-dot low"></i>below ${t}%</span><span><i class="lg-size"><i></i><i></i></i>bigger dot, more points</span><span><i class="lg-line"></i>class grade</span><span><i class="lg-pass"></i>${t}%</span></div>` : '') +
        classBestHtml(c, settings) +
        link + '</div>';
    }
    // The whole row (name, trend line, grades and bar) opens the class; the
    // class name stays the keyboard and screen-reader control.
    const row = `<div class="class-head"><span class="grow">${name}</span>${grades}</div>${bar}`;
    // The opened list: this week's work, with earlier Missing work carried in.
    const week = open ? weekListHtml(wk, uid, settings, showGrades, now, canMark) : '';
    return `<div class="class${open ? ' open' : ''}"${look ? ` style="--bar:${look.bar}"` : ''}>` +
      `<div class="class-row" data-act="toggle-chart" data-key="${escapeHtml(key)}">${row}</div>` +
      `${week}${chart}</div>`;
  });
  const dates = showGrades ? quarterDatesLine(list) : '';
  return `<section class="sec">${head}${rows.join('')}${dates ? `<p class="legend">${escapeHtml(dates)}</p>` : ''}</section>`;
}

// The class's highest score so far, under its grade chart:
// "⭐ Highest score · Unit 1 Test · Sep 22        100%".
export function classBestHtml(course, settings) {
  const best = classHighScore(course);
  if (!best) return '';
  const a = best.a;
  const when = a.due ? shortDay(a.due) : '';
  return `<div class="class-best"><span class="class-best-icon" aria-hidden="true">⭐</span>` +
    `<div class="grow compact-line"><span class="class-best-label">Highest score</span> · ${titleLink(a, 'row-title')}${when ? ` <span class="compact-course">(${escapeHtml(when)})</span>` : ''}</div>` +
    `<span class="row-grade">${escapeHtml(gradeText(a, settings))}</span></div>`;
}

// Hot off the press: the newest grades from the past 4 school days, at most 10 (rules.js recentGrades),
// newest first by due date (Schoology doesn't say when work was graded).
// One line each: the title (green when doing well) and the class (each cut
// short as needed, sharing the space evenly), how long ago it was due
// ("Yesterday"), then "33/34 A+ 🔥 97%" (or "7/10 C- 😮 70%" in red for a
// low grade). Hovering shows the whole title, the points and the due date
// (our own tooltip: see the pointerover handler).
export function renderHot(items, settings, showGrades, now = Date.now()) {
  if (!items.length) return '';
  const when = (a) => { const t = Date.parse(a.due || ''); return Number.isNaN(t) ? -Infinity : t; };
  const recent = [...items].sort((a, b) => when(b) - when(a));
  const rows = recent.map((a) => {
    const tier = showGrades ? gradeTier(a, settings) : '';
    const g = showGrades ? fullGradeText(a, { low: tier === 'low' }) : '';
    const rocket = isBonus(a) ? '<span class="bonus" title="Extra credit" aria-label="Extra credit">🚀</span>' : '';
    const age = a.due ? daysAgoLabel(a.due, now) : '';
    const tip = [ptsText(a), dueLabel(a)].filter(Boolean).join(' · ');
    // A new good grade still gets its small celebration (the star).
    return `<div class="row hot-row"${newAttr('grade', [a.id ?? a.title, a.score], tier === 'good' ? 'star' : '')} data-tip-title="${escapeHtml(a.title)}" data-tip="${escapeHtml(tip)}">` +
      `<div class="grow hot-line">${titleLink(a, `row-title hot-title${tier === 'good' ? ' good' : ''}`)}` +
      (a.courseName ? `<span class="hot-class">${escapeHtml(a.courseName)}</span>` : '<span></span>') + '</div>' +
      rocket + (age ? `<span class="hot-age">${escapeHtml(age)}</span>` : '') +
      (g ? `<span class="hot-grade${tier === 'low' ? ' low' : ''}">${escapeHtml(g)}</span>` : '') + '</div>';
  });
  return section('Hot off the press', rows.join(''), SECTION_EMOJI.hot);
}

// The section title says "Submitted, not graded yet", so Schoology-reported
// submissions need no note; the family's own marks say which they are.
export const WAITING_HOW = {
  turnedIn: 'Marked turned in',
  done: 'Marked done',
};

// Submitted, not graded yet: grouped by class (a heading with the class's
// count), one thin row per item. Classes with nothing waiting don't show.
// Within a class: Schoology-reported submissions first, then the family's
// own marks, each by due date.
export function renderWaiting(summary, uid, courses = [], now = Date.now()) {
  // This week's work, and earlier Missing work, is listed under its class
  // (Classes); this section keeps the rest: earlier weeks' work still
  // waiting for a grade (and anything marked ahead of time), so it usually
  // doesn't show.
  // Earlier Missing work that's since been submitted shows checked off in
  // its class instead.
  // Work marked done here is not listed: it stays where it was, struck through.
  const waiting = summary.waiting.filter((a) => !dueThisWeek(a, now) && !isCarried(a) && a.waitingReason !== 'turnedIn' && a.waitingReason !== 'done');
  const n = waiting.length;
  if (!n) return '';
  const order = { submitted: 0, turnedIn: 1, done: 2 };
  const due = (a) => {
    const t = Date.parse(a.due || '');
    return Number.isNaN(t) ? Infinity : t;
  };
  const groups = new Map(); // class name -> items
  for (const a of waiting) {
    const name = a.courseName || 'Other';
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(a);
  }
  // Classes in the order the Classes section lists them.
  const rank = new Map(courses.map((c, i) => [c.name, i]));
  const names = [...groups.keys()].sort((x, y) => (rank.has(x) ? rank.get(x) : 1e9) - (rank.has(y) ? rank.get(y) : 1e9) || x.localeCompare(y));
  const blocks = names.map((name) => {
    const items = groups.get(name).sort((x, y) => order[x.waitingReason] - order[y.waitingReason] || due(x) - due(y));
    const rows = items.map((a) => {
      // Just the date ("Nov 24"), not "Due Nov 24".
      const date = (a.due && shortDate(a.due)) || a.dueText || '';
      const meta = [date, ptsText(a), WAITING_HOW[a.waitingReason] || ''].filter(Boolean).map(escapeHtml).join(' · ');
      // Still marked Missing on Schoology (submitted or turned in, not yet graded).
      const missingTag = a.status === 'missing' ? `<span class="missing-tag">${MISSING_IMG}Missing</span>` : '';
      const undo = a.waitingReason === 'submitted'
        ? ''
        : `<button class="link-btn" type="button" data-act="undo" data-reason="${a.waitingReason}" data-uid="${escapeHtml(uid)}" data-aid="${escapeHtml(a.id ?? '')}" aria-label="Undo: ${escapeHtml(a.title)}">Undo</button>`;
      return `<div class="waiting"><div class="grow compact-line">${titleLink(a, 'waiting-title')}${meta ? ` <span class="compact-course">(${meta})</span>` : ''}</div>${missingTag}${undo}</div>`;
    });
    return `<div class="wait-class"><h3 class="wait-h">${escapeHtml(name)} · ${items.length}</h3>${rows.join('')}</div>`;
  });
  return section(`Submitted, not graded yet · ${n}`, blocks.join(''), SECTION_EMOJI.waiting);
}

// This week's progress bar, along the bottom of the name card: graded (dark
// blue), then turned in and waiting for a grade (light blue), then work
// with nothing to turn in online whose due date has passed, counted as
// done (striped light blue, "done offline"), then Missing work from any
// week of the quarter (the Missing orange), then Overdue work (amber), out
// of everything due Monday to Sunday; the rest is still to do. No legend: hovering (or tapping) a part
// says what it is ("3 graded", "2 turned in", "1 remaining").
export function weekBar(w, span) {
  if (!w.total) return '';
  const missing = w.missing || 0;
  const overdue = w.overdue || 0;
  const passed = w.passed || 0;
  const n = w.graded + w.submitted + passed;
  const left = Math.max(0, w.total - n - missing - overdue);
  const label = `${n} of ${w.total} assignments, ${span}: ${w.graded} graded, ${w.submitted} turned in, ${passed ? `${passed} done offline, ` : ''}` +
    `${missing ? `${missing} missing, ` : ''}${overdue ? `${overdue} overdue, ` : ''}${left} remaining`;
  const parts = [
    { n: w.graded, cls: 'graded', tip: `${w.graded} graded` },
    { n: w.submitted, cls: 'turned-in', tip: `${w.submitted} turned in` },
    { n: passed, cls: 'passed', tip: `${passed} done offline` },
    { n: missing, cls: 'missing', tip: `${missing} missing` },
    { n: overdue, cls: 'overdue', tip: `${overdue} overdue` },
    { n: left, cls: 'left', tip: `${left} remaining` },
  ].filter((p) => p.n > 0);
  const segs = parts.map((p) => `<span class="wk-part ${p.cls}" data-tip="${escapeHtml(p.tip)}" style="flex-grow:${p.n}"></span>`).join('');
  return `<div class="wk-progress" role="img" aria-label="${escapeHtml(label)}">` +
    // Snoopy's paw print rides the bar: at the start with nothing done, at
    // the far end when everything is.
    `<div class="wk-bar" aria-hidden="true">${segs}<div class="wk-tip" hidden></div>` +
    `<span class="wk-paws" data-done="${n}" style="--done:${(n / w.total).toFixed(4)}">${PAW_SVG}</span></div>` +
    `<div class="wk-count" aria-hidden="true"><b>${n} of ${w.total}</b> done · ${escapeHtml(span)}</div></div>`;
}

export function shortDay(iso) {
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

// Records: personal bests this school year, saved so they only go up.
export function renderRecords(records, showGrades, now) {
  if (!records) return '';
  const rows = [];
  const add = (icon, title, detail, value, rec) => rows.push(
    `<div class="record"${newAttr('record', [title, value], 'tada')}><span class="record-icon" aria-hidden="true">${icon}</span>` +
    `<div class="grow"><div class="record-title">${escapeHtml(title)}${isNewRecord(rec, now) ? '<span class="new-tag">NEW</span>' : ''}</div>` +
    `<div class="sub record-detail">${escapeHtml(detail)}</div></div><span class="record-value">${escapeHtml(value)}</span></div>`);
  // Highest score is shown per class, under each class's grade chart.
  const { bestWeek: bw, cleanRun: cr, classGrade: cg, extraCredit: ec } = records;
  if (bw) add('🗓️', 'Best week', `Everything turned in · week of ${shortDay(bw.info.start)}`, `${bw.value} of ${bw.value}`, bw);
  if (cr) {
    const weeks = Math.floor(cr.value / 7);
    const value = cr.value >= 14 ? `${weeks} weeks` : `${cr.value} days`;
    const detail = cr.info.ongoing ? `Since ${shortDay(cr.info.start)} · still going` : `${shortDay(cr.info.start)} to ${shortDay(cr.info.end)}`;
    add('🔥', 'Longest run with nothing missing', detail, value, cr);
  }
  if (ec && showGrades) {
    const i = ec.info || {};
    const detail = `${i.classes} ${i.classes === 1 ? 'class' : 'classes'} · ${i.items} ${i.items === 1 ? 'assignment' : 'assignments'}`;
    add('🚀', 'Extra credit this year', detail, `+${ec.value} ${ec.value === 1 ? 'pt' : 'pts'}`, ec);
  }
  if (cg && showGrades) add('📈', 'Highest class grade', [cg.info.course, cg.info.period].filter(Boolean).join(' · '), pctText(cg.value), cg);
  if (!rows.length) return '';
  return section('Records', rows.join(''), SECTION_EMOJI.records);
}

export const FEEDBACK_EMAIL = 'gradesdashboard@hirtfamily.net';
// The promo site (footer "About" link).
export const ABOUT_URL = 'https://snoopysgrades.com/';
export const RELEASE_NOTES_URL = 'https://github.com/megahirt/schoology-grades-extension/blob/main/RELEASE_NOTES.md';
export const COFFEE_URL = 'https://buymeacoffee.com/megahirt';

// "Send feedback": the family's own mail app, with the version and browser
// in the subject. Never any grades or names.
export function feedbackHref(browser) {
  let version = '';
  try { version = browser.runtime.getManifest().version || ''; } catch { version = ''; }
  const ua = (globalThis.navigator && navigator.userAgent) || '';
  const name = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'browser';
  const subject = `Snoopy's Grades feedback (${['v' + version, name].filter((x) => x && x !== 'v').join(', ')})`;
  return `mailto:${FEEDBACK_EMAIL}?subject=${encodeURIComponent(subject)}`;
}

export function verdictPill(verdict) {
  const cls = verdict === 'GO' ? 'go' : verdict === 'NO-GO' ? 'nogo' : 'unknown';
  return `<span class="pill ${cls}">${verdict}</span>`;
}

// A red NO-GO disc that takes the place of a child's picture (any size).
export function noGoCircle(cls = 'avatar nogo-circle') {
  return `<svg class="${cls}" viewBox="0 0 40 40" role="img" aria-label="NO-GO">` +
    '<circle cx="20" cy="20" r="20" fill="#b42318"/>' +
    '<circle cx="20" cy="20" r="17.5" fill="none" stroke="#ffffff" stroke-opacity="0.35" stroke-width="1.2"/>' +
    '<text x="20" y="18.2" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="11" font-weight="800" fill="#ffffff" letter-spacing="0.4">NO</text>' +
    '<text x="20" y="29" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="11" font-weight="800" fill="#ffffff" letter-spacing="0.4">GO</text>' +
    '</svg>';
}

export function avatarHtml(d) {
  return d.pictureUrl
    ? `<img class="avatar" src="${escapeHtml(d.pictureUrl)}" alt="" data-initials="${escapeHtml(initials(d.studentName))}">`
    : `<span class="avatar" aria-hidden="true">${escapeHtml(initials(d.studentName))}</span>`;
}

// One child's (or the student's own) dashboard body.
export function renderStudentBody(d, uid, settings, marks, { isParentView, openClass = null, records = null, now = Date.now(), myTasks = [], miniAnchor = now, looks = {} }) {
  // Tidy class names ("07 English" -> "English") for everything below.
  const courses = cleanCourseNames(d.courses || []);
  // Marks are a student's own, with one exception: a parent can mark Overdue
  // work turned in, so a parent's marks count on Overdue items only.
  const canMark = !isParentView;
  // The lists as Schoology has them: a marked item stays in its place.
  // The lists as of `now` (the dashboard's time: tests pass a fixed one).
  const at = { ...settings, now };
  const full = summarizeStudent(courses, at, [], []);
  const overdueIds = new Set(full.overdueItems.map((a) => String(a.id)));
  const own = canMark
    ? { turnedIn: marks.turnedIn || [], done: marks.done || [] }
    : { turnedIn: (marks.turnedIn || []).filter((id) => overdueIds.has(String(id))), done: [] };
  const summary = summarizeStudent(courses, at, own.turnedIn, own.done);
  // Own tasks (my-tasks.js) are ticked off by whoever is looking, parent too.
  const mineDone = canMark ? [] : (marks.done || []).filter((id) => String(id).startsWith('mine:'));
  const marked = new Set([...own.turnedIn, ...own.done, ...mineDone].map(String));
  const showGrades = settings.gradeVisibility === 'both'
    || (settings.gradeVisibility === 'parent' && isParentView)
    || (settings.gradeVisibility === 'student' && !isParentView);
  const failed = Boolean(d.error);
  const partial = !failed && isPartial(d);
  let html = '';

  if (failed) {
    html += `<div class="card unknown"><div class="card-head">${avatarHtml(d)}<div class="grow"><div class="card-name">${escapeHtml(d.studentName || 'Student')}</div>` +
      `<div class="card-reason">Could not read these grades just now. Press Refresh to try again.</div></div>${isParentView ? verdictPill('UNKNOWN') : ''}</div></div>`;
  } else {
    // The same card for parents and students: picture, name, the Missing and
    // Due soon chips and this week's progress bar. Only the GO/NO-GO verdict is for
    // parents (when the badge is on).
    const verdictsOn = isParentView && settings.showGoNoGo;
    const verdict = partial ? 'UNKNOWN' : summary.verdict.verdict;
    const good = verdict === 'GO';
    // Only a NO-GO earns a badge (GO is the quiet default). UNKNOWN keeps its
    // badge too, since its line underneath explains why there's no verdict.
    // NO-GO replaces the child's picture with the NO-GO circle (no separate
    // badge). UNKNOWN keeps a badge, explained by the line under the name.
    const showNoGo = verdictsOn && verdict === 'NO-GO';
    const pill = verdictsOn && verdict === 'UNKNOWN' ? verdictPill(verdict) : '';
    // Compact metrics, only when non-zero: Missing and Overdue (what's still
    // unmarked). Classes below the passing grade show in Classes, in red.
    const stats = [];
    if (summary.missingCount > 0) {
      stats.push({ value: String(summary.missingCount), icon: MISSING_IMG, label: 'Missing', bad: summary.missingCount >= settings.missingThreshold });
    }
    const overdueCount = summary.overdueItems.length;
    if (overdueCount > 0) stats.push({ value: String(overdueCount), icon: `<span class="stat-hg">${SECTION_EMOJI.overdue}</span>`, label: 'Overdue', bad: overdueCount >= settings.overdueThreshold });
    const cardTone = !verdictsOn ? 'plain' : partial ? 'unknown' : good ? 'go' : 'nogo';
    // Just the picture, name and (when on) the GO/NO-GO badge. The only
    // line under the name is for an UNKNOWN verdict, which needs a reason.
    const reason = partial ? `<div class="card-reason">Only part of the grades loaded${verdictsOn ? ', so no verdict yet' : ''}. Press Refresh.</div>` : '';
    // The bar counts this week's work plus this quarter's earlier Missing
    // and Overdue work (still to do), drawn in their own colors.
    let bar = '';
    if (!partial) {
      // The same items as the class bars: this week's work plus earlier
      // Missing and Overdue work carried in.
      const w = { total: 0, graded: 0, submitted: 0, passed: 0, missing: 0, overdue: 0 };
      for (const c of courses) {
        for (const { state } of classWeek(c, own, now, carriedWork(summary, full, c, now)).items) {
          w.total += 1;
          if (state === 'graded') w.graded += 1;
          else if (state === 'passed') w.passed += 1;
          else if (WEEK_DONE.has(state)) w.submitted += 1;
          else if (state === 'missing') w.missing += 1;
          else if (state === 'overdue') w.overdue += 1;
        }
      }
      bar = weekBar(w, weekSpan(now));
    }
    // One row: picture, name, then the pills stacked at the right. The
    // week's progress bar runs along the bottom.
    html += `<div class="card ${cardTone}">` +
      `<div class="card-head">${showNoGo ? noGoCircle() : avatarHtml(d)}<div class="grow"><div class="card-name">${escapeHtml(d.studentName || 'Student')}</div>` +
      `${reason}</div>${pill}` +
      (stats.length
        ? `<div class="stats">${stats.map((st) => `<div class="stat"><span class="stat-v${st.bad ? ' low' : ''}">${escapeHtml(st.value)}</span>` +
          (st.icon ? `<span class="stat-icon" aria-hidden="true">${st.icon}</span>` : '') +
          `<span class="stat-l">${escapeHtml(st.label)}</span></div>`).join('')}</div>`
        : '') + `</div>${bar}</div>`;
  }

  if (Array.isArray(d.parseWarnings) && d.parseWarnings.length) {
    html += `<p class="warn">${d.parseWarnings.map(escapeHtml).join('<br>')}</p>`;
  }
  if (!failed) {
    html += renderMissing(full, uid, { isParentView, marked });
    html += renderOverdue(full, uid, { marked, now });
    // Own tasks join Due soon only (my-tasks.js): never the verdict, bar or records.
    html += renderDue(withMyTasks(full, myTasks, now, dueSoonEnd(now)), uid, { isParentView, marked, now, name: d.studentName });
    html += renderTestsAhead(full);
    html += renderHot(summary.recentGrades, settings, showGrades, now);
    html += renderMiniCalendar(d, { isParentView, marks, now, anchor: miniAnchor, myTasks, looks });
    html += renderClasses(courses, settings, showGrades, uid, openClass, { marks: own, summary, full, now, canMark, byClass: classLooks(d.courses || [], looks) });
    html += renderRecords(records, showGrades, now);
    html += renderWaiting(summary, uid, visibleCourses(courses), now);
  }
  return { html, summary };
}

// The header logo: the plain icon, or on and just before a holiday its
// holiday picture (holidays.js), drawn taller so the tile stays the same
// size and the hat rises above it. Hovering it names the day.
export const LOGO_PX = 36;
export function headLogoHtml(holiday, src) {
  if (!holiday || !src) return `<img class="head-logo" src="${appLogo}" alt="" width="${LOGO_PX}" height="${LOGO_PX}">`;
  return `<img class="head-logo holiday" src="${escapeHtml(src)}" alt="${escapeHtml(holiday.name)}" title="${escapeHtml(holiday.label)}" height="${Math.round(LOGO_PX * ICON_SCALE)}">`;
}
// The holiday picture: a WebP in the extension (icons/holidays/), which the
// manifest makes web-accessible on the Schoology sites, so the in-page panel
// loads it directly, like the popup and settings do. If it can't load (on a
// site that isn't listed, say), the plain logo takes its place (render).
export function holidayLogoUrl(browser, slug) {
  try {
    return browser.runtime.getURL(`icons/holidays/${slug}.webp`);
  } catch {
    return null;
  }
}

// A running refresh's progress: the bar's percent (never empty: the first
// step is already under way) and the step text ("Reading grades · 2 of 5").
export function refreshProgress(refreshState) {
  const total = Math.max(1, Number(refreshState && refreshState.total) || 1);
  const doneSteps = Math.min(total, Number(refreshState && refreshState.done) || 0);
  const pct = Math.max(8, Math.round(((doneSteps + 0.5) / total) * 100));
  const step = `${(refreshState && refreshState.label) || ''}${total > 1 ? ` · ${Math.min(doneSteps + 1, total)} of ${total}` : ''}`;
  return { pct, step };
}

// Signed out of Schoology: only this, none of the saved grades (old data
// with a banner was confusing). The link goes to the site's own sign-in page
// (storage.js loginUrlFor: the one last seen there, else /login).
export function signedOutHtml(loginUrl) {
  return '<div class="signed-out" role="alert">' +
    `<b>You're signed out of Schoology.</b> <a href="${escapeHtml(safeUrl(loginUrl) || '')}">Log in to Schoology</a> to see your grades.</div>`;
}
