// calendar.js — the calendar page (popup/calendar.html?site=<origin>&uid=<child>
// &view=week|month&date=YYYY-MM-DD): one child's work by due date, a week or
// a month at a time (src/calendar-view.js). The dashboard's calendar button
// opens it in a new tab. Nothing leaves the device: it reads the same local
// storage as the dashboard.

import browser from 'webextension-polyfill';
import { renderCalendar, calendarTitle, calendarCounts, shiftAnchor, dayKey, CALENDAR_CSS } from '../src/calendar-view.js';
import { setSite, getSettings, getDashboards, getTurnedIn, getMarkedDone, getMyTasks, storageGet } from '../src/storage.js';
import { tasksFor } from '../src/my-tasks.js';
import { effectiveSettings, isStudentAccount } from '../src/rules.js';
import { escapeHtml } from '../src/html.js';

if (!globalThis.browser) globalThis.browser = browser;

const style = document.createElement('style');
style.textContent = CALENDAR_CSS;
document.head.append(style);
const $ = (id) => document.getElementById(id);
const firstName = (n) => String(n || '').trim().split(/\s+/)[0] || 'Student';

async function main() {
  const params = new URLSearchParams(window.location.search);
  if (params.get('site')) setSite(params.get('site'));
  $('logo').src = browser.runtime.getURL('icons/icon128.png');
  const dashboards = (await getDashboards()) || {};
  const uids = Object.keys(dashboards);
  if (!uids.length) {
    $('cal').innerHTML = '<p>No grades yet. Open Schoology and let the dashboard refresh, then open the calendar again.</p>';
    return;
  }
  const account = await storageGet('account', null);
  const isStudent = isStudentAccount(account, dashboards);
  const settings = effectiveSettings(await getSettings(), { isStudent });
  const isParentView = !isStudent;
  const showGrades = settings.gradeVisibility === 'both'
    || (settings.gradeVisibility === 'parent' && isParentView)
    || (settings.gradeVisibility === 'student' && !isParentView);
  const turnedIn = (await getTurnedIn()) || {};
  const done = (await getMarkedDone()) || {};
  // Custom tasks (my-tasks.js), ticked off by whoever looks, parent too.
  const myTasks = (await getMyTasks()) || {};
  const now = Date.now();
  const parse = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3], 12).getTime() : null; };
  const state = {
    uid: uids.includes(params.get('uid')) ? params.get('uid') : uids[0],
    view: params.get('view') === 'month' ? 'month' : 'week',
    anchor: parse(params.get('date')) || now,
  };

  const draw = () => {
    const d = dashboards[state.uid];
    // A parent's marks count on Overdue work only (as on the dashboard); the
    // calendar shows a student's own marks.
    const marks = isParentView ? { turnedIn: turnedIn[state.uid] || [] } : { turnedIn: turnedIn[state.uid] || [], done: done[state.uid] || [] };
    const own = { tasks: tasksFor(myTasks, state.uid), done: (done[state.uid] || []).filter((id) => String(id).startsWith('mine:')) };
    // eslint-disable-next-line no-unsanitized/property -- renderCalendar escapes every value from Schoology
    $('cal').innerHTML = renderCalendar({ d, marks, now, view: state.view, anchor: state.anchor, showGrades, tasks: own.tasks, taskDone: own.done });
    $('title').textContent = calendarTitle(state.view, state.anchor);
    $('who').textContent = isParentView ? `${firstName(d.studentName)}'s calendar` : 'My calendar';
    document.title = `${$('who').textContent} – Snoopy's Grades`;
    const c = calendarCounts(d, marks, now, state.view, state.anchor, own);
    // eslint-disable-next-line no-unsanitized/property -- numbers only
    $('counts').innerHTML = [['done', 'done'], ['missing', 'missing'], ['overdue', 'overdue'], ['open', 'coming up']]
      .filter(([k]) => c[k] > 0).map(([k, label]) => `<span class="c-${k}"><b>${c[k]}</b> ${label}</span>`).join('');
    for (const b of document.querySelectorAll('.views button')) b.setAttribute('aria-pressed', String(b.dataset.view === state.view));
    for (const b of document.querySelectorAll('.kids button')) b.setAttribute('aria-pressed', String(b.dataset.uid === state.uid));
    const q = new URLSearchParams(window.location.search);
    q.set('uid', state.uid); q.set('view', state.view); q.set('date', dayKey(state.anchor));
    history.replaceState(null, '', `?${q}`);
  };

  if (isParentView && uids.length > 1) {
    // eslint-disable-next-line no-unsanitized/property -- names go through escapeHtml
    $('kids').innerHTML = uids.map((u) => `<button type="button" data-uid="${escapeHtml(u)}">${escapeHtml(firstName(dashboards[u].studentName))}</button>`).join('');
    $('kids').addEventListener('click', (e) => { const b = e.target.closest('[data-uid]'); if (b) { state.uid = b.dataset.uid; draw(); } });
  }
  document.querySelector('.views').addEventListener('click', (e) => { const b = e.target.closest('[data-view]'); if (b) { state.view = b.dataset.view; draw(); } });
  $('prev').addEventListener('click', () => { state.anchor = shiftAnchor(state.view, state.anchor, -1); draw(); });
  $('next').addEventListener('click', () => { state.anchor = shiftAnchor(state.view, state.anchor, 1); draw(); });
  $('today').addEventListener('click', () => { state.anchor = now; draw(); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') $('prev').click();
    else if (e.key === 'ArrowRight') $('next').click();
  });
  draw();
}

main().catch((e) => { $('cal').textContent = `Couldn't draw the calendar: ${e && e.message ? e.message : e}`; });
