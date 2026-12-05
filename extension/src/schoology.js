// schoology.js — Schoology fetch layer (no chrome/browser APIs; fetch is
// injectable for tests). Auth = the user's logged-in browser session cookies.
// NO Schoology REST API / OAuth, NO stored password. All requests use
// { credentials: 'include' }.
//
// Endpoints VERIFIED live on app.schoology.com with a parent account
// (2026-11-06); all are server-rendered, a plain fetch returns everything:
//
//   GET /iapi/parent/info
//       { response_code: 200, body: { session: { view_mode, view_child },
//         children: { "<uid>": { uid, username, profile_url, profile_tiny } } } }
//   GET /parent/home?child_uid=<uid>
//       switches the parent session's "viewing as" child (same as picking
//       the child in Schoology's own menu).
//   GET /parent/grades_attendance/grades
//       every course of the CURRENTLY VIEWED child on one page
//       (.gradebook-course blocks — see parser-core.js).
//   GET /course/<id>/student_grades
//       one course's Grades page (same markup).
//
// NOT verified (no student account was available): the student flow below
// reads /grades/grades, falling back to /course/<id>/student_grades for the
// courses linked from /home.
//
// Deliberately NOT used: /iapi/parent/overdue_submissions (live testing
// showed it omits teacher-marked Missing items and includes items that are
// not Missing) and /home/feed (submission events only).

import { parseGradesHtml } from './parser.js';
import { checkOverdueWork, pageChildUid, eachLimited } from './assignment-page.js';
import { summarizeStudent, DEFAULT_SETTINGS } from './rules.js';
import { isLoginPath } from './html.js';

const DEFAULT_BASE_URL = 'https://app.schoology.com';
// Children's reports read at once through preview links (one request each).
// Live 2026-12-03, three at once was always fine; Schoology refuses about
// six requests a second (429).
export const REPORT_PREVIEW_CONCURRENCY = 3;

function stripTrailingSlash(u) {
  return String(u || '').replace(/\/+$/, '');
}

export function isLoginPage(html, finalUrl) {
  if (finalUrl && isLoginPath(finalUrl)) return true;
  if (!html) return false;
  return (
    /<form[^>]+(?:id|class)=["'][^"']*login/i.test(html) ||
    /<title>\s*Log in to Schoology/i.test(html)
  );
}

function getFinalUrl(res, fallbackUrl) {
  if (res && typeof res.url === 'string' && res.url) return res.url;
  return fallbackUrl;
}

function errMsg(e) {
  return String(e && e.message ? e.message : e);
}

// /iapi/parent/info -> { viewChild, children: [{ uid, name, pictureUrl }] }.
// Accepts the live shape (body.children keyed by uid) and a plain array.
export function normalizeParentInfo(json) {
  const body = json && typeof json === 'object' && json.body && typeof json.body === 'object' ? json.body : json || {};
  const raw = body.children;
  const list = Array.isArray(raw) ? raw : raw && typeof raw === 'object' ? Object.values(raw) : [];
  const children = list
    .map((c) => {
      const uid = String(c.uid ?? c.id ?? c.user_id ?? '');
      const name = c.username || c.name || c.display_name || [c.first_name, c.last_name].filter(Boolean).join(' ') || 'Child';
      let pictureUrl = c.pictureUrl || c.picture_url || null;
      if (!pictureUrl && typeof c.profile_tiny === 'string') {
        const m = c.profile_tiny.match(/<img[^>]+src=["']([^"']+)["']/i);
        if (m) pictureUrl = m[1].replace(/&amp;/g, '&');
      }
      return { uid, name, pictureUrl };
    })
    .filter((c) => c.uid);
  const session = body.session && typeof body.session === 'object' ? body.session : {};
  const viewChild = session.view_child != null ? String(session.view_child) : body.view_child != null ? String(body.view_child) : null;
  return { viewChild, children };
}

// The signed-in user's own id (a parent's, not the child they are viewing),
// from Schoology's page settings: Drupal.settings.s_common.user.uid,
// in the page as …"user":{"uid":"123",… (VERIFIED on a parent's and a
// student's /home), with …"userId":123,… as a fallback.
// (The …"uid":N,"name":… settings that extractDisplayName reads are the child
// being viewed on a parent's pages.)
export function extractUserUid(html) {
  if (!html) return null;
  const m = html.match(/"user":\{"uid":"?(\d+)/) || html.match(/"userId":"?(\d+)/);
  return m ? m[1] : null;
}


// { [childUid]: one course id of theirs } from saved dashboards.
export function courseIdsOf(dashboards) {
  const out = {};
  for (const [uid, d] of Object.entries(dashboards || {})) {
    const c = ((d && d.courses) || []).find((x) => x && x.id != null && /^\d+$/.test(String(x.id)));
    if (c) out[uid] = String(c.id);
  }
  return out;
}

export function createClient({ baseUrl = DEFAULT_BASE_URL, fetchImpl = fetch } = {}) {
  const base = stripTrailingSlash(baseUrl) || DEFAULT_BASE_URL;
  const doFetch = (url, options = {}) => fetchImpl(url, { credentials: 'include', ...options });
  const readText = async (res) => {
    try {
      return typeof res.text === 'function' ? await res.text() : '';
    } catch {
      return '';
    }
  };
  const readJson = async (res) => {
    try {
      return typeof res.json === 'function' ? await res.json() : null;
    } catch {
      return null;
    }
  };

  // Best-effort display name from a logged-in page. Returns null when
  // nothing matches — callers fall back to 'Student'.
  function extractDisplayName(html) {
    if (!html) return null;
    const attr = html.match(/data-user-name=["']([^"']+)["']/i);
    if (attr && attr[1].trim()) return attr[1].trim();
    // Schoology's page settings (JSON in the page): …"uid":123,"name":"Sam Rivera",…
    // VERIFIED on a student's /home (a school's own Schoology address).
    const json = html.match(/"uid":\d+,"name":"((?:[^"\\]|\\.)+)"/);
    if (json) {
      try {
        const name = JSON.parse(`"${json[1]}"`).trim();
        if (name) return name;
      } catch {
        // not valid JSON text; try the next pattern
      }
    }
    const welcome = html.match(/Welcome,\s*([^<,\n\r]+)/i);
    if (welcome && welcome[1].trim()) return welcome[1].trim();
    return null;
  }

  // The signed-in user's picture, from the same page settings as the name:
  // …"uid":123,"name":"Sam Rivera","profilePictureUrl":"https:\/\/…",…
  function extractPictureUrl(html) {
    if (!html) return null;
    const m = html.match(/"uid":\d+,"name":"(?:[^"\\]|\\.)+","profilePictureUrl":"((?:[^"\\]|\\.)+)"/);
    if (!m) return null;
    try {
      const url = JSON.parse(`"${m[1]}"`);
      return /^https:\/\//i.test(url) ? url : null;
    } catch {
      return null;
    }
  }

  async function fetchPage(url) {
    const res = await doFetch(url, { headers: { Accept: 'text/html' } });
    const html = await readText(res);
    const finalUrl = getFinalUrl(res, url);
    // Retry-After comes with a 429 Too Many Requests (assignment-page.js).
    const retryAfter = res.headers && typeof res.headers.get === 'function' ? res.headers.get('retry-after') : null;
    return { status: res.status, finalUrl, html, loggedIn: !isLoginPage(html, finalUrl), retryAfter };
  }
  // Kept under its old name for callers (probe, hidden-tab fallback).
  const fetchGradesPage = fetchPage;

  async function getParentInfo() {
    const res = await doFetch(`${base}/iapi/parent/info`, { headers: { Accept: 'application/json' } });
    const finalUrl = getFinalUrl(res, `${base}/iapi/parent/info`);
    if (isLoginPath(finalUrl)) return { loggedOut: true, status: res.status, viewChild: null, children: [] };
    const json = res.status < 400 ? await readJson(res) : null;
    return { status: res.status, ...normalizeParentInfo(json) };
  }

  async function detectAccount() {
    const evidence = {};
    try {
      const info = await getParentInfo();
      evidence.parentInfoStatus = info.status;
      if (info.children.length > 0) {
        // Whose account this is (data is kept per signed-in user): the
        // parent's own id from /home, else one made from their children.
        let userUid = null;
        try {
          const home = await fetchPage(`${base}/home`);
          if (home.loggedIn) userUid = extractUserUid(home.html);
        } catch (e) {
          evidence.homeError = errMsg(e);
        }
        if (!userUid) userUid = `p${info.children.map((c) => c.uid).sort().join('-')}`;
        return { type: 'parent', userUid, children: info.children, studentName: null, evidence: { ...evidence, viewChild: info.viewChild } };
      }
      // A server error says nothing about the account type: don't fall
      // through and mistake a parent for a student.
      if (info.status >= 500) return { type: 'unknown', children: [], studentName: null, evidence };
      evidence.parentInfoChildren = 0;
    } catch (e) {
      evidence.parentInfoError = errMsg(e);
      return { type: 'unknown', children: [], studentName: null, evidence };
    }
    try {
      const home = await fetchPage(`${base}/home`);
      evidence.homeStatus = home.status;
      evidence.homeFinalUrl = home.finalUrl;
      if (!home.loggedIn) return { type: 'loggedOut', children: [], studentName: null, evidence };
      const studentName = extractDisplayName(home.html) || 'Student';
      const userUid = extractUserUid(home.html) || `n${studentName}`;
      return { type: 'student', userUid, children: [], studentName, pictureUrl: extractPictureUrl(home.html), evidence };
    } catch (e) {
      evidence.homeError = errMsg(e);
      return { type: 'unknown', children: [], studentName: null, evidence };
    }
  }

  // runLiveProbe(gradesUrl, { assignmentTitle }) — evidence object for the
  // probe extension. Never guesses the grades URL.
  async function runLiveProbe(gradesUrl, { assignmentTitle = null } = {}) {
    const checkedAt = new Date().toISOString();
    try {
      const page = await fetchPage(gradesUrl);
      const html = page.html || '';
      const parsed = parseGradesHtml(html, { sourceUrl: page.finalUrl, baseUrl: base });
      const assignments = parsed.courses.flatMap((c) => c.assignments);
      return {
        status: page.status,
        finalUrl: page.finalUrl,
        loggedIn: page.loggedIn,
        bodyLength: html.length,
        containsAssignmentTitle: assignmentTitle != null ? html.includes(String(assignmentTitle)) : false,
        containsGrade: /class=["'][^"']*\bitem-row\b/.test(html),
        containsMissing: /exception-icon missing/.test(html),
        parsedCourses: parsed.courses.length,
        parsedAssignments: assignments.length,
        parsedMissing: assignments.filter((a) => a.status === 'missing').length,
        parseError: parsed.error || null,
        assignmentTitleChecked: assignmentTitle,
        checkedAt,
      };
    } catch (e) {
      return {
        status: null,
        finalUrl: gradesUrl,
        loggedIn: false,
        bodyLength: 0,
        containsAssignmentTitle: false,
        containsGrade: false,
        containsMissing: false,
        assignmentTitleChecked: assignmentTitle,
        checkedAt,
        error: errMsg(e),
      };
    }
  }

  function extractCourseIds(html) {
    const ids = [];
    const re = /href=["'][^"']*\/course\/(\d+)(?:\/|["'])/gi;
    let m;
    while ((m = re.exec(html || '')) !== null) if (!ids.includes(m[1])) ids.push(m[1]);
    return ids;
  }

  // Student flow (UNVERIFIED live — see header).
  async function fetchStudentDashboard({ turnedInIds, noSubmissions } = {}) {
    const updatedAt = new Date().toISOString();
    const home = await fetchPage(`${base}/home`);
    if (!home.loggedIn) {
      return { courses: [], studentName: 'Student', parseWarnings: ['Not logged in to Schoology'], source: 'student', updatedAt, error: 'LOGGED_OUT' };
    }
    const studentName = extractDisplayName(home.html) || 'Student';
    const parseWarnings = [];
    const fetchedUrls = [];
    let courses = [];
    let source = 'student-grades-report';

    const report = await fetchPage(`${base}/grades/grades`);
    fetchedUrls.push(report.finalUrl);
    if (report.loggedIn && report.status < 400) {
      const parsed = parseGradesHtml(report.html, { sourceUrl: report.finalUrl, baseUrl: base });
      if (parsed.error) parseWarnings.push(`PARSE_EMPTY for ${report.finalUrl}`);
      else {
        courses = parsed.courses;
        parseWarnings.push(...parsed.parseWarnings);
      }
    }
    if (courses.length === 0) {
      source = 'student-course-pages';
      for (const id of extractCourseIds(home.html)) {
        const page = await fetchPage(`${base}/course/${id}/student_grades`);
        fetchedUrls.push(page.finalUrl);
        if (!page.loggedIn || page.status >= 400) continue;
        const parsed = parseGradesHtml(page.html, { courseId: id, sourceUrl: page.finalUrl, baseUrl: base });
        if (parsed.error) {
          parseWarnings.push(`PARSE_EMPTY for ${page.finalUrl}`);
          continue;
        }
        parseWarnings.push(...parsed.parseWarnings);
        courses.push(...parsed.courses);
      }
    }
    if (courses.length === 0) {
      return { courses: [], studentName, parseWarnings: [...parseWarnings, 'No grades found for this account'], source, updatedAt, fetchedUrls, error: 'NO_GRADES' };
    }
    // Work that would be Overdue: its own page says whether it can be
    // submitted at all, or was turned in (assignment-page.js).
    await checkOverdueWork(courses, { fetchPage, known: noSubmissions || {} });
    const summary = summarizeStudent(courses, DEFAULT_SETTINGS, turnedInIds);
    return { courses, studentName, summary, parseWarnings, source, updatedAt, fetchedUrls };
  }

  // A child's whole grade report through Schoology's preview link, which
  // names the child: /course/<one of the child's courses>/preview/<child>/
  // parent?url=parent/grades_attendance/grades. VERIFIED live 2026-12-03:
  // it is one 200 page (no redirect) showing that child, even while the
  // session views another child, so every child's report can be read at
  // once. A course that isn't the child's, or a made-up child, answers 403
  // and changes nothing. See docs/refresh-speed-experiment.md.
  const reportPreviewUrl = (courseId, childUid) =>
    `${base}/course/${encodeURIComponent(courseId)}/preview/${encodeURIComponent(childUid)}/parent?url=parent/grades_attendance/grades`;

  // Reads one child's report through the preview link and believes it only
  // if every check passes: a 200 page, signed in, not redirected, the page's
  // own settings name this child, it parses into classes, and no assignment link names
  // another child. Anything else returns null, and the child is read the
  // old way instead.
  async function readReportPreview(child, courseId) {
    const url = reportPreviewUrl(courseId, child.uid);
    try {
      const res = await fetchPage(url);
      if (!res || res.status !== 200 || !res.loggedIn) return null;
      const want = new URL(url);
      const got = new URL(res.finalUrl || url, base);
      if (got.origin !== want.origin || got.pathname !== want.pathname || got.search !== want.search) return null;
      if (pageChildUid(res.html) !== String(child.uid)) return null;
      const parsed = parseGradesHtml(res.html, { sourceUrl: res.finalUrl, baseUrl: base });
      // No classes at all: not a report we can trust (a child with no
      // classes is read the old way, which says so).
      if (parsed.error || parsed.courses.length === 0) return null;
      const otherChild = parsed.courses.some((c) => (c.assignments || []).some((a) => {
        const m = String(a.url || '').match(/\/preview\/(\d+)\//);
        return m && m[1] !== String(child.uid);
      }));
      if (otherChild) return null;
      return { url, parsed };
    } catch {
      return null;
    }
  }

  // Parent flow. First every child's whole report is read at once through
  // the preview link (readReportPreview), for each child with a known
  // course (courseIds, from the last refresh). Then, one child at a time:
  // a child whose preview didn't pass every check is read the old way
  // (switch the viewed child, read the report, and CONFIRM the session was
  // still viewing that child before and after), and that child's assignment
  // pages are checked. Assignment pages stay one child at a time: their
  // links redirect, and the page shows whichever child the session is on by
  // then. Anything unconfirmed gets verdict UNKNOWN — a child is never shown
  // another child's grades. The originally viewed child is restored at the
  // end.
  // onProgress({ done, total, label }) is called before each child and once
  // at the end (done === total), so the UI can show a progress bar.
  // courseIds: { [childUid]: a course id of that child's }, from saved data.
  // first: the uid of the child to read first (the one on screen).
  // onChild(dashboard) is awaited as each child is done, so that child can
  // be saved and shown before the others are read. The returned list keeps
  // Schoology's order of the children.
  async function fetchParentDashboards({ turnedInIdsByStudent, onProgress, noSubmissions, first = null, onChild = null, courseIds = null } = {}) {
    const updatedAt = new Date().toISOString();
    const info = await getParentInfo();
    if (info.children.length === 0) return [];
    const originalChild = info.viewChild;
    const order = info.children.map((c) => c.uid);
    const children = first && order.includes(String(first))
      ? [...info.children.filter((c) => c.uid === String(first)), ...info.children.filter((c) => c.uid !== String(first))]
      : info.children;
    const dashboards = [];
    const total = info.children.length + 1;
    const progress = (done, label) => {
      try {
        if (onProgress) onProgress({ done, total, label });
      } catch {
        // Progress reporting must never break a refresh.
      }
    };

    // Every child's report at once (a few at a time for a big family, under
    // Schoology's rate limit), in the order the children are read.
    const previews = new Map();
    const known = children.filter((c) => courseIds && courseIds[c.uid] != null && /^\d+$/.test(String(courseIds[c.uid])));
    if (known.length > 0) {
      progress(0, 'Reading grades');
      await eachLimited(known, REPORT_PREVIEW_CONCURRENCY, async (child) => {
        const p = await readReportPreview(child, String(courseIds[child.uid]));
        if (p) previews.set(child.uid, p);
      });
    }

    for (const [index, child] of children.entries()) {
      progress(index, `Reading ${child.name.split(' ')[0]}’s grades`);
      const parseWarnings = [];
      let courses = [];
      let error = null;
      const source = { gradesReport: false, attribution: null, url: `${base}/parent/grades_attendance/grades` };
      // The report: from the preview read above, or read the old way.
      let parsed = null;
      try {
        const preview = previews.get(child.uid);
        if (preview) {
          parsed = preview.parsed;
          source.url = preview.url;
          source.attribution = 'preview-page-confirmed';
        } else {
          await doFetch(`${base}/parent/home?child_uid=${encodeURIComponent(child.uid)}`, { headers: { Accept: 'text/html' } });
          const before = await getParentInfo();
          if (before.loggedOut) {
            error = 'LOGGED_OUT';
            parseWarnings.push('Logged out of Schoology — sign in again, then Refresh.');
          } else if (before.viewChild !== child.uid) {
            error = 'NO_CHILD_ATTRIBUTION';
            parseWarnings.push(`Schoology did not switch to ${child.name} — verdict withheld rather than guessed.`);
          } else {
            const report = await fetchPage(source.url);
            const after = await getParentInfo();
            if (!report.loggedIn) {
              error = 'LOGGED_OUT';
              parseWarnings.push('Logged out of Schoology while reading grades.');
            } else if (after.viewChild !== child.uid) {
              error = 'NO_CHILD_ATTRIBUTION';
              parseWarnings.push(`The viewed child changed while reading ${child.name}'s grades (another tab?) — verdict withheld.`);
            } else {
              parsed = parseGradesHtml(report.html, { sourceUrl: report.finalUrl, baseUrl: base });
              source.attribution = 'view-child-confirmed';
            }
          }
        }
        if (parsed) {
          parseWarnings.push(...parsed.parseWarnings);
          if (parsed.error) error = parsed.error;
          else {
            // A parent can open a child's class grades only through
            // Schoology's preview link, which also switches the viewed
            // child (/course/<id>/student_grades is 403 for any other
            // child). Assignment links on the report already use it.
            courses = parsed.courses.map((c) => (c.id
              ? { ...c, url: `${base}/course/${encodeURIComponent(c.id)}/preview/${encodeURIComponent(child.uid)}/parent?url=course/${encodeURIComponent(c.id)}/student_grades` }
              : c));
            source.gradesReport = true;
            // Work that would be Overdue: its own page says whether it can
            // be submitted at all, or was turned in (assignment-page.js).
            // The links name this child, so they view as this child.
            progress(index, `Checking ${child.name.split(' ')[0]}’s overdue work`);
            await checkOverdueWork(courses, { fetchPage, known: noSubmissions || {}, childUid: child.uid });
          }
        }
      } catch (e) {
        error = 'FETCH_FAILED';
        parseWarnings.push(`Reading ${child.name}'s grades failed: ${errMsg(e)}`);
      }

      const turnedInIds = turnedInIdsByStudent ? turnedInIdsByStudent[child.uid] : undefined;
      let summary = summarizeStudent(courses, DEFAULT_SETTINGS, turnedInIds);
      if (error) {
        // Empty courses would recompute to a false GO — mark it UNKNOWN.
        summary = { ...summary, verdict: { verdict: 'UNKNOWN', reasons: ['Could not read this child’s grades.'] } };
      }
      const dashboard = {
        studentUid: child.uid,
        studentName: child.name,
        pictureUrl: child.pictureUrl,
        courses,
        summary,
        updatedAt,
        source,
        parseWarnings,
        error,
      };
      dashboards.push(dashboard);
      if (onChild) {
        try {
          await onChild(dashboard);
        } catch {
          // Saving early is a nicety; the full set is returned below anyway.
        }
      }
    }
    dashboards.sort((x, y) => order.indexOf(x.studentUid) - order.indexOf(y.studentUid));

    progress(info.children.length, 'Finishing up');
    if (originalChild) {
      try {
        await doFetch(`${base}/parent/home?child_uid=${encodeURIComponent(originalChild)}`, { headers: { Accept: 'text/html' } });
      } catch {
        // Best effort: the parent's viewed child stays on the last child.
      }
    }
    return dashboards;
  }

  return { detectAccount, fetchGradesPage, fetchPage, fetchStudentDashboard, fetchParentDashboards, runLiveProbe };
}
