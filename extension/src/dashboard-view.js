// dashboard-view.js — the dashboard UI, shared by the toolbar popup
// (popup/popup.js) and the in-page panel on Schoology pages (src/panel.js).
// Layout follows the "Schoology Dashboard Panel" design:
//   header ("<child>'s Grades" for parents or "Hi <name>", updated time, refresh, close in the panel)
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
//
// The parts: dashboard-format.js (text: dates, grades, labels),
// dashboard-sections.js (each section's markup and renderStudentBody), and
// this file (reading storage, the header and footer, clicks and actions).
// Everything the parts export is exported here too.

import css from './dashboard.css';
import npcLogo from '../icons/npc_icon_tiny.png';
import { ABOUT_URL, COFFEE_URL, DEMO_BANNER, PRINT_LABEL, RELEASE_NOTES_URL, SHARE_LABEL, drawnCharts, feedbackHref, firstClassKey, headLogoHtml, holidayLogoUrl, refreshProgress, renderStudentBody, signedOutHtml, tickDueSoon } from './dashboard-sections.js';
import { ICON, STALE_MS, firstName, friendlyRefreshError, isPartial, isSignedOutError, refreshRunning, shortDate, updatedLabel } from './dashboard-format.js';
import { captureDashboard, copyImage, isApplePlatform, saveImage, shareImage } from './screenshot.js';
import { shiftAnchor } from './calendar-view.js';
import { changedFor, getMarkedDone, loginUrlFor, storageGetMany, getSettings, getSite, getSites, getTurnedIn, setMarkedDone, setSettings, setSite, setTurnedIn, storageGet, storageRemove, storageSet } from './storage.js';
import { chartHover, chartUnhover } from './grade-chart.js';
import { cleanCourseNames } from './names.js';
import { composeHash, composeMessage, composeUrlFor } from './teacher-email.js';
import { enterDemoMode, exitDemoMode, hasNoSavedData, DEMO_KEY } from './demo-mode.js';
import { escapeHtml, safeUrl } from './html.js';
import { familyDueDates, summarizeStudent, effectiveSettings, isStudentAccount } from './rules.js';
import { holidayFor } from './holidays.js';
import { weekRange } from './rewards.js';
import { tasksFor } from './my-tasks.js';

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

export * from './dashboard-format.js';
export * from './dashboard-sections.js';
// Demo data and demo mode: src/demo-mode.js.
export { loadDemo } from './demo-mode.js';

// Everything one render needs, read from storage.
async function loadState() {
  // One storage read for this site's keys (who is signed in is resolved
  // once), and one for the shared ones.
  const [mine, shared] = await Promise.all([
    storageGetMany({ dashboards: {}, account: null, turnedIn: {}, markedDone: {}, refreshState: null, dashboardChild: null, records: null, user: null, loginUrl: null, myTasks: {}, classLook: {} }),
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
    // Own repeating tasks per child (my-tasks.js), shown in Due soon.
    myTasks: mine.myTasks && typeof mine.myTasks === 'object' ? mine.myTasks : {},
    // Each class's color and icon picked in Settings (class-look.js).
    looks: mine.classLook && typeof mine.classLook === 'object' ? mine.classLook : {},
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
// The Updated line stays on one line. Where the header is too narrow for
// "Updated today, 4:42 PM" (a student's panel, with Close among the buttons),
// dashboard.css shows the short form instead: "Today, 4:42 PM".
function updatedHtml(label) {
  const rest = label.replace(/^Updated /, '');
  const short = rest.charAt(0).toUpperCase() + rest.slice(1);
  return `<span class="upd-long">${escapeHtml(label)}</span><span class="upd-short" title="${escapeHtml(label)}">${escapeHtml(short)}</span>`;
}

export function mountDashboard(container, { browser, showDemo = true, openOptions, onClose, openLinksInActiveTab = false, siteSwitch = false, whatsNew = WHATS_NEW } = {}) {
  const root = container.ownerDocument.createElement('div');
  root.className = 'sgd';
  container.replaceChildren(root);
  let pickedUid = null;
  let openClass = null; // "<uid>:<courseId>" whose grade chart is open
  let miniMonths = 0; // how far ‹ › have flipped the small calendar from this month
  let firstClassChecked = false; // this dashboard has asked whether to open the first class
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

  // The paw print walks along the week's bar when the done count has gone up
  // since this person last saw it: just now (something was marked done) or
  // since the dashboard was last open (new grades came in). What was last
  // seen is kept on this device: weekSeen = { [uid]: { week, n, frac } }.
  let weekSeen = null;
  let flying = null; // { uid, n, from, start } while a walk is playing
  const FLY_MS = 5150; // the animation's delay plus its length (dashboard.css)
  async function walkPaws(uid) {
    const paws = root.querySelector('.wk-paws');
    if (!paws || !uid) return;
    const n = Number(paws.dataset.done);
    const frac = Number(paws.style.getPropertyValue('--done'));
    if (!Number.isFinite(n) || !Number.isFinite(frac)) return;
    const week = weekRange(Date.now()).from;
    if (!weekSeen) weekSeen = (await storageGet('weekSeen', null).catch(() => null)) || {};
    const prev = weekSeen[uid];
    if (prev && prev.week === week && prev.n === n && prev.frac === frac) {
      // Redrawn in the middle of a walk (the view redraws when storage
      // changes): carry on from where the walk had got to.
      const elapsed = flying && flying.uid === uid && flying.n === n ? Date.now() - flying.start : FLY_MS;
      if (elapsed < FLY_MS && paws.isConnected) {
        paws.style.setProperty('--from', String(flying.from));
        paws.style.animationDelay = `${(150 - elapsed) / 1000}s`;
        // The steps too, so they stop with the walk instead of starting over.
        const steps = paws.querySelector('svg');
        if (steps) steps.style.animationDelay = paws.style.animationDelay;
        paws.classList.add('walk');
      }
      return;
    }
    weekSeen[uid] = { week, n, frac };
    storageSet('weekSeen', weekSeen).catch(() => {});
    // Only forward, within the same week, and only if it's still on screen.
    if (!prev || prev.week !== week || !(n > prev.n) || !(frac > prev.frac) || !paws.isConnected) return;
    paws.style.setProperty('--from', String(prev.frac));
    paws.classList.add('walk');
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
    const { settings, dashboards, turnedIn, done, refreshState, lastChild, records, user, demo, loginUrl, myTasks, looks } = await loadState();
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
    // The first time this browser session shows grades, the first class
    // opens (its week and grade chart), so people learn a class opens. Not
    // again in this session: not on other pages, tabs or the popup.
    // The background says yes once per browser session (src/first-class.js).
    const first = current && !firstClassChecked ? firstClassKey(current.courses, pickedUid) : null;
    if (first) {
      firstClassChecked = true;
      const answer = await browser.runtime.sendMessage({ type: 'first-class' }).catch(() => null);
      if (answer && answer.open && openClass === null) openClass = first;
    }

    let latest = null;
    for (const d of Object.values(dashboards)) {
      if (d.updatedAt && (!latest || d.updatedAt > latest)) latest = d.updatedAt;
    }
    const stale = latest && Date.now() - new Date(latest).getTime() > STALE_MS;
    // A student sees "Hi Sam"; a parent sees the picked child's name, which
    // changes with the child tabs ("Sam's Grades"). No name yet: the app's.
    const named = Boolean(current && String(current.studentName || '').trim());
    const heading = !current || (isParentView && !named)
      ? '<h1 class="title">Snoopy&#39;s Grades</h1>'
      : isParentView
        ? `<h1 class="title">${escapeHtml(firstName(current.studentName))}&#39;s Grades</h1>`
        : `<h1 class="title">Hi ${escapeHtml(firstName(current.studentName))}</h1>`;

    const holiday = holidayFor(Date.now());
    const holidaySrc = holiday ? holidayLogoUrl(browser, holiday.slug) : null;
    let header = `<header class="head">${siteSwitch && !demo ? await siteSwitchHtml() : ''}<div class="head-row">${headLogoHtml(holiday, holidaySrc)}<div class="grow">${heading}` +
      `<div class="muted upd">${hideData ? 'Signed out' : latest ? updatedHtml(updatedLabel(latest)) : 'Not updated yet'}</div></div>` +
      // On phones these move to their own row under the greeting (dashboard.css).
      '<div class="head-actions">' +
      (running
        ? `<button class="icon-btn busy" type="button" data-act="refresh" disabled aria-label="Refreshing grades" title="Refreshing grades">${ICON.spinner}</button>`
        : `<button class="icon-btn" type="button" data-act="refresh" aria-label="Refresh grades" title="Refresh grades">${ICON.refresh}</button>`) +
      (current ? `<button class="icon-btn" type="button" data-act="share" aria-label="${SHARE_LABEL}" title="${SHARE_LABEL}">${shareIcon()}</button>` : '') +
      (current ? `<button class="icon-btn" type="button" data-act="print" aria-label="${PRINT_LABEL}" title="${PRINT_LABEL}">${ICON.printer}</button>` : '') +
      `<button class="icon-btn" type="button" data-act="options" aria-label="Settings" title="Settings">${ICON.cog}</button>` +
      '<!--close--></div></div>';
    // Close (the panel only, and there only on phones and narrow windows,
    // where the edge tab is hidden; see panel.js) stays on screen while the rest scrolls away:
    // beside the child tabs when there are any; else (a student) it's the
    // last header button, and the header stays at the top instead.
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
    const pinHeader = Boolean(closeBtn && !tabsBar);
    header = header.replace('<!--close-->', pinHeader ? closeBtn : '');
    if (pinHeader) header = header.replace('<header class="head">', '<header class="head pinned">');
    header += '</header>';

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
      body = renderStudentBody(current, pickedUid, withBreaks, marks, { isParentView, openClass, records: records[pickedUid], myTasks: tasksFor(myTasks, pickedUid), miniAnchor: shiftAnchor('month', Date.now(), miniMonths), looks }).html;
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
        '<button class="btn btn-sm" type="button" data-act="replay-cues" title="Play the new-item and paw-print animations again">Replay animations</button>' +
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
    root.innerHTML = `<main class="body">${header}${tabsBar}<div class="content">${body}</div></main>` + footer + markNoticeHtml() + whatsNewHtml();
    // A holiday picture that can't load: the plain logo instead.
    const holidayImg = root.querySelector('img.head-logo.holiday');
    // eslint-disable-next-line no-unsanitized/property -- headLogoHtml builds fixed markup
    if (holidayImg) holidayImg.addEventListener('error', () => { holidayImg.outerHTML = headLogoHtml(null, null); }, { once: true });
    const nextBody = root.querySelector('.body');
    if (nextBody && bodyTop) nextBody.scrollTop = bodyTop;
    if (win && pageTop && win.scrollY !== pageTop) win.scrollTo(win.scrollX, pageTop);
    // A profile picture that fails to load falls back to the initials.
    drawChooser();
    walkPaws(pickedUid).catch(() => {});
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
      fileName: `snoopys-grades${slug ? `-${slug}` : ''}-${date}.png`,
      title: first ? `Snoopy's Grades: ${first}` : "Snoopy's Grades",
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
    if (act === 'calendar') {
      // The calendar page opens in its own tab (popup/calendar.html).
      try {
        await browser.runtime.sendMessage({ type: 'open-calendar', site: getSite() || null, uid: pickedUid });
      } catch (err) {
        setStatus(`Couldn’t open the calendar: ${err && err.message ? err.message : err}`);
      }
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
    if (act === 'mini-prev' || act === 'mini-next') {
      miniMonths += act === 'mini-next' ? 1 : -1;
      await render();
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
    } else if (act === 'my-tasks') {
      // The settings page, at own tasks, for this child.
      browser.runtime.sendMessage({ type: 'open-options', section: 'my-tasks', kid: btn.dataset.uid || '' }).catch(() => {});
    } else if (act === 'replay-cues' && IS_DEV) {
      // Dev only: forget what this person has seen, so every animation plays
      // again: items fade in (and every piece of good news celebrates, not
      // just one) as they scroll into view, and the paw print walks from the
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
  const WATCHED = ['dashboards', 'settings', 'turnedIn', 'markedDone', 'refreshState', 'dashboardChild', 'records', 'sites', 'myTasks', 'classLook'];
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
