// dashboard-format.js — text for the dashboard: dates, grades, letters,
// labels and sort orders. No markup beyond plain strings; shared by the
// dashboard (dashboard-view.js), its sections (dashboard-sections.js) and
// the printed sheet (print-view.js).

import { assignmentPercent, isExtraCredit } from './rules.js';

export const STALE_MS = 24 * 60 * 60 * 1000;
// A refresh still marked running after this long is treated as dead (the
// service worker can be stopped mid-refresh).
export const REFRESH_STUCK_MS = 3 * 60 * 1000;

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

export function friendlyRefreshError(error) {
  if (isSignedOutError(error)) return 'Please log in to Schoology to see the latest.';
  if (error === 'SCHOOLOGY_UNAVAILABLE') return 'Couldn’t reach Schoology. Press Refresh to try again.';
  return `Couldn’t refresh: ${error || 'unknown error'}`;
}

// escapeHtml lives in html.js; re-exported for the modules that import it
// from here.
export { escapeHtml } from './html.js';

// Line icons (stroke = currentColor), decorative: the buttons carry labels.
export const ICON = {
  refresh: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><g stroke-width="2"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 4v5h-5"/></g></svg>',
  plus: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" aria-hidden="true"><path stroke-width="2.25" d="M12 5v14M5 12h14"/></svg>',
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
  calendar: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><g stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/><path d="M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01"/></g></svg>',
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

export function firstName(name) {
  return String(name || '').trim().split(/\s+/)[0] || 'Student';
}

export function shortDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

// Due soon's day: "Today", "Tomorrow", else the short weekday ("Tue"), by
// local calendar day. A bare date ("2026-12-15") is that local day. No
// readable date keeps the old "Tomorrow".
export function dueDayLabel(due, now = Date.now()) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(due || ''));
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(due || NaN);
  if (Number.isNaN(d.getTime())) return 'Tomorrow';
  const day = (t) => { const x = new Date(t); x.setHours(0, 0, 0, 0); return x.getTime(); };
  const today = day(now);
  const next = new Date(today);
  next.setDate(next.getDate() + 1);
  if (day(d) === today) return 'Today';
  if (day(d) === next.getTime()) return 'Tomorrow';
  return d.toLocaleDateString(undefined, { weekday: 'short' });
}

// Tests & projects' label: the short weekday ("Thu"), with the date
// ("Thu, Dec 17") only when another day ahead falls on the same weekday.
// `dates`: every due date ahead (Due soon's and Tests & projects').
function localDay(due) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(due || ''));
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(due || NaN);
  if (Number.isNaN(d.getTime())) return null;
  d.setHours(0, 0, 0, 0);
  return d;
}

export function aheadLabel(due, dates = []) {
  const d = localDay(due);
  if (!d) return '';
  const twice = dates.map(localDay).some((x) => x && x.getDay() === d.getDay() && x.getTime() !== d.getTime());
  return twice
    ? d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
    : d.toLocaleDateString(undefined, { weekday: 'short' });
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

// Due soon past today spans several days (on a weekend, through Tuesday):
// earliest day first, then dueSoonOrder within each day.
export function dueSoonByDay(list) {
  const day = (a) => { const d = localDay(a.due); return d ? d.getTime() : Infinity; };
  const days = [...new Set(list.map(day))].sort((x, y) => x - y);
  return days.flatMap((d) => dueSoonOrder(list.filter((a) => day(a) === d)));
}

export function mostCommon(values) {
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

export function pctText(n, sign = '%') {
  return typeof n === 'number' ? `${Math.round(n * 10) / 10}${sign}` : '—';
}
// Column headings, short: "Quarter 2" -> "Q2", "Semester 1" -> "S1", "Semester" -> "Sem".
export function shortHead(label) {
  const t = String(label || '').trim();
  const m = t.match(/^(quarter|semester|trimester)\s*(\d+)?$/i);
  if (!m) return t;
  const k = m[1][0].toUpperCase();
  return m[2] ? `${k}${m[2]}` : { Q: 'Qtr', S: 'Sem', T: 'Tri' }[k];
}

// Letter grades by the usual US scale, for work Schoology grades in points.
export const LETTERS = [[97, 'A+'], [93, 'A'], [90, 'A-'], [87, 'B+'], [83, 'B'], [80, 'B-'], [77, 'C+'], [73, 'C'], [70, 'C-'], [67, 'D+'], [63, 'D'], [60, 'D-']];
export function letterFor(pct) {
  if (typeof pct !== 'number' || Number.isNaN(pct)) return '';
  const hit = LETTERS.find(([min]) => pct >= min);
  return hit ? hit[1] : 'F';
}

// An A or A+ (not an A-): from the percent, or Schoology's own letter.
export function isTopA(a) {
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

// Where an assignment is turned in (assignment-page.js, read from its own
// page): a small gray letter in a white circle. Not a logo. No badge means
// it isn't turned in online, or the page didn't say. In Overdue and Due
// soon it sits in its own column by the right edge (viaSlot), so the
// badges line up.
export const VIA = {
  schoology: { letter: 'S', label: 'Schoology assignment' },
  google: { letter: 'G', label: 'Google assignment' },
  deltamath: { letter: 'Δ', label: 'DeltaMath assignment' },
  online: { letter: '', label: 'Online assignment' },
};
