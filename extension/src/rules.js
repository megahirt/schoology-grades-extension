// rules.js — deterministic GO/NO-GO rules engine (pure JS, no browser APIs).
// The defaults below are DEFAULTS, not hard-coded for everyone:
// the setup wizard lets each family change the thresholds.

import { bigKind, categoryTitle } from './big-work.js';

export const DEFAULT_SETTINGS = {
  gradeThreshold: 75,
  missingThreshold: 2,
  overdueThreshold: 4, // NO-GO at this many Overdue items (past due, nothing turned in)
  notSoGoodDays: 7,
  showGoNoGo: true,
  gradeVisibility: 'both',
  gradeDisplay: 'percent',
  doingWellPercent: 80, // "Doing well": graded B (80%) or higher ...
  doingWellDays: 10, //    ... from the past 10 days
  // Leave Overdue work due more than OLD_OVERDUE_DAYS ago out of Overdue:
  // some teachers leave work that doesn't apply, or never mark it done.
  hideOldOverdue: false,
};

// hideOldOverdue: Overdue work due before this many days ago is hidden.
export const OLD_OVERDUE_DAYS = 7;

// Settings that are no longer choices: always the defaults, whatever was
// saved before (Who sees grades, the Doing well / Not so good windows, and
// the GO/NO-GO badge).
const FIXED_SETTINGS = ['gradeVisibility', 'notSoGoodDays', 'doingWellDays', 'showGoNoGo'];
// Family rules are set by parents; a student's dashboard uses the defaults.
const PARENT_ONLY_SETTINGS = ['gradeThreshold', 'missingThreshold', 'overdueThreshold'];
// Hot off the press: graded work from this many school days back (weekdays,
// not counting school breaks), never more than RECENT_GRADE_MAX_DAYS back,
// and at most RECENT_GRADE_MAX_ITEMS of the newest.
export const RECENT_GRADE_DAYS = 4;
export const RECENT_GRADE_MAX_DAYS = 28;
export const RECENT_GRADE_MAX_ITEMS = 10;

// School breaks, found from the due dates alone (no school calendar): two or
// more weekdays in a row with nothing due in any class is a break, with the
// weekend next to it. One quiet weekday is just a quiet day. Due dates are
// pooled across the family's children when the dashboard has them (a break
// is the same for everyone at the school).
// recentGradesFrom(now, dueDates) -> the start (local midnight) of Hot off
// the press: the RECENT_GRADE_DAYS school days before today (weekends and
// break days don't count; today is included too), capped at
// RECENT_GRADE_MAX_DAYS. Thanksgiving (Wed to Fri off) seen the next
// Wednesday: Mon and Tue of this week, then Mon and Tue before the break.
export function recentGradesFrom(now, dueDates = [], days = RECENT_GRADE_DAYS, maxDays = RECENT_GRADE_MAX_DAYS) {
  const today = startOfDay(now);
  const key = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  const dayAt = (back) => new Date(today.getFullYear(), today.getMonth(), today.getDate() - back);
  const busy = new Set();
  for (const v of dueDates) {
    const d = new Date(v);
    if (!Number.isNaN(d.getTime())) busy.add(key(d));
  }
  // Day 0 is today; look a little past the cap so a break at its edge is seen whole.
  const span = maxDays + 7;
  const isWeekday = (d) => d.getDay() !== 0 && d.getDay() !== 6;
  const brk = new Array(span + 1).fill(false);
  // Weekday runs with nothing due, oldest first.
  let run = [];
  const close = () => {
    if (run.length >= 2) for (const b of run) brk[b] = true;
    run = [];
  };
  for (let back = span; back >= 0; back--) {
    const d = dayAt(back);
    if (!isWeekday(d)) continue;
    if (busy.has(key(d))) close();
    else run.push(back);
  }
  close();
  // A weekend next to a break is part of it.
  for (let back = 0; back <= span; back++) {
    const d = dayAt(back);
    if (isWeekday(d)) continue;
    const fri = back + (d.getDay() === 6 ? 1 : 2);
    const mon = back - (d.getDay() === 0 ? 1 : 2);
    if ((fri <= span && brk[fri]) || (mon >= 0 && brk[mon])) brk[back] = true;
  }
  let counted = 0;
  let back = 0;
  while (counted < days && back < maxDays) {
    back += 1;
    if (isWeekday(dayAt(back)) && !brk[back]) counted += 1;
  }
  return dayAt(back);
}

// Newest due date first; no readable date goes last.
function newestFirst(items) {
  const t = (a) => { const v = Date.parse((a && a.due) || ''); return Number.isNaN(v) ? -Infinity : v; };
  return [...items].sort((x, y) => t(y) - t(x));
}

// Every due date in all the family's dashboards ({ uid: { courses } }), to
// find school breaks by (settings.schoolDueDates).
export function familyDueDates(dashboards) {
  const out = [];
  for (const d of Object.values(dashboards || {})) {
    for (const c of (d && d.courses) || []) for (const a of (c && c.assignments) || []) if (a && a.due) out.push(a.due);
  }
  return out;
}

// The settings sliders' ranges; a value saved outside one (older versions
// allowed 0-100, or up to 20 Missing items) is held to the nearest end, matching what the slider shows.
export const SETTING_RANGES = { gradeThreshold: [60, 80], missingThreshold: [1, 6], overdueThreshold: [2, 8], doingWellPercent: [75, 90] };

// effectiveSettings(stored, { isStudent }) -> the settings to use.
export function effectiveSettings(stored, { isStudent = false } = {}) {
  const out = { ...DEFAULT_SETTINGS, ...(stored || {}) };
  for (const k of FIXED_SETTINGS) out[k] = DEFAULT_SETTINGS[k];
  if (isStudent) for (const k of PARENT_ONLY_SETTINGS) out[k] = DEFAULT_SETTINGS[k];
  for (const [k, [min, max]] of Object.entries(SETTING_RANGES)) {
    const n = Number(out[k]);
    out[k] = Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : DEFAULT_SETTINGS[k];
  }
  return out;
}

// A student's own dashboard: the account says so, or the only dashboard is
// the student's own ('self').
export function isStudentAccount(account, dashboards) {
  if (account && account.type === 'student') return true;
  if (account && account.type === 'parent') return false;
  const uids = Object.keys(dashboards || {});
  return uids.length === 1 && uids[0] === 'self';
}

function mergeSettings(settings) {
  return { ...DEFAULT_SETTINGS, ...(settings || {}) };
}

function normalizeTurnedInIds(turnedInIds) {
  if (!turnedInIds) return new Set();
  if (turnedInIds instanceof Set) return turnedInIds;
  if (Array.isArray(turnedInIds)) return new Set(turnedInIds.map(String));
  if (typeof turnedInIds === 'object') return new Set(Object.keys(turnedInIds));
  return new Set();
}

// Per-assignment percent (0-100) or null when not graded.
// score/maxPoints (e.g. 42/50) -> percent; a bare score with no max is
// already a percent.
export function assignmentPercent(a) {
  if (!a) return null;
  const score = typeof a.score === 'number' ? a.score : null;
  if (score === null || Number.isNaN(score)) return null;
  if (a.maxPoints === 0) return null; // extra credit (e.g. 2/0): no percent
  if (typeof a.maxPoints === 'number' && a.maxPoints > 0) {
    return (score / a.maxPoints) * 100;
  }
  return score;
}

// isExtraCredit(a): a score out of 0 points (e.g. 2/0). Schoology adds the
// points to the class total without adding to what's possible, so it is
// graded, has no percent, and is never below the passing grade.
export function isExtraCredit(a) {
  return Boolean(a) && a.maxPoints === 0 && typeof a.score === 'number' && !Number.isNaN(a.score);
}

// extraCreditPercent(a): how far a score goes over 100% (53/50 -> 6), or
// null when it doesn't. Teachers give extra credit either this way or as a
// score out of 0 points (isExtraCredit).
export function extraCreditPercent(a) {
  const pct = assignmentPercent(a);
  if (pct === null || !(typeof a.maxPoints === 'number' && a.maxPoints > 0)) return null;
  return pct > 100 + 1e-9 ? pct - 100 : null;
}

// extraCreditPoints(a): the extra points a score earns: what's over the
// maximum (53/50 -> 3), or all of a score out of 0 (2/0 -> 2). 0 otherwise.
export function extraCreditPoints(a) {
  if (isExtraCredit(a)) return Math.max(0, a.score);
  return extraCreditPercent(a) !== null ? a.score - a.maxPoints : 0;
}

// isBonus(a): any extra credit: points out of 0, or a score over 100%.
export function isBonus(a) {
  return (isExtraCredit(a) && a.score > 0) || extraCreditPercent(a) !== null;
}

// hasGradeData(course): true when the course has a course grade or at least
// one graded assignment (a score or a letter grade). Sections like advisory
// or house groups have none: they are not real classes, so the dashboard
// leaves them out of its class list. Their teacher-marked Missing items, if
// any, still count (summarizeStudent does not use this).
export function hasGradeData(course) {
  if (!course) return false;
  if (typeof course.grade === 'number' && !Number.isNaN(course.grade)) return true;
  return (course.assignments || []).some(
    (a) => assignmentPercent(a) !== null || isExtraCredit(a) || (a.status === 'graded' && Boolean(a.letterGrade)),
  );
}

export function computeVerdict({ missingCount = 0, overdueCount = 0, lowestClassGrade = null, settings } = {}) {
  const s = mergeSettings(settings);
  const hasMissing = missingCount >= s.missingThreshold;
  // Overdue work (past due, nothing turned in, not marked Missing) counts too,
  // but with its own, higher limit: much of it is paper or in-class work
  // Schoology never shows as submitted, until someone marks it turned in.
  const hasOverdue = overdueCount >= s.overdueThreshold;
  const hasLow =
    lowestClassGrade !== null &&
    lowestClassGrade !== undefined &&
    !Number.isNaN(lowestClassGrade) &&
    lowestClassGrade < s.gradeThreshold; // the threshold itself passes
  const why = [hasMissing && 'Missing work', hasOverdue && 'Overdue work', hasLow && 'Low grades'].filter(Boolean);
  return why.length ? { verdict: 'NO-GO', reasons: [`NO-GO — ${why.join(' + ')}`] } : { verdict: 'GO', reasons: [] };
}

// When the current grading period began: the latest quarter (a period
// nested under a semester, not an exam) that has started, else the latest
// semester that has started. Null when the course lists no dated periods.
export function currentPeriodStart(course, now) {
  const periods = (course && course.periods) || [];
  const started = (list) => list
    .map((p) => Date.parse(p.start || ''))
    .filter((t) => !Number.isNaN(t) && t <= now.getTime())
    .sort((a, b) => b - a)[0];
  const quarter = started(periods.filter((p) => !p.topLevel && !/^\s*(final\s+)?exams?\b/i.test(p.title || '')));
  if (quarter !== undefined) return new Date(quarter);
  const semester = started(periods.filter((p) => p.topLevel));
  return semester !== undefined ? new Date(semester) : null;
}

// The end of the quarter that holds now (a period nested under a semester,
// not an exam), else of the semester that holds now. Null when no dated
// period holds now. An exam period that starts right after the quarter
// (within 4 days, so across a weekend) counts with it, so semester exams
// aren't cut off.
export function currentPeriodEnd(course, now) {
  const periods = (course && course.periods) || [];
  const t = now.getTime();
  const isExam = (p) => /^\s*(final\s+)?exams?\b/i.test(p.title || '');
  const holding = (list) => list
    .filter((p) => Date.parse(p.start || '') <= t && t <= Date.parse(p.end || ''))
    .map((p) => Date.parse(p.end))
    .sort((a, b) => a - b)[0];
  const quarter = holding(periods.filter((p) => !p.topLevel && !isExam(p)));
  if (quarter !== undefined) {
    const DAY = 24 * 60 * 60 * 1000;
    const exams = periods.filter((p) => !p.topLevel && isExam(p))
      .filter((p) => { const s = Date.parse(p.start || ''); return s > quarter - DAY && s <= quarter + 4 * DAY; })
      .map((p) => Date.parse(p.end || ''))
      .filter((e) => !Number.isNaN(e) && e > quarter);
    return new Date(Math.max(quarter, ...exams));
  }
  const semester = holding(periods.filter((p) => p.topLevel));
  return semester !== undefined ? new Date(semester) : null;
}

function startOfDay(d) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

// Due soon's span ends at local midnight after the second school day
// (Monday to Friday), counting today when it's a weekday: Mon–Thu, today
// and tomorrow; Friday, through Monday; Saturday and Sunday, through
// Tuesday. Holidays aren't known ahead of time, so only weekends are skipped.
export function dueSoonEnd(now) {
  const d = startOfDay(now);
  for (let school = 0; school < 2; d.setDate(d.getDate() + 1)) {
    if (d.getDay() !== 0 && d.getDay() !== 6) school += 1;
  }
  return d;
}

// Tests & projects look ahead through the end of next week: local midnight
// on the Monday after next week. Weeks run Monday to Sunday, but on a
// Sunday the coming school week is "this week" (kids plan it on Sunday).
export function testsAheadEnd(now) {
  const d = startOfDay(now);
  d.setDate(d.getDate() + (d.getDay() === 0 ? 8 : 8 - d.getDay()) + 7);
  return d;
}

function endOfDay(d) {
  const x = new Date(d);
  x.setHours(23, 59, 59, 999);
  return x;
}

// summarizeStudent(courses, settings, turnedInIds?, doneIds?)
// courses: [{ id, name, grade (number|null, percent), assignments: [...] }]
// turnedInIds: optional Set/Array of ids of MISSING items the family marked
//   "turned in" (also accepted as settings.turnedInIds). While Schoology
//   still shows them Missing they wait on the teacher instead of counting as
//   Missing; once Schoology grades them or removes the Missing mark, the mark
//   no longer matters and they drop out of Waiting.
// doneIds: optional Set/Array of ids of not-yet-graded items (usually Due
//   soon) marked "done". They wait on the teacher until graded. If the
//   teacher marks one Missing it counts as Missing again: a "done" mark never
//   hides teacher-marked Missing work.
// Returns { missingCount, missingItems, lowestClassGrade, lowClasses,
//   dueToday, dueTomorrow, doingWell, notSoGood, recentGrades, waiting,
//   testsAhead, verdict }.
// Every item carries bigKind ('test' | 'project' | 'review' | null,
// big-work.js). testsAhead: unfinished tests, projects and test reviews due
// after Due soon's span, before testsAheadEnd and the end of the quarter.
// recentGrades: every graded item from the past RECENT_GRADE_DAYS school
// days (by the date shown on the row), skipping weekends and school breaks
// (recentGradesFrom), plus undated ones below the threshold (as in
// notSoGood); newest first, at most RECENT_GRADE_MAX_ITEMS. The dashboard's
// "Hot off the press" lists them. settings.schoolDueDates: the due dates of
// all the family's children, to find breaks by (else this child's own).
// waiting items carry waitingReason: 'submitted' (Schoology shows a
// submission that isn't graded yet, whether or not it is marked Missing),
// 'turnedIn' or 'done' (marked by the family). Submitted work does not count
// as Missing.
export function summarizeStudent(courses, settings, turnedInIdsArg, doneIdsArg) {
  const s = mergeSettings(settings);
  const turnedIn = normalizeTurnedInIds(
    turnedInIdsArg !== undefined ? turnedInIdsArg : s.turnedInIds,
  );
  const done = normalizeTurnedInIds(doneIdsArg !== undefined ? doneIdsArg : s.doneIds);
  const now = s.now ? new Date(s.now) : new Date();
  const todayStart = startOfDay(now);
  const tomorrowStart = new Date(todayStart);
  tomorrowStart.setDate(tomorrowStart.getDate() + 1);
  // Due soon: today, then the rest of the span through the second school day.
  const dueSoonUntil = dueSoonEnd(now);
  const aheadUntil = testsAheadEnd(now);
  const notSoGoodCutoff = new Date(todayStart);
  notSoGoodCutoff.setDate(notSoGoodCutoff.getDate() - s.notSoGoodDays);
  const doingWellCutoff = new Date(todayStart);
  doingWellCutoff.setDate(doingWellCutoff.getDate() - s.doingWellDays);
  // With hideOldOverdue, Overdue leaves out work due before this (a week ago).
  const oldOverdueCutoff = s.hideOldOverdue === true ? new Date(todayStart) : null;
  if (oldOverdueCutoff) oldOverdueCutoff.setDate(oldOverdueCutoff.getDate() - OLD_OVERDUE_DAYS);

  const list = Array.isArray(courses) ? courses : [];
  const missingItems = [];
  const overdueItems = [];
  const dueToday = [];
  const dueTomorrow = [];
  const doingWell = [];
  const notSoGood = [];
  const recentGrades = [];
  const waiting = [];
  const testsAhead = [];
  let lowestClassGrade = null;
  const recentCutoff = recentGradesFrom(now, s.schoolDueDates
    || list.flatMap((c) => (c && c.assignments ? c.assignments.map((a) => a.due).filter(Boolean) : [])));
  const lowClasses = [];

  for (const course of list) {
    const g = typeof course.grade === 'number' && !Number.isNaN(course.grade) ? course.grade : null;
    if (g !== null) {
      if (lowestClassGrade === null || g < lowestClassGrade) lowestClassGrade = g;
      if (g < s.gradeThreshold) lowClasses.push({ id: course.id, name: course.name, grade: g });
    }
    // Work from an earlier grading period can no longer be turned in, so
    // Missing work due before the current quarter began is left out
    // (submitted work still waits on the teacher).
    const periodStart = currentPeriodStart(course, now);
    // Tests & projects stop at the end of the quarter (else of next week).
    // A period's end is its last minute (23:59), and work due with no time is
    // due then too, so work due right at the end still counts.
    const periodEnd = currentPeriodEnd(course, now);
    const inAhead = (due) => due >= dueSoonUntil && due < aheadUntil && (!periodEnd || due <= periodEnd);
    // Unfinished work due after Due soon's span: tests, projects and test
    // reviews go to Tests & projects. Due soon items carry bigKind as a tag.
    // Paper work reaches here even when marked done or turned in.
    const markedOff = (item) => item.id !== undefined && item.id !== null && (done.has(String(item.id)) || turnedIn.has(String(item.id)));
    const dueSoonOrAhead = (item, due) => {
      if (due >= todayStart && due < tomorrowStart) dueToday.push(item);
      else if (due >= tomorrowStart && due < dueSoonUntil) dueTomorrow.push(item);
      else if (item.bigKind && inAhead(due) && item.status !== 'excused' && !markedOff(item)) testsAhead.push(item);
    };
    for (const a of course.assignments || []) {
      const item = { ...a, courseId: course.id, courseName: course.name, bigKind: bigKind(a.title, categoryTitle(a, course)) };
      const idKey = a.id !== undefined && a.id !== null ? String(a.id) : null;
      const dueAt = a.due ? new Date(a.due) : null;
      const pastPeriod = periodStart && dueAt && !Number.isNaN(dueAt.getTime()) && dueAt < periodStart;
      if (a.status === 'missing' && pastPeriod && a.submitted !== true) continue;
      if (a.status === 'missing') {
        if (a.submitted === true) {
          // Schoology shows a submission: the work is in, the teacher just
          // hasn't graded it (or cleared the Missing mark) yet.
          waiting.push({ ...item, waitingReason: 'submitted' });
        } else if (idKey !== null && turnedIn.has(idKey)) {
          // Turned in, Schoology still says Missing: waiting on the teacher.
          waiting.push({ ...item, waitingReason: 'turnedIn' });
        } else {
          // Missing items always stay in Missing, whatever their due date,
          // even when marked "done" (the teacher's Missing mark wins).
          missingItems.push(item);
        }
        continue;
      }
      const pct = assignmentPercent(a);
      // Letter/scale grades (e.g. "A") carry no number: they still count as
      // graded. Only D/F letters count as below the threshold.
      const letter = pct === null && a.status === 'graded' && a.letterGrade ? String(a.letterGrade) : null;
      const extra = isExtraCredit(a);
      const graded = pct !== null || letter !== null || extra;
      const due = a.due ? new Date(a.due) : null;
      const dueValid = due && !Number.isNaN(due.getTime());
      if (graded) {
        // Graded items leave Waiting on their own, whatever was marked.
        const below = pct !== null ? pct < s.gradeThreshold : letter !== null && /^[DF]/i.test(letter);
        if (dueValid ? due >= recentCutoff && due <= now : below) recentGrades.push(item);
        if (below) {
          // "Not so good": graded below threshold from the past
          // notSoGoodDays days only (by the date shown on the row).
          if (!dueValid || (due >= notSoGoodCutoff && due <= now)) {
            notSoGood.push(item);
          }
        } else {
          // "Doing well": B or higher (doingWellPercent; letters A/B) from
          // the past doingWellDays days, by the date shown on the row.
          // Extra credit (points out of 0) always counts as doing well.
          const good = pct !== null ? pct >= s.doingWellPercent : (letter !== null && /^[AB]/i.test(letter)) || (extra && a.score > 0);
          if (good && dueValid && due >= doingWellCutoff && due <= now) doingWell.push(item);
        }
        continue;
      }
      // Nothing to turn in online (paper or in-class work): never waiting on
      // the teacher, even when marked. Before its due date it's in Due soon;
      // after, it counts as done (rewards.js weekState: passed).
      if (a.noSubmissions && a.submitted !== true) {
        if (!dueValid) continue;
        const end = a.due && /T/.test(String(a.due)) ? due : endOfDay(due);
        if (end < now) continue;
        dueSoonOrAhead(item, due);
        continue;
      }
      if (a.submitted === true) {
        // Submitted, not graded yet: waiting on the teacher, not Due soon.
        waiting.push({ ...item, waitingReason: 'submitted' });
        continue;
      }
      if (idKey !== null && turnedIn.has(idKey)) {
        // Marked turned in (from Overdue: paper or in-class work Schoology
        // never shows as submitted), not graded yet: waiting on the teacher.
        waiting.push({ ...item, waitingReason: 'turnedIn' });
        continue;
      }
      if (idKey !== null && done.has(idKey)) {
        // Marked done, not graded yet: waiting on the teacher.
        waiting.push({ ...item, waitingReason: 'done' });
        continue;
      }
      // Ungraded + not Missing = in-between / OK, not counted as Missing.
      // Due soon = outstanding items due today / tomorrow.
      // Overdue = past its due date AND time, no grade, nothing turned in
      // and not marked Missing, due in the current grading period (quarter).
      // It counts toward the verdict only at its own limit (overdueThreshold).
      // Past-due work from an earlier period disappears, and with
      // hideOldOverdue so does work due more than a week ago.
      if (!dueValid) continue;
      const dueEnd = a.due && /T/.test(String(a.due)) ? due : endOfDay(due);
      if (dueEnd < now) {
        const counts = a.status !== 'excused' && a.status !== 'incomplete';
        const old = oldOverdueCutoff && dueEnd < oldOverdueCutoff;
        if (counts && !pastPeriod && !old) overdueItems.push(item);
        continue;
      }
      dueSoonOrAhead(item, due);
    }
  }

  const missingCount = missingItems.length;
  const verdict = computeVerdict({ missingCount, overdueCount: overdueItems.length, lowestClassGrade, settings: s });
  return {
    missingCount,
    missingItems,
    overdueItems,
    lowestClassGrade,
    lowClasses,
    dueToday,
    dueTomorrow,
    doingWell,
    notSoGood,
    recentGrades: newestFirst(recentGrades).slice(0, RECENT_GRADE_MAX_ITEMS),
    waiting,
    testsAhead: testsAhead.sort((x, y) => new Date(x.due) - new Date(y.due)),
    verdict,
  };
}
