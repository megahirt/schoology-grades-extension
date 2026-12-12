// background.js — MV3 service worker (Safari-first, Chrome second).
// Top-level listeners only. Never holds grades in globals —
// browser.storage.local is the source of truth (the worker terminates
// after ~30s idle). Delegates fetching to schoology.js and parsing to
// parser.js. Uses browser.* (webextension-polyfill) Promise APIs everywhere.
//
// PER SITE (see storage.js): every account's data is stored per Schoology
// site, and every function here that reads or writes it takes the site
// (an origin such as "https://app.schoology.com") explicitly. A request
// that names no site is about the last one used (settings.schoologyBase).

import browser from 'webextension-polyfill';
import { optionsPath } from './src/options-link.js';
import { createClient, courseIdsOf } from './src/schoology.js';
import { pageFetchVia, firstTabSender, readableTabs } from './src/page-fetch.js';
import {
  REAL_SCHOOLOGY,
  siteForPage,
  isSchoologySite,
  addedSchoolHosts,
  originPattern,
} from './src/sites.js';
import { syncSchoolScripts } from './src/school-access.js';
import { isDemoMode } from './src/demo-mode.js';
import { summarizeStudent, DEFAULT_SETTINGS, effectiveSettings, isStudentAccount } from './src/rules.js';
import { coursePagePath, findComposeHref, findCourseAdmins, findParentName, likelyTeacher } from './src/teacher-email.js';
import {
  getSettings,
  setSettings,
  getDashboards,
  setDashboards,
  setLoginUrl,
  setLiveTest,
  setAccount,
  getAccount,
  getTurnedIn,
  getMarkedDone,
  storageGet,
  storageSet,
  getSites,
  getUser,
  setUser,
  pruneStaleUsers,
  scopeOf,
  originOf,
} from './src/storage.js';
import { firstClassOnce } from './src/first-class.js';
import { isLoginPath, safeUrl } from './src/html.js';
import { fromExtensionPage as isExtensionSender, requestedSite as siteForSender } from './src/senders.js';

const ALARM_NAME = 'refresh-grades';
const REFRESH_PERIOD_MINUTES = 60;

// The site a request is about: the one named, or the last one used.
async function siteOf(site) {
  try {
    if (site) return new URL(site).origin;
  } catch {
    // fall through to the last one used
  }
  const stored = (await getSettings()) || {};
  try {
    return new URL(stored.schoologyBase || REAL_SCHOOLOGY).origin;
  } catch {
    return REAL_SCHOOLOGY;
  }
}

// Dev builds (scripts/build.mjs --dev defines __DEV__): the live probe and
// the Grades-URL capture it uses. Store builds answer neither.
const IS_DEV = typeof __DEV__ !== 'undefined' && __DEV__;  

// The extension's own pages are under this base URL (src/senders.js).
const EXTENSION_BASE = browser.runtime.getURL('');
const fromExtensionPage = (sender) => isExtensionSender(sender, EXTENSION_BASE);
const requestedSite = (named, sender) => siteForSender(named, sender, EXTENSION_BASE);

// The family's settings as they apply to that site's account, with
// schoologyBase set to the site.
async function loadSettings(site) {
  const stored = (await getSettings()) || {};
  const settings = effectiveSettings(stored, { isStudent: isStudentAccount(await getAccount(site), await getDashboards(site)) });
  return { ...settings, schoologyBase: originOf(site) || site };
}

async function writeDashboard(uid, dashboard, site) {
  const dashboards = (await getDashboards(site)) || {};
  dashboards[uid] = { ...dashboard, updatedAt: new Date().toISOString() };
  await setDashboards(dashboards, site);
  return dashboards;
}

// A fetch() that runs inside an open, signed-in page of `site` (see
// page-fetch.js), or null when no such page is open. For browsers that send
// this worker's requests to Schoology without the family's sign-in (Safari).
async function pageFetchFor(site) {
  let tabs = [];
  try {
    tabs = await browser.tabs.query({ url: originPattern(site) });
  } catch {
    return null;
  }
  const ids = readableTabs(tabs, site);
  if (ids.length === 0) return null;
  return pageFetchVia(firstTabSender(ids, (tabId, message) => browser.tabs.sendMessage(tabId, message, { frameId: 0 })));
}

// Full refresh of one site: detect account, fetch dashboards, parse,
// summarize, store. progress({ done, total, label }) reports steps for the
// UI (see startRefresh).
//
// Who is signed in is checked FIRST: each person's data is kept apart
// (storage.js, PER SITE AND PER USER), so when someone else has signed in
// the site switches to their data before anything is read or written, and
// every write below is pinned to that person (`scope`), even if someone
// signs in as another person while this refresh runs. Signed out: the last
// person's data stays, marked signedOut (the dashboard shows it as old).
async function refreshGrades(site, progress = () => {}) {
  progress({ done: 0, total: 1, label: 'Checking your Schoology account' });
  let client = createClient({ baseUrl: site });
  const started = JSON.stringify((await getUser(site)) || null);
  let account = await client.detectAccount();
  if (account.type === 'loggedOut' || account.type === 'unknown') {
    // Schoology answered this worker with its sign-in page, or the request
    // failed. In some browsers (Safari) that only means the worker's requests
    // go out without the sign-in: Schoology then sends them to its sign-in
    // page, or on to the school's own sign-in on another site (Microsoft,
    // Google), which the worker may not read, so the request fails. Ask an
    // open Schoology page of this site, where the sign-in applies. Only an
    // answer that finds someone signed in replaces ours.
    const pageFetch = await pageFetchFor(site);
    if (pageFetch) {
      const viaPage = createClient({ baseUrl: site, fetchImpl: pageFetch });
      const seen = await viaPage.detectAccount();
      if (seen.type === 'parent' || seen.type === 'student') {
        client = viaPage;
        account = seen;
      }
    }
  }
  const before = await getUser(site);
  const now = new Date().toISOString();
  if (account.type === 'loggedOut') {
    // A page reported who is signed in while this check ran: it knows better.
    if (JSON.stringify(before || null) === started) {
      await setUser({ ...(before || { uid: null, name: null }), signedOut: true, checkedAt: now }, site);
    }
    return { ok: false, accountType: 'loggedOut', error: 'NOT_LOGGED_IN' };
  }
  // A network or server error says nothing about who is signed in.
  if (account.type !== 'parent' && account.type !== 'student') {
    return { ok: false, accountType: account.type, error: 'SCHOOLOGY_UNAVAILABLE' };
  }
  const uid = String(account.userUid || (before && before.uid) || '') || null;
  await setUser({ uid, name: account.type === 'student' ? account.studentName : (before && before.uid === uid && before.name) || null, type: account.type, signedOut: false, checkedAt: now }, site);
  const scope = scopeOf(site, uid);
  await setAccount({ ...account, detectedAt: now }, scope);
  const settings = await loadSettings(scope);
  const turnedIn = (await getTurnedIn(scope)) || {};
  const markedDone = (await getMarkedDone(scope)) || {};

  if (account.type === 'parent') {
    // Assignments found to take no submissions (assignment-page.js).
    const noSubmissions = (await storageGet('noSubmissions', {}, scope)) || {};
    // Re-summarize with the family's settings (fetch layer used defaults).
    // Marks are a student's own: a parent's view never uses them.
    const withSummary = (d) => {
      const own = d.studentUid === 'self';
      let summary = summarizeStudent(d.courses, settings, own ? turnedIn.self : [], own ? markedDone.self : []);
      if (d.error) {
        // Keep the UNKNOWN verdict — empty courses would recompute to a false GO.
        summary = { ...summary, verdict: { verdict: 'UNKNOWN', reasons: ['Could not read this child’s grades.'] } };
      }
      return { ...d, summary, updatedAt: new Date().toISOString() };
    };
    const dashboards = await client.fetchParentDashboards({
      turnedInIdsByStudent: turnedIn,
      noSubmissions,
      // The child on screen is read first, and each child is saved (and so
      // shown) as soon as they're done; the others keep their last data
      // until their turn.
      first: await storageGet('dashboardChild', null, scope),
      // One class per child from the last refresh: each child's whole report
      // is then read at once through Schoology's preview link (schoology.js).
      courseIds: courseIdsOf(await getDashboards(scope)),
      onChild: async (d) => {
        const saved = (await getDashboards(scope)) || {};
        await setDashboards({ ...saved, [d.studentUid]: withSummary(d) }, scope);
      },
      // +1: the account check above counts as the first step.
      onProgress: ({ done, total, label }) => progress({ done: done + 1, total: total + 1, label }),
    });
    const byUid = {};
    for (const d of dashboards) byUid[d.studentUid] = withSummary(d);
    await storageSet('noSubmissions', noSubmissions, scope);
    if (Object.keys(byUid).length > 0) await setDashboards(byUid, scope);
    return { ok: true, accountType: 'parent', students: Object.keys(byUid) };
  }

  // A student account.
  {
    progress({ done: 1, total: 2, label: 'Reading your grades' });
    const noSubmissions = (await storageGet('noSubmissions', {}, scope)) || {};
    const result = await client.fetchStudentDashboard({ turnedInIds: turnedIn.self, noSubmissions });
    await storageSet('noSubmissions', noSubmissions, scope);
    if (result.error === 'LOGGED_OUT') {
      // Signed out between the account check and the grades page.
      await setUser({ ...((await getUser(site)) || { uid, name: null }), signedOut: true, checkedAt: new Date().toISOString() }, site);
      return { ok: false, accountType: 'student', error: 'LOGGED_OUT' };
    }
    if (result.error === 'PARSE_EMPTY' || result.error === 'NO_GRADES') {
      return { ok: false, accountType: 'student', error: result.error };
    }
    const summary = summarizeStudent(result.courses, settings, turnedIn.self, markedDone.self);
    const self = account.children?.[0]?.uid || 'self';
    const name = result.studentName || account.studentName || 'Student';
    // A student account has one dashboard.
    await setDashboards({ [self]: {
      updatedAt: new Date().toISOString(),
      studentUid: self,
      studentName: name,
      pictureUrl: account.children?.[0]?.pictureUrl || account.pictureUrl || null,
      courses: result.courses,
      summary,
      source: result.source,
      parseWarnings: result.parseWarnings || [],
      error: result.error || null,
    } }, scope);
    return { ok: true, accountType: 'student', students: [self] };
  }
}

// ---------------------------------------------------------------------------
// ONE REFRESH AT A TIME PER SITE, WITH PROGRESS
// Every refresh (Refresh button, Schoology page load, alarm) goes through
// startRefresh. A second request for the same site while one is running
// joins it instead of starting another. Progress lives in that site's
// `refreshState`
//   { running, startedAt, done, total, label, finishedAt?, ok?, error? }
// so every open popup and panel shows the same banner and progress bar.
// ---------------------------------------------------------------------------
const running = new Map(); // site -> refresh promise
const REFRESH_TIMEOUT_MS = 2 * 60 * 1000;
// Auto-refresh on a Schoology page load only when the data is older than this
// (an hour, the same as the background refresh). Each click in Schoology
// loads a new page, a refresh takes a while, and a parent refresh briefly
// switches Schoology's "viewing as" child, so it must not run often.
const AUTO_REFRESH_MIN_AGE_MS = 60 * 60 * 1000;

async function setRefreshState(state, site) {
  await storageSet('refreshState', state, site);
}

// again: someone else signed in while a refresh runs. That refresh may have
// checked the account before the switch, so run another one after it.
function startRefresh(reason, site, { again = false } = {}) {
  if (running.has(site)) {
    const current = running.get(site);
    return again ? current.then(() => startRefresh(reason, site), () => startRefresh(reason, site)) : current;
  }
  const startedAt = new Date().toISOString();
  let last = { done: 0, total: 1, label: 'Starting' };
  const progress = (p) => {
    last = { done: Math.min(p.done, p.total), total: Math.max(1, p.total), label: p.label || last.label };
    setRefreshState({ running: true, reason, startedAt, ...last }, site).catch(() => {});
  };
  const refresh = (async () => {
    await setRefreshState({ running: true, reason, startedAt, ...last }, site);
    let result;
    let timer;
    try {
      // A refresh that never settles (a Schoology request that hangs) must not
      // block every later refresh: give up after REFRESH_TIMEOUT_MS.
      result = await Promise.race([
        refreshGrades(site, progress),
        new Promise((resolve) => {
          timer = setTimeout(() => resolve({ ok: false, error: 'Schoology took too long to answer' }), REFRESH_TIMEOUT_MS);
        }),
      ]);
    } catch (e) {
      result = { ok: false, error: String(e && e.message ? e.message : e) };
    } finally {
      clearTimeout(timer);
    }
    await setRefreshState({
      running: false,
      reason,
      startedAt,
      finishedAt: new Date().toISOString(),
      done: last.total,
      total: last.total,
      label: result && result.ok ? 'Done' : 'Failed',
      ok: Boolean(result && result.ok),
      error: result && !result.ok ? result.error || 'unknown error' : null,
    }, site);
    return result;
  })().finally(() => {
    running.delete(site);
  });
  running.set(site, refresh);
  return refresh;
}

// A Schoology page finished loading in a tab (content script). Refresh that
// page's site when its data is missing or older than AUTO_REFRESH_MIN_AGE_MS.
// Each site keeps its own account and data, so a parent on
// app.schoology.com and a student on the school's own address can use the
// same browser. Pages on another listed Schoology site also become the
// "last used" site (what the popup shows on a non-Schoology tab), unless a
// dev build is pointed at the mock server.
async function maybeAutoRefresh(pageUrl) {
  const stored = (await getSettings()) || {};
  const base = await siteOf(null);
  const where = siteForPage(pageUrl, base, await addedHosts());
  if (where === 'ignore') return { started: false, reason: 'other site' };
  // The sign-in page: nothing to read (content.js marks the site signed out).
  if (isLoginPath(new URL(pageUrl).pathname)) return { started: false, reason: 'sign-in page' };
  const site = new URL(pageUrl).origin;
  if (running.has(site)) return { started: false, reason: 'already running' };
  // The last-used site follows real Schoology pages (a dev build pointed at
  // the mock server stays there).
  if (where === 'other' && isSchoologySite(base, await addedHosts())) await setSettings({ ...stored, schoologyBase: site });
  const dashboards = (await getDashboards(site)) || {};
  let newest = 0;
  for (const d of Object.values(dashboards)) {
    const t = Date.parse(d.updatedAt || '');
    if (t > newest) newest = t;
  }
  if (newest && Date.now() - newest < AUTO_REFRESH_MIN_AGE_MS) return { started: false, reason: 'fresh' };
  startRefresh('page-load', site);
  return { started: true };
}

// A Schoology page says who is signed in on it (content.js, before it shows
// the panel): { uid } from the page's own settings, or { signedOut } on the
// sign-in page. Someone else signed in (or the same person back after
// signing out): switch the site to their data now, so the panel never shows
// one person's data on another person's page, and refresh it. On the
// sign-in page, mark the site signed out (the dashboard then shows only a
// "Log in" link, to that sign-in page) and remember the page's address.
async function handlePageUser(message, sender) {
  const url = requestedSite(message.url, sender) || '';
  const site = originOf(url);
  if (!site) return { ok: false };
  if (site !== (await siteOf(null)) && !isSchoologySite(url, await addedHosts())) return { ok: false, ignored: 'other site' };
  const before = await getUser(site);
  const now = new Date().toISOString();
  if (message.signedOut) {
    // This site's own sign-in page, for the dashboard's "Log in" link.
    if (message.loginUrl && originOf(message.loginUrl) === site) await setLoginUrl(String(message.loginUrl), site);
    if (!before || !before.signedOut) await setUser({ ...(before || { uid: null, name: null }), signedOut: true, checkedAt: now }, site);
    return { ok: true, signedOut: true };
  }
  const uid = message.uid ? String(message.uid) : null;
  if (!uid) return { ok: true };
  if (before && before.uid === uid && !before.signedOut) return { ok: true };
  // A parent on one child's page: Schoology's page names the child it is
  // showing as the user, not the parent who is signed in. Still the same
  // account, so nothing changes (otherwise every click to a child's class
  // would start a full refresh).
  if (before && before.uid && !before.signedOut && uid in ((await getDashboards(site)) || {})) return { ok: true, child: true };
  const same = before && before.uid === uid;
  await setUser({ uid, name: same ? before.name : null, type: same ? before.type : null, signedOut: false, checkedAt: now }, site);
  // A refresh already running checks who is signed in first, so it only has
  // to run again when it may have started for someone else (a different
  // person was known here before), not on the first visit to a site.
  const someoneElse = Boolean(before && before.uid && before.uid !== uid);
  startRefresh('signed-in', site, { again: someoneElse });
  return { ok: true, changed: true };
}

// A content script scraped a Grades page it is showing (content.js).
async function handleGradesScraped(message, sender) {
  const courses = Array.isArray(message.courses) ? message.courses : [];
  const site = await siteOf(requestedSite(message.url, sender));
  // A parent browsing a child's Grades page must not create a bogus
  // "Student" dashboard: only store page scrapes for student accounts.
  const account = await getAccount(site);
  if (account && account.type === 'parent') return { ok: true, ignored: 'parent-account' };
  const settings = await loadSettings(site);
  const turnedIn = (await getTurnedIn(site)) || {};
  const markedDone = (await getMarkedDone(site)) || {};
  const uid = 'self';
  // A page scrape may cover only ONE course (a course Grades page). Merge it
  // into the stored dashboard by course id instead of replacing it, so the
  // verdict is never computed from a partial course list.
  const existing = ((await getDashboards(site)) || {})[uid];
  const byId = new Map((existing && Array.isArray(existing.courses) ? existing.courses : []).map((c) => [String(c.id), c]));
  for (const c of courses) byId.set(String(c.id), c);
  const merged = [...byId.values()];
  const summary = summarizeStudent(merged, settings, turnedIn.self, markedDone.self);
  await writeDashboard(uid, {
    ...(existing || {}),
    studentUid: uid,
    studentName: (existing && existing.studentName) || 'Student',
    pictureUrl: (existing && existing.pictureUrl) || null,
    courses: merged,
    summary,
    source: existing ? existing.source : 'page-scrape',
  }, site);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// SCHOOLS' OWN ADDRESSES (see src/sites.js). The manifest covers
// app.schoology.com and SCHOOL_HOSTS. For any other school, the family allows
// that one address (popup or Settings: permissions.request, an optional host
// permission). The granted permissions are the record: this keeps a content
// script registered for exactly those addresses, however access was given or
// taken away (our UI, or the browser's own site-access settings).
// ---------------------------------------------------------------------------

// The school addresses the family allowed (host names).
async function addedHosts() {
  try {
    return addedSchoolHosts(((await browser.permissions.getAll()) || {}).origins || []);
  } catch {
    return [];
  }
}

// Whether the extension may read a site now (the family can remove a school
// address, or, on Chrome, limit any site to "on click").
async function hasSiteAccess(site) {
  try {
    return await browser.permissions.contains({ origins: [originPattern(new URL(site).origin)] });
  } catch {
    return true; // no permissions API to ask: let the fetch decide
  }
}

// A school address was just allowed: register the content script, then
// reload its open tabs so the dashboard appears there right away.
browser.permissions.onAdded.addListener(async () => {
  try {
    const added = await syncSchoolScripts(browser);
    for (const host of added) {
      for (const tab of await browser.tabs.query({ url: originPattern(`https://${host}`) })) {
        browser.tabs.reload(tab.id).catch(() => {});
      }
    }
  } catch (e) {
    console.warn("Snoopy's Grades: could not set up the school address:", e);
  }
});

browser.permissions.onRemoved.addListener(() => {
  syncSchoolScripts(browser).catch((e) => console.warn("Snoopy's Grades: could not remove the school address:", e));
});

// Someone not signed in on this browser for 90 days is forgotten (storage.js,
// pruneStaleUsers): on a shared laptop, their grades don't stay forever.
async function forgetStaleUsers() {
  try {
    await pruneStaleUsers();
  } catch (e) {
    console.warn("Snoopy's Grades: could not forget old accounts:", e);
  }
}

// --- Top-level listeners only ------------------------------------------------

browser.runtime.onInstalled.addListener(async (details) => {
  // Updated to a new version: the dashboard shows What's new once, the next
  // time it opens (dashboard-view.js). Not on a first install, and not when
  // a dev build is reloaded at the same version.
  const version = browser.runtime.getManifest().version;
  if (details && details.reason === 'update' && details.previousVersion !== version) {
    await storageSet('whatsNewPending', { version, from: details.previousVersion || null, at: new Date().toISOString() }).catch(() => {});
  }
  await browser.alarms.create(ALARM_NAME, { periodInMinutes: REFRESH_PERIOD_MINUTES });
  await syncSchoolScripts(browser).catch(() => {});
  await forgetStaleUsers();
  // Save the stored settings with any new defaults filled in (never the
  // effective, per-account values: those are worked out on each read).
  await setSettings({ ...DEFAULT_SETTINGS, schoologyBase: REAL_SCHOOLOGY, ...((await getSettings()) || {}) });
});

browser.runtime.onStartup.addListener(async () => {
  await browser.alarms.create(ALARM_NAME, { periodInMinutes: REFRESH_PERIOD_MINUTES });
  await syncSchoolScripts(browser).catch(() => {});
  await forgetStaleUsers();
});

browser.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== ALARM_NAME) return;
  try {
    if (await isDemoMode()) return; // demo mode reads nothing from Schoology
    // Every site that has data, one after another. A parent refresh
    // switches Schoology's "viewing as" child: don't do that underneath
    // someone using that site right now; the next alarm catches up.
    const sites = (await getSites()) || [];
    for (const site of sites.length ? sites : [await siteOf(null)]) {
      // A school address the family has since removed: leave it alone.
      if (!(await hasSiteAccess(site))) continue;
      const account = await getAccount(site);
      if (account && account.type === 'parent') {
        const active = await browser.tabs.query({ active: true, url: originPattern(site) });
        if (active.some((t) => { try { return new URL(t.url).origin === site; } catch { return false; } })) continue;
      }
      await startRefresh('alarm', site);
    }
  } catch (e) {
    // Alarm refresh is best-effort; the popup shows the stale warning.
    console.warn("Snoopy's Grades refresh failed:", e);
  }
});

// "Email the teacher" on a Missing item: read the class's course page
// (read-only GET) for Schoology's "Message Admins" link, the compose form
// addressed to the class's teachers. Returns { ok, url, parentName }.
// Each class's admin list (storage key `classAdmins`: { [courseId]:
// { uids, at } }), kept a month, for guessing which admin teaches a class.
const ADMINS_KEEP_MS = 30 * 24 * 60 * 60 * 1000;

// A Schoology page's HTML as the signed-in user: the client's fetchPage,
// and, when this worker looks signed out, the same read through an open
// Schoology page (see pageFetchFor and refreshGrades).
async function fetchSchoologyPage(base, url) {
  let page = await createClient({ baseUrl: base }).fetchPage(url);
  if (page.status >= 200 && page.status < 300 && !page.loggedIn) {
    const pageFetch = await pageFetchFor(base);
    if (pageFetch) page = await createClient({ baseUrl: base, fetchImpl: pageFetch }).fetchPage(url);
  }
  if (!(page.status >= 200 && page.status < 300)) throw new Error(`Schoology answered ${page.status}`);
  return page.html;
}

function fetchCoursePage(base, isParent, uid, courseId) {
  return fetchSchoologyPage(base, base + coursePagePath({ isParent, childUid: uid, courseId }));
}

// Make `uid` the child a parent's Schoology session is viewing (the same as
// picking the child in Schoology's menu). A message to a class's teacher only
// opens while Schoology is viewing the child who is in that class; any other
// child gets "Private Access Only". Reading other children's class pages
// (adminClassCounts) or a refresh can leave another child selected.
async function viewChild({ uid, site }) {
  try {
    const base = await siteOf(site);
    const account = (await getAccount(base)) || {};
    if (account.type !== 'parent' || !uid || uid === 'self') return { ok: true, switched: false };
    await fetchSchoologyPage(base, `${base}/parent/home?child_uid=${encodeURIComponent(uid)}`);
    return { ok: true, switched: true };
  } catch (e) {
    return { ok: false, error: String(e && e.message ? e.message : e) };
  }
}

// How many of the family's classes list each admin: { [adminUid]: n }.
// Reads course pages not seen in the past month (a few at a time).
async function adminClassCounts(base, isParent, known) {
  const now = Date.now();
  const cache = { ...((await storageGet('classAdmins', {}, base)) || {}), ...known };
  const dashboards = (await getDashboards(base)) || {};
  const todo = [];
  const current = new Set();
  for (const [uid, d] of Object.entries(dashboards)) {
    for (const c of (d && d.courses) || []) {
      if (c.id === undefined || c.id === null) continue;
      const id = String(c.id);
      current.add(id);
      const hit = cache[id];
      if (!hit || !(now - Date.parse(hit.at) < ADMINS_KEEP_MS)) todo.push({ uid, id });
    }
  }
  const queue = [...todo];
  await Promise.all(Array.from({ length: Math.min(4, queue.length) }, async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      try {
        const html = await fetchCoursePage(base, isParent, job.uid, job.id);
        cache[job.id] = { uids: findCourseAdmins(html).map((a) => a.uid), at: new Date().toISOString() };
      } catch {
        // Skip this class; the guess just has less to go on.
      }
    }
  }));
  for (const id of Object.keys(cache)) if (!current.has(id)) delete cache[id];
  await storageSet('classAdmins', cache, base);
  const counts = {};
  for (const id of current) for (const a of (cache[id] && cache[id].uids) || []) counts[a] = (counts[a] || 0) + 1;
  return counts;
}

// The compose link for a class plus its admins, for the parent's "Email
// the teacher": { ok, url, admins: [{ uid, name }], likely, parentName }.
async function teacherComposeUrl({ uid, courseId, site }) {
  if (!courseId) return { ok: false, error: 'No class' };
  try {
    const base = await siteOf(site);
    const account = (await getAccount(base)) || {};
    const isParent = account.type === 'parent';
    const html = await fetchCoursePage(base, isParent, uid, courseId);
    const href = findComposeHref(html);
    if (!href) return { ok: false, error: 'No teacher to message for this class' };
    const admins = findCourseAdmins(html);
    let likely = admins.length === 1 ? admins[0].uid : null;
    if (admins.length > 1) {
      const counts = await adminClassCounts(base, isParent, {
        [String(courseId)]: { uids: admins.map((a) => a.uid), at: new Date().toISOString() },
      });
      likely = likelyTeacher(admins, counts);
    }
    // The compose page must be on this site: the dashboard puts the drafted
    // message in its link.
    const url = safeUrl(href, { base: base + '/', origin: base });
    if (!url) return { ok: false, error: 'No teacher to message for this class' };
    return { ok: true, url, admins, likely, parentName: isParent ? findParentName(html) : '' };
  } catch (e) {
    return { ok: false, error: String(e && e.message ? e.message : e) };
  }
}


// Demo mode (src/demo-mode.js): every message that would read Schoology, or
// write what a Schoology page reports, does nothing. Refresh says it worked,
// so the dashboard shows no error.
const READS_SCHOOLOGY = new Set(['refresh-now', 'page-user', 'schoology-page-loaded', 'run-live-probe', 'grades-scraped', 'grades-page-url', 'teacher-compose-url', 'view-child']);

// The first class opens on the first dashboard of each browser session (src/first-class.js).
const takeFirstClass = firstClassOnce(browser.storage && browser.storage.session);

browser.runtime.onMessage.addListener(async (message, sender) => {
  if (!message || typeof message.type !== 'string') return undefined;
  if (READS_SCHOOLOGY.has(message.type) && await isDemoMode()) {
    return message.type === 'refresh-now' ? { ok: true, demo: true } : { ok: false, demo: true, error: 'Demo mode: nothing is read from Schoology.' };
  }
  switch (message.type) {
    case 'refresh-now': {
      return startRefresh('manual', await siteOf(requestedSite(message.site, sender)));
    }
    case 'page-user': {
      return handlePageUser(message, sender);
    }
    case 'schoology-page-loaded': {
      return maybeAutoRefresh(requestedSite(message.url, sender) || '');
    }
    case 'run-live-probe': {
      // Dev builds, from the Settings page only.
      if (!IS_DEV || !fromExtensionPage(sender)) return undefined;
      const client = createClient({ baseUrl: await siteOf(message.url || message.site) });
      const evidence = await client.runLiveProbe(message.url, {
        assignmentTitle: message.assignmentTitle || null,
      });
      await setLiveTest({ ...evidence, gradesUrl: message.url });
      return evidence;
    }
    case 'open-print': {
      // The dashboard's Print button: one child's dashboard on one page
      // (popup/print.html), in a new tab next to this one.
      const site = await siteOf(requestedSite(message.site, sender));
      const q = new URLSearchParams({ site, uid: String(message.uid || '') });
      const opts = { url: browser.runtime.getURL(`popup/print.html?${q}`) };
      if (sender && sender.tab && typeof sender.tab.index === 'number') opts.index = sender.tab.index + 1;
      await browser.tabs.create(opts);
      return { ok: true };
    }
    case 'first-class': {
      // Yes once per browser session: that dashboard opens its first class.
      return { open: await takeFirstClass() };
    }
    case 'open-calendar': {
      // The dashboard's calendar button: the child's work by due date
      // (popup/calendar.html), in a new tab next to this one.
      const site = await siteOf(requestedSite(message.site, sender));
      const q = new URLSearchParams({ site, uid: String(message.uid || '') });
      const opts = { url: browser.runtime.getURL(`popup/calendar.html?${q}`) };
      if (sender && sender.tab && typeof sender.tab.index === 'number') opts.index = sender.tab.index + 1;
      await browser.tabs.create(opts);
      return { ok: true };
    }
    case 'open-options': {
      // From the in-page panel: content scripts cannot open the options page.
      // `section` opens it at one section, `kid` for one child (options-link.js).
      const at = optionsPath(message.section, message.kid);
      if (at) {
        await browser.tabs.create({ url: browser.runtime.getURL(at) });
        return { ok: true };
      }
      await browser.runtime.openOptionsPage();
      return { ok: true };
    }
    case 'get-dashboards': {
      const site = await siteOf(requestedSite(message.site, sender));
      return { dashboards: (await getDashboards(site)) || {}, settings: await loadSettings(site) };
    }
    case 'grades-scraped': {
      return handleGradesScraped(message, sender);
    }
    case 'grades-page-url': {
      // Dev builds only: remember the last Grades URL visited, for the live
      // probe. (A store build keeps no trail of the pages visited.)
      if (!IS_DEV) return { ok: true };
      const settings = (await getSettings()) || {};
      if (message.url && message.url !== settings.lastGradesUrl) {
        await setSettings({ ...settings, lastGradesUrl: message.url });
      }
      return { ok: true };
    }
    case 'teacher-compose-url': {
      return teacherComposeUrl({ ...message, site: requestedSite(message.site, sender) });
    }
    case 'view-child': {
      return viewChild({ ...message, site: requestedSite(message.site, sender) });
    }
    default:
      return undefined;
  }
});
