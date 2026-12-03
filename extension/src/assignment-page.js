// assignment-page.js — what an assignment's own Schoology page says about
// handing it in. Used during a refresh for work that would otherwise be
// Overdue (past due, no grade, nothing submitted on the grades page): work
// that can't be submitted in Schoology (handed in on paper, say) isn't
// Overdue, and work the page shows as turned in isn't either.
//
// Checked live on app.schoology.com with a parent account (2026-11-21),
// from the raw HTML a fetch gets (no scripts run):
//
//   /assignment/<id>/info   the classic page (.assignment-details). Its
//       Submissions box (.drop-item-display-own) is there only when the
//       teacher turned on online submissions. Turned-in work is listed in
//       it (.dropbox-revisions, with /dropbox/view/ links).
//   /assignments/<id>/info  the newer page (Google Assignments and the
//       like): its data says "hasSubmissionsEnabled":true|false. Whether
//       anything was turned in isn't in the raw HTML.
//   tests (/assignment/<id>/assessment, /course/<c>/assessments/<id>): a
//       status reads aria-label='Submissions Disabled This assessment is
//       not currently accepting submissions' (or 'Submissions Enabled').
//       The page's own data lists the student's attempts
//       ("initialization":{…"submissions":[{…"completed":true…}]}); a
//       completed attempt is one that was turned in ("Submitted" on the
//       page). Checked live 2026-12-02, after a finished quiz showed as
//       Overdue.
//   /external_tool/<id>/launch  where an outside tool's assignment (DeltaMath,
//       say) leads. Parents get a 403 there, and the page never names the
//       tool, but the address alone says it's done online. Its title can
//       say which tool: "DM: …" or "Deltamath …" is DeltaMath.
//
// Where work is turned in (`via`, shown as a letter badge):
//   'schoology'  the classic page's Submissions box, or a Schoology test
//                that is accepting submissions
//   'google'     the newer page, handing off to Google (lti-submission-google)
//   'online'     the newer page for any other tool, or an outside tool
//   'deltamath'  an outside tool whose title says DeltaMath (viaFor)
//
// Paper assignments are decided one at a time, never for a whole class.
// One is a paper assignment when its page says it can't be turned in
// online, or when its page has a Submissions box but nothing in it and
// its class's graded work almost never went in online (rarelyOnline):
// some teachers leave the box on for work handed in on paper, and a
// parent can't see whether anyone else used it. Checked against three
// students' classes on 2026-11-21: classes where the box goes unused had
// 0-16% of graded work turned in online, classes that use it 30-81%.
// A Google, outside-tool or open-test page is online whatever the class
// usually does.
//
// Anything not recognized says nothing (takesSubmissions: null), and the
// item stays Overdue: a wrong guess must never hide work that is due.

// readAssignmentPage(html, url) -> { page, takesSubmissions, submitted, via }
//   page              'classic' | 'new' | 'test' | 'tool' | null (not recognized)
//   takesSubmissions  true | false | null (unknown)
//   submitted         true when the page lists turned-in work
//   via               where it's turned in (above), or null
export function readAssignmentPage(html, url) {
  const none = { page: null, takesSubmissions: null, submitted: false, via: null };
  let path = '';
  try {
    path = new URL(url).pathname;
  } catch {
    return none;
  }
  if (/^\/external_tool\/\d+\/launch\b/.test(path)) return { page: 'tool', takesSubmissions: true, submitted: false, via: 'online' };
  if (!html || typeof html !== 'string') return none;
  if (/^\/assignments\/\d+\/info\b/.test(path)) {
    const m = html.match(/"hasSubmissionsEnabled"\s*:\s*(true|false)/);
    if (!m) return none;
    const takes = m[1] === 'true';
    return { page: 'new', takesSubmissions: takes, submitted: false, via: takes ? (/lti-submission-google\./.test(html) ? 'google' : 'online') : null };
  }
  if (/^\/assignment\/\d+\/assessment\b/.test(path) || /^\/course\/\d+\/assessments\/\d+\b/.test(path)) {
    const m = html.match(/class="assessment-status-wrapper"[\s\S]{0,600}?aria-label=['"]Submissions (Disabled|Enabled)\b/);
    if (!m) return none;
    const takes = m[1] === 'Enabled';
    const submitted = testAttempts(html).some((a) => a && a.completed === true);
    return { page: 'test', takesSubmissions: takes, submitted, via: takes ? 'schoology' : null };
  }
  if (/^\/assignment\/\d+\/info\b/.test(path) && /class="assignment-details"/.test(html)) {
    const box = /class="[^"]*\bdrop-item-display-own\b/.test(html);
    const submitted = box && /class="[^"]*\bdropbox-revisions\b/.test(html) && /\/dropbox\/view\//.test(html);
    return { page: 'classic', takesSubmissions: box, submitted, via: box ? 'schoology' : null };
  }
  return none;
}

// The attempts in a test page's data: the JSON array after "submissions":,
// cut out by matching brackets (outside strings) and parsed. [] when the
// page has none or the data can't be read.
function testAttempts(html) {
  const start = html.search(/"submissions"\s*:\s*\[/);
  if (start < 0) return [];
  const open = html.indexOf('[', start);
  let depth = 0;
  let inString = false;
  for (let i = open; i < html.length; i++) {
    const ch = html[i];
    if (inString) {
      if (ch === '\\') i += 1;
      else if (ch === '"') inString = false;
    } else if (ch === '"') inString = true;
    else if (ch === '[' || ch === '{') depth += 1;
    else if (ch === ']' || ch === '}') {
      depth -= 1;
      if (depth === 0) {
        try {
          const list = JSON.parse(html.slice(open, i + 1));
          return Array.isArray(list) ? list : [];
        } catch {
          return [];
        }
      }
    }
  }
  return [];
}

// An outside tool named in the assignment's title: "DM: Roots are Factors"
// or "Deltamath - Extra Practice" is DeltaMath.
export function viaFor(info, title) {
  if (!info || !info.via) return null;
  if (info.page === 'tool' && /\bdelta\s?math\b|^\s*DM\s*[:\-]/i.test(title || '')) return 'deltamath';
  return info.via;
}

// How long a page's answer is trusted before the page is read again.
export const NO_SUBMISSIONS_KEEP_MS = 7 * 24 * 60 * 60 * 1000;
// At most this many pages per child per refresh (the rest stay as they are).
export const MAX_PAGE_CHECKS = 30;

// Would this item be Overdue without the page check? Past due (its due
// date and time), no grade, nothing submitted, not marked Missing or
// excused. The rules decide the rest (grading period, family marks).
export function needsPageCheck(a, now = Date.now()) {
  if (!a || !a.url || !a.id || a.submitted === true) return false;
  if (a.status !== 'overdue') return false;
  const t = Date.parse(a.due || '');
  return !Number.isNaN(t) && t < now;
}

// Is this item due soon (still due today, or due tomorrow), with no grade
// and nothing turned in? Its page says where it's turned in (the badge in
// Due soon), and whether it can be at all.
export function dueSoonCheck(a, now = Date.now()) {
  if (!a || !a.url || !a.id || a.submitted === true) return false;
  if (a.status !== 'pending') return false;
  const t = Date.parse(a.due || '');
  const end = new Date(now);
  end.setHours(0, 0, 0, 0);
  end.setDate(end.getDate() + 2);
  return !Number.isNaN(t) && t >= now && t < end.getTime();
}

// Does this class's graded work almost never go in online? At least
// PAPER_MIN_GRADED graded items, and fewer than PAPER_ONLINE_SHARE of them
// turned in online. Only used for an assignment whose Submissions box is
// on but empty: then it's probably handed in on paper.
export const PAPER_MIN_GRADED = 5;
export const PAPER_ONLINE_SHARE = 0.2;
export function rarelyOnline(course) {
  const graded = (course && course.assignments || []).filter((a) => a.status === 'graded');
  if (graded.length < PAPER_MIN_GRADED) return false;
  const online = graded.filter((a) => a.submitted === true).length;
  return online / graded.length < PAPER_ONLINE_SHARE;
}

// What a saved answer says: { at } alone (older saves) means it takes no
// submissions; { at, page, via } that it does, and where.
const fromKnown = (k) => (k.via ? { page: k.page || null, takesSubmissions: true, submitted: false, via: k.via } : { page: k.page || null, takesSubmissions: false, submitted: false, via: null });

// Pages are read this many at a time. Schoology answers too many requests
// close together with 429 Too Many Requests (Retry-After: 10): measured
// live 2026-12-03, two at a time got 429s about 20 requests in, one at a
// time never did. A 429 is waited out and read once more (readWithRetry),
// so a busy moment never leaves work looking Overdue.
export const PAGE_CHECK_CONCURRENCY = 2;
// The longest Retry-After waited out; longer and the page counts as unread.
export const MAX_RETRY_WAIT_MS = 10 * 1000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Retry-After in ms: seconds, or an HTTP date. 2 s when it's missing.
export function retryAfterMs(value, now = Date.now()) {
  if (value == null || value === '') return 2000;
  const secs = Number(value);
  if (Number.isFinite(secs)) return Math.max(0, secs * 1000);
  const at = Date.parse(value);
  return Number.isNaN(at) ? 2000 : Math.max(0, at - now);
}

// fetchPage, waiting out one 429 (up to MAX_RETRY_WAIT_MS) and trying again.
export async function readWithRetry(fetchPage, url, { wait = sleep } = {}) {
  const res = await fetchPage(url);
  if (!res || res.status !== 429) return res;
  const ms = retryAfterMs(res.retryAfter);
  if (ms > MAX_RETRY_WAIT_MS) return res;
  await wait(ms);
  return fetchPage(url);
}

// The child a parent's page is showing: Schoology's page settings name the
// viewed child, …"uid":123,"name":"…"… (checked live 2026-12-03 on classic
// and newer assignment pages, tests and outside-tool pages). null when the
// page doesn't say.
export function pageChildUid(html) {
  const m = typeof html === 'string' ? html.match(/"uid":(\d+),"name":"/) : null;
  return m ? m[1] : null;
}

// Runs fn over items, at most `limit` at a time; resolves when all are done.
export async function eachLimited(items, limit, fn) {
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      await fn(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}

// checkOverdueWork(courses, { fetchPage, known, now }) — reads the page of
// each item that would be Overdue, and of each item due soon, and marks it:
//   a.submitted = true            the page lists turned-in work
//   a.noSubmissions = 'page'      its page says it can't be turned in online
//   a.noSubmissions = 'paper'     a Submissions box nobody uses (above): paper
//   a.via = 'schoology' | 'google' | 'deltamath' | 'online'   where it's turned in
// `known` is { [assignmentId]: { at, page?, via? } }, the pages' answers
// (kept per site); it is updated in place. A past-due item's page is read
// again each refresh unless it's known to take no submissions, to catch
// work turned in since. Each page is read at most once per refresh (an item
// listed twice shares the answer), PAGE_CHECK_CONCURRENCY at a time
// (`concurrency`). Returns the number of pages read. Errors leave the item
// as it was.
// childUid (a parent's refresh): the child these items are for. A parent's
// assignment link switches Schoology to that child and then redirects to
// the page, which shows whichever child the session is on by then: another
// tab switching child meanwhile would show another child's page (seen live,
// 2026-12-03). A page naming a different child is read once more, and if
// it still does, it counts as unread.
export async function checkOverdueWork(courses, { fetchPage, known = {}, now = Date.now(), max = MAX_PAGE_CHECKS, concurrency = PAGE_CHECK_CONCURRENCY, wait = sleep, childUid = null } = {}) {
  // First decide, in order, which items need their page read (at most
  // `max`) and which a saved answer covers.
  const jobs = [];
  const reading = new Map(); // id -> the job reading its page this refresh
  let reads = 0;
  for (const c of courses || []) {
    const rarely = rarelyOnline(c);
    for (const a of c.assignments || []) {
      const past = needsPageCheck(a, now);
      const soon = !past && dueSoonCheck(a, now);
      if (!past && !soon) continue;
      const id = String(a.id);
      const k = known[id];
      const fresh = k && now - Date.parse(k.at || 0) < NO_SUBMISSIONS_KEEP_MS;
      if (reading.has(id)) jobs.push({ a, rarely, same: reading.get(id) }); // the same page, read once
      else if (fresh && (soon || !k.via)) jobs.push({ a, rarely, info: fromKnown(k) });
      else if (reads < max) {
        reads += 1;
        const job = { a, rarely, id, read: true, info: null };
        reading.set(id, job);
        jobs.push(job);
      }
    }
  }

  // A page read alongside another can come back for the wrong course or
  // child: Schoology's preview link remembers one course and child per
  // session, so two read at once can trip each other (403 on a course page,
  // seen live 2026-12-03 two at a time and never one at a time). Such a page
  // isn't believed; it's read again afterwards, one at a time.
  const wrongChild = (r) => {
    if (!childUid || !r || r.status >= 400) return false;
    const uid = pageChildUid(r.html);
    return uid !== null && uid !== String(childUid);
  };
  const isTool = (r) => Boolean(r && /\/external_tool\/\d+\/launch\b/.test(r.finalUrl || ''));
  const apply = (job, res) => {
    const tool = isTool(res);
    if (res && res.loggedIn && (res.status < 400 || tool)) {
      const info = readAssignmentPage(res.html, res.finalUrl);
      job.info = info;
      if (info.takesSubmissions === false) known[job.id] = { at: new Date(now).toISOString(), page: info.page };
      else if (info.takesSubmissions === true) known[job.id] = { at: new Date(now).toISOString(), page: info.page, via: info.via };
    }
  };
  const read = async (job) => {
    try {
      return await readWithRetry(fetchPage, job.a.url, { wait });
    } catch {
      return null; // A page that can't be read changes nothing.
    }
  };
  const toRead = jobs.filter((j) => j.read);
  const again = [];
  await eachLimited(toRead, Math.max(1, concurrency), async (job) => {
    const res = await read(job);
    if (wrongChild(res) || (concurrency > 1 && res && res.status === 403 && !isTool(res))) again.push(job);
    else apply(job, res);
  });
  // One at a time: a page naming another child is read once more (another
  // tab may have switched child), and still wrong, counts as unread.
  for (const job of again) {
    let res = await read(job);
    if (wrongChild(res)) res = await read(job);
    if (!wrongChild(res)) apply(job, res);
  }

  for (const job of jobs) {
    const { a, rarely } = job;
    const info = job.same ? job.same.info : job.info;
    if (!info) continue;
    if (info.submitted) {
      a.submitted = true;
      a.submissionNote = 'Turned in online (on the assignment page).';
      continue;
    }
    if (rarely && info.page === 'classic' && info.takesSubmissions === true) {
      a.noSubmissions = 'paper';
      continue;
    }
    if (info.takesSubmissions === false) a.noSubmissions = 'page';
    else if (info.takesSubmissions === true) {
      const via = viaFor(info, a.title);
      if (via) a.via = via;
    }
  }
  return reads;
}
