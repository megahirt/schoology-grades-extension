// schoology.test.js — unit tests for extension/src/schoology.js. Runs against
// the mock server (test/mock-server/), which serves the live Schoology
// markup and endpoint shapes, using real fetch with a small cookie jar so the
// mock login and child switching work like a browser session.

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createClient, normalizeParentInfo, extractUserUid, courseIdsOf } from '../../extension/src/schoology.js';
import { startServer } from '../mock-server/server.js';

let mock;
let baseUrl;

// Cookie jar: later Set-Cookie values replace earlier ones of the same name.
function jarredFetch(jar) {
  const f = async (url, init = {}) => {
    const headers = { ...(init.headers || {}) };
    const cookieHeader = Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');
    if (cookieHeader) headers.cookie = cookieHeader;
    const res = await fetch(url, { ...init, headers, redirect: 'manual' });
    for (const c of res.headers.getSetCookie?.() || []) {
      const [pair] = c.split(';');
      const i = pair.indexOf('=');
      jar[pair.slice(0, i)] = pair.slice(i + 1);
    }
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (location) return f(new URL(location, url).toString(), { ...init, method: 'GET', body: undefined });
    }
    return res;
  };
  return f;
}

async function loginAs(persona) {
  const jar = {};
  const clientFetch = jarredFetch(jar);
  const res = await clientFetch(`${baseUrl}/login?as=${persona}`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: 'username=test&password=test',
  });
  expect(new URL(res.url).pathname).toBe('/home');
  return { fetchImpl: clientFetch, jar };
}

beforeAll(async () => {
  mock = await startServer(0);
  baseUrl = mock.url;
});

afterAll(async () => {
  await mock.close();
});

describe('normalizeParentInfo', () => {
  it('reads the live shape: body.children keyed by uid, session.view_child', () => {
    const info = normalizeParentInfo({
      response_code: 200,
      body: {
        session: { view_mode: 1, view_child: '11' },
        children: {
          11: { uid: 11, username: 'Kid One', profile_tiny: '<div><img src="https://x.test/a.png?x=1&amp;y=2"></div>' },
          12: { uid: 12, username: 'Kid Two' },
        },
      },
    });
    expect(info.viewChild).toBe('11');
    expect(info.children).toEqual([
      { uid: '11', name: 'Kid One', pictureUrl: 'https://x.test/a.png?x=1&y=2' },
      { uid: '12', name: 'Kid Two', pictureUrl: null },
    ]);
  });

  it('returns no children for an empty or unexpected response', () => {
    expect(normalizeParentInfo(null).children).toEqual([]);
    expect(normalizeParentInfo({ response_code: 403 }).children).toEqual([]);
  });
});

describe('detectAccount', () => {
  it('returns parent with both children for the parent persona', async () => {
    const { fetchImpl } = await loginAs('parent');
    const account = await createClient({ baseUrl, fetchImpl }).detectAccount();
    expect(account.type).toBe('parent');
    expect(account.children.map((c) => c.name)).toEqual(['Sam Rivera', 'Jamie Rivera']);
    expect(account.children[0].uid).toBe('2000001');
    expect(account.children[0].pictureUrl).toContain('2000001.png');
    // The parent's own id, not a child's: data is kept per signed-in person.
    expect(account.userUid).toBe('1000001');
  });

  it('returns student (with display name) for the student persona', async () => {
    const { fetchImpl } = await loginAs('student');
    const account = await createClient({ baseUrl, fetchImpl }).detectAccount();
    expect(account.type).toBe('student');
    expect(account.studentName).toBe('Alex Student');
    expect(account.userUid).toBe('3000001');
  });

  it('a second student on the same site has their own id', async () => {
    const { fetchImpl } = await loginAs('student2');
    const account = await createClient({ baseUrl, fetchImpl }).detectAccount();
    expect(account.studentName).toBe('Riley Student');
    expect(account.userUid).toBe('3000002');
  });

  it('returns loggedOut with no session cookie', async () => {
    const account = await createClient({ baseUrl, fetchImpl: fetch }).detectAccount();
    expect(account.type).toBe('loggedOut');
  });
});

describe('fetchGradesPage', () => {
  it('returns loggedIn true with the grades HTML', async () => {
    const { fetchImpl } = await loginAs('student');
    const page = await createClient({ baseUrl, fetchImpl }).fetchGradesPage(`${baseUrl}/course/1002/student_grades`);
    expect(page.loggedIn).toBe(true);
    expect(page.status).toBe(200);
    expect(page.html).toContain('Persuasive Essay Draft');
  });

  it('returns loggedIn false when redirected to /login', async () => {
    const page = await createClient({ baseUrl, fetchImpl: fetch }).fetchGradesPage(`${baseUrl}/course/1002/student_grades`);
    expect(page.loggedIn).toBe(false);
    expect(page.finalUrl).toContain('/login');
  });
});

describe('fetchStudentDashboard', () => {
  it('reads every course from the student grade report', async () => {
    const { fetchImpl } = await loginAs('student');
    const d = await createClient({ baseUrl, fetchImpl }).fetchStudentDashboard();
    expect(d.error).toBeUndefined();
    expect(d.studentName).toBe('Alex Student');
    expect(d.courses.map((c) => c.name)).toEqual(['Algebra 2', 'American Literature', 'United States History', 'Advisory 11']);
    expect(d.summary.missingCount).toBe(1);
    expect(d.summary.verdict.verdict).toBe('NO-GO');
    expect(d.summary.verdict.reasons.join(' ')).toContain('Low grades');
  });
});

describe('fetchParentDashboards', () => {
  it('returns one dashboard per child with only that child’s courses', async () => {
    const { fetchImpl } = await loginAs('parent');
    const dashboards = await createClient({ baseUrl, fetchImpl }).fetchParentDashboards();
    expect(dashboards).toHaveLength(2);
    const [sam, jamie] = dashboards;
    expect(sam.studentName).toBe('Sam Rivera');
    expect(sam.courses.map((c) => c.name)).toEqual(['American Literature', 'United States History', 'House Group 1']);
    expect(jamie.courses.map((c) => c.name)).toEqual(['07 English', '07 Math']);
    // Sam's Persuasive Essay Draft is Missing but has a submission, so it
    // waits on the teacher instead of counting as Missing.
    expect(sam.summary.missingCount).toBe(1);
    expect(sam.summary.waiting.map((a) => a.title)).toEqual(['Persuasive Essay Draft']);
    expect(jamie.summary.missingCount).toBe(1);
    expect(sam.summary.verdict.verdict).toBe('NO-GO');
    expect(jamie.summary.verdict.verdict).toBe('GO');
    expect(sam.source.attribution).toBe('view-child-confirmed');
    // Class links go through Schoology's parent preview link for that child.
    const lit = sam.courses.find((c) => c.name === 'American Literature');
    expect(lit.url).toBe(`${baseUrl}/course/${lit.id}/preview/2000001/parent?url=course/${lit.id}/student_grades`);
    expect(sam.error).toBeNull();
  });

  it('reads the child on screen first and hands each child over as soon as they are done', async () => {
    const { fetchImpl } = await loginAs('parent');
    const seen = [];
    const dashboards = await createClient({ baseUrl, fetchImpl }).fetchParentDashboards({
      first: '2000002',
      onChild: async (d) => { seen.push([d.studentName, d.courses.length > 0]); },
    });
    expect(seen).toEqual([['Jamie Rivera', true], ['Sam Rivera', true]]);
    // The returned list keeps Schoology's order.
    expect(dashboards.map((d) => d.studentName)).toEqual(['Sam Rivera', 'Jamie Rivera']);
    // A failing onChild never breaks the refresh; an unknown first is ignored.
    const again = await createClient({ baseUrl, fetchImpl }).fetchParentDashboards({ first: 'nobody', onChild: async () => { throw new Error('x'); } });
    expect(again.map((d) => d.error)).toEqual([null, null]);
  });

  it('restores the child the parent was viewing before the refresh', async () => {
    const { fetchImpl, jar } = await loginAs('parent');
    await fetchImpl(`${baseUrl}/parent/home?child_uid=2000002`);
    await createClient({ baseUrl, fetchImpl }).fetchParentDashboards();
    expect(jar['mock-view-child']).toBe('2000002');
  });

  it('withholds the verdict (UNKNOWN) when Schoology does not switch to the child', async () => {
    const { fetchImpl } = await loginAs('parent');
    // A fetch that silently drops the child switch: every child reads as
    // whichever child the session was already viewing.
    const stuck = (url, init) => (String(url).includes('/parent/home?child_uid=') ? Promise.resolve(new Response('')) : fetchImpl(url, init));
    const dashboards = await createClient({ baseUrl, fetchImpl: stuck }).fetchParentDashboards();
    const jamie = dashboards.find((d) => d.studentName === 'Jamie Rivera');
    expect(jamie.error).toBe('NO_CHILD_ATTRIBUTION');
    expect(jamie.courses).toEqual([]);
    expect(jamie.summary.verdict.verdict).toBe('UNKNOWN');
  });
});

describe('fetchParentDashboards: every child\'s report at once (preview links)', () => {
  const SAM = '2000001';
  const JAMIE = '2000002';
  // Courses without the per-assignment sourceUrl (it is the page read from).
  const plain = (d) => JSON.stringify(d.courses.map((c) => ({ ...c, assignments: (c.assignments || []).map(({ sourceUrl, ...a }) => a) })));
  const logged = (fetchImpl, log) => (url, init) => { log.push(String(url)); return fetchImpl(url, init); };
  const isReportPreview = (u) => /\/preview\/\d+\/parent\?url=parent\/grades_attendance\/grades$/.test(u);

  it('reads every child through their preview link, with the same answers as switching child', async () => {
    const { fetchImpl, jar } = await loginAs('parent');
    await fetchImpl(`${baseUrl}/parent/home?child_uid=${JAMIE}`);
    const old = await createClient({ baseUrl, fetchImpl }).fetchParentDashboards();
    const log = [];
    const fast = await createClient({ baseUrl, fetchImpl: logged(fetchImpl, log) }).fetchParentDashboards({ courseIds: courseIdsOf({ [SAM]: old[0], [JAMIE]: old[1] }) });
    expect(fast.map((d) => d.source.attribution)).toEqual(['preview-page-confirmed', 'preview-page-confirmed']);
    expect(fast.map((d) => d.error)).toEqual([null, null]);
    expect(fast.map(plain)).toEqual(old.map(plain));
    expect(fast.map((d) => d.summary.verdict.verdict)).toEqual(old.map((d) => d.summary.verdict.verdict));
    // Both reports were read before anything else, and no child was switched
    // to except to restore the one the parent was viewing.
    expect(log.slice(1, 3).every(isReportPreview)).toBe(true);
    expect(log.filter((u) => u.includes('/parent/home?child_uid='))).toEqual([`${baseUrl}/parent/home?child_uid=${JAMIE}`]);
    expect(log.some((u) => u.endsWith('/parent/grades_attendance/grades') && !isReportPreview(u))).toBe(false);
    expect(jar['mock-view-child']).toBe(JAMIE);
  });

  it('a class that is not the child\'s (403) falls back to switching child for that child only', async () => {
    const { fetchImpl } = await loginAs('parent');
    const dashboards = await createClient({ baseUrl, fetchImpl }).fetchParentDashboards({ courseIds: { [SAM]: '3101', [JAMIE]: '3101' } });
    expect(dashboards.map((d) => d.source.attribution)).toEqual(['view-child-confirmed', 'preview-page-confirmed']);
    expect(dashboards[0].courses.map((c) => c.name)).toEqual(['American Literature', 'United States History', 'House Group 1']);
    expect(dashboards[1].courses.map((c) => c.name)).toEqual(['07 English', '07 Math']);
  });

  // Each way a preview page can be wrong: it is never believed, and that
  // child is read the old way, with the right answer.
  const tamper = {
    'names another child': (html) => html.replace(`"uid":${SAM},"name":"Sam Rivera"`, `"uid":${JAMIE},"name":"Jamie Rivera"`),
    'names no child': (html) => html.replace(`"uid":${SAM},"name":"Sam Rivera"`, ''),
    'has a link naming another child': (html) => html.replace(`/preview/${SAM}/parent?url=assignment/6003`, `/preview/${JAMIE}/parent?url=assignment/6003`),
    'does not parse': () => '<html><body><p>Something else</p><script>{"uid":2000001,"name":"Sam Rivera"}</script></body></html>',
  };
  for (const [what, change] of Object.entries(tamper)) {
    it(`a preview page that ${what} is not believed`, async () => {
      const { fetchImpl } = await loginAs('parent');
      const f = async (url, init) => {
        const res = await fetchImpl(url, init);
        if (!(isReportPreview(String(url)) && String(url).includes(`/preview/${SAM}/`))) return res;
        return new Response(change(await res.text()), { status: res.status, headers: res.headers });
      };
      const dashboards = await createClient({ baseUrl, fetchImpl: f }).fetchParentDashboards({ courseIds: { [SAM]: '3001', [JAMIE]: '3101' } });
      expect(dashboards.map((d) => d.source.attribution)).toEqual(['view-child-confirmed', 'preview-page-confirmed']);
      expect(dashboards[0].error).toBeNull();
      expect(dashboards[0].courses.map((c) => c.name)).toEqual(['American Literature', 'United States History', 'House Group 1']);
    });
  }

  it('a 429, a redirect, a sign-in page or a failed request falls back too', async () => {
    const { fetchImpl } = await loginAs('parent');
    const answers = [
      () => new Response('Too Many Requests', { status: 429, headers: { 'Retry-After': '10' } }),
      () => { const r = new Response('<p>x</p>', { status: 200 }); Object.defineProperty(r, 'url', { value: `${baseUrl}/parent/home` }); return r; },
      () => new Response('<title>Log in to Schoology</title><form id="login-form"></form>', { status: 200 }),
      () => { throw new Error('offline'); },
    ];
    for (const answer of answers) {
      const f = (url, init) => (isReportPreview(String(url)) && String(url).includes(`/preview/${SAM}/`) ? Promise.resolve().then(answer) : fetchImpl(url, init));
      const dashboards = await createClient({ baseUrl, fetchImpl: f }).fetchParentDashboards({ courseIds: { [SAM]: '3001', [JAMIE]: '3101' } });
      expect(dashboards.map((d) => d.source.attribution)).toEqual(['view-child-confirmed', 'preview-page-confirmed']);
      expect(dashboards.map((d) => d.error)).toEqual([null, null]);
    }
  });

  it('another tab switching child during the refresh never mixes children up', async () => {
    const { fetchImpl } = await loginAs('parent');
    // Before every request, the session is switched to the other child.
    let flip = 0;
    const f = async (url, init) => {
      await fetchImpl(`${baseUrl}/parent/home?child_uid=${flip++ % 2 ? SAM : JAMIE}`);
      return fetchImpl(url, init);
    };
    const dashboards = await createClient({ baseUrl, fetchImpl: f }).fetchParentDashboards({ courseIds: { [SAM]: '3001', [JAMIE]: '3101' } });
    expect(dashboards.map((d) => d.source.attribution)).toEqual(['preview-page-confirmed', 'preview-page-confirmed']);
    expect(dashboards[0].courses.map((c) => c.name)).toEqual(['American Literature', 'United States History', 'House Group 1']);
    expect(dashboards[1].courses.map((c) => c.name)).toEqual(['07 English', '07 Math']);
  });

  it('courseIdsOf takes one class id per child from saved dashboards', () => {
    expect(courseIdsOf({
      a: { courses: [{ id: null }, { id: '3001' }, { id: '3002' }] },
      b: { courses: [{ id: 'x' }] },
      c: { courses: [] },
      d: null,
    })).toEqual({ a: '3001' });
    expect(courseIdsOf(null)).toEqual({});
  });
});

describe('runLiveProbe', () => {
  it('reports parsed counts from a real-markup Grades page', async () => {
    const { fetchImpl } = await loginAs('student');
    const ev = await createClient({ baseUrl, fetchImpl }).runLiveProbe(`${baseUrl}/course/1002/student_grades`, { assignmentTitle: 'Rhetoric Analysis' });
    expect(ev).toMatchObject({ loggedIn: true, containsAssignmentTitle: true, containsGrade: true, containsMissing: true, parsedMissing: 1 });
  });
});

describe('student name from Schoology\'s page settings', () => {
  it('reads "uid":…,"name":"…" when the page has no other name', async () => {
    const page = '<html><body><a href="/logout">Log out</a><script>jQuery.extend(Drupal.settings, {"s_common":{"user":{"uid":2000001,"name":"Sam Rivera","profilePictureUrl":"https:\\/\\/example.org\\/pictures\\/sam.png"}}});</script></body></html>';
    const fetchImpl = async (url) => {
      const u = String(url);
      if (u.endsWith('/iapi/parent/info')) return new Response('{}', { status: 403, headers: { 'Content-Type': 'application/json' } });
      return new Response(page, { status: 200, headers: { 'Content-Type': 'text/html' } });
    };
    const account = await createClient({ baseUrl: 'https://schoology.example.org', fetchImpl }).detectAccount();
    expect(account.type).toBe('student');
    expect(account.studentName).toBe('Sam Rivera');
    expect(account.pictureUrl).toBe('https://example.org/pictures/sam.png');
  });
});

describe('extractUserUid', () => {
  it('reads the signed-in person\'s own id from the page settings', () => {
    // A parent's page: the "uid","name" settings are the child being viewed.
    const page = '{"uid":2000001,"name":"Sam Rivera"} … "theme":"standard","userId":1000001,"locales":{} … "default_domain":"app.schoology.com","user":{"uid":"1000001","school_nid":"1"}';
    expect(extractUserUid(page)).toBe('1000001');
    expect(extractUserUid('"theme":"standard","userId":1000001,')).toBe('1000001');
    expect(extractUserUid('<html>no settings</html>')).toBe(null);
    expect(extractUserUid('')).toBe(null);
  });
});
