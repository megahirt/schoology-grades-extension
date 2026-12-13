import { describe, it, expect } from 'vitest';
import { firstClassKey, renderStudentBody, signedOutHtml, isSignedOutError, dueSoonWhen, tickDueSoon, letterFor, gradeTier, fullGradeText, daysAgoLabel } from '../../extension/src/dashboard-view.js';
import { DEFAULT_SETTINGS } from '../../extension/src/rules.js';
import { aheadLabel, dueDayLabel, dueSoonByDay } from '../../extension/src/dashboard-format.js';

// Made-up data only.
const now = new Date();
const iso = (days, h = 23) => { const d = new Date(now); d.setDate(d.getDate() + days); d.setHours(h, 59, 0, 0); return d.toISOString(); };

const courses = [{
  id: 'c1',
  name: 'American Literature',
  grade: 88,
  assignments: [
    { id: 'm1', title: 'Small Missing', status: 'missing', due: iso(-2) },
    { id: 'm2', title: 'Big Missing', status: 'missing', due: iso(-3), maxPoints: 50 },
    { id: 'm3', title: 'Medium Missing', status: 'missing', due: iso(-1), maxPoints: 20 },
    { id: 'd1', title: 'Due Small', status: 'pending', due: iso(1, 10), maxPoints: 5 },
    { id: 'd2', title: 'Due Big', status: 'pending', due: iso(1, 20), maxPoints: 30 },
    { id: 'g1', title: 'Great Quiz', status: 'graded', score: 9, maxPoints: 10, due: iso(-1) },
  ],
}];

function body() {
  return renderStudentBody({ studentName: 'Sam Rivera', courses }, 'u1', { ...DEFAULT_SETTINGS }, { turnedIn: [], done: [] }, { isParentView: true }).html;
}

describe('assignment point values', () => {
  it('Hot off the press shows a grade in full: points, letter and percent', () => {
    const html = body();
    const hot = html.slice(html.indexOf('Hot off the press'));
    expect(hot).toContain('data-tip-title="Great Quiz" data-tip="10 pts · Due');
    expect(hot).toContain('<span class="hot-grade">9/10 A- 90%</span>'); // no 🔥 for an A-
  });
  it('sorts Missing by point value, largest first, unknown last', () => {
    const html = body();
    const order = ['Big Missing', 'Medium Missing', 'Small Missing'].map((t) => html.indexOf(t));
    expect(order.every((i) => i > 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });
  it('sorts Due soon within a day by point value, largest first', () => {
    const html = body();
    expect(html.indexOf('Due Big')).toBeLessThan(html.indexOf('Due Small'));
  });
});

describe('trend line next to each class', () => {
  const start = new Date(now); start.setDate(start.getDate() - 70);
  const qStart = new Date(now); qStart.setDate(qStart.getDate() - 20);
  const periods = [
    { id: 'S1', title: 'Semester 1', topLevel: true, grade: 85, start: start.toISOString(), end: iso(60) },
    { id: 'Q1', parentId: 'S1', title: 'Quarter 1', topLevel: false, grade: 80, start: start.toISOString(), end: iso(-21) },
    { id: 'Q2', parentId: 'S1', title: 'Quarter 2', topLevel: false, grade: 90, start: qStart.toISOString(), end: iso(60) },
  ];
  const graded = (n, pfx) => Array.from({ length: n }, (_, i) => ({ id: `${pfx}${i}`, title: `Item ${i}`, status: 'graded', score: 8 + (i % 3), maxPoints: 10, due: iso(-2 - i * 3), periodId: 'Q2', categoryId: 'Q2-1' }));
  const cls = (over) => ({ grade: 90, quarterGrade: 90, overallGrade: 85, gradeLabel: 'Quarter 2', gradeSource: 'Quarter 2', periods, ...over });
  const html = (list) => renderStudentBody({ studentName: 'Sam Rivera', courses: list }, 'u1', { ...DEFAULT_SETTINGS }, { turnedIn: [], done: [] }, { isParentView: true }).html;

  it('always shows the trend line, and the ▲ pill too when the class is up on last quarter', () => {
    const out = html([cls({ id: 'a', name: 'Up Class', assignments: graded(6, 'a') })]);
    expect(out).toContain('up-pill');
    expect(out).toContain('trend-line');
    expect(out.indexOf('up-pill')).toBeLessThan(out.indexOf('trend-line'));
  });
  it('shows a trend line when there is no pill and 5+ grades; the whole row opens the chart', () => {
    const out = html([cls({ id: 'b', name: 'Flat Class', quarterGrade: 80, grade: 80, assignments: graded(6, 'b') })]);
    expect(out).not.toContain('up-pill');
    expect(out).toMatch(/class="trend-line" role="img" aria-label="Flat Class trend: from \d+% to \d+% over 6 grades"/);
    expect(out).toMatch(/class="class-row" data-act="toggle-chart"/); // the whole row opens the chart
  });
  it('firstClassKey: the first class shown, so the first dashboard of a session can open it', () => {
    const empty = { id: 'e', name: 'No Grades Yet', assignments: [] };
    const list = [empty, cls({ id: 'b', name: 'Flat Class', assignments: graded(6, 'b') }), cls({ id: 'c', name: 'Other', assignments: graded(6, 'c') })];
    expect(firstClassKey(list, 'u1')).toBe('u1:b'); // a class with nothing to show is skipped, as on screen
    expect(firstClassKey([empty], 'u1')).toBe(null);
    expect(firstClassKey(undefined, 'u1')).toBe(null);
    // That key opens it: the same key the class's toggle uses.
    const out = renderStudentBody({ studentName: 'Sam Rivera', courses: list }, 'u1', { ...DEFAULT_SETTINGS }, { turnedIn: [], done: [] }, { isParentView: true, openClass: firstClassKey(list, 'u1') }).html;
    expect(out).toMatch(/data-key="u1:b" aria-expanded="true"/);
    expect(out).toMatch(/data-key="u1:c" aria-expanded="false"/);
  });
  it('leaves the spot empty until there are 5 grades', () => {
    const out = html([cls({ id: 'c', name: 'New Class', quarterGrade: 80, grade: 80, assignments: graded(3, 'c') })]);
    expect(out).not.toContain('trend-line');
    expect(out).not.toContain('trend after');
  });
});

describe('extra credit', () => {
  const list = [{ id: 'c1', name: 'Chemistry', grade: 92, assignments: [
    { id: 'e1', title: 'Bonus Lab', status: 'graded', score: 2, maxPoints: 0, due: iso(-1) },
    { id: 'e2', title: 'Unit Test', status: 'graded', score: 53, maxPoints: 50, due: iso(-2) },
    { id: 'e3', title: 'Plain Quiz', status: 'graded', score: 9, maxPoints: 10, due: iso(-3) },
  ] }];
  const records = { extraCredit: { value: 17, key: 'ec:2', info: { classes: 3, items: 2 }, newAt: null } };
  const out = (over = {}) => renderStudentBody({ studentName: 'Sam Rivera', courses: list }, 'u1', { ...DEFAULT_SETTINGS }, { turnedIn: [], done: [] }, { isParentView: true, records, ...over }).html;

  it('shows in Hot off the press with a rocket', () => {
    const html = out();
    const well = html.slice(html.indexOf('Hot off the press'));
    expect(well).toMatch(/Bonus Lab[\s\S]*?class="bonus"[\s\S]*?\+2 pts/);
    expect(well).toMatch(/Unit Test[\s\S]*?class="bonus"[\s\S]*?106%/);
    expect(well).not.toMatch(/Plain Quiz[^\n]*?class="bonus"[^\n]*?90%/);
    expect((well.match(/class="bonus"/g) || []).length).toBe(2);
  });
  it('adds up as one record across classes', () => {
    const html = out();
    expect(html).toContain('Extra credit this year');
    expect(html).toContain('3 classes · 2 assignments');
    expect(html).toContain('+17 pts');
    expect(html).not.toContain('bonus point');
    expect(html).not.toContain('+17%');
  });
  it('one point, one class', () => {
    const html = out({ records: { extraCredit: { value: 1, key: 'ec:1', info: { classes: 1, items: 1 }, newAt: null } } });
    expect(html).toContain('+1 pt<');
    expect(html).toContain('1 class · 1 assignment');
  });
});

describe('the student view looks like the parent view', () => {
  const render = (isParentView) => renderStudentBody(
    { studentName: 'Sam Rivera', courses },
    'u1',
    { ...DEFAULT_SETTINGS, showGoNoGo: true },
    { turnedIn: [], done: [] },
    { isParentView },
  ).html;
  it('same card: picture, name, the Missing chip, this week\'s progress bar (no Due soon chip)', () => {
    const student = render(false);
    expect(student).toContain('<div class="card-name">Sam Rivera</div>');
    expect(student).toMatch(/class="avatar"/);
    expect(student).toMatch(/<span class="stat-l">Missing<\/span>/);
    expect(student).not.toMatch(/<span class="stat-l">Due soon<\/span>/);
    expect(student).toContain('class="wk-progress"');
    expect(student).not.toContain('<svg viewBox="0 0 100 100"'); // no ring
  });
  it('without the parent-only parts: no GO/NO-GO and no message-the-teacher button', () => {
    const student = render(false);
    const parent = render(true);
    expect(parent).toContain('aria-label="NO-GO"');
    expect(student).not.toContain('NO-GO');
    expect(student).toContain('card plain');
    expect(parent).toContain('data-act="email-teacher"');
    expect(student).not.toContain('data-act="email-teacher"');
  });
});

describe('signed out of Schoology', () => {
  it('says so and links to the sign-in page, with no old data', () => {
    const html = signedOutHtml('https://schoology.npchristian.org/login/saml/initial?spentityid=npc');
    expect(html).toContain("<b>You're signed out of Schoology.</b>");
    expect(html).toContain('<a href="https://schoology.npchristian.org/login/saml/initial?spentityid=npc">Log in to Schoology</a>');
    expect(html).not.toContain('old data');
  });
  it('a refresh that failed because nobody is signed in counts as signed out; a network error does not', () => {
    expect(isSignedOutError('NOT_LOGGED_IN')).toBe(true);
    expect(isSignedOutError('LOGGED_OUT')).toBe(true);
    expect(isSignedOutError('SCHOOLOGY_UNAVAILABLE')).toBe(false);
  });
});

describe('footer', () => {
  it('has an About link to the promo site, opening in a new tab', async () => {
    const { ABOUT_URL } = await import('../../extension/src/dashboard-view.js');
    expect(ABOUT_URL).toBe('https://snoopysgrades.com/');
  });
});

describe('classes: this week\'s work', () => {
  // Made-up week, anchored to this week's Monday so it never straddles two.
  const DAY = 86400000;
  const monday = (() => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime(); })();
  const at = (days, h = 12) => new Date(monday + days * DAY + h * 3600000).toISOString();
  const NOW = monday + 3 * DAY + 12 * 3600000; // Thursday noon
  const course = {
    id: 'c9', name: 'Biology', grade: 70,
    assignments: [
      { id: 'w1', title: 'Cell Lab', status: 'graded', score: 9, maxPoints: 10, due: at(0) },
      { id: 'w2', title: 'Reading Quiz', status: 'missing', submitted: true, due: at(1) },
      { id: 'w3', title: 'Osmosis Worksheet', status: 'missing', due: at(1) },
      { id: 'w4', title: 'Photosynthesis Diagram', status: 'pending', due: at(4) },
      // Earlier weeks: Missing (one since submitted) carries into this week;
      // other submitted work waits in Submitted, not graded yet.
      { id: 'w0', title: 'Last Week Essay', status: 'missing', submitted: true, due: at(-3) },
      { id: 'w5', title: 'Old Missing Lab', status: 'missing', due: at(-10) },
      { id: 'w6', title: 'Old Report', status: 'pending', submitted: true, due: at(-4) },
    ],
  };
  // Marking is a student's own, so the default view here is the student's.
  const render = (marks = {}, openClass = null, isParentView = false) => renderStudentBody({ studentName: 'Sam Rivera', courses: [course] }, 'u1', { ...DEFAULT_SETTINGS },
    { turnedIn: marks.turnedIn || [], done: marks.done || [] }, { isParentView, openClass, now: NOW }).html;

  it('the bar has a segment per assignment (earlier Missing work included), filled as work is done; a low grade is a pill', () => {
    const html = render();
    // This week's 4, plus the 2 earlier Missing ones: 3 done (graded, and
    // two submitted).
    expect(html).toContain('<span class="week-label">3 of 6</span>');
    expect(html).toMatch(/class="seg-bar" role="img" aria-label="Biology: 3 of 6 done this week">(<i class="seg on"><\/i>){3}(<i class="seg"><\/i>){3}<\/div>/);
    // Teacher-marked Missing until graded, submitted or not: 4.
    expect(html).toMatch(/class="class-missing"[^>]*aria-label="4 missing"/);
    // The week's dates sit in the Classes header.
    expect(html).toMatch(/class="col-h col-w">\w{3} \d+ to (\w{3} )?\d+</);
    expect(html).toMatch(/class="class-grade col-q low"|class="class-grade low"/);
    expect(html).not.toContain('class="week-list"'); // closed
  });
  it('opened: one line per assignment, by date, checked when graded or submitted, with icons', () => {
    const html = render({}, 'u1:c9');
    const list = html.slice(html.indexOf('class="week-list"'), html.indexOf('class="chart-box"'));
    expect((list.match(/<li class="wk">/g) || []).length).toBe(6);
    expect(list.indexOf('Old Missing Lab')).toBeLessThan(list.indexOf('Last Week Essay'));
    expect(list.indexOf('Last Week Essay')).toBeLessThan(list.indexOf('Cell Lab'));
    expect(list).not.toContain('Old Report');
    expect(list).toMatch(/Cell Lab[\s\S]*?90%/);
    // Graded and submitted (this week's quiz and last week's essay) are
    // checked and can't be unticked.
    expect((list.match(/class="wk-check on" type="button" disabled/g) || []).length).toBe(3);
    // Still marked Missing once submitted: both icons, until it's graded.
    expect(list).toMatch(/Last Week Essay<\/span><span class="wk-icon" role="img" aria-label="Missing"[^>]*>[\s\S]*?<\/span><span class="wk-icon wk-sub" role="img" aria-label="Submitted, not graded yet"/);
    expect(list).toMatch(/Cell Lab<\/span><span class="wk-due">/); // graded: no icons
    // Missing: the Missing icon, and the check marks it turned in.
    expect(list).toMatch(/data-act="turned-in"[^>]*aria-label="Mark Osmosis Worksheet as turned in"/);
    expect(list).toMatch(/data-act="turned-in"[^>]*aria-label="Mark Old Missing Lab as turned in"/);
    expect(list).toMatch(/Osmosis Worksheet[\s\S]*?aria-label="Missing"/);
    // Not done yet: the check marks it done.
    expect(list).toMatch(/data-act="done"[^>]*aria-label="Mark Photosynthesis Diagram as done"/);
    // The chart comes after the list.
    expect(html.indexOf('class="week-list"')).toBeLessThan(html.indexOf('class="chart-box"'));
  });
  it('marking is for students only: a parent sees no mark buttons, and marks do not count', () => {
    const parent = render({ turnedIn: ['w5'], done: ['w4'] }, 'u1:c9', true);
    expect(parent).not.toContain('data-act="turned-in"');
    expect(parent).not.toContain('data-act="done"');
    expect(parent).not.toContain('data-act="undo"');
    expect(parent).toContain('<span class="week-label">3 of 6</span>'); // marks ignored
    expect(parent).toMatch(/Missing · 2</);
    expect(parent).toContain('data-act="email-teacher"');
  });
  it('a marked item stays in its list, struck through, with Undo; the counts go down', () => {
    const html = render({ turnedIn: ['w5'] });
    // Still listed under Missing, marked, with Undo in place of the mark button.
    expect(html).toMatch(/<div class="missing-card marked" data-aid="w5"[^>]*>[\s\S]*?Old Missing Lab[\s\S]*?data-act="undo" data-reason="turnedIn"[^>]*aria-label="Undo: Old Missing Lab"/);
    expect(html).toMatch(/<div class="missing-card" data-aid="w3"[^>]*>[\s\S]*?data-act="turned-in"[^>]*aria-label="Mark Osmosis Worksheet as turned in"/);
    expect(html).toMatch(/Missing · 1</); // one left of the two
    // Not moved to Submitted, not graded yet.
    const waiting = html.slice(html.indexOf('Submitted, not graded yet ·'));
    expect(waiting).not.toContain('Old Missing Lab');
    expect(html).not.toContain('nobody is notified');
  });
  it('a mark crosses it out in its class and can be undone; earlier Missing work stays checked in its class', () => {
    const list = render({ done: ['w4'] }, 'u1:c9');
    expect(list).toContain('<span class="week-label">4 of 6</span>');
    expect(list).toMatch(/data-act="undo" data-reason="done"[^>]*aria-label="Undo: Photosynthesis Diagram"/);
    expect(list).toMatch(/class="wk-title done">Photosynthesis Diagram/);
    const old = render({ turnedIn: ['w5'] }, 'u1:c9');
    expect(old).toMatch(/data-act="undo" data-reason="turnedIn"[^>]*aria-label="Undo: Old Missing Lab"/);
    expect(old).toContain('<span class="week-label">4 of 6</span>');
  });
  it('nothing due this week: one grey bar and "No HW"', () => {
    const html = renderStudentBody({ studentName: 'Sam Rivera', courses: [{ id: 'q', name: 'Art', grade: 95, assignments: [{ id: 'z', title: 'Old', status: 'graded', score: 1, maxPoints: 1, due: at(-9) }] }] }, 'u1',
      { ...DEFAULT_SETTINGS }, { turnedIn: [], done: [] }, { isParentView: true, now: NOW }).html;
    expect(html).toContain('aria-label="Art: nothing due this week"><i class="seg"></i></div>');
    expect(html).toContain('<span class="week-label">No HW</span>');
    // Earlier Missing work is this week's work: one grey segment to do.
    const missing = renderStudentBody({ studentName: 'Sam Rivera', courses: [{ id: 'q', name: 'Art', grade: 95, assignments: [{ id: 'z', title: 'Old', status: 'missing', due: at(-9) }] }] }, 'u1',
      { ...DEFAULT_SETTINGS }, { turnedIn: [], done: [] }, { isParentView: true, now: NOW }).html;
    expect(missing).toContain('aria-label="Art: 0 of 1 done this week"><i class="seg"></i></div>');
  });
  it('the progress bar counts the same items, Missing in orange', () => {
    const html = render();
    // "3 of 6 assignments, Nov 9 to 15: …" (the dates are this week's).
    expect(html).toMatch(/aria-label="3 of 6 assignments, [A-Z][a-z]{2} \d{1,2} to (?:[A-Z][a-z]{2} )?\d{1,2}: 1 graded, 2 turned in, 2 missing, 1 remaining"/);
    expect(html).toMatch(/<b>3 of 6<\/b> done · [A-Z][a-z]{2} \d{1,2} to /);
    expect(html).toContain('<span class="wk-part missing" data-tip="2 missing" style="flex-grow:2"></span>');
    expect(html).toContain('data-tip="1 remaining"');
    // The paw print sits where the done work ends: 3 of 6.
    expect(html).toContain('<span class="wk-paws" data-done="3" style="--done:0.5000"><svg viewBox="0 0 24 24" width="32"');
    expect(html).not.toContain('🚀</span></div>');
    // Marked turned in, earlier Missing work counts as turned in.
    expect(render({ turnedIn: ['w5'] })).toMatch(/4 of 6 assignments, [^:]+: 1 graded, 3 turned in, 1 missing, 1 remaining/);
  });
  it('items that can be new carry a key; good news also names its celebration', () => {
    const html = render();
    expect(html).toContain('data-aid="w3" data-new="missing:w3">');
    // A good grade in Hot off the press: the star. (Its own item, due two days
    // before now, so the test doesn't depend on the day or time zone it runs in.)
    const good = renderStudentBody({ studentName: 'Sam Rivera', courses: [{ id: 'g', name: 'Art', grade: 95, assignments: [{ id: 'g1', title: 'Sketch', status: 'graded', score: 10, maxPoints: 10, due: new Date(NOW - 2 * DAY).toISOString() }] }] }, 'u1',
      { ...DEFAULT_SETTINGS }, { turnedIn: [], done: [] }, { isParentView: false, now: NOW }).html;
    expect(good).toContain('<div class="row hot-row" data-new="grade:g1:10" data-cue="star"');
  });
  it('Submitted, not graded yet keeps only earlier work that was never Missing', () => {
    const html = render();
    const waiting = html.slice(html.indexOf('Submitted, not graded yet ·'));
    expect(waiting).toContain('Old Report');
    expect(waiting).not.toContain('Last Week Essay');
    expect(waiting).not.toContain('Reading Quiz');
    expect(html).toContain('Submitted, not graded yet · 1');
    expect(render({ turnedIn: ['w5'] })).toContain('Submitted, not graded yet · 1');
  });
});

describe('Overdue section', () => {
  const list = [{
    id: 'c9',
    name: 'Biology',
    grade: 91,
    assignments: [
      { id: 'm1', title: 'Old Missing', status: 'missing', due: iso(-2) },
      { id: 'o1', title: 'Lab Report', status: 'overdue', due: iso(-1), maxPoints: 20 },
      { id: 'o2', title: 'Reading Notes', status: 'overdue', due: iso(-3), maxPoints: 5 },
      { id: 'd1', title: 'Due Tomorrow', status: 'pending', due: iso(1) },
    ],
  }];
  const render = (isParentView, turnedIn = [], extra = {}) => renderStudentBody({ studentName: 'Sam Rivera', courses: list }, 'u1', { ...DEFAULT_SETTINGS },
    { turnedIn, done: [] }, { isParentView, ...extra }).html;
  const overdue = (html) => html.slice(html.indexOf('Overdue ·'), html.indexOf('Due soon ·'));

  it('comes right after Missing and before Due soon, with the 😬 heading and a count', () => {
    const html = render(true);
    expect(html.indexOf('Missing ·')).toBeLessThan(html.indexOf('Overdue ·'));
    expect(html.indexOf('Overdue ·')).toBeLessThan(html.indexOf('Due soon ·'));
    expect(html).toMatch(/<span class="sec-emoji" aria-hidden="true">😬<\/span>Overdue · 2/);
  });

  it('keeps each item to one tight line: title, class (muted, cut short first) and how many days late, oldest first', () => {
    const html = overdue(render(true));
    expect(html).toMatch(/<div class="overdue-row" data-aid="o1"[^>]*><div class="grow overdue-line"><(?:a|span) class="item-title overdue-title"[^>]*>Lab Report<\/(?:a|span)><span class="overdue-class">Biology<\/span><span class="overdue-age" title="Due [^"]+">1 day<\/span><\/div>/);
    expect(html).toMatch(/Reading Notes<\/(?:a|span)><span class="overdue-class">Biology<\/span><span class="overdue-age" title="Due [^"]+">3 days<\/span>/);
    // Reading Notes (3 days late) before Lab Report (1 day), whatever the points.
    expect(html.indexOf('Reading Notes')).toBeLessThan(html.indexOf('Lab Report'));
  });

  it('lets parents and students mark it turned in (no mail button)', () => {
    for (const isParentView of [true, false]) {
      const html = overdue(render(isParentView));
      expect(html).not.toContain('email-teacher');
      expect(html).toMatch(/data-act="turned-in"[^>]*aria-label="Mark Lab Report as turned in"/);
    }
  });

  it('keeps a marked item in place, struck through with Undo, for parents and students', () => {
    for (const isParentView of [true, false]) {
      const html = render(isParentView, ['o1']);
      expect(overdue(html)).toMatch(/class="overdue-row marked" data-aid="o1"[^]*?data-act="undo" data-reason="turnedIn"/);
      expect(overdue(html)).toContain('Overdue · 1');
    }
  });

  it('a parent\'s marks count only on Overdue items', () => {
    // An old mark on teacher-marked Missing work changes nothing for a parent.
    const html = render(true, ['m1']);
    expect(html).toContain('Missing · 1');
    expect(html).not.toMatch(/data-aid="m1"[^>]*>[^]*?data-act="undo"/);
  });

  it('puts an Overdue chip with 😬 on the card, counting what is still unmarked', () => {
    expect(render(true)).toMatch(/<span class="stat-v">2<\/span><span class="stat-icon" aria-hidden="true"><span class="stat-hg">😬<\/span><\/span><span class="stat-l">Overdue<\/span>/);
    expect(render(true, ['o1'])).toMatch(/<span class="stat-v">1<\/span><span class="stat-icon" aria-hidden="true"><span class="stat-hg">😬<\/span><\/span><span class="stat-l">Overdue<\/span>/);
    expect(render(true, ['o1', 'o2'])).not.toContain('<span class="stat-l">Overdue</span>');
  });

  it('counts earlier Missing and Overdue work from the quarter in this week\'s progress bar', () => {
    const earlier = [{ id: 'c8', name: 'History', grade: 90, assignments: [
      { id: 'x1', title: 'Old Overdue', status: 'overdue', due: iso(-10) },
      { id: 'x2', title: 'Old Missing', status: 'missing', due: iso(-12) },
      { id: 'x3', title: 'Old Graded', status: 'graded', score: 9, maxPoints: 10, due: iso(-10) },
    ] }];
    const bar = (turnedIn) => {
      const html = renderStudentBody({ studentName: 'Sam Rivera', courses: earlier }, 'u1', { ...DEFAULT_SETTINGS }, { turnedIn, done: [] }, { isParentView: true }).html;
      return html.match(/class="wk-progress" role="img" aria-label="([^"]*)"/)[1];
    };
    expect(bar([])).toMatch(/^0 of 2 assignments, .*: 0 graded, 0 turned in, 1 missing, 1 overdue, 0 remaining$/);
    expect(bar(['x1'])).toMatch(/^1 of 2 assignments, .*: 0 graded, 1 turned in, 1 missing, 0 remaining$/);
  });

  it('is left out when nothing is overdue', () => {
    const html = renderStudentBody({ studentName: 'Sam Rivera', courses }, 'u1', { ...DEFAULT_SETTINGS }, { turnedIn: [], done: [] }, { isParentView: true }).html;
    expect(html).not.toContain('Overdue ·');
  });

  it('shows 😬 after the title of this week\'s overdue work in the opened class', () => {
    const week = (html) => html.slice(html.indexOf('week-list'));
    // Due earlier today, so it is past due and inside this week whatever the weekday.
    const today = new Date(now); today.setHours(0, 1, 0, 0);
    const c = [{ ...list[0], assignments: [{ id: 'o3', title: 'Exit Ticket', status: 'overdue', due: today.toISOString() }] }];
    const html = renderStudentBody({ studentName: 'Sam Rivera', courses: c }, 'u1', { ...DEFAULT_SETTINGS }, { turnedIn: [], done: [] },
      { isParentView: false, openClass: 'u1:c9', now: now.getTime() }).html;
    if (today.getTime() > now.getTime()) return; // just after midnight: nothing is past due yet
    expect(week(html)).toMatch(/Exit Ticket<\/[a-z]+><span class="wk-icon wk-overdue" role="img" aria-label="Overdue" title="Overdue">😬<\/span>/);
    expect(week(html)).toMatch(/data-act="turned-in"[^>]*aria-label="Mark Exit Ticket as turned in"/);
  });
});

describe('holiday logo in the header', () => {
  it('is the plain logo on an ordinary day', async () => {
    const { headLogoHtml } = await import('../../extension/src/dashboard-view.js');
    expect(headLogoHtml(null, null)).toMatch(/^<img class="head-logo" src="[^"]+" alt="" width="36" height="36">$/);
  });
  it('is the holiday picture, named on hover, near a holiday', async () => {
    const { headLogoHtml } = await import('../../extension/src/dashboard-view.js');
    const html = headLogoHtml({ slug: 'christmas', name: 'Christmas', label: 'Christmas – Dec 25' }, 'data:image/png;base64,AAA');
    expect(html).toBe('<img class="head-logo holiday" src="data:image/png;base64,AAA" alt="Christmas" title="Christmas – Dec 25" height="50">');
  });
  it('falls back to the plain logo if the picture could not be loaded', async () => {
    const { headLogoHtml } = await import('../../extension/src/dashboard-view.js');
    expect(headLogoHtml({ slug: 'christmas', name: 'Christmas', label: 'x' }, null)).toContain('class="head-logo"');
  });
});

describe('work with nothing to turn in online, and where work is turned in', () => {
  // Made-up data. Wednesday noon, so this week has past and future days.
  const WED = new Date(2026, 10, 18, 12, 0).getTime();
  const day = (n, h = 23) => new Date(2026, 10, 18 + n, h, 59).toISOString();
  const courses = [{
    id: 'p', name: 'Science', grade: 90, assignments: [
      { id: 'p1', title: 'Pond Lab', status: 'overdue', due: day(-1), noSubmissions: 'paper' },
      { id: 'p2', title: 'Cell Quiz', status: 'overdue', due: day(-2), noSubmissions: 'page' },
      { id: 'p3', title: 'Map Quiz', status: 'pending', due: day(1), noSubmissions: 'page' },
      { id: 'p4', title: 'Worksheet', status: 'pending', due: day(1), via: 'schoology' },
      { id: 'p5', title: 'Essay', status: 'pending', due: day(0), via: 'google' },
      { id: 'p6', title: 'DM: Roots', status: 'pending', due: day(1), via: 'deltamath' },
      { id: 'p7', title: 'Reading', status: 'overdue', due: day(-1), via: 'online' },
    ],
  }];
  const render = (marks = { turnedIn: [], done: [] }, openClass = null) => renderStudentBody({ studentName: 'Sam Rivera', courses }, 'u1', { ...DEFAULT_SETTINGS }, marks, { isParentView: false, now: WED, openClass }).html;

  it('past its due date it counts as done: in the progress bar (striped) and its class', () => {
    const html = render();
    expect(html).toMatch(/aria-label="2 of 7 assignments, [^:]+: 0 graded, 0 turned in, 2 done offline, 1 overdue, 4 remaining"/);
    expect(html).toContain('<span class="wk-part passed" data-tip="2 done offline" style="flex-grow:2"></span>');
    expect(html).toContain('<span class="week-label">2 of 7</span>');
    const list = render(undefined, 'u1:p');
    expect(list).toMatch(/class="wk-check on" type="button" disabled aria-label="Pond Lab: nothing to turn in online, counted as done"/);
    expect(list).toMatch(/class="wk-title done">Pond Lab/);
  });
  it("isn't Overdue or waiting on the teacher, even when marked; before its due date it's in Due soon", () => {
    const html = render({ turnedIn: [], done: ['p3'] });
    const overdue = html.slice(html.indexOf('Overdue ·'), html.indexOf('Due soon ·'));
    expect(overdue).toContain('Reading');
    expect(overdue).not.toContain('Pond Lab');
    expect(overdue).not.toContain('Cell Quiz');
    expect(html).not.toContain('Submitted, not graded yet ·');
    const due = html.slice(html.indexOf('Due soon ·'));
    expect(due).toContain('Map Quiz');
  });
  it('a letter badge says where work is turned in; none when it isn\'t online', () => {
    const html = render();
    const due = html.slice(html.indexOf('Due soon ·'), html.indexOf('Classes'));
    expect(due).toContain('<span class="via via-schoology" role="img" aria-label="Schoology assignment" title="Schoology assignment">S</span>');
    expect(due).toContain('title="Google assignment">G</span>');
    expect(due).toContain('title="DeltaMath assignment">Δ</span>');
    const map = due.slice(due.indexOf('Map Quiz'), due.indexOf('</button></div>', due.indexOf('Map Quiz')));
    expect(map).not.toContain('class="via ');
    expect(html).toMatch(/Reading[\s\S]*?title="Online assignment"><svg/);
  });
  it('Due soon: by day, online work first within a day, then by points', () => {
    const html = render();
    const due = html.slice(html.indexOf('Due soon ·'), html.indexOf('Classes'));
    // Today: Essay. Tomorrow: Worksheet and DM: Roots (badges), then Map Quiz (none).
    const order = ['Essay', 'Worksheet', 'DM: Roots', 'Map Quiz'].map((t) => due.indexOf(t));
    expect(order.every((i) => i > 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });
});


describe('Due soon rows', () => {
  const NOW = new Date(2026, 11, 2, 9, 0).getTime(); // Wed Dec 2, 9:00 am
  const at = (h, m = 0, day = 2) => new Date(2026, 11, day, h, m).toISOString();
  it('says minutes within the hour, hours within 6 hours, else Today or Tomorrow', () => {
    expect(dueSoonWhen({ due: at(9, 45) }, 'today', NOW)).toBe('45 min');
    expect(dueSoonWhen({ due: at(9, 0, 2).replace(/\.000Z$/, '.020Z') }, 'today', NOW)).toBe('1 min');
    expect(dueSoonWhen({ due: at(10, 0) }, 'today', NOW)).toBe('1 hour');
    expect(dueSoonWhen({ due: at(12, 30) }, 'today', NOW)).toBe('3 hours');
    expect(dueSoonWhen({ due: at(14, 59) }, 'today', NOW)).toBe('5 hours');
    expect(dueSoonWhen({ due: at(15, 0) }, 'today', NOW)).toBe('Today');
    expect(dueSoonWhen({ due: at(23, 59) }, 'today', NOW)).toBe('Today');
    expect(dueSoonWhen({ due: at(8, 0, 3) }, 'tomorrow', NOW)).toBe('Tomorrow');
  });
  it('keeps the day for work with only a due date, or none', () => {
    expect(dueSoonWhen({ due: '2026-12-02' }, 'today', NOW)).toBe('Today');
    expect(dueSoonWhen({}, 'tomorrow', NOW)).toBe('Tomorrow');
  });
  it('a hours-away item near midnight still within 6 hours says hours, even when due tomorrow', () => {
    const late = new Date(2026, 11, 2, 22, 0).getTime();
    expect(dueSoonWhen({ due: at(1, 30, 3) }, 'tomorrow', late)).toBe('3 hours');
  });
  it('one line each: title, then class, then when; points in the tooltip', () => {
    const cs = [{
      id: 'c9', name: 'World History Honors', grade: 90,
      assignments: [
        { id: 'x1', title: 'Map of Europe', status: 'pending', due: at(11, 30), maxPoints: 20 },
        { id: 'x2', title: 'Reading Notes', status: 'pending', due: at(20, 0, 3) },
      ],
    }];
    const { html } = renderStudentBody({ studentName: 'Sam Rivera', courses: cs }, 'u1', { ...DEFAULT_SETTINGS }, { turnedIn: [], done: [] }, { isParentView: false, now: NOW });
    const due = html.slice(html.indexOf('Due soon ·'), html.indexOf('</section>', html.indexOf('Due soon ·')));
    expect(due).toContain('title="Map of Europe · 20 pts"');
    expect(due).toMatch(/class="grow due-line"><span class="row-title due-title">Map of Europe<\/span><span class="due-class">World History Honors<\/span><\/div>/);
    expect(due).toMatch(/<span class="chip today soon" data-due="[^"]+" data-day="today">2 hours<\/span>/);
    expect(due).toMatch(/<span class="chip tomorrow"[^>]*>Tomorrow<\/span>/);
    expect(due).not.toContain('class="sub"');
  });
});

describe('Due soon labels follow the clock', () => {
  // A stand-in for the chips in the page (unit tests run without a DOM).
  function chip(due, day, text) {
    const cls = new Set(['chip', day]);
    return { dataset: { due, day }, textContent: text, classList: { toggle: (c, on) => (on ? cls.add(c) : cls.delete(c)), contains: (c) => cls.has(c) } };
  }
  const root = (chips) => ({ querySelectorAll: () => chips });
  const at = (h, m = 0, day = 2) => new Date(2026, 11, day, h, m).toISOString();
  it('counts down: Today, then hours, then minutes', () => {
    const c = chip(at(15, 0), 'today', 'Today');
    expect(tickDueSoon(root([c]), new Date(2026, 11, 2, 8, 30).getTime())).toBe(false);
    expect(c.textContent).toBe('Today');
    expect(c.classList.contains('soon')).toBe(false);
    tickDueSoon(root([c]), new Date(2026, 11, 2, 9, 30).getTime());
    expect(c.textContent).toBe('5 hours');
    expect(c.classList.contains('soon')).toBe(true);
    tickDueSoon(root([c]), new Date(2026, 11, 2, 14, 20).getTime());
    expect(c.textContent).toBe('40 min');
  });
  it('says when something has come due, so the dashboard redraws', () => {
    const c = chip(at(15, 0), 'today', '1 min');
    expect(tickDueSoon(root([c]), new Date(2026, 11, 2, 15, 0, 30).getTime())).toBe(true);
  });
  it('only timed work carries a due time on its chip', () => {
    const NOW = new Date(2026, 11, 2, 9, 0).getTime();
    const cs = [{ id: 'c9', name: 'Art', grade: 90, assignments: [
      { id: 'y1', title: 'Sketch', status: 'pending', due: at(11, 30) },
    ] }];
    const { html } = renderStudentBody({ studentName: 'Sam Rivera', courses: cs }, 'u1', { ...DEFAULT_SETTINGS }, { turnedIn: [], done: [] }, { isParentView: true, now: NOW });
    expect(html).toContain(`<span class="chip today soon" data-due="${at(11, 30)}" data-day="today">2 hours</span>`);
  });
});

describe('Hot off the press', () => {
  const NOW = new Date(2026, 11, 2, 12, 0).getTime(); // Wed Dec 2, noon
  const ago = (days) => new Date(NOW - days * 86400000).toISOString();
  const g = (id, title, score, max, days, extra = {}) => ({ id, title, status: 'graded', score, maxPoints: max, due: ago(days), ...extra });
  // A normal school month: something due every day (so no break).
  const schoolDueDates = Array.from({ length: 40 }, (_, i) => ago(i));
  function hot(assignments, settings = { schoolDueDates }) {
    const cs = [{ id: 'c1', name: 'United States History', grade: 85, assignments }];
    const { html } = renderStudentBody({ studentName: 'Sam Rivera', courses: cs }, 'u1', { ...DEFAULT_SETTINGS, ...settings }, { turnedIn: [], done: [] }, { isParentView: true, now: NOW });
    const at = html.indexOf('Hot off the press');
    return at < 0 ? '' : html.slice(at, html.indexOf('</section>', at));
  }
  it('letters by the usual scale', () => {
    expect([100, 97, 96.9, 93, 90, 87, 83, 80, 77, 73, 70, 67, 63, 60, 59.9].map(letterFor))
      .toEqual(['A+', 'A+', 'A', 'A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D', 'D-', 'F']);
  });
  it('every grade from the past 7 days, newest first, with nothing older or not yet due', () => {
    const html = hot([
      g('a', 'Old Quiz', 10, 10, 8),
      g('b', 'Middle Essay', 38, 50, 3),
      g('c', 'Fresh Test', 33, 34, 1),
      g('d', 'Low Worksheet', 5, 10, 6),
    ]);
    expect(html).not.toContain('Old Quiz');
    const order = ['Fresh Test', 'Middle Essay', 'Low Worksheet'].map((t) => html.indexOf(t));
    expect(order.every((i) => i > 0)).toBe(true);
    expect(order).toEqual([...order].sort((x, y) => x - y));
  });
  it('green at the Doing well percent, 🔥 after an A or A+, 😮 below the passing grade', () => {
    const html = hot([
      g('a', 'Fresh Test', 33, 34, 1),
      g('a2', 'Close Call', 45, 50, 1),
      g('b', 'Good Essay', 42, 50, 2),
      g('c', 'Middle Essay', 38, 50, 3),
      g('d', 'Low Worksheet', 5, 10, 4),
    ]);
    const row = (t) => html.split('<div class="row hot-row"').find((r) => r.includes(`>${t}<`)) || '';
    expect(row('Fresh Test')).toContain('<span class="row-title hot-title good">Fresh Test</span>');
    expect(row('Fresh Test')).toContain('<span class="hot-grade">33/34 A+ 🔥 97%</span>');
    expect(row('Close Call')).toContain('<span class="hot-grade">45/50 A- 90%</span>');
    expect(row('Good Essay')).toContain('<span class="row-title hot-title good">Good Essay</span>');
    expect(row('Good Essay')).toContain('42/50 B 84%');
    expect(row('Middle Essay')).toContain('<span class="row-title hot-title">Middle Essay</span>');
    expect(row('Middle Essay')).toContain('38/50 C 76%');
    expect(row('Low Worksheet')).toContain('<span class="row-title hot-title">Low Worksheet</span>');
    expect(row('Low Worksheet')).toContain('<span class="hot-grade low">5/10 F 😮 50%</span>');
    expect(html).not.toContain('hot-icon');
    expect(html).not.toContain('✨');
  });
  it('follows the family rules; letter-only grades and extra credit too', () => {
    expect(gradeTier({ status: 'graded', score: 82, maxPoints: 100 }, { ...DEFAULT_SETTINGS, doingWellPercent: 85 })).toBe('');
    expect(gradeTier({ status: 'graded', score: 77, maxPoints: 100 }, { ...DEFAULT_SETTINGS, gradeThreshold: 80, doingWellPercent: 75 })).toBe('low');
    expect(gradeTier({ status: 'graded', letterGrade: 'A-' }, DEFAULT_SETTINGS)).toBe('good');
    expect(gradeTier({ status: 'graded', letterGrade: 'B+' }, DEFAULT_SETTINGS)).toBe('good');
    expect(gradeTier({ status: 'graded', letterGrade: 'D' }, DEFAULT_SETTINGS)).toBe('low');
    expect(fullGradeText({ status: 'graded', letterGrade: 'A+' })).toBe('A+ 🔥');
    expect(fullGradeText({ status: 'graded', letterGrade: 'A-' })).toBe('A-');
    expect(fullGradeText({ status: 'graded', letterGrade: 'D' }, { low: true })).toBe('D 😮');
  });
  it('replaces Doing well and Not so good', () => {
    const cs = [{ id: 'c1', name: 'Art', grade: 85, assignments: [g('a', 'Sketch', 10, 10, 1), g('b', 'Collage', 3, 10, 1)] }];
    const { html } = renderStudentBody({ studentName: 'Sam Rivera', courses: cs }, 'u1', { ...DEFAULT_SETTINGS }, { turnedIn: [], done: [] }, { isParentView: true, now: NOW });
    expect(html).not.toContain('Doing well</h2>');
    expect(html).not.toContain('Not so good');
    expect(html).toContain('🌶️🏋️</span>Hot off the press</h2>');
  });
});

describe('section order', () => {
  it('Hot off the press comes right before Classes', () => {
    const NOW = new Date(2026, 11, 2, 12, 0).getTime();
    const ago = (d) => new Date(NOW - d * 86400000).toISOString();
    const cs = [{ id: 'c1', name: 'Art', grade: 90, assignments: [
      { id: 'a', title: 'Sketch', status: 'graded', score: 10, maxPoints: 10, due: ago(1) },
      { id: 'b', title: 'Collage', status: 'pending', due: new Date(NOW + 3 * 3600000).toISOString() },
    ] }];
    const { html } = renderStudentBody({ studentName: 'Sam Rivera', courses: cs }, 'u1', { ...DEFAULT_SETTINGS }, { turnedIn: [], done: [] }, { isParentView: true, now: NOW });
    const at = ['Due soon ·', 'Hot off the press', '</span>Classes</h2>'].map((t) => html.indexOf(t));
    expect(at.every((i) => i > 0)).toBe(true);
    expect(at).toEqual([...at].sort((x, y) => x - y));
  });
});

describe('Hot off the press: dates and tooltip', () => {
  const NOW = new Date(2026, 11, 2, 12, 0).getTime(); // Wed Dec 2, noon
  const ago = (d) => new Date(NOW - d * 86400000).toISOString();
  const schoolDueDates = Array.from({ length: 40 }, (_, i) => ago(i));
  const g = (id, title, days, extra = {}) => ({ id, title, status: 'graded', score: 9, maxPoints: 10, due: ago(days), ...extra });
  function hot(assignments) {
    const cs = [{ id: 'c1', name: 'United States History', grade: 85, assignments }];
    const { html } = renderStudentBody({ studentName: 'Sam Rivera', courses: cs }, 'u1', { ...DEFAULT_SETTINGS, schoolDueDates }, { turnedIn: [], done: [] }, { isParentView: true, now: NOW });
    const at = html.indexOf('Hot off the press');
    return at < 0 ? '' : html.slice(at, html.indexOf('</section>', at));
  }
  it('says how long ago: Today, Yesterday, 3 days ago', () => {
    expect(daysAgoLabel(new Date(2026, 11, 2, 8, 0), NOW)).toBe('Today');
    expect(daysAgoLabel(new Date(2026, 11, 1, 23, 0), NOW)).toBe('Yesterday');
    expect(daysAgoLabel(new Date(2026, 10, 29, 9, 0), NOW)).toBe('3 days ago');
  });
  it('newest first by due date, with how long ago it was due', () => {
    const html = hot([g('a', 'Older Quiz', 4), g('b', 'Today Quiz', 0.1), g('c', 'Middle Quiz', 2)]);
    const order = ['Today Quiz', 'Middle Quiz', 'Older Quiz'].map((t) => html.indexOf(`>${t}<`));
    expect(order.every((i) => i > 0)).toBe(true);
    expect(order).toEqual([...order].sort((x, y) => x - y));
    const row = (t) => html.split('<div class="row hot-row"').find((r) => r.includes(`>${t}<`)) || '';
    expect(row('Today Quiz')).toContain('<span class="hot-age">Today</span>');
    expect(row('Middle Quiz')).toContain('<span class="hot-age">2 days ago</span>');
    expect(row('Older Quiz')).toContain('<span class="hot-age">4 days ago</span>');
  });
  it('the tooltip has the whole title, the points and the due date', () => {
    const html = hot([g('a', 'A Very Long Assignment Title About the Constitution', 3)]);
    expect(html).toMatch(/data-tip-title="A Very Long Assignment Title About the Constitution" data-tip="10 pts · Due [A-Z][a-z]{2} \d+"/);
    expect(html).not.toMatch(/ title="A Very Long/);
  });
});

describe('Submitted, not graded yet', () => {
  it('shows just the date in parentheses, not "Due" and the date', () => {
    const NOW = new Date(2026, 11, 2, 12, 0).getTime();
    const cs = [{ id: 'c1', name: 'Art', grade: 90, assignments: [
      { id: 'w', title: 'Old Report', status: 'pending', submitted: true, maxPoints: 20, due: new Date(2026, 10, 18, 23, 59).toISOString() },
    ] }];
    const { html } = renderStudentBody({ studentName: 'Sam Rivera', courses: cs }, 'u1', { ...DEFAULT_SETTINGS }, { turnedIn: [], done: [] }, { isParentView: true, now: NOW });
    const waiting = html.slice(html.indexOf('Submitted, not graded yet ·'));
    expect(waiting).toContain('Old Report');
    expect(waiting).toContain('<span class="compact-course">(Nov 18 · 20 pts)</span>');
    expect(waiting).not.toContain('Due Nov 18');
  });
});

describe('Due soon names the day past tomorrow', () => {
  const SUN = new Date(2026, 11, 13, 12, 0).getTime(); // Sun Dec 13, noon
  const at = (day, h, m) => new Date(2026, 11, day, h, m).toISOString();
  it('dueDayLabel: Today, Tomorrow, else the short weekday', () => {
    expect(dueDayLabel(at(13, 18, 0), SUN)).toBe('Today');
    expect(dueDayLabel(at(14, 23, 59), SUN)).toBe('Tomorrow');
    expect(dueDayLabel(at(15, 23, 59), SUN)).toBe('Tue');
    expect(dueDayLabel('2026-12-15', SUN)).toBe('Tue');
    expect(dueDayLabel('', SUN)).toBe('Tomorrow');
  });
  it('dueSoonWhen on Sunday: Monday is Tomorrow, Tuesday is Tue', () => {
    expect(dueSoonWhen({ due: at(14, 23, 59) }, 'tomorrow', SUN)).toBe('Tomorrow');
    expect(dueSoonWhen({ due: at(15, 23, 59) }, 'tomorrow', SUN)).toBe('Tue');
    expect(dueSoonWhen({ due: '2026-12-15' }, 'tomorrow', SUN)).toBe('Tue');
  });
  it('the dashboard shows Tuesday work on Sunday, chipped Tue', () => {
    const cs = [{ id: 'c1', name: 'History', grade: 90, assignments: [{ id: 't1', title: 'Unit Test', status: 'pending', due: at(15, 23, 59) }] }];
    const { html } = renderStudentBody({ studentName: 'Sam Rivera', courses: cs }, 'u1', { ...DEFAULT_SETTINGS }, { turnedIn: [], done: [] }, { isParentView: false, now: SUN });
    expect(html).toContain('Due soon · 1');
    expect(html).toMatch(/<span class="chip tomorrow"[^>]*>Tue<\/span>/);
  });
});

describe('Due soon keeps the days in order', () => {
  it('on Sunday lists Monday work above Tuesday work, whatever the points', () => {
    const SUN = new Date(2026, 11, 13, 12, 0).getTime();
    const at = (day) => new Date(2026, 11, day, 23, 59).toISOString();
    const cs = [{ id: 'c1', name: 'History', grade: 90, assignments: [
      { id: 'big', title: 'Big Tuesday Test', status: 'pending', due: at(15), maxPoints: 100 },
      { id: 'small', title: 'Small Monday Homework', status: 'pending', due: at(14), maxPoints: 5 },
    ] }];
    const { html } = renderStudentBody({ studentName: 'Sam Rivera', courses: cs }, 'u1', { ...DEFAULT_SETTINGS }, { turnedIn: [], done: [] }, { isParentView: false, now: SUN });
    expect(html.indexOf('Small Monday Homework')).toBeGreaterThan(-1);
    expect(html.indexOf('Small Monday Homework')).toBeLessThan(html.indexOf('Big Tuesday Test'));
  });
});

describe('Tests & projects on the dashboard', () => {
  const WED = new Date(2026, 11, 9, 12, 0).getTime(); // Wed Dec 9, noon
  const at = (day, h = 8) => new Date(2026, 11, day, h, 0).toISOString();
  const categories = [{ id: 'a', title: 'Assessments' }, { id: 't', title: 'Tests' }];
  const body = (assignments) => renderStudentBody(
    { studentName: 'Sam Rivera', courses: [
      { id: 'c1', name: 'Chemistry', grade: 90, categories, assignments: assignments.filter((a) => a.c !== 'c2') },
      { id: 'c2', name: 'English', grade: 90, categories, assignments: assignments.filter((a) => a.c === 'c2') },
    ] },
    'u1', { ...DEFAULT_SETTINGS }, { turnedIn: [], done: [] }, { isParentView: false, now: WED },
  ).html;
  const item = (id, title, day, extra = {}) => ({ id, title, status: 'pending', maxPoints: 10, due: at(day), ...extra });

  it('aheadLabel: just the weekday, with the date when that weekday comes twice', () => {
    const full = (d) => new Date(2026, 11, d).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
    expect(aheadLabel(at(11), [at(11), at(15)])).toBe('Fri');
    expect(aheadLabel(at(15), [at(11), at(15)])).toBe('Tue');
    expect(aheadLabel(at(15), [at(8), at(15)])).toBe(full(15)); // two Tuesdays ahead
    expect(aheadLabel(at(15), [at(15), at(15, 14)])).toBe('Tue'); // same Tuesday
    expect(aheadLabel(at(15))).toBe('Tue');
  });

  it('dates a test when Due soon already has that weekday', () => {
    const html = body([item('w', 'Worksheet', 10), item('t', 'Unit 6 Test', 17), item('q', 'Unit 6 Quiz', 16)]);
    const ahead = html.slice(html.indexOf('Tests &amp; projects'));
    expect(ahead).toContain('>Wed</span>');
    expect(ahead).toContain(`>${new Date(2026, 11, 17).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</span>`);
  });

  it('lists what is past Due soon and tags the big work inside Due soon', () => {
    const html = body([
      item('t5', 'Unit 5 Test', 11),
      item('r5', 'Unit 5 Test Review', 10),
      item('sp', 'Persuasive Speech', 15, { c: 'c2', categoryId: 'a' }),
    ]);
    expect(html).toContain('Tests &amp; projects · 2');
    const due = html.slice(html.indexOf('Due soon'), html.indexOf('Tests &amp; projects'));
    expect(due).toContain('Unit 5 Test Review');
    expect(due).toMatch(/<span class="big-tag review">review<\/span>/);
    const ahead = html.slice(html.indexOf('Tests &amp; projects'));
    expect(ahead.indexOf('Unit 5 Test<')).toBeGreaterThan(-1);
    expect(ahead.indexOf('Unit 5 Test<')).toBeLessThan(ahead.indexOf('Persuasive Speech'));
  });

  it('lists by due date only, a review before its later test', () => {
    const html = body([item('t', 'Unit 6 Test', 16), item('sp', 'Persuasive Speech', 15, { c: 'c2', categoryId: 'a' }), item('r', 'Unit 6 Test Review', 14)]);
    const ahead = html.slice(html.indexOf('Tests &amp; projects'));
    const at = (t) => ahead.indexOf(`>${t}<`);
    expect(at('Unit 6 Test Review')).toBeGreaterThan(-1);
    expect(at('Unit 6 Test Review')).toBeLessThan(at('Persuasive Speech'));
    expect(at('Persuasive Speech')).toBeLessThan(at('Unit 6 Test'));
    expect(ahead).not.toContain('prep');
  });

  it('is hidden when nothing counts', () => {
    expect(body([item('w', 'Worksheet', 15)])).not.toContain('Tests &amp; projects');
  });
});

describe('dueSoonByDay', () => {
  it('reads a bare date as that local day', () => {
    const list = [
      { title: 'Tue bare', due: '2026-12-15', maxPoints: 100 },
      { title: 'Mon evening', due: '2026-12-14T20:00:00', maxPoints: 10 },
    ];
    expect(dueSoonByDay(list).map((a) => a.title)).toEqual(['Mon evening', 'Tue bare']);
  });
});

describe('own tasks in Due soon', () => {
  const WED = new Date(2026, 11, 9, 12, 0).getTime();
  const tasks = [{ id: 'b', name: 'Band practice', days: [1, 3, 5], time: '18:30' }, { id: 'v', name: 'Spanish vocab', days: [1, 2, 3, 4, 5] }];
  const render = (isParentView, done = [], myTasks = tasks) => renderStudentBody({ studentName: 'Sam Rivera', courses: [] }, 'u1', { ...DEFAULT_SETTINGS }, { turnedIn: [], done },
    { isParentView, now: WED, myTasks }).html;

  it('shows each on its days, with no tag, and a mark button', () => {
    const html = render(false);
    expect(html).toContain('Due soon · 2'); // once each, on its next day
    expect(html).toContain('Band practice');
    expect(html).not.toContain('big-tag mine');
    expect(html).toContain('data-aid="mine:b:2026-12-09"');
  });

  it('checks off like other work', () => {
    const html = render(false, ['mine:v:2026-12-09']);
    expect(html).toContain('Due soon · 1');
    expect(html).toMatch(/class="row due-row marked"[^>]*title="Spanish vocab"/);
  });

  it('a + button by the Due soon heading adds one, with no text link', () => {
    const html = render(false);
    expect(html).toMatch(/<h2 class="sec-h[^"]*">.*Due soon · 2<button[^>]*data-act="my-tasks"[^>]*title="Add your own task"/);
    expect(html).not.toContain('＋ Add your own task');
  });

  it('escapes a task\'s name', () => {
    const html = render(false, [], [{ id: 'x', name: '<img src=x onerror=alert(1)>', days: [0, 1, 2, 3, 4, 5, 6] }]);
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });

  it('a task turned off or past its end date stays out of Due soon', () => {
    const all = render(false, [], [
      { id: 'a', name: 'Off task', days: [3], off: true },
      { id: 'b', name: 'Ended task', days: [3], until: '2026-12-08' },
      { id: 'c', name: 'On task', days: [3] },
    ]);
    // Due soon only (the small calendar still shows the days before it ended).
    const html = all.slice(0, all.indexOf('mini-sec'));
    expect(html).toContain('On task');
    expect(html).not.toContain('Off task');
    expect(html).not.toContain('Ended task');
  });

  it('a parent sees the child\'s tasks and can tick them off, but not the school work', () => {
    const html = render(true, ['mine:v:2026-12-09']);
    expect(html).toContain('Band practice');
    expect(html).toContain('data-aid="mine:b:2026-12-09"');
    expect(html).toMatch(/class="row due-row marked"[^>]*title="Spanish vocab"/);
    expect(html).toMatch(/data-act="my-tasks" data-uid="u1"[^>]*title="Add a task for Sam"/);
  });
});

describe('the small calendar above Classes', () => {
  it('a Calendar section just above Classes: this month, an Open calendar button, and the dots', () => {
    // The quiz on a weekday of this month: the small month shows Monday to
    // Friday only, and "yesterday" is a Sunday on a Monday (or last month).
    const day = new Date(now.getFullYear(), now.getMonth(), 1, 12);
    while (day.getDay() === 0 || day.getDay() === 6) day.setDate(day.getDate() + 1);
    const quizOnWeekday = [{ ...courses[0], assignments: courses[0].assignments.map((a) => (a.id === 'g1' ? { ...a, due: day.toISOString() } : a)) }];
    const html = renderStudentBody({ studentName: 'Sam Rivera', courses: quizOnWeekday }, 'u1', { ...DEFAULT_SETTINGS }, { turnedIn: [], done: [] }, { isParentView: true }).html;
    const cal = html.indexOf('class="sec mini-sec"');
    expect(cal).toBeGreaterThan(html.indexOf('Hot off the press'));
    expect(cal).toBeLessThan(html.indexOf('>Classes<'));
    const sec = html.slice(cal, html.indexOf('</section>', cal));
    expect(sec).toContain(now.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }));
    // ‹ › then Open calendar, at the right of the heading.
    const buttons = [...sec.matchAll(/<button[^>]*data-act="([^"]+)"[^>]*>([^<]*)<\/button>/g)].map((m) => [m[1], m[2]]);
    expect(buttons).toEqual([['mini-prev', '‹'], ['mini-next', '›'], ['calendar', 'Open calendar']]);
    expect(sec).toMatch(/data-act="mini-prev" aria-label="Earlier month"/);
    expect(sec).toMatch(/data-act="mini-next" aria-label="Later month"/);
    expect(sec).toContain('class="mini-cal"');
    expect(sec).toContain('American Literature: Great Quiz (Graded)'); // for a screen reader
    expect(sec).not.toMatch(/<a |data-tip|title=/); // not links, nothing to hover
  });
  it('the month the arrows picked, and the class colors picked in Settings', () => {
    const later = new Date(now.getFullYear(), now.getMonth() + 2, 10).getTime();
    const html = renderStudentBody({ studentName: 'Sam Rivera', courses }, 'u1', { ...DEFAULT_SETTINGS }, { turnedIn: [], done: [] }, { isParentView: true, miniAnchor: later, looks: { c1: { color: 'teal' } } }).html;
    const sec = html.slice(html.indexOf('mini-sec'));
    expect(sec).toContain(`<div class="mini-month">${new Date(later).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</div>`);
    const dots = renderStudentBody({ studentName: 'Sam Rivera', courses }, 'u1', { ...DEFAULT_SETTINGS }, { turnedIn: [], done: [] }, { isParentView: true, looks: { c1: { color: 'teal' } } }).html;
    expect(dots).toMatch(/<span class="mini-dot" style="background:#14b8a6">/);
  });
  it('a custom task shows as a dot; no section when the grades could not be read', () => {
    const tasks = [{ id: 'piano', name: 'Piano', days: [0, 1, 2, 3, 4, 5, 6] }];
    const withTask = renderStudentBody({ studentName: 'Sam Rivera', courses }, 'u1', { ...DEFAULT_SETTINGS }, { turnedIn: [], done: [] }, { isParentView: false, myTasks: tasks }).html;
    expect(withTask).toContain('Custom task: Piano (Coming up)');
    const failed = renderStudentBody({ studentName: 'Sam Rivera', courses, error: 'oops' }, 'u1', { ...DEFAULT_SETTINGS }, { turnedIn: [], done: [] }, { isParentView: true }).html;
    expect(failed).not.toContain('mini-cal');
  });
});

describe('each class\'s color bar and icon in Classes', () => {
  const two = [...courses, { id: 'c2', name: '07 Band', grade: 95, assignments: [{ id: 'b1', title: 'Scales', status: 'graded', score: 10, maxPoints: 10, due: iso(-2) }] }];
  const classes = (looks) => {
    const html = renderStudentBody({ studentName: 'Sam Rivera', courses: two }, 'u1', { ...DEFAULT_SETTINGS }, { turnedIn: [], done: [] }, { isParentView: true, looks }).html;
    return [...html.matchAll(/<div class="class[^"]*" style="--bar:(#[0-9a-f]{6})">.*?<span class="class-icon" aria-hidden="true">([^<]+)<\/span><span class="class-name">([^<]+)</g)].map((m) => [m[3], m[1], m[2]]);
  };
  it('the bar in the class\'s calendar color, the icon before its name (the best guess)', () => {
    expect(classes()).toEqual([['American Literature', '#3b82f6', '📚'], ['Band', '#22c55e', '🎺']]);
  });
  it('what was picked in Settings', () => {
    expect(classes({ c2: { color: 'teal', icon: 'music' } })).toEqual([['American Literature', '#3b82f6', '📚'], ['Band', '#14b8a6', '🎵']]);
  });
});
