// dashboard-view.js — the dashboard UI, shared by the toolbar popup
// (popup/popup.js) and the in-page panel on Schoology pages (src/panel.js).
// Layout follows the "Schoology Dashboard Panel" design:
//   header (title or "Hi, <name>", updated time, refresh, close in the panel)
//   → child switcher (parents with 2+ children)
//   → verdict card (GO/NO-GO pill when settings.showGoNoGo, reason, numbers)
//   → Missing (grey ✓ "Mark as turned in") → Overdue (grey ✓ "Mark as turned in", parents too)
//   → Due soon (grey ✓ "Mark as done")
//   → Classes (grade bars with the passing line) → Doing well / Not so good
//   → Records (personal bests, rewards.js) → Submitted, not graded yet (with Undo)
//   → footer. The card also carries this week's progress bar (parents).
// Every verdict is recomputed locally with rules.js, so marks show at once.
//
// mountDashboard(container, options) renders into any element (a popup body
// or a shadow root) and re-renders whenever the stored data changes, so every
// open popup and panel stays in sync. It only uses APIs that also work in
// content scripts: browser.storage and browser.runtime.sendMessage/getURL.

import { summarizeStudent, familyDueDates, assignmentPercent, isExtraCredit, isBonus, hasGradeData, effectiveSettings, isStudentAccount } from './rules.js';
import {
  loginUrlFor,
  getSettings,
  setSettings,
  getTurnedIn,
  setTurnedIn,
  getMarkedDone,
  setMarkedDone,
  storageGet,
  storageGetMany,
  storageSet,
  storageRemove,
  getSite,
  setSite,
  changedFor,
  getSites,
} from './storage.js';
import { cleanCourseNames } from './names.js';
import { escapeHtml, safeUrl } from './html.js';
import { gradeHistory } from './grade-history.js';
import { renderGradeChart, chartHover, chartUnhover, smoothPath, linePoints } from './grade-chart.js';
import { quarterChange, isNewRecord, classHighScore, classWeek, weekRange, dueThisWeek, WEEK_DONE } from './rewards.js';
import { composeMessage, composeHash, composeUrlFor } from './teacher-email.js';
import { captureDashboard, copyImage, shareImage, saveImage, isApplePlatform } from './screenshot.js';
import css from './dashboard.css';
import { enterDemoMode, exitDemoMode, hasNoSavedData, DEMO_KEY } from './demo-mode.js';
import { holidayFor, ICON_SCALE } from './holidays.js';
// Bundled as a data: URL (scripts/build.mjs) so the panel can show it inside
// Schoology's page without exposing extension files to web pages.
import npcLogo from '../icons/npc_icon_tiny.png';
// The extension's own logo (the rocket), beside the dashboard's title.
import appLogo from '../icons/icon128.png';
// Schoology's own Missing icon (from its asset CDN, 14×12), so "Missing"
// here looks like Missing on Schoology's grades page.
import missingIcon from '../icons/schoology-missing.png';

export const MISSING_IMG = `<img class="missing-icon" src="${missingIcon}" alt="" width="14" height="12">`;

export const DASHBOARD_CSS = css;


// Dev builds only (scripts/build.mjs --dev defines __DEV__): a footer switch
// between real Schoology (the default) and the local mock server
// (`npm run mock-server`). Production builds never show it.
const IS_DEV = typeof __DEV__ !== 'undefined' && __DEV__;  
// The What's new note for this version (RELEASE_NOTES.md, bundled by
// scripts/build.mjs): { version, sections: [{ title, items: [parts] }] },
// or null (tests, builds without notes).
const WHATS_NEW = typeof __WHATS_NEW__ !== 'undefined' ? __WHATS_NEW__ : null;  
export { REAL_SCHOOLOGY } from './sites.js';
import { REAL_SCHOOLOGY } from './sites.js';
export const MOCK_SCHOOLOGY = 'http://localhost:8123';
const STALE_MS = 24 * 60 * 60 * 1000;
// A refresh still marked running after this long is treated as dead (the
// service worker can be stopped mid-refresh).
const REFRESH_STUCK_MS = 3 * 60 * 1000;

// Only part of the grades loaded (some rows unreadable): never show a GO or
// NO-GO built on partial data.
export function isPartial(d) {
  return Array.isArray(d && d.parseWarnings)
    && d.parseWarnings.some((w) => /could not be read|did not parse/i.test(String(w)));
}

export function refreshRunning(state, now = Date.now()) {
  return Boolean(state && state.running && now - Date.parse(state.startedAt || 0) < REFRESH_STUCK_MS);
}

// A refresh that failed because nobody is signed in to Schoology.
export function isSignedOutError(error) {
  return error === 'NOT_LOGGED_IN' || error === 'LOGGED_OUT';
}

function friendlyRefreshError(error) {
  if (isSignedOutError(error)) return 'Please log in to Schoology to see the latest.';
  if (error === 'SCHOOLOGY_UNAVAILABLE') return 'Couldn’t reach Schoology. Press Refresh to try again.';
  return `Couldn’t refresh: ${error || 'unknown error'}`;
}

// escapeHtml lives in html.js; re-exported for the modules that import it
// from here.
export { escapeHtml };

// Line icons (stroke = currentColor), decorative: the buttons carry labels.
const ICON = {
  refresh: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><g stroke-width="2"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 4v5h-5"/></g></svg>',
  close: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" aria-hidden="true"><g stroke-width="2"><path d="M6 6l12 12M18 6L6 18"/></g></svg>',
  // Android and most of the web: three connected dots.
  shareDots: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><g stroke-width="2"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4"/><path d="M15.4 6.5l-6.8 4"/></g></svg>',
  // Mac, iPhone and iPad: a box with an arrow up.
  shareApple: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><g stroke-width="2"><path d="M12 3v12"/><path d="M8 7l4-4 4 4"/><path d="M7 11H6a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6a2 2 0 0 0-2-2h-1"/></g></svg>',
  mail: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><g stroke-width="2"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3.5 6.5l8.5 6.5 8.5-6.5"/></g></svg>',
  check: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><g stroke-width="2.25"><path d="M5 12.5l4.5 4.5L19 7.5"/></g></svg>',
  // Submitted, not graded yet: an outbox tray (sent, waiting for the teacher).
  // Mark as done: a page with a check inside it. Undo: a curved arrow back.
  docCheck: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><g stroke-width="1.9"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 14.5l2.200 2.200 4-4.400"/></g></svg>',
  undo: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><g stroke-width="2.2"><path d="M9 14L4 9l5-5"/><path d="M4 9h10.500a5.500 5.500 0 0 1 0 11H11"/></g></svg>',
  tray: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><g stroke-width="2.2"><path d="M3 13v5a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5"/><path d="M3 13h5l1.5 2.5h5L16 13h5"/><path d="M12 11V3.5"/><path d="M8.5 7L12 3.5 15.5 7"/></g></svg>',
  spinner: '<svg class="spin" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" aria-hidden="true"><g stroke-width="2.25"><path d="M12 3a9 9 0 1 0 9 9"/></g></svg>',
  printer: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><g stroke-width="2"><path d="M6 9V3h12v6"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="7" rx="1"/></g></svg>',
  cog: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><g stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></g></svg>',
  checkSmall: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><g stroke-width="2.25"><path d="M5 12.5l4.5 4.5L19 7.5"/></g></svg>',
};

export function initials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  const first = parts[0][0] || '';
  const last = parts.length > 1 ? parts[parts.length - 1][0] : '';
  return (first + last).toUpperCase();
}

function firstName(name) {
  return String(name || '').trim().split(/\s+/)[0] || 'Student';
}

function shortDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function dueLabel(a) {
  if (a.due) {
    const s = shortDate(a.due);
    if (s) return `Due ${s}`;
  }
  return a.dueText ? `Due ${a.dueText}` : '';
}

export function updatedLabel(iso) {
  const when = new Date(iso);
  if (Number.isNaN(when.getTime())) return '';
  const time = when.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const today = new Date();
  if (when.toDateString() === today.toDateString()) return `Updated today, ${time}`;
  return `Updated ${shortDate(iso)}, ${time}`;
}

export function gradeText(a, settings) {
  const pct = assignmentPercent(a);
  if (pct === null && isExtraCredit(a)) return `+${Math.round(a.score * 100) / 100} pts`;
  if (pct === null) return a.status === 'graded' && a.letterGrade ? String(a.letterGrade) : '';
  if (settings.gradeDisplay === 'points' && a.maxPoints) return `${a.score}/${a.maxPoints}`;
  return `${Math.round(pct)}%`;
}

// What an assignment is worth ("10 pts"), never what was earned (the
// percent shows that). Empty when Schoology doesn't say: parents only see
// the total once the work is graded.
export function ptsText(a) {
  const m = a && a.maxPoints;
  if (typeof m !== 'number' || !(m > 0)) return '';
  const n = Math.round(m * 100) / 100;
  return `${n} ${n === 1 ? 'pt' : 'pts'}`;
}

// Largest point value first; work with no known value keeps its order, last.
export function byPointsDesc(list, get = (x) => x) {
  const val = (x) => (typeof get(x).maxPoints === 'number' ? get(x).maxPoints : -1);
  return list.map((x, i) => ({ x, i })).sort((p, q) => val(q.x) - val(p.x) || p.i - q.i).map(({ x }) => x);
}

// Due soon within a day: work turned in online first (it has a badge, and
// can be done and turned in from home), then the rest; each by points.
export function dueSoonOrder(list) {
  const pts = byPointsDesc(list);
  return [...pts.filter((a) => VIA[a.via]), ...pts.filter((a) => !VIA[a.via])];
}

function mostCommon(values) {
  const counts = new Map();
  for (const v of values) if (v) counts.set(v, (counts.get(v) || 0) + 1);
  let best = null;
  for (const [v, n] of counts) if (!best || n > counts.get(best)) best = v;
  return best;
}

// Column labels for a child's class list: the quarter the verdict uses
// ("Quarter 2") and the second column ("Semester", or "Overall" once a later
// semester has grades). Courses without quarters fall back individually.
export function gradeColumns(courses) {
  const list = courses || [];
  return {
    quarter: mostCommon(list.filter((c) => c.quarterGrade !== null && c.quarterGrade !== undefined).map((c) => c.gradeLabel)),
    overall: mostCommon(list.map((c) => c.overallLabel)),
  };
}

// "Quarter 2 is from Oct 19 to Dec 15." from the grading-period title
// Schoology shows on the grades page ("Quarter 2: 10/19/2026 - 12/15/2026").
export function quarterDatesLine(courses) {
  const titles = (courses || [])
    .filter((c) => typeof c.quarterGrade === 'number' && c.gradeSource)
    .map((c) => c.gradeSource);
  const title = mostCommon(titles);
  if (!title) return '';
  const m = String(title).match(/^([^:]+):\s*(\d{1,2})\/(\d{1,2})\/(\d{2,4})\s*[-–]\s*(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (!m) return '';
  const year = (y) => (Number(y) < 100 ? 2000 + Number(y) : Number(y));
  const start = new Date(year(m[4]), Number(m[2]) - 1, Number(m[3]));
  const end = new Date(year(m[7]), Number(m[5]) - 1, Number(m[6]));
  const fmt = (d) => d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  return `${m[1].trim()} is from ${fmt(start)} to ${fmt(end)}.`;
}

function pctText(n, sign = '%') {
  return typeof n === 'number' ? `${Math.round(n * 10) / 10}${sign}` : '—';
}
// Column headings, short: "Quarter 2" -> "Q2", "Semester 1" -> "S1", "Semester" -> "Sem".
function shortHead(label) {
  const t = String(label || '').trim();
  const m = t.match(/^(quarter|semester|trimester)\s*(\d+)?$/i);
  if (!m) return t;
  const k = m[1][0].toUpperCase();
  return m[2] ? `${k}${m[2]}` : { Q: 'Qtr', S: 'Sem', T: 'Tri' }[k];
}

// Section headings carry an emoji; sections with no items are left out.
const SHARE_LABEL = 'Share a picture of the dashboard';
const PRINT_LABEL = 'Print on one page';
export const SECTION_EMOJI = {
  missing: MISSING_IMG, // Schoology's Missing icon rather than an emoji
  overdue: '😬',
  due: '⌛',
  classes: '🏛️',
  notSoGood: '📉',
  doingWell: '🎉',
  hot: '🌶️🏋️',
  waiting: '📬',
  records: '🏆',
};

// Demo mode's banner, at the very bottom of every dashboard.
export const DEMO_BANNER = '<div class="demo-banner"><button type="button" class="demo-exit" data-act="exit-demo">Exit demo mode</button></div>';

function sectionHeading(title, emoji, extraClass = '') {
  // `emoji` is trusted markup from SECTION_EMOJI (an emoji, or the icon <img>).
  return `<h2 class="sec-h${extraClass}"><span class="sec-emoji" aria-hidden="true">${emoji}</span>${escapeHtml(title)}</h2>`;
}

function section(title, inner, emoji) {
  return `<section class="sec">${sectionHeading(title, emoji)}${inner}</section>`;
}

// "New since you last looked" (see mountDashboard's showNew): an item that
// can be new carries data-new="<kind>:<id…>", and good news also carries
// data-cue (which small celebration plays): star, tada or rocket.
function newAttr(kind, parts, cue = '') {
  const key = [kind, ...parts].map((p) => String(p ?? '')).join(':');
  return ` data-new="${escapeHtml(key)}"${cue ? ` data-cue="${cue}"` : ''}`;
}

function titleLink(a, cls = 'item-title') {
  const url = safeUrl(a.url);
  return url
    ? `<a class="${cls}" href="${escapeHtml(url)}">${escapeHtml(a.title)}</a>`
    : `<span class="${cls}">${escapeHtml(a.title)}</span>`;
}

// Marking work done is a student's own note (parents can't). A marked item
// stays where it is, struck through, with Undo in place of the mark button.
// `full` is the list as Schoology has it; `marked` the ids marked here.
function markButton(a, uid, { marked, act, verb }) {
  const aid = escapeHtml(a.id ?? '');
  return marked
    ? `<button class="check-btn undo" type="button" data-act="undo" data-reason="${act === 'done' ? 'done' : 'turnedIn'}" data-uid="${escapeHtml(uid)}" data-aid="${aid}" aria-label="Undo: ${escapeHtml(a.title)}" title="Undo">${ICON.undo}</button>`
    : `<button class="check-btn" type="button" data-act="${act}" data-uid="${escapeHtml(uid)}" data-aid="${aid}" aria-label="Mark ${escapeHtml(a.title)} as ${verb}" title="Mark as ${verb}">${ICON.docCheck}</button>`;
}

function renderMissing(full, uid, { isParentView = false, marked = new Set() } = {}) {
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
function overdueAge(a, now) {
  const due = new Date(a.due);
  if (Number.isNaN(due.getTime())) return '';
  const day = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x.getTime(); };
  const days = Math.round((day(now) - day(due)) / 86400000);
  return days <= 0 ? 'Today' : days === 1 ? '1 day' : `${days} days`;
}
function renderOverdue(full, uid, { marked = new Set(), now = Date.now() } = {}) {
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
// within 6 hours, else "Today" or "Tomorrow". Hours and minutes need a due
// time; work with only a due date keeps the day.
export function dueSoonWhen(a, day, now = Date.now()) {
  const fallback = day === 'today' ? 'Today' : 'Tomorrow';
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

const timed = (a) => Boolean(a && a.due && /T/.test(String(a.due)));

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
function renderDue(full, uid, { isParentView = false, marked = new Set(), now = Date.now() } = {}) {
  const items = [
    // Within a day: online work first, then largest point value first.
    ...dueSoonOrder(full.dueToday).map((a) => ({ a, cls: 'today' })),
    ...dueSoonOrder(full.dueTomorrow).map((a) => ({ a, cls: 'tomorrow' })),
  ];
  if (!items.length) return '';
  let left = 0;
  const rows = items.map(({ a, cls }) => {
    const isMarked = !isParentView && marked.has(String(a.id));
    if (!isMarked) left += 1;
    const when = dueSoonWhen(a, cls, now);
    const soon = /min|hour/.test(when) ? ' soon' : '';
    const tip = [a.title, ptsText(a)].filter(Boolean).join(' · ');
    return `<div class="row due-row${isMarked ? ' marked' : ''}"${newAttr('due', [a.id ?? a.title])} title="${escapeHtml(tip)}">` +
      `<div class="grow due-line">${titleLink(a, 'row-title due-title')}` +
      (a.courseName ? `<span class="due-class">${escapeHtml(a.courseName)}</span>` : '') + '</div>' +
      viaSlot(a) + `<span class="chip ${cls}${soon}"${timed(a) ? ` data-due="${escapeHtml(a.due)}" data-day="${cls}"` : ''}>${escapeHtml(when)}</span>` +
      (isParentView ? '' : markButton(a, uid, { marked: isMarked, act: 'done', verb: 'done' })) + '</div>';
  });
  return section(`Due soon · ${left}`, rows.join(''), SECTION_EMOJI.due);
}

// Classes: only real classes, i.e. ones with grade data. Sections with no
// grades posted (advisory, house group) are left out.
export function visibleCourses(courses) {
  return (courses || []).filter((c) => hasGradeData(c));
}

// Grade histories of the charts currently drawn, for hover:
// key -> { history, gradeDisplay }.
const drawnCharts = new Map();
const CHEVRON = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><g stroke-width="2.5"><path d="M9 6l6 6-6 6"/></g></svg>';

// "▲ 6% vs Q1" for a class whose quarter grade is up on last quarter.
function upPill(course) {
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
const TREND_MIN_GRADES = 5;
function trendLine(history, threshold) {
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

// Where an assignment is turned in (assignment-page.js, read from its own
// page): a small gray letter in a white circle. Not a logo. No badge means
// it isn't turned in online, or the page didn't say. In Overdue and Due
// soon it sits in its own column by the right edge (viaSlot), so the
// badges line up.
const VIA = {
  schoology: { letter: 'S', label: 'Schoology assignment' },
  google: { letter: 'G', label: 'Google assignment' },
  deltamath: { letter: 'Δ', label: 'DeltaMath assignment' },
  online: { letter: '', label: 'Online assignment' },
};
const GLOBE = '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" aria-hidden="true"><g stroke-width="2.4"><circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z"/></g></svg>';
export function viaBadge(a) {
  const v = a && VIA[a.via];
  if (!v) return '';
  return `<span class="via via-${a.via}" role="img" aria-label="${v.label}" title="${v.label}">${v.letter ? escapeHtml(v.letter) : GLOBE}</span>`;
}
// The same badge in a fixed-width slot (empty when there's none).
function viaSlot(a) {
  return `<span class="via-slot">${viaBadge(a)}</span>`;
}

// This week's assignments for one class, shown when the class is opened:
// one compact line each, with a check button (mark done or turned in, or
// undo the family's own mark), the title, a Missing or Submitted icon, the
// day it's due and, once graded, the grade. Work Schoology shows as graded or
// submitted is already checked; past-due work with nothing turned in shows
// 😬 (it's in Overdue too).
const WEEK_ICON_TITLE = {
  submitted: 'Submitted, not graded yet',
  turnedIn: 'Marked turned in, not graded yet',
  done: 'Marked done, not graded yet',
};
function weekSpan(now) {
  const { from, to } = weekRange(now);
  const a = new Date(from);
  const b = new Date(to - 1);
  const m = (d) => d.toLocaleDateString(undefined, { month: 'short' });
  return a.getMonth() === b.getMonth() ? `${m(a)} ${a.getDate()} to ${b.getDate()}` : `${m(a)} ${a.getDate()} to ${m(b)} ${b.getDate()}`;
}
function weekListHtml(wk, uid, settings, showGrades, now, canMark = true) {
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
function carriedMissing(summary, course, now) {
  if (!summary) return [];
  const cid = String(course.id ?? course.name);
  return [...summary.missingItems, ...summary.waiting.filter(isCarried)]
    .filter((a) => String(a.courseId ?? a.courseName) === cid && !dueThisWeek(a, now));
}
// Earlier work carried into this week, for one class: Missing work (above)
// and this quarter's Overdue work. `full` is the Overdue list before marks,
// so work marked turned in stays, checked off.
function carriedWork(summary, full, course, now) {
  const cid = String(course.id ?? course.name);
  const overdue = ((full && full.overdueItems) || []).filter((a) => String(a.courseId ?? a.courseName) === cid && !dueThisWeek(a, now));
  return [...carriedMissing(summary, course, now), ...overdue];
}
function isCarried(a) {
  return a.status === 'missing' || a.status === 'incomplete';
}

function renderClasses(courses, settings, showGrades, uid, openClass = null, { marks = {}, summary = null, full = null, now = Date.now(), canMark = true } = {}) {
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
    const name = toggle(`<span class="chev${open ? ' open' : ''}">${CHEVRON}</span><span class="class-name">${escapeHtml(c.name)}</span>`, 'class-toggle');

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
    return `<div class="class${open ? ' open' : ''}">` +
      `<div class="class-row" data-act="toggle-chart" data-key="${escapeHtml(key)}">${row}</div>` +
      `${week}${chart}</div>`;
  });
  const dates = showGrades ? quarterDatesLine(list) : '';
  return `<section class="sec">${head}${rows.join('')}${dates ? `<p class="legend">${escapeHtml(dates)}</p>` : ''}</section>`;
}

// The class's highest score so far, under its grade chart:
// "⭐ Highest score · Unit 1 Test · Sep 22        100%".
function classBestHtml(course, settings) {
  const best = classHighScore(course);
  if (!best) return '';
  const a = best.a;
  const when = a.due ? shortDay(a.due) : '';
  return `<div class="class-best"><span class="class-best-icon" aria-hidden="true">⭐</span>` +
    `<div class="grow compact-line"><span class="class-best-label">Highest score</span> · ${titleLink(a, 'row-title')}${when ? ` <span class="compact-course">(${escapeHtml(when)})</span>` : ''}</div>` +
    `<span class="row-grade">${escapeHtml(gradeText(a, settings))}</span></div>`;
}

// Letter grades by the usual US scale, for work Schoology grades in points.
const LETTERS = [[97, 'A+'], [93, 'A'], [90, 'A-'], [87, 'B+'], [83, 'B'], [80, 'B-'], [77, 'C+'], [73, 'C'], [70, 'C-'], [67, 'D+'], [63, 'D'], [60, 'D-']];
export function letterFor(pct) {
  if (typeof pct !== 'number' || Number.isNaN(pct)) return '';
  const hit = LETTERS.find(([min]) => pct >= min);
  return hit ? hit[1] : 'F';
}

// An A or A+ (not an A-): from the percent, or Schoology's own letter.
function isTopA(a) {
  const pct = assignmentPercent(a);
  if (pct !== null) return pct >= 93;
  return a.status === 'graded' && /^A\+?$/i.test(String(a.letterGrade || '').trim());
}

// A recent grade in full: "33/34 A+ 🔥 97%", with 🔥 after an A or A+ and
// 😮 after a grade below the family's passing grade ("7/10 C- 😮 70%";
// low: gradeTier(a, settings) === 'low'). Points only when the assignment
// has a value; a letter-only grade is just its letter; extra credit with
// nothing to score against is "+2 pts".
export function fullGradeText(a, { low = false } = {}) {
  const pct = assignmentPercent(a);
  if (pct === null && isExtraCredit(a)) return `+${Math.round(a.score * 100) / 100} pts`;
  const fire = low ? ` ${LOW_ICON.icon}` : isTopA(a) ? ' 🔥' : '';
  if (pct === null) return a.status === 'graded' && a.letterGrade ? `${a.letterGrade}${fire}` : '';
  const r = (n) => Math.round(n * 100) / 100;
  const pts = typeof a.score === 'number' && typeof a.maxPoints === 'number' && a.maxPoints > 0 ? `${r(a.score)}/${r(a.maxPoints)}` : '';
  return [pts, letterFor(pct) + fire, `${Math.round(pct)}%`].filter(Boolean).join(' ');
}

// How a recent grade is shown: 'good' at or above the Doing well percent
// (its title in green), 'low' below the family's passing grade (😮 after
// the letter, the grade in red), '' in between.
export function gradeTier(a, settings) {
  const pct = assignmentPercent(a);
  if (pct !== null) {
    if (pct < settings.gradeThreshold) return 'low';
    if (pct >= settings.doingWellPercent) return 'good';
    return '';
  }
  if (isExtraCredit(a)) return 'good';
  const letter = a.status === 'graded' && a.letterGrade ? String(a.letterGrade) : '';
  if (/^[AB]/i.test(letter)) return 'good';
  if (/^[DF]/i.test(letter)) return 'low';
  return '';
}
export const LOW_ICON = { icon: '😮', label: 'Below the passing grade' };

// How long ago, in calendar days: "Today", "Yesterday", "3 days ago".
export function daysAgoLabel(date, now = Date.now()) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  const day = (x) => { const y = new Date(x); y.setHours(0, 0, 0, 0); return y.getTime(); };
  const n = Math.round((day(now) - day(d)) / 86400000);
  return n <= 0 ? 'Today' : n === 1 ? 'Yesterday' : `${n} days ago`;
}

// Hot off the press: every grade from the past week (rules.js recentGrades),
// newest first by due date (Schoology doesn't say when work was graded).
// One line each: the title (green when doing well) and the class (each cut
// short as needed, sharing the space evenly), how long ago it was due
// ("Yesterday"), then "33/34 A+ 🔥 97%" (or "7/10 C- 😮 70%" in red for a
// low grade). Hovering shows the whole title, the points and the due date
// (our own tooltip: see the pointerover handler).
function renderHot(items, settings, showGrades, now = Date.now()) {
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
const WAITING_HOW = {
  turnedIn: 'Marked turned in',
  done: 'Marked done',
};

// Submitted, not graded yet: grouped by class (a heading with the class's
// count), one thin row per item. Classes with nothing waiting don't show.
// Within a class: Schoology-reported submissions first, then the family's
// own marks, each by due date.
function renderWaiting(summary, uid, courses = [], now = Date.now()) {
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
function weekBar(w, span) {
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
    // The rocket rides the bar: at the start with nothing done, at the far
    // end when everything is.
    `<div class="wk-bar" aria-hidden="true">${segs}<div class="wk-tip" hidden></div>` +
    `<span class="wk-rocket" data-done="${n}" style="--done:${(n / w.total).toFixed(4)}">🚀</span></div>` +
    `<div class="wk-count" aria-hidden="true"><b>${n} of ${w.total}</b> done · ${escapeHtml(span)}</div></div>`;
}

function shortDay(iso) {
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

// Records: personal bests this school year, saved so they only go up.
function renderRecords(records, showGrades, now) {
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
export const ABOUT_URL = 'https://schoology.hirtfamily.net/';
export const RELEASE_NOTES_URL = 'https://github.com/megahirt/schoology-grades-extension/blob/main/RELEASE_NOTES.md';
export const COFFEE_URL = 'https://buymeacoffee.com/megahirt';

// "Send feedback": the family's own mail app, with the version and browser
// in the subject. Never any grades or names.
export function feedbackHref(browser) {
  let version = '';
  try { version = browser.runtime.getManifest().version || ''; } catch { version = ''; }
  const ua = (globalThis.navigator && navigator.userAgent) || '';
  const name = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'browser';
  const subject = `Grades Dashboard feedback (${['v' + version, name].filter((x) => x && x !== 'v').join(', ')})`;
  return `mailto:${FEEDBACK_EMAIL}?subject=${encodeURIComponent(subject)}`;
}

function verdictPill(verdict) {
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

function avatarHtml(d) {
  return d.pictureUrl
    ? `<img class="avatar" src="${escapeHtml(d.pictureUrl)}" alt="" data-initials="${escapeHtml(initials(d.studentName))}">`
    : `<span class="avatar" aria-hidden="true">${escapeHtml(initials(d.studentName))}</span>`;
}

// One child's (or the student's own) dashboard body.
export function renderStudentBody(d, uid, settings, marks, { isParentView, openClass = null, records = null, now = Date.now() }) {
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
  const marked = new Set([...own.turnedIn, ...own.done].map(String));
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
    html += renderDue(full, uid, { isParentView, marked, now });
    html += renderHot(summary.recentGrades, settings, showGrades, now);
    html += renderClasses(courses, settings, showGrades, uid, openClass, { marks: own, summary, full, now, canMark });
    html += renderRecords(records, showGrades, now);
    html += renderWaiting(summary, uid, visibleCourses(courses), now);
  }
  return { html, summary };
}

// The header logo: the plain icon, or on and just before a holiday its
// holiday picture (holidays.js), drawn taller so the tile stays the same
// size and the hat rises above it. Hovering it names the day.
const LOGO_PX = 36;
export function headLogoHtml(holiday, src) {
  if (!holiday || !src) return `<img class="head-logo" src="${appLogo}" alt="" width="${LOGO_PX}" height="${LOGO_PX}">`;
  return `<img class="head-logo holiday" src="${escapeHtml(src)}" alt="${escapeHtml(holiday.name)}" title="${escapeHtml(holiday.label)}" height="${Math.round(LOGO_PX * ICON_SCALE)}">`;
}
// The holiday picture: a WebP in the extension (icons/holidays/), which the
// manifest makes web-accessible on the Schoology sites, so the in-page panel
// loads it directly, like the popup and settings do. If it can't load (on a
// site that isn't listed, say), the plain logo takes its place (render).
function holidayLogoUrl(browser, slug) {
  try {
    return browser.runtime.getURL(`icons/holidays/${slug}.webp`);
  } catch {
    return null;
  }
}

// Demo data and demo mode: src/demo-mode.js.
import { loadDemo } from './demo-mode.js';
export { loadDemo };

// A running refresh's progress: the bar's percent (never empty: the first
// step is already under way) and the step text ("Reading grades · 2 of 5").
export function refreshProgress(refreshState) {
  const total = Math.max(1, Number(refreshState && refreshState.total) || 1);
  const doneSteps = Math.min(total, Number(refreshState && refreshState.done) || 0);
  const pct = Math.max(8, Math.round(((doneSteps + 0.5) / total) * 100));
  const step = `${(refreshState && refreshState.label) || ''}${total > 1 ? ` · ${Math.min(doneSteps + 1, total)} of ${total}` : ''}`;
  return { pct, step };
}

async function loadState() {
  // One storage read for this site's keys (who is signed in is resolved
  // once), and one for the shared ones.
  const [mine, shared] = await Promise.all([
    storageGetMany({ dashboards: {}, account: null, turnedIn: {}, markedDone: {}, refreshState: null, dashboardChild: null, records: null, user: null, loginUrl: null }),
    storageGetMany({ settings: null, [DEMO_KEY]: false }, null),
  ]);
  const dashboards = mine.dashboards || {};
  // Links and refreshes go to the site this page shows.
  const settings = { schoologyBase: REAL_SCHOOLOGY, ...effectiveSettings(shared.settings, { isStudent: isStudentAccount(mine.account, dashboards) }) };
  if (getSite()) settings.schoologyBase = getSite();
  return {
    settings,
    dashboards,
    turnedIn: mine.turnedIn || {},
    done: mine.markedDone || {},
    refreshState: mine.refreshState || null,
    // The child last picked in any popup or panel (storage key dashboardChild).
    lastChild: mine.dashboardChild || null,
    records: mine.records || {},
    // Who is signed in on this site (signedOut: show only a "Log in" link).
    user: mine.user || null,
    // Where that link goes: this site's own sign-in page.
    loginUrl: loginUrlFor(getSite() || settings.schoologyBase, mine.loginUrl),
    // Demo mode (src/demo-mode.js): the made-up family, nothing read from
    // Schoology, and a banner to leave it.
    demo: Boolean(shared[DEMO_KEY]),
  };
}

// Signed out of Schoology: only this, none of the saved grades (old data
// with a banner was confusing). The link goes to the site's own sign-in page
// (storage.js loginUrlFor: the one last seen there, else /login).
export function signedOutHtml(loginUrl) {
  return '<div class="signed-out" role="alert">' +
    `<b>You're signed out of Schoology.</b> <a href="${escapeHtml(safeUrl(loginUrl) || '')}">Log in to Schoology</a> to see your grades.</div>`;
}

// The popup's switch between Schoology sites with data: "Parent" for a
// parent account, the student's first name for a student account (the
// site's address as the tooltip). Empty with one site.
async function siteSwitchHtml() {
  const sites = (await getSites()) || [];
  if (sites.length < 2) return '';
  const here = getSite();
  const buttons = [];
  for (const site of sites) {
    const account = await storageGet('account', null, site);
    const dashboards = (await storageGet('dashboards', {}, site)) || {};
    const first = Object.values(dashboards)[0];
    const host = (() => { try { return new URL(site).host; } catch { return site; } })();
    const label = account && account.type === 'parent' ? 'Parent' : first ? firstName(first.studentName) : host;
    const sel = site === here;
    buttons.push(`<button class="site${sel ? ' sel' : ''}" type="button" data-act="site" data-site="${escapeHtml(site)}" aria-pressed="${sel}" title="${escapeHtml(host)}">${escapeHtml(label)}</button>`);
  }
  return `<div class="sites" role="group" aria-label="Schoology account">${buttons.join('')}</div>`;
}

// Toggle one id in a { [uid]: [ids] } mark store.
async function toggleMark(get, set, uid, aid, on) {
  const all = (await get()) || {};
  const ids = new Set((all[uid] || []).map(String));
  if (on) ids.add(aid);
  else ids.delete(aid);
  all[uid] = [...ids];
  await set(all);
}

// mountDashboard(container, { browser, showDemo = true, openOptions, onClose })
//   container   — element (or shadow root) to render into; its contents are replaced.
//   browser     — the webextension-polyfill namespace.
//   showDemo    — show the "Load demo data" button (popup only).
//   openOptions — how to open the settings page (content scripts cannot call
//                 runtime.openOptionsPage, so the panel asks the background).
//   onClose     — when given, the header gets a close button (the panel).
//   openLinksInActiveTab — the toolbar popup: assignment and class links
//                 load in the current browser tab (and close the popup)
//                 instead of navigating the popup. In the panel, links are
//                 ordinary same-tab links on the Schoology page.
// Returns { render, destroy }.
// siteSwitch (the toolbar popup): when more than one Schoology site has data
// (a parent on app.schoology.com and a student on the school's address),
// show a switch between them above the dashboard.
export function mountDashboard(container, { browser, showDemo = true, openOptions, onClose, openLinksInActiveTab = false, siteSwitch = false, whatsNew = WHATS_NEW } = {}) {
  const root = container.ownerDocument.createElement('div');
  root.className = 'sgd';
  container.replaceChildren(root);
  let pickedUid = null;
  let openClass = null; // "<uid>:<courseId>" whose grade chart is open
  let statusText = '';
  let viewIsParent = false;
  // Each time something is marked done (until "Do not show again"): a small notice to confirm,
  // { act, uid, aid, y } while it is showing (y: where to draw it).
  let pendingMark = null;
  function markNoticeHtml() {
    if (!pendingMark) return '';
    return '<div class="mark-notice" data-act="mark-cancel">' +
      `<div class="mark-box" role="alertdialog" aria-modal="true" aria-labelledby="sgd-mark-h" aria-describedby="sgd-mark-p" style="top:${Math.round(pendingMark.y)}px">` +
      '<div class="mark-h" id="sgd-mark-h">This is just a note for you</div>' +
      '<p id="sgd-mark-p">Marking something done doesn\'t submit it or turn it in for you. That\'s still your job.</p>' +
      '<div class="mark-foot"><label class="mark-skip"><input type="checkbox" id="sgd-mark-skip"> Do not show again</label>' +
      '<button class="btn primary" type="button" data-act="mark-ok">I understand</button></div></div></div>';
  }
  // What's new: shown once after the extension updates (background.js sets
  // whatsNewPending on the update), until it's closed. Kept on this device
  // for everyone using it, not per account.
  let whatsNewShowing = false;
  function whatsNewHtml() {
    if (!whatsNewShowing || !whatsNew) return '';
    const part = (p) => (p.t === 'img' ? `<img class="wn-img" src="${escapeHtml(p.src)}" alt="${escapeHtml(p.alt)}">`
      : p.t === 'b' ? `<b>${escapeHtml(p.v)}</b>` : escapeHtml(p.v));
    const secs = whatsNew.sections.map((sec) => `<h3 class="wn-h">${escapeHtml(sec.title)}</h3>` +
      `<ul class="wn-list">${sec.items.map((parts) => `<li>${parts.map(part).join('')}</li>`).join('')}</ul>`).join('');
    return '<div class="mark-notice wn-veil" data-act="whats-new-close">' +
      '<div class="mark-box wn-box" role="dialog" aria-modal="true" aria-labelledby="sgd-wn-h">' +
      `<div class="mark-h" id="sgd-wn-h">What's new in version ${escapeHtml(whatsNew.version)}</div>` +
      `<div class="wn-body">${secs}</div>` +
      '<div class="mark-foot wn-foot">' +
      `<a class="about-link wn-all" href="${RELEASE_NOTES_URL}" target="_blank" rel="noopener">All release notes</a>` +
      '<button class="btn primary" type="button" data-act="whats-new-ok">Got it</button></div></div></div>';
  }
  async function closeWhatsNew() {
    whatsNewShowing = false;
    await storageRemove('whatsNewPending').catch(() => {});
    await render();
  }
  // New since this person last looked: an item not seen before fades in as
  // it scrolls into view, and counts as seen from then on. Good news (a good
  // new grade, a new record, a class up on last quarter) gets a small
  // celebration instead, at most one per view so it stays rare. Never
  // repeated, nothing under "reduce motion", and the first time a person's
  // dashboard is shown everything counts as already seen.
  // Kept on this device: seenItems = { [uid]: [keys] }.
  const CUE_MS = 5000; // the longest cue animation (dashboard.css)
  const CUE_RANK = { tada: 0, star: 1, rocket: 2 };
  let seenItems = null;
  let seenSave = 0;
  let newWatcher = null;
  let celebrated = false; // one celebration per view (reset when the child changes)
  let replayAll = false; // dev "Replay animations": every piece of good news celebrates
  let lastNewUid = null;
  const recentCues = new Map(); // key -> { cls, start } while its animation plays
  async function showNew(uid) {
    if (newWatcher) { newWatcher.disconnect(); newWatcher = null; }
    if (!uid) return;
    const els = [...root.querySelectorAll('[data-new]')];
    if (!seenItems) seenItems = (await storageGet('seenItems', null).catch(() => null)) || {};
    if (uid !== lastNewUid) { lastNewUid = uid; celebrated = false; replayAll = false; }
    const keys = els.map((el) => el.dataset.new);
    const save = () => {
      const win = container.ownerDocument.defaultView;
      win.clearTimeout(seenSave);
      // Straight away (one write for a batch): a popup can close at any moment,
      // and an unsaved "seen" would replay its cue next time.
      seenSave = win.setTimeout(() => storageSet('seenItems', seenItems).catch(() => {}), 0);
    };
    if (!Array.isArray(seenItems[uid])) {
      // First look: nothing is news.
      seenItems[uid] = keys;
      save();
      return;
    }
    const seen = new Set(seenItems[uid]);
    // Forget what's no longer shown, so the list never grows without end.
    const shown = new Set(keys);
    const kept = seenItems[uid].filter((k) => shown.has(k));
    if (kept.length !== seenItems[uid].length) { seenItems[uid] = kept; save(); }
    const play = (el, cls, elapsed = 0) => {
      el.classList.add(...cls.split(' '));
      if (elapsed) el.style.animationDelay = `${-elapsed / 1000}s`;
    };
    const fresh = [];
    for (const el of els) {
      const key = el.dataset.new;
      const recent = recentCues.get(key);
      // Redrawn mid-animation (the view redraws when storage changes): carry on.
      if (recent && Date.now() - recent.start < CUE_MS) play(el, recent.cls, Date.now() - recent.start);
      else if (!seen.has(key)) fresh.push(el);
    }
    if (!fresh.length) return;
    const onSeen = (el) => {
      const key = el.dataset.new;
      if (!seenItems[uid].includes(key)) { seenItems[uid].push(key); save(); }
      let cls = 'new-in';
      if (el.dataset.cue && (!celebrated || replayAll)) {
        celebrated = true;
        cls = `new-cue cue-${el.dataset.cue}`;
      }
      recentCues.set(key, { cls, start: Date.now() });
      play(el, cls);
    };
    const Watcher = container.ownerDocument.defaultView.IntersectionObserver;
    if (!Watcher) { for (const el of fresh) onSeen(el); return; }
    newWatcher = new Watcher((entries) => {
      // The most important good news in view first, so it gets the celebration.
      const inView = entries.filter((e) => e.isIntersecting).map((e) => e.target)
        .sort((a, b) => (CUE_RANK[a.dataset.cue] ?? 9) - (CUE_RANK[b.dataset.cue] ?? 9));
      for (const el of inView) { newWatcher.unobserve(el); onSeen(el); }
    }, { threshold: 0.6 });
    for (const el of fresh) newWatcher.observe(el);
  }

  // The rocket flies along the week's bar when the done count has gone up
  // since this person last saw it: just now (something was marked done) or
  // since the dashboard was last open (new grades came in). What was last
  // seen is kept on this device: weekSeen = { [uid]: { week, n, frac } }.
  let weekSeen = null;
  let flying = null; // { uid, n, from, start } while a flight is playing
  const FLY_MS = 5150; // the animation's delay plus its length (dashboard.css)
  async function flyRocket(uid) {
    const rocket = root.querySelector('.wk-rocket');
    if (!rocket || !uid) return;
    const n = Number(rocket.dataset.done);
    const frac = Number(rocket.style.getPropertyValue('--done'));
    if (!Number.isFinite(n) || !Number.isFinite(frac)) return;
    const week = weekRange(Date.now()).from;
    if (!weekSeen) weekSeen = (await storageGet('weekSeen', null).catch(() => null)) || {};
    const prev = weekSeen[uid];
    if (prev && prev.week === week && prev.n === n && prev.frac === frac) {
      // Redrawn in the middle of a flight (the view redraws when storage
      // changes): carry on from where the flight had got to.
      const elapsed = flying && flying.uid === uid && flying.n === n ? Date.now() - flying.start : FLY_MS;
      if (elapsed < FLY_MS && rocket.isConnected) {
        rocket.style.setProperty('--from', String(flying.from));
        rocket.style.animationDelay = `${(150 - elapsed) / 1000}s`;
        rocket.classList.add('fly');
      }
      return;
    }
    weekSeen[uid] = { week, n, frac };
    storageSet('weekSeen', weekSeen).catch(() => {});
    // Only forward, within the same week, and only if it's still on screen.
    if (!prev || prev.week !== week || !(n > prev.n) || !(frac > prev.frac) || !rocket.isConnected) return;
    rocket.style.setProperty('--from', String(prev.frac));
    rocket.classList.add('fly');
    flying = { uid, n, from: prev.frac, start: Date.now() };
  }

  async function applyMark(act, uid, aid) {
    if (act === 'turned-in') await toggleMark(getTurnedIn, setTurnedIn, uid, aid, true);
    else await toggleMark(getMarkedDone, setMarkedDone, uid, aid, true);
  }

  // Message the teacher about a Missing item (parents only): Schoology's
  // compose form for the class, with the subject and message filled in by
  // the content script (see teacher-email.js). The parent reads it and
  // presses Send. A class with several admins first asks which teacher;
  // the pick is remembered per class (storage key `classTeacher`) and
  // preselected next time.
  let chooser = null; // { uid, courseId, aid, result, course, a, d, picked }

  async function emailTeacher(uid, courseId, aid) {
    chooser = null;
    drawChooser();
    setStatus('Opening a message to the teacher…');
    const { dashboards } = await loadState();
    const d = dashboards[uid];
    const course = d && (d.courses || []).find((c) => String(c.id) === String(courseId));
    const a = course && (course.assignments || []).find((x) => String(x.id) === String(aid));
    if (!a) { setStatus('Couldn’t find that assignment. Press Refresh and try again.'); return; }
    let result;
    try {
      result = await browser.runtime.sendMessage({ type: 'teacher-compose-url', uid, courseId, site: getSite() });
    } catch (err) {
      result = { ok: false, error: err.message || String(err) };
    }
    if (!result || !result.ok) { setStatus(`Couldn’t open a message: ${(result && result.error) || 'unknown error'}`); return; }
    const admins = result.admins || [];
    if (admins.length <= 1) {
      await openCompose({ uid, courseId, result, course, a, d }, admins[0] ? admins[0].uid : null);
      return;
    }
    const saved = ((await storageGet('classTeacher', null)) || {})[String(courseId)];
    const picked = admins.some((t) => t.uid === saved) ? saved : result.likely || null;
    chooser = { uid, courseId, aid, result, course, a, d, picked, saved: picked === saved ? saved : null };
    setStatus('');
    drawChooser();
    const first = root.querySelector('.teacher-chooser input:checked') || root.querySelector('.teacher-chooser input');
    if (first) first.focus();
  }

  async function openCompose({ uid, courseId, result, course, a, d }, teacherUid) {
    const [tidy] = cleanCourseNames([course]);
    const msg = composeMessage({ studentName: d.studentName, parentName: result.parentName || '', title: a.title, courseName: tidy.name, dueText: a.due ? shortDate(a.due) : a.dueText || '' });
    // Only ever a message page on this Schoology site (the drafted message
    // goes in the link).
    const compose = safeUrl(result.url, { origin: getSite() || REAL_SCHOOLOGY });
    if (!compose) { setStatus('Couldn’t open a message: the link is not on this Schoology site.'); return; }
    const url = (teacherUid ? composeUrlFor(compose, teacherUid) : compose) + composeHash(msg);
    if (teacherUid && (result.admins || []).length > 1) {
      const all = (await storageGet('classTeacher', null)) || {};
      all[String(courseId)] = teacherUid;
      await storageSet('classTeacher', all).catch(() => {});
    }
    chooser = null;
    // Schoology only opens the message while it is viewing this child (any
    // other child gets "Private Access Only"), and looking up the teachers
    // or a refresh may have left another child selected: switch back first.
    setStatus('Opening a message to the teacher…');
    await browser.runtime.sendMessage({ type: 'view-child', uid, site: getSite() }).catch(() => {});
    setStatus('');
    if (openLinksInActiveTab) {
      await browser.tabs.update({ url });
      container.ownerDocument.defaultView.close();
    } else {
      container.ownerDocument.defaultView.location.assign(url);
    }
  }

  // The "Email which teacher?" box, under its Missing item. Drawn after
  // every render so a refresh doesn't drop it.
  function drawChooser() {
    for (const el of root.querySelectorAll('.teacher-chooser')) el.remove();
    if (!chooser) return;
    const card = [...root.querySelectorAll('.missing-card')].find((el) => el.dataset.aid === String(chooser.aid));
    if (!card) return;
    const [tidy] = cleanCourseNames([chooser.course]);
    const admins = chooser.result.admins || [];
    const opts = admins.map((t, i) => {
      const tag = t.uid === chooser.saved ? 'Last emailed' : t.uid === chooser.result.likely ? 'Likely teacher' : '';
      return `<label class="tc-opt"><input type="radio" name="sgd-teacher" value="${escapeHtml(t.uid)}"${t.uid === chooser.picked ? ' checked' : ''}>` +
        `<span class="tc-name">${escapeHtml(t.name || `Class admin ${i + 1}`)}</span>${tag ? `<span class="tc-tag">${tag}</span>` : ''}</label>`;
    }).join('');
    const box = root.ownerDocument.createElement('div');
    box.className = 'teacher-chooser';
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', 'Email which teacher?');
    // eslint-disable-next-line no-unsanitized/property -- names and uids go through escapeHtml
    box.innerHTML = `<div class="tc-title">Email which teacher?</div>` +
      `<div class="tc-sub">Schoology lists ${admins.length} people for ${escapeHtml(tidy.name || 'this class')}.</div>` +
      `<div class="tc-opts">${opts}</div>` +
      `<div class="tc-actions"><button class="btn" type="button" data-act="tc-cancel">Cancel</button>` +
      `<button class="btn primary" type="button" data-act="tc-go"${chooser.picked ? '' : ' disabled'}>Write email</button></div>`;
    box.addEventListener('change', (e) => {
      if (!chooser || !e.target.matches('input[name="sgd-teacher"]')) return;
      chooser.picked = e.target.value;
      const go = box.querySelector('[data-act="tc-go"]');
      if (go) go.disabled = false;
    });
    box.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { chooser = null; drawChooser(); }
    });
    card.after(box);
  }

  async function render() {
    const { settings, dashboards, turnedIn, done, refreshState, lastChild, records, user, demo, loginUrl } = await loadState();
    // The demo button only from nothing saved: leaving demo mode clears
    // everything, so it must never sit on top of real data.
    const offerDemo = showDemo && !demo && await hasNoSavedData(browser).catch(() => false);
    const running = refreshRunning(refreshState);
    // Signed out: Schoology said so (user.signedOut), or the last refresh
    // failed because nobody is signed in. Then the dashboard shows only a
    // "Log in" link, none of the saved grades (demo mode aside).
    const signedOut = Boolean(user && user.signedOut)
      || Boolean(refreshState && !running && refreshState.ok === false && isSignedOutError(refreshState.error));
    const uids = Object.keys(dashboards);
    const isParentView = uids.length > 1 || (uids.length === 1 && uids[0] !== 'self');
    viewIsParent = isParentView;
    // Stay on the child picked last (also after a page load or in another
    // popup/panel); fall back to the first child.
    if (lastChild && uids.includes(lastChild)) pickedUid = lastChild;
    if (!uids.includes(pickedUid)) pickedUid = uids[0] || null;
    const hideData = signedOut && !demo;
    const current = pickedUid && !hideData ? dashboards[pickedUid] : null;
    lastDashboards = dashboards;

    let latest = null;
    for (const d of Object.values(dashboards)) {
      if (d.updatedAt && (!latest || d.updatedAt > latest)) latest = d.updatedAt;
    }
    const stale = latest && Date.now() - new Date(latest).getTime() > STALE_MS;
    const heading = isParentView || !current
      ? '<h1 class="title">Grades Dashboard</h1>'
      : `<h1 class="title">Hi, ${escapeHtml(firstName(current.studentName))}</h1>`;

    const holiday = holidayFor(Date.now());
    const holidaySrc = holiday ? holidayLogoUrl(browser, holiday.slug) : null;
    let header = `<header class="head">${siteSwitch && !demo ? await siteSwitchHtml() : ''}<div class="head-row">${headLogoHtml(holiday, holidaySrc)}<div class="grow">${heading}` +
      `<div class="muted">${hideData ? 'Signed out' : latest ? escapeHtml(updatedLabel(latest)) : 'Not updated yet'}</div></div>` +
      // On phones these move to their own row under the greeting (dashboard.css).
      '<div class="head-actions">' +
      (running
        ? `<button class="icon-btn busy" type="button" data-act="refresh" disabled aria-label="Refreshing grades" title="Refreshing grades">${ICON.spinner}</button>`
        : `<button class="icon-btn" type="button" data-act="refresh" aria-label="Refresh grades" title="Refresh grades">${ICON.refresh}</button>`) +
      (current ? `<button class="icon-btn" type="button" data-act="share" aria-label="${SHARE_LABEL}" title="${SHARE_LABEL}">${shareIcon()}</button>` : '') +
      (current ? `<button class="icon-btn" type="button" data-act="print" aria-label="${PRINT_LABEL}" title="${PRINT_LABEL}">${ICON.printer}</button>` : '') +
      `<button class="icon-btn" type="button" data-act="options" aria-label="Settings" title="Settings">${ICON.cog}</button>` +
      '</div></div>';
    // Close (the panel only) stays on screen while the header scrolls away:
    // beside the child tabs when there are any, else pinned to the corner.
    const closeBtn = onClose
      ? `<button class="icon-btn close" type="button" data-act="close" aria-label="Close dashboard panel" title="Close">${ICON.close}</button>`
      : '';

    // The child tabs sit under the header in their own bar: the header
    // scrolls away with the page and only this bar stays at the top.
    let tabsBar = '';
    if (isParentView && uids.length > 1 && !hideData) {
      const tabs = uids.map((uid) => {
        const d = dashboards[uid];
        const s = summarizeStudent(d.courses || [], settings, [], []); // a parent's view: no marks
        const v = d.error || isPartial(d) ? 'unknown' : s.verdict.verdict === 'GO' ? 'go' : 'nogo';
        const dot = settings.showGoNoGo ? `<span class="dot ${v}" aria-hidden="true"></span>` : '';
        const sel = uid === pickedUid;
        return `<button class="tab${sel ? ' sel' : ''}" type="button" role="tab" aria-selected="${sel}" data-act="pick" data-uid="${escapeHtml(uid)}">${dot}${escapeHtml(firstName(d.studentName))}</button>`;
      });
      tabsBar = `<div class="tabs-bar"><div class="tabs" role="tablist" aria-label="Choose a child" style="grid-template-columns:repeat(${uids.length}, minmax(0, 1fr))">${tabs.join('')}</div>${closeBtn}</div>`;
    }
    header += '</header>';
    const closePin = closeBtn && !tabsBar ? `<div class="close-pin">${closeBtn}</div>` : '';

    let body;
    if (hideData) {
      body = signedOutHtml(loginUrl);
    } else if (!current) {
      body = `<p class="empty">No Schoology data yet. Sign in to Schoology in this browser (your school's Schoology page, if it has its own address) and press Refresh${offerDemo ? ', or show the demo data to see how the dashboard looks' : ''}.</p>`;
    } else {
      const marks = { turnedIn: turnedIn[pickedUid], done: done[pickedUid] };
      drawnCharts.clear();
      // School breaks are found from every child's due dates (rules.js).
      const withBreaks = { ...settings, schoolDueDates: familyDueDates(dashboards) };
      body = renderStudentBody(current, pickedUid, withBreaks, marks, { isParentView, openClass, records: records[pickedUid] }).html;
    }
    if (stale && !running && current) body = '<p class="stale">These grades are more than a day old. Press Refresh.</p>' + body;
    if (running) {
      const { pct, step } = refreshProgress(refreshState);
      if (current) {
        // Grades are already on screen: only a thin bar along the bottom
        // edge of the child tabs (they stay on screen) or else the header,
        // drawn over that edge so nothing below it moves.
        const line = `<div class="refresh-line" role="progressbar" aria-label="Refresh progress" aria-valuetext="${escapeHtml(step || 'Refreshing grades')}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" title="Refreshing grades${step ? ` · ${escapeHtml(step)}` : ''}"><div class="refresh-line-fill" style="width:${pct}%"></div></div>`;
        if (tabsBar) tabsBar = tabsBar.replace(/<\/div>$/, `${line}</div>`);
        else header = header.replace(/<\/header>$/, `${line}</header>`);
      } else body = '<div class="refreshing" role="status" aria-live="polite">' +
        `<div class="refreshing-row">${ICON.spinner}<b>Refreshing grades…</b>` +
        `<span class="refreshing-step">${escapeHtml(step)}</span></div>` +
        `<div class="progress" role="progressbar" aria-label="Refresh progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><div class="progress-fill" style="width:${pct}%"></div></div>` +
        '</div>' + body;
    }
    // A refresh that failed recently (including an automatic one) explains why.
    const failedRecently = refreshState && !running && refreshState.ok === false
      && Date.now() - Date.parse(refreshState.finishedAt || 0) < 10 * 60 * 1000;
    if (failedRecently && !statusText && !signedOut) statusText = friendlyRefreshError(refreshState.error);
    if (refreshState && refreshState.ok && statusText.startsWith('Couldn’t refresh')) statusText = '';

    const usingMock = settings.schoologyBase === MOCK_SCHOOLOGY;
    let buildStamp = '';
    try {
      const v = browser.runtime.getManifest().version_name || '';
      buildStamp = v.includes('-dev.') ? v.split('-dev.')[1].replace(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2}).*$/, '$2/$3 $4:$5') : '';
    } catch {
      buildStamp = '';
    }
    const devSwitch = IS_DEV
      ? '<div class="dev-row"><span class="dev-tag">DEV</span><span class="grow">Data: ' +
        `<b>${usingMock ? 'Mock server (localhost:8123)' : escapeHtml((() => { try { return new URL(settings.schoologyBase).host; } catch { return 'Real Schoology'; } })())}</b>` +
        (buildStamp ? `<span class="dev-build"> · built ${escapeHtml(buildStamp)} UTC</span>` : '') + '</span>' +
        '<button class="btn btn-sm" type="button" data-act="replay-cues" title="Play the new-item and rocket animations again">Replay animations</button>' +
        `<button class="btn btn-sm" type="button" data-act="switch-source">${usingMock ? 'Use real Schoology' : 'Use mock server'}</button></div>`
      : '';
    const footer = '<footer class="foot">' +
      `<div class="status" role="status">${escapeHtml(statusText)}</div>` +
      (offerDemo ? '<div class="foot-row"><button class="btn btn-sm" type="button" data-act="demo">Show demo data</button></div>' : '') +
      '</footer>' +
      `<div class="credit"><span class="credit-made"><span>Made with <span role="img" aria-label="love">❤️</span> for</span><img class="credit-logo" src="${npcLogo}" alt="NPC" width="20" height="20"><span>by Chris Hirt</span></span>` +
      `<span class="credit-end"><a class="feedback-link" href="${escapeHtml(feedbackHref(browser))}" aria-label="Send feedback">Feedback</a>` +
      `<a class="about-link" href="${ABOUT_URL}" target="_blank" rel="noopener">About</a>` +
      `<a class="coffee-link" href="${COFFEE_URL}" target="_blank" rel="noopener" aria-label="Buy me a coffee" title="Buy me a coffee">☕</a></span></div>` +
      // Dev builds: last of all, so a screenshot can crop it off the bottom.
      (devSwitch ? `<div class="dev-foot">${devSwitch}</div>` : '') +
      (demo ? DEMO_BANNER : '');

    // Re-rendering replaces the whole view; keep where the reader was
    // scrolled (the panel scrolls .body, the popup scrolls the page), so
    // opening a class's chart or marking an item never jumps to the top.
    const win = container.ownerDocument.defaultView;
    const prevBody = root.querySelector('.body');
    const bodyTop = prevBody ? prevBody.scrollTop : 0;
    const pageTop = win ? win.scrollY : 0;
    // eslint-disable-next-line no-unsanitized/property -- built by the render helpers, which escape every value from Schoology
    root.innerHTML = `<main class="body">${closePin}${header}${tabsBar}<div class="content">${body}</div></main>` + footer + markNoticeHtml() + whatsNewHtml();
    // A holiday picture that can't load: the plain logo instead.
    const holidayImg = root.querySelector('img.head-logo.holiday');
    // eslint-disable-next-line no-unsanitized/property -- headLogoHtml builds fixed markup
    if (holidayImg) holidayImg.addEventListener('error', () => { holidayImg.outerHTML = headLogoHtml(null, null); }, { once: true });
    const nextBody = root.querySelector('.body');
    if (nextBody && bodyTop) nextBody.scrollTop = bodyTop;
    if (win && pageTop && win.scrollY !== pageTop) win.scrollTo(win.scrollX, pageTop);
    // A profile picture that fails to load falls back to the initials.
    drawChooser();
    flyRocket(pickedUid).catch(() => {});
    showNew(pickedUid).catch(() => {});
    for (const img of root.querySelectorAll('img.avatar')) {
      img.addEventListener('error', () => {
        const span = root.ownerDocument.createElement('span');
        span.className = 'avatar';
        span.setAttribute('aria-hidden', 'true');
        span.textContent = img.dataset.initials || '?';
        img.replaceWith(span);
      }, { once: true });
    }
  }

  function setStatus(text) {
    statusText = text;
    const el = root.querySelector('.status');
    if (el) el.textContent = text;
  }

  // Share: copy a picture of the whole dashboard to the clipboard, then
  // open the system share menu with it where the browser has one. The
  // clipboard gets the picture while it's still being drawn, so the click
  // still counts as the user's own. If the share menu then needs a fresh
  // click (Safari allows only a moment), the finished picture waits for a
  // second press, which shares it at once.
  let lastDashboards = null;
  let readyToShare = null; // { blob, fileName, title, until, uid }

  function shareNames() {
    const d = pickedUid && lastDashboards ? lastDashboards[pickedUid] : null;
    const first = d && d.studentName ? String(d.studentName).trim().split(/\s+/)[0] : '';
    const day = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const date = `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
    const slug = first.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    return {
      fileName: `grades-dashboard${slug ? `-${slug}` : ''}-${date}.png`,
      title: first ? `Grades Dashboard: ${first}` : 'Grades Dashboard',
    };
  }

  // The check mark and "Copied" for a moment, with a status line.
  function showShared(btn, text) {
    // eslint-disable-next-line no-unsanitized/property -- a fixed icon
    btn.innerHTML = ICON.check;
    btn.classList.add('done');
    btn.setAttribute('aria-label', 'Copied');
    btn.title = 'Copied';
    setStatus(text);
    clearTimeout(showShared.timer);
    showShared.timer = setTimeout(() => {
      if (btn.isConnected) resetShareBtn(btn);
      if (statusText === text) setStatus('');
    }, 2500);
  }

  function resetShareBtn(btn) {
    // eslint-disable-next-line no-unsanitized/property -- a fixed icon
    btn.innerHTML = shareIcon();
    btn.classList.remove('done');
    btn.setAttribute('aria-label', SHARE_LABEL);
    btn.title = SHARE_LABEL;
  }

  async function share(btn, blob, names, copied) {
    const win = container.ownerDocument.defaultView;
    let result;
    try {
      result = await shareImage(blob, win, names);
    } catch {
      result = 'failed';
    }
    if (result === 'needs-click') {
      readyToShare = { blob, ...names, uid: pickedUid, until: Date.now() + 60000 };
      clearTimeout(showShared.timer);
      if (btn.isConnected) resetShareBtn(btn);
      setStatus(copied ? 'Picture copied. Press Share again to send it.' : 'Picture ready. Press Share again to send it.');
    } else if (result === 'shared') {
      showShared(btn, copied ? 'Picture copied and shared.' : 'Picture shared.');
    } else if (copied && result !== 'cancelled') {
      showShared(btn, 'Picture copied. Paste it into a message or note.');
    } else if (!copied && result !== 'cancelled') {
      // Neither copying an image nor sharing a file works here (Firefox for
      // Android): save the picture as a file instead.
      let saved = false;
      try {
        saved = saveImage(blob, win, names.fileName);
      } catch {
        saved = false;
      }
      if (saved) showShared(btn, 'Picture saved to your downloads.');
      else setStatus('Couldn’t copy, share or save the picture in this browser.');
    }
  }

  async function sharePicture(btn) {
    const win = container.ownerDocument.defaultView;
    // Second press after the share menu needed a fresh click.
    if (readyToShare && readyToShare.uid === pickedUid && Date.now() < readyToShare.until) {
      const { blob, fileName, title } = readyToShare;
      readyToShare = null;
      await share(btn, blob, { fileName, title }, true);
      return;
    }
    readyToShare = null;
    const names = shareNames();
    const blobPromise = captureDashboard(root, DASHBOARD_CSS);
    let copied = false;
    try {
      copied = await copyImage(blobPromise, win);
    } catch {
      copied = false;
    }
    if (copied) showShared(btn, 'Picture copied.');
    let blob;
    try {
      blob = await blobPromise;
    } catch (err) {
      setStatus(`Couldn’t make the picture: ${err.message || err}`);
      return;
    }
    await share(btn, blob, names, copied);
  }

  // The Share icon people know on this device.
  function shareIcon() {
    return isApplePlatform(container.ownerDocument.defaultView.navigator) ? ICON.shareApple : ICON.shareDots;
  }

  async function onClick(e) {
    const link = openLinksInActiveTab && e.target.closest('a[href]');
    if (link && root.contains(link) && !link.href.startsWith('mailto:')) {
      e.preventDefault();
      // Cmd/Ctrl/Shift-click or middle-click still opens a new tab, and so
      // do links meant for one (the footer's About).
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1 || link.target === '_blank') await browser.tabs.create({ url: link.href });
      else {
        await browser.tabs.update({ url: link.href });
        container.ownerDocument.defaultView.close();
      }
      return;
    }
    const btn = e.target.closest('[data-act]');
    if (!btn || !root.contains(btn)) return;
    const { act, uid, aid } = btn.dataset;
    if (act === 'share') {
      await sharePicture(btn);
      return;
    }
    if (act === 'print') {
      // The print page opens in its own tab (popup/print.html), laid out for
      // one sheet of Letter paper, and opens the print dialog there.
      try {
        await browser.runtime.sendMessage({ type: 'open-print', site: getSite() || null, uid: pickedUid });
      } catch (err) {
        setStatus(`Couldn’t open the print page: ${err && err.message ? err.message : err}`);
      }
      return;
    }
    if (act === 'email-teacher' && uid && aid) {
      await emailTeacher(uid, btn.dataset.cid, aid);
      return;
    }
    if (act === 'tc-cancel') {
      chooser = null;
      drawChooser();
      return;
    }
    if (act === 'tc-go' && chooser && chooser.picked) {
      await openCompose(chooser, chooser.picked);
      return;
    }
    if (act === 'toggle-chart') {
      // Opening a chart closes any other one. When that one is above, the
      // rows below would shift up: keep the clicked class's row where it
      // was on screen instead.
      const key = btn.dataset.key;
      const rowTop = () => {
        const row = [...root.querySelectorAll('.class-row, .class-toggle')].find((el) => el.dataset.key === key);
        return row ? row.getBoundingClientRect().top : null;
      };
      const before = rowTop();
      openClass = openClass === key ? null : key;
      await render();
      const after = rowTop();
      if (before !== null && after !== null && Math.abs(after - before) > 0.5) {
        const body = root.querySelector('.body');
        const win = container.ownerDocument.defaultView;
        if (body && body.scrollHeight > body.clientHeight) body.scrollTop += after - before;
        else if (win) win.scrollBy(0, after - before);
      }
      return;
    }
    if (act === 'site' && btn.dataset.site) {
      setSite(btn.dataset.site);
      pickedUid = null;
      const s = (await getSettings()) || {};
      await setSettings({ ...s, schoologyBase: btn.dataset.site }).catch(() => {});
      await render();
    } else if (act === 'pick') {
      pickedUid = uid;
      await render();
      await storageSet('dashboardChild', uid).catch(() => {});
    } else if ((act === 'turned-in' || act === 'done') && uid && aid) {
      // The notice speaks to the student; a parent marking Overdue work
      // turned in doesn't need it.
      if (viewIsParent || await storageGet('markNoticeSeen', false).catch(() => false)) {
        await applyMark(act, uid, aid);
      } else {
        // Drawn near the button that was pressed, kept inside the view.
        // On a phone the panel is drawn enlarged (panel.js), so on-screen
        // distances are that many times the layout ones.
        const r = root.getBoundingClientRect();
        const b = btn.getBoundingClientRect();
        const k = root.offsetWidth ? r.width / root.offsetWidth : 1;
        const y = Math.max(12, Math.min((b.top - r.top) / k - 60, Math.max(12, r.height / k - 200)));
        pendingMark = { act, uid, aid, y };
        await render();
        root.querySelector('.mark-box .btn')?.focus();
      }
    } else if (act === 'mark-ok' && pendingMark) {
      const m = pendingMark;
      pendingMark = null;
      // The notice shows on every mark until "Do not show again" is ticked.
      if (root.querySelector('#sgd-mark-skip')?.checked) await storageSet('markNoticeSeen', true).catch(() => {});
      await applyMark(m.act, m.uid, m.aid);
      await render();
    } else if (act === 'whats-new-ok') {
      await closeWhatsNew();
    } else if (act === 'whats-new-close') {
      // Only a press on the dimmed area itself, not inside the box.
      if (e.target === btn) await closeWhatsNew();
    } else if (act === 'mark-cancel') {
      // Only a press on the dimmed area itself, not inside the box.
      if (e.target === btn) { pendingMark = null; await render(); }
    } else if (act === 'undo' && uid && aid) {
      if (btn.dataset.reason === 'done') await toggleMark(getMarkedDone, setMarkedDone, uid, aid, false);
      else await toggleMark(getTurnedIn, setTurnedIn, uid, aid, false);
    } else if (act === 'refresh') {
      if (btn.disabled) return;
      btn.disabled = true; // the banner and progress bar take over from storage
      statusText = '';
      try {
        const result = await browser.runtime.sendMessage({ type: 'refresh-now', site: getSite() });
        if (result && !result.ok) setStatus(friendlyRefreshError(result.error));
      } catch (err) {
        setStatus(friendlyRefreshError(err.message || String(err)));
      }
      await render();
    } else if (act === 'demo') {
      try {
        await enterDemoMode(browser, { dev: IS_DEV });
      } catch (err) {
        setStatus(`Could not load demo data: ${err.message || err}`);
      }
      await render();
    } else if (act === 'exit-demo') {
      await exitDemoMode(browser);
      // On a Schoology page, reload so the real grades are read right away.
      const win = container.ownerDocument.defaultView;
      if (/^https?:$/.test(win.location.protocol)) win.location.reload();
      else await render();
    } else if (act === 'options') {
      if (openOptions) openOptions();
      else browser.runtime.openOptionsPage();
    } else if (act === 'replay-cues' && IS_DEV) {
      // Dev only: forget what this person has seen, so every animation plays
      // again: items fade in (and every piece of good news celebrates, not
      // just one) as they scroll into view, and the rocket flies from the
      // start of the bar.
      const who = pickedUid;
      if (!seenItems) seenItems = (await storageGet('seenItems', null).catch(() => null)) || {};
      seenItems[who] = [];
      recentCues.clear();
      replayAll = true;
      celebrated = false;
      if (!weekSeen) weekSeen = (await storageGet('weekSeen', null).catch(() => null)) || {};
      weekSeen[who] = { week: weekRange(Date.now()).from, n: -1, frac: 0 };
      flying = null;
      const body = root.querySelector('.body');
      if (body) body.scrollTop = 0;
      container.ownerDocument.defaultView.scrollTo(0, 0);
      await render();
    } else if (act === 'switch-source' && IS_DEV) {
      // Swap the data source and refresh. Each source keeps its own data
      // (per site), so this view just shows the other site.
      const settings = (await getSettings()) || {};
      const toMock = (getSite() || settings.schoologyBase) !== MOCK_SCHOOLOGY;
      const target = toMock ? MOCK_SCHOOLOGY : REAL_SCHOOLOGY;
      await setSettings({ ...settings, schoologyBase: target });
      setSite(target);
      setStatus(toMock ? 'Switched to the mock server. Refreshing…' : 'Switched to real Schoology. Refreshing…');
      try {
        const result = await browser.runtime.sendMessage({ type: 'refresh-now', site: getSite() });
        setStatus(result && result.ok ? '' : `Refresh failed: ${(result && result.error) || 'sign in to the new source, then press Refresh'}`);
      } catch (err) {
        setStatus(`Refresh failed: ${err.message || err}`);
      }
      await render();
    } else if (act === 'close' && onClose) {
      onClose();
    }
    // Mark changes re-render through storage.onChanged below.
  }
  root.addEventListener('click', onClick);
  // Desktop hover on a grade chart: the nearest assignment's date, title and grade.
  // Hot off the press: our own tooltip, shown at once on hover (the
  // browser's title tooltip is slow): the whole title, then the points and
  // the due date. Above the row, or below it when there's
  // no room above. Not for touch (a tap opens the assignment).
  root.addEventListener('pointerover', (e) => {
    const row = e.target.closest && e.target.closest('.hot-row');
    if (!row || e.pointerType === 'touch' || row.querySelector('.hot-tip')) return;
    const tip = container.ownerDocument.createElement('div');
    tip.className = 'hot-tip';
    tip.setAttribute('aria-hidden', 'true');
    const title = container.ownerDocument.createElement('b');
    title.textContent = row.dataset.tipTitle || '';
    tip.append(title);
    if (row.dataset.tip) {
      const more = container.ownerDocument.createElement('span');
      more.textContent = row.dataset.tip;
      tip.append(more);
    }
    row.append(tip);
    const top = root.getBoundingClientRect().top;
    if (row.getBoundingClientRect().top - top < tip.offsetHeight + 8) tip.classList.add('below');
  });
  root.addEventListener('pointerout', (e) => {
    const row = e.target.closest && e.target.closest('.hot-row');
    if (!row || (e.relatedTarget && row.contains(e.relatedTarget))) return;
    row.querySelector('.hot-tip')?.remove();
  });
  // Hover (or tap) on the week's progress bar: what that part is.
  root.addEventListener('pointerover', (e) => {
    const part = e.target.closest && e.target.closest('.wk-part');
    if (!part) return;
    const bar = part.closest('.wk-bar');
    const tip = bar.querySelector('.wk-tip');
    tip.textContent = part.dataset.tip;
    tip.hidden = false;
    // Centered over the part, kept inside the bar.
    const mid = part.offsetLeft + part.offsetWidth / 2;
    const half = tip.offsetWidth / 2;
    tip.style.left = `${Math.max(half, Math.min(bar.offsetWidth - half, mid))}px`;
  });
  root.addEventListener('pointerout', (e) => {
    const part = e.target.closest && e.target.closest('.wk-part');
    if (!part) return;
    const next = e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest('.wk-part');
    if (!next) part.closest('.wk-bar').querySelector('.wk-tip').hidden = true;
  });
  root.addEventListener('pointermove', (e) => {
    const svg = e.target.closest && e.target.closest('svg.gchart');
    if (!svg || e.pointerType === 'touch') return;
    const box = svg.closest('.chart-box');
    const drawn = box && drawnCharts.get(box.dataset.key);
    if (drawn) chartHover(svg, drawn.history, e.clientX, drawn.gradeDisplay);
  });
  root.addEventListener('pointerout', (e) => {
    const svg = e.target.closest && e.target.closest('svg.gchart');
    if (svg && !svg.contains(e.relatedTarget)) chartUnhover(svg);
  });
  if (openLinksInActiveTab) root.addEventListener('auxclick', onClick); // middle-click

  // Only this site's data (and who is signed in there), plus the shared settings.
  const WATCHED = ['dashboards', 'settings', 'turnedIn', 'markedDone', 'refreshState', 'dashboardChild', 'records', 'sites'];
  // Several keys change together (a refresh writes dashboards, records and
  // the daily log): one render for all of them.
  let renderQueued = false;
  function queueRender() {
    if (renderQueued) return;
    renderQueued = true;
    setTimeout(() => {
      renderQueued = false;
      if (root.isConnected) render();
    }, 30);
  }
  // A running refresh's next step: move the progress bar and its text in
  // place instead of rebuilding the whole dashboard on every step.
  function patchProgress(state) {
    const bars = root.querySelectorAll('.refresh-line, .progress');
    if (!bars.length) return false;
    const { pct, step } = refreshProgress(state);
    for (const bar of bars) {
      bar.setAttribute('aria-valuenow', String(pct));
      bar.querySelector('.refresh-line-fill, .progress-fill')?.style.setProperty('width', `${pct}%`);
      if (bar.classList.contains('refresh-line')) {
        bar.setAttribute('aria-valuetext', step || 'Refreshing grades');
        bar.setAttribute('title', `Refreshing grades${step ? ` · ${step}` : ''}`);
      }
    }
    const stepEl = root.querySelector('.refreshing-step');
    if (stepEl) stepEl.textContent = step;
    return true;
  }
  function onStorageChanged(changes, area) {
    if (area !== 'local' || !changedFor(changes, WATCHED)) return;
    const keys = Object.keys(changes);
    const progressOnly = keys.length === 1 && keys[0].startsWith('refreshState@');
    if (progressOnly) {
      const { oldValue, newValue } = changes[keys[0]];
      if (refreshRunning(oldValue) && refreshRunning(newValue) && patchProgress(newValue)) return;
    }
    queueRender();
  }
  browser.storage.onChanged.addListener(onStorageChanged);

  render();
  if (whatsNew) {
    storageGet('whatsNewPending', null).then(async (pending) => {
      if (!pending || !root.isConnected) return;
      whatsNewShowing = true;
      await render();
      root.querySelector('.wn-box .btn')?.focus();
    }).catch(() => {});
  }
  // Due soon's "45 min" and "3 hours" follow the clock (tickDueSoon); when
  // something comes due, redraw so it moves to Overdue.
  const clockWin = container.ownerDocument.defaultView;
  const clock = clockWin.setInterval(() => {
    if (root.isConnected && tickDueSoon(root, Date.now())) render().catch(() => {});
  }, 15000);
  return {
    render,
    destroy() {
      clockWin.clearInterval(clock);
      browser.storage.onChanged.removeListener(onStorageChanged);
      root.removeEventListener('click', onClick);
      root.removeEventListener('auxclick', onClick);
      root.remove();
    },
  };
}
