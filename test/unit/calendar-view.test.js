// calendar-view.test.js — the calendar page's week and month (src/calendar-view.js).
import { describe, it, expect } from 'vitest';
import { CALENDAR_CSS, PRINT_PAGE, printScale, calendarDays, calendarItems, calendarCounts, calendarLegend, miniMonth, renderCalendar, shiftAnchor, dayKey } from '../../extension/src/calendar-view.js';

const at = (m, d, h = 12) => new Date(2026, m, d, h).getTime(); // 2026: Dec 7 is a Monday
const NOW = at(11, 9); // Wed Dec 9, noon
// One item on the calendar, by its title: its classes and its mark (icon or emoji).
function ev(html, title) {
  const m = new RegExp(`<(?:a|div) class="(ev [^"]*)"[^>]*>(?:<span class="ev-box" aria-hidden="true"></span>)?(?:<span class="ev-mark"[^>]*>([^<]*|<img[^>]*>)</span>)?<span class="ev-title">${title}<`).exec(html);
  return m ? { cls: m[1], mark: m[2] || '' } : null;
}
const iso = (m, d, h = 23, min = 59) => `2026-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}T${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}:00`;

describe('calendarDays', () => {
  it('week: Monday to Sunday around the day', () => {
    const days = calendarDays('week', NOW);
    expect(days.map(dayKey)).toEqual(['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13']);
  });
  it('month: whole weeks from the Monday before the 1st to the Sunday after the last', () => {
    const days = calendarDays('month', NOW);
    expect(dayKey(days[0])).toBe('2026-11-30');
    expect(dayKey(days.at(-1))).toBe('2027-01-03');
    expect(days).toHaveLength(35);
  });
});

describe('shiftAnchor', () => {
  it('moves a week or a month', () => {
    expect(dayKey(shiftAnchor('week', NOW, -1))).toBe('2026-12-02');
    expect(dayKey(shiftAnchor('month', at(0, 31), 1))).toBe('2026-02-28');
  });
});

describe('calendarItems', () => {
  const course = {
    id: 'c1', name: 'Math', categories: [{ id: 'k', title: 'Tests' }],
    assignments: [
      { id: 1, title: 'Worksheet 4', due: iso(11, 7), status: 'graded', score: 9, maxPoints: 10 },
      { id: 2, title: 'Worksheet 5', due: iso(11, 8), status: 'missing' },
      { id: 3, title: 'Practice', due: iso(11, 8, 8), status: 'pending' },
      { id: 4, title: 'Chapter 4', due: iso(11, 11), status: 'pending', categoryId: 'k' },
      { id: 5, title: 'Skip me', due: iso(11, 10), status: 'excused' },
      { id: 6, title: 'Turned in', due: iso(11, 8, 9), status: 'pending' },
    ],
  };
  it('puts each piece of work on its day with where it stands, excused work left out', () => {
    const map = calendarItems([course], { turnedIn: ['6'] }, NOW, calendarDays('week', NOW));
    const pick = (k) => (map.get(k) || []).map((i) => [i.a.title, i.state, i.kind]);
    expect(pick('2026-12-07')).toEqual([['Worksheet 4', 'graded', null]]);
    expect(pick('2026-12-08')).toEqual([['Practice', 'overdue', null], ['Turned in', 'turnedIn', null], ['Worksheet 5', 'missing', null]]);
    expect(pick('2026-12-10')).toEqual([]);
    expect(pick('2026-12-11')).toEqual([['Chapter 4', 'open', 'test']]);
  });
});

describe('renderCalendar', () => {
  const d = { studentName: 'Sam Rivera', courses: [{ id: 'c1', name: '07 Math', assignments: [
    { id: 1, title: 'Worksheet 4', due: iso(11, 7), status: 'graded', score: 9, maxPoints: 10 },
    { id: 2, title: 'Worksheet <5>', due: iso(11, 8), status: 'missing' },
    { id: 4, title: 'Chapter 4 Test', due: iso(11, 11), status: 'pending' },
  ] }] };
  it('week: a column a day, today marked, escaped; no class names on the items', () => {
    const html = renderCalendar({ d, marks: {}, now: NOW, view: 'week', anchor: NOW, showGrades: true });
    expect(html).toContain('class="cal week"');
    expect(html).toMatch(/class="day today"[^>]*data-day="2026-12-09"/);
    expect(html).toContain('Worksheet &lt;5&gt;');
    expect(html).not.toContain('ev-sub');
    expect(html.replace(/title="[^"]*"/g, '')).not.toContain('Math'); // the class is in the key (and the hover), not on the item
    expect(html).not.toContain('class="tag');
  });
  it('each item is its class\'s color; done work is struck through, with no ✓', () => {
    const html = renderCalendar({ d, marks: {}, now: NOW, view: 'week', anchor: NOW });
    expect(ev(html, 'Worksheet 4')).toEqual({ cls: 'ev done c0', mark: '' });
    expect(html).not.toContain('✓');
    const two = { studentName: 'Sam', courses: [d.courses[0], { id: 'c2', name: 'Art', grade: 90, assignments: [{ id: 9, title: 'Sketch', due: iso(11, 10), status: 'pending' }] }] };
    expect(ev(renderCalendar({ d: two, now: NOW, view: 'week', anchor: NOW }), 'Sketch').cls).toBe('ev open c1');
  });
  it('missing work has Schoology\'s Missing icon and overdue work 😬; tests and projects are their own (text) color', () => {
    const late = { studentName: 'Sam', courses: [{ id: 'c', name: 'Art', grade: 90, assignments: [
      { id: 1, title: 'Sketch', due: iso(11, 8), status: 'pending' },
      { id: 2, title: 'Diorama Project', due: iso(11, 11), status: 'pending' },
      { id: 3, title: 'Color wheel', due: iso(11, 8, 9), status: 'missing' },
      { id: 4, title: 'Unit Test', due: iso(11, 10), status: 'pending' },
    ] }] };
    const html = renderCalendar({ d: late, now: NOW, view: 'week', anchor: NOW });
    expect(ev(html, 'Sketch')).toEqual({ cls: 'ev overdue c0', mark: '😬' });
    expect(ev(html, 'Color wheel').mark).toMatch(/^<img class="missing-icon"/);
    expect(ev(html, 'Color wheel').cls).toBe('ev missing c0');
    expect(ev(html, 'Diorama Project')).toEqual({ cls: 'ev open project c0', mark: '' });
    expect(ev(html, 'Unit Test')).toEqual({ cls: 'ev open test c0', mark: '' });
  });
  it('a color picked in Settings: the item takes that color\'s class', () => {
    const d2 = { courses: [{ id: 'z', name: 'Art', grade: 90, assignments: [{ id: 9, title: 'Teal one', due: iso(11, 8), status: 'pending' }] }] };
    const html = renderCalendar({ d: d2, now: NOW, view: 'week', anchor: NOW, looks: { z: { color: 'teal' } } });
    expect(ev(html, 'Teal one').cls).toBe('ev overdue c6');
  });
  it('a missing or overdue item is red, whatever its class: that rule comes last', () => {
    const at = (sel) => CALENDAR_CSS.indexOf(sel);
    expect(at('.ev.missing .ev-title')).toBeGreaterThan(at('.c9 {'));
    expect(at('.ev.missing .ev-title')).toBeGreaterThan(at('.ev.test, .key.test'));
  });
  it('an item isn\'t filled: its class color is only the left bar, the text is black', () => {
    expect(CALENDAR_CSS).toContain('.c0 { background: #fff; border-left: 4px solid #3b82f6; }');
    expect(CALENDAR_CSS).toContain('.c2 { background: #fff; border-left: 4px solid #f59e0b; }');
    expect(CALENDAR_CSS).toContain('.ctask { background: #fff; border-left: 4px solid #9ca3af; }');
    expect(CALENDAR_CSS).not.toMatch(/\.c\d \{[^}]*color:/);
  });
  it('tests and projects have their own fill, the same in the key, whatever the class', () => {
    expect(CALENDAR_CSS).toContain('.ev.test, .key.test { background: #e9d5ff; }');
    expect(CALENDAR_CSS).toContain('.ev.project, .key.project { background: #bfdbfe; }');
    expect(CALENDAR_CSS).not.toMatch(/\.ev\.test\.c\d/);
    // After the class rules, so the fill wins over the class's white.
    expect(CALENDAR_CSS.indexOf('.ev.test, .key.test')).toBeGreaterThan(CALENDAR_CSS.indexOf('.c9 {'));
  });
  it('on a phone the month\'s dots are the class border colors, as on the dashboard\'s small month', () => {
    const phone = CALENDAR_CSS.slice(CALENDAR_CSS.indexOf('@media screen and (max-width: 760px)'));
    expect(phone).toContain('html:not(.printing) .month .ev.c0 { background: #3b82f6; }');
    expect(phone).toContain('html:not(.printing) .month .ev.c9 { background: #06b6d4; }');
    expect(phone).toContain('html:not(.printing) .month .ev.ctask { background: #9ca3af; }');
    expect(phone).not.toContain('filter');
    // Red for missing or overdue comes after, so it wins.
    expect(phone.indexOf('.month .ev.missing')).toBeGreaterThan(phone.indexOf('.month .ev.ctask'));
  });
  it('graded work has the emoji Hot off the press uses: 🔥 for an A, 😮 below passing, 🚀 for extra credit', () => {
    const graded = { studentName: 'Sam', courses: [{ id: 'c', name: 'Art', assignments: [
      { id: 1, title: 'Great', due: iso(11, 7), status: 'graded', score: 98, maxPoints: 100 },
      { id: 2, title: 'Rough', due: iso(11, 7, 10), status: 'graded', score: 40, maxPoints: 100 },
      { id: 3, title: 'Bonus', due: iso(11, 7, 11), status: 'graded', score: 5, maxPoints: 0 },
      { id: 4, title: 'Fine', due: iso(11, 7, 12), status: 'graded', score: 80, maxPoints: 100 },
    ] }] };
    const settings = { gradeThreshold: 70, doingWellPercent: 90 };
    const html = renderCalendar({ d: graded, now: NOW, view: 'week', anchor: NOW, settings });
    const chunk = (t) => html.split('class="ev ').find((c) => c.includes(`>${t}<`)) || '';
    expect(chunk('Great')).toMatch(/<span class="ev-grade">🔥 98%<\/span>/); // next to the grade
    expect(chunk('Rough')).toMatch(/<span class="ev-grade">😮 40%<\/span>/);
    expect(chunk('Rough')).toContain('😮');
    expect(chunk('Bonus')).toContain('🚀');
    expect(chunk('Fine')).not.toMatch(/🔥|😮|🚀/);
    expect(chunk('Fine')).not.toContain('ev-mark'); // no ✓
    // Hidden grades hide the 🔥 and 😮 too.
    const hidden = renderCalendar({ d: graded, now: NOW, view: 'week', anchor: NOW, settings, showGrades: false });
    expect(hidden).not.toMatch(/🔥|😮/);
  });
  it('hides percents when grades are hidden', () => {
    expect(renderCalendar({ d, marks: {}, now: NOW, view: 'week', anchor: NOW, showGrades: false })).not.toContain('90%');
  });
  it('month: a cell a day, with "+N more" past 3', () => {
    const many = { studentName: 'Sam', courses: [{ id: 'c', name: 'Art', grade: 90, assignments: [1, 2, 3, 4, 5].map((i) => ({ id: i, title: `Sketch ${i}`, due: iso(11, 14), status: 'pending' })) }] };
    const html = renderCalendar({ d: many, marks: {}, now: NOW, view: 'month', anchor: NOW });
    expect(html).toContain('class="cal month"');
    expect(html).toContain('+2 more');
    expect((html.match(/class="day[" ]/g) || []).length).toBe(25); // Monday to Friday, 5 weeks
  });
});

describe('Monday to Friday, and a narrow Weekend strip only when the weekend has work', () => {
  const weekday = { studentName: 'Sam', courses: [{ id: 'c', name: 'Art', grade: 90, assignments: [{ id: 1, title: 'Sketch', due: iso(11, 9), status: 'pending' }] }] };
  const satWork = { studentName: 'Sam', courses: [{ id: 'c', name: 'Art', grade: 90, assignments: [
    { id: 1, title: 'Sketch', due: iso(11, 9), status: 'pending' },
    { id: 2, title: 'Weekend read', due: iso(11, 12), status: 'pending' },
  ] }] };
  const dayKeys = (html) => [...html.matchAll(/class="day[^"]*" data-day="([^"]+)"/g)].map((m) => m[1]);
  it('week: just Monday to Friday when the weekend is empty', () => {
    const html = renderCalendar({ d: weekday, now: NOW, view: 'week', anchor: NOW });
    expect(dayKeys(html)).toEqual(['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11']);
    expect(html).not.toContain('weekend');
    expect(html).toContain('<div class="grid">');
  });
  it('week: a Weekend strip after Friday, Saturday over Sunday, when there\'s weekend work', () => {
    const html = renderCalendar({ d: satWork, now: NOW, view: 'week', anchor: NOW });
    expect(dayKeys(html)).toEqual(['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13']);
    expect(html).toContain('<div class="grid with-weekend">');
    expect(html).toMatch(/<div class="weekend-strip"><div class="weekend-head">Weekend<\/div><div class="day weekend[^"]*" data-day="2026-12-12">.*Weekend read.*<div class="day weekend[^"]*" data-day="2026-12-13">/);
    expect(html).not.toMatch(/data-day="2026-12-13">.*Nothing due/); // an empty weekend day says nothing
  });
  it('month: weekday columns; a Weekend column (every week) when any weekend in it has work', () => {
    const plain = renderCalendar({ d: weekday, now: NOW, view: 'month', anchor: NOW });
    expect(plain.match(/<div class="dow">/g)).toHaveLength(5);
    expect(plain).not.toContain('weekend');
    const html = renderCalendar({ d: satWork, now: NOW, view: 'month', anchor: NOW });
    expect([...html.matchAll(/<div class="dow[^"]*">([^<]*)</g)].map((m) => m[1]).at(-1)).toBe('Weekend');
    expect(html.match(/class="weekend-strip"/g)).toHaveLength(5);
    expect(html).toContain('<div class="grid with-weekend">');
  });
  it('the strip is about a third of a day wide', () => {
    expect(CALENDAR_CSS).toContain('.cal .with-weekend { grid-template-columns: repeat(5, minmax(0, 1fr)) minmax(0, 0.3fr); }');
    expect(CALENDAR_CSS).toContain('.cal .grid, .cal .dows { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr));');
  });
});

describe('custom tasks on the calendar', () => {
  const MADE = new Date(2026, 11, 1).getTime(); // the task was added Tue Dec 1
  const vocab = { id: `t${MADE.toString(36)}`, name: 'Vocab review', days: [1, 2, 3, 4, 5] };
  const days = calendarDays('week', NOW); // Dec 7–13; today Wed Dec 9
  const pick = (map) => [...map.entries()].map(([k, list]) => [k, list.map((i) => [i.a.title, i.state])]).filter(([, l]) => l.length);
  const doneOn = (k) => `mine:${vocab.id}:${k}`;

  it('shows each day the task falls on: ticked-off days done, past days not ticked off, the rest coming up', () => {
    const map = calendarItems([], {}, NOW, days, { tasks: [vocab], done: [doneOn('2026-12-07')] });
    expect(pick(map)).toEqual([
      ['2026-12-07', [['Vocab review', 'done']]],
      ['2026-12-08', [['Vocab review', 'skipped']]],
      ['2026-12-09', [['Vocab review', 'open']]],
      ['2026-12-10', [['Vocab review', 'open']]],
      ['2026-12-11', [['Vocab review', 'open']]],
    ]);
  });

  it('nothing before the day it was added', () => {
    const late = { ...vocab, id: `t${new Date(2026, 11, 9, 8).getTime().toString(36)}` };
    const map = calendarItems([], {}, NOW, days, { tasks: [late] });
    expect(pick(map).map(([k]) => k)).toEqual(['2026-12-09', '2026-12-10', '2026-12-11']);
  });

  it('a task turned off or ended shows only the days it was ticked off', () => {
    const off = { ...vocab, off: true };
    expect(pick(calendarItems([], {}, NOW, days, { tasks: [off], done: [doneOn('2026-12-08')] }))).toEqual([['2026-12-08', [['Vocab review', 'done']]]]);
    const ended = { ...vocab, until: '2026-12-08' };
    expect(pick(calendarItems([], {}, NOW, days, { tasks: [ended], done: [] })).map(([k]) => k)).toEqual(['2026-12-07', '2026-12-08']);
  });

  it('a ticked-off day stays done even if the task no longer falls on that day', () => {
    const moved = { ...vocab, days: [3] }; // now Wednesdays only
    const map = calendarItems([], {}, NOW, days, { tasks: [moved], done: [doneOn('2026-12-07')] });
    expect(pick(map)).toEqual([['2026-12-07', [['Vocab review', 'done']]], ['2026-12-09', [['Vocab review', 'open']]]]);
  });

  it('draws a custom task with its own look, escaped, and counts only what was done or is coming', () => {
    const odd = { ...vocab, name: 'Read <b>20</b> min' };
    const d = { studentName: 'Sam', courses: [] };
    const html = renderCalendar({ d, now: NOW, view: 'week', anchor: NOW, tasks: [odd], taskDone: [doneOn('2026-12-07')] });
    expect(html).toContain('Read &lt;b&gt;20&lt;/b&gt; min');
    expect(html).toMatch(/class="ev done task ctask"/); // struck through, like any done work
    expect(html).toMatch(/class="ev open task ctask" title="[^"]*Not ticked off/); // like coming up
    expect(html).not.toContain('skipped');
    expect(html).toContain('Custom task');
    expect(calendarCounts(d, {}, NOW, 'week', NOW, { tasks: [odd], done: [doneOn('2026-12-07')] })).toEqual({ done: 1, missing: 0, overdue: 0, open: 3 });
  });
});

describe('calendarLegend', () => {
  const d = { courses: [{ id: 'a', name: '07 Math', grade: 90, assignments: [] }, { id: 'b', name: 'Art <2>', grade: 85, assignments: [] }] };
  it('a key entry for each class in its color with its icon, custom tasks when there are some, then the text colors', () => {
    const html = calendarLegend(d, [{ id: 't1', name: 'Piano', days: [1] }]);
    const keys = [...html.matchAll(/<span class="key ([^"]+)">(?:<span class="key-icon" aria-hidden="true">([^<]*)<\/span>)?([^<]*)<\/span>/g)].map((m) => [m[1], m[2] || '', m[3]]);
    expect(keys).toEqual([['c0', '📐', 'Math'], ['c1', '🎨', 'Art &lt;2&gt;'], ['ctask', '', 'Custom tasks'],
      ['missing', '', 'Missing / Overdue'], ['test', '', 'Test'], ['project', '', 'Project']]); // no struck-through Done
    expect(html).not.toMatch(/<img|😬|✓/);
    expect(calendarLegend(d, [])).not.toContain('Custom tasks');
  });
  it('the colors and icons picked in Settings', () => {
    const html = calendarLegend(d, [], { a: { color: 'teal', icon: 'calculus' } });
    expect(html).toContain('<span class="key c6"><span class="key-icon" aria-hidden="true">📈</span>Math</span>');
    expect(html).toContain('<span class="key c1">'); // Art keeps its turn
  });
});

describe('miniMonth (the dashboard\'s small month)', () => {
  const d = { courses: [
    { id: 'a', name: '07 Math', assignments: [
      { id: 1, title: 'Worksheet <4>', due: iso(11, 7), status: 'graded', score: 9, maxPoints: 10 },
      { id: 2, title: 'Late one', due: iso(11, 8), status: 'missing' },
      { id: 3, title: 'Next', due: iso(11, 15), status: 'pending' },
    ] },
    { id: 'b', name: 'Art', grade: 90, assignments: [
      { id: 4, title: 'Sketch', due: iso(11, 15, 10), status: 'pending' },
      ...[1, 2, 3, 4, 5].map((n) => ({ id: 10 + n, title: `Busy ${n}`, due: iso(11, 22, 8 + n), status: 'pending' })),
    ] },
  ] };
  const html = miniMonth({ d, now: NOW });
  const day = (k) => new RegExp(`<div class="([^"]*)" data-day="${k}"[^>]*>(.*?)</div>`).exec(html);
  const dots = (k) => [...(day(k)?.[2] || '').matchAll(/<span class="mini-dot" style="background:(#[0-9a-f]{6})"><\/span>/g)].map((m) => m[1]);
  it('the whole month in weeks, Monday to Friday; today and the other months\' days marked', () => {
    expect([...html.matchAll(/data-day="/g)]).toHaveLength(25);
    expect([...html.matchAll(/<div class="mini-dow">/g)]).toHaveLength(5);
    expect(html).toContain('<div class="mini-cal">');
    expect(day('2026-12-09')[1]).toContain('today');
    expect(day('2026-11-30')[1]).toContain('other');
    expect(day('2026-12-01')[1]).not.toContain('other');
  });
  it('a dot per item in its class color (the calendar\'s border shade); red when missing or overdue', () => {
    expect(dots('2026-12-07')).toEqual(['#3b82f6']); // graded Math
    expect(dots('2026-12-08')).toEqual(['#dc2626']); // missing
    expect(dots('2026-12-15')).toEqual(['#22c55e', '#3b82f6']); // by due time: Art at 10, then Math
    expect(dots('2026-12-10')).toEqual([]);
  });
  it('at most 4 dots a day, then +N', () => {
    expect(dots('2026-12-22')).toHaveLength(4);
    expect(day('2026-12-22')[2]).toContain('<span class="mini-more">+1</span>');
  });
  it('no hover text; a screen reader hears the day\'s work with each class (escaped)', () => {
    expect(html).not.toMatch(/data-tip|title=/);
    expect(day('2026-12-15')[2]).toMatch(/<span class="mini-sr">[^<]*15[^<]*: Art: Sketch \(Coming up\); Math: Next \(Coming up\)<\/span>/);
    expect(day('2026-12-07')[2]).toContain('Math: Worksheet &lt;4&gt; (Graded)');
    expect(day('2026-12-10')[2]).not.toContain('mini-sr'); // nothing that day
  });
  it('another month: its days, today still marked when shown', () => {
    const jan = miniMonth({ d, now: NOW, anchor: at(0, 15) }); // January 2026
    expect(jan).toContain('data-day="2026-01-01"');
    expect(jan).not.toContain('today');
    expect(/<div class="([^"]*)" data-day="2025-12-29"/.exec(jan)[1]).toContain('other');
  });
  it('never the weekend, even when it has work; today on a weekend isn\'t shown', () => {
    const wk = { courses: [{ id: 'a', name: 'Math', grade: 90, assignments: [
      { id: 1, title: 'Sat read', due: iso(11, 12), status: 'pending' },
      { id: 2, title: 'Fri quiz', due: iso(11, 11), status: 'pending' },
    ] }] };
    const out = miniMonth({ d: wk, now: at(11, 13) }); // today: Sunday Dec 13
    expect([...out.matchAll(/<div class="mini-dow/g)]).toHaveLength(5);
    expect([...out.matchAll(/data-day="/g)]).toHaveLength(25);
    expect(out).not.toMatch(/data-day="2026-12-1[23]"|Sat read|weekend|today/);
    expect(out).toContain('Fri quiz');
  });
  it('a color picked in Settings colors the dots', () => {
    const out = miniMonth({ d, now: NOW, looks: { a: { color: 'teal' } } });
    expect(/data-day="2026-12-07"[^>]*>.*?<span class="mini-dot" style="background:(#[0-9a-f]{6})">/.exec(out)[1]).toBe('#14b8a6');
  });
  it('custom tasks are gray dots, ticked off or not', () => {
    const tasks = [{ id: `t${at(11, 1).toString(36)}`, name: 'Piano', days: [3] }]; // Wednesdays
    const out = miniMonth({ d: { courses: [] }, now: NOW, tasks, taskDone: [`mine:${tasks[0].id}:2026-12-02`] });
    expect(out).toMatch(/data-day="2026-12-02"[^>]*>.*?Custom task: Piano \(Marked done\)/);
    expect(out).toMatch(/data-day="2026-12-09"[^>]*>.*?<span class="mini-dot" style="background:#9ca3af">/);
  });
});

describe('the same classes as the dashboard\'s Classes', () => {
  // A class with no grades at all (homeroom, a club) isn't in Classes, so it
  // isn't on the calendar, its key, or the small month, and takes no color.
  const d = { studentName: 'Sam', courses: [
    { id: 'h', name: 'Homeroom', assignments: [{ id: 1, title: 'Club form', due: iso(11, 9), status: 'pending' }] },
    { id: 'm', name: 'Math', grade: 88, assignments: [{ id: 2, title: 'Reading log', due: iso(11, 9), status: 'pending' }] },
  ] };
  it('the calendar, its counts, key and small month leave it out', () => {
    const html = renderCalendar({ d, now: NOW, view: 'week', anchor: NOW });
    expect(html).not.toContain('Club form');
    expect(ev(html, 'Reading log').cls).toBe('ev open c0'); // Math takes the first color
    expect(calendarCounts(d, {}, NOW, 'week', NOW)).toEqual({ done: 0, missing: 0, overdue: 0, open: 1 });
    expect(calendarLegend(d)).not.toContain('Homeroom');
    expect(miniMonth({ d, now: NOW })).not.toContain('Club form');
  });
});

describe('printing the calendar on one page', () => {
  it('a landscape page, colors kept', () => {
    expect(CALENDAR_CSS).toMatch(/^@page \{ size: landscape; margin: 10mm; \}$/m); // top level: Chromium ignores it inside @media
    const print = CALENDAR_CSS.slice(CALENDAR_CSS.indexOf('@media print'));
    expect(print).toContain('print-color-adjust: exact');
  });
  it('on paper the wide calendar, never the phone\'s (its rules are for screens only)', () => {
    expect(CALENDAR_CSS).not.toContain('@media (max-width');
    expect(CALENDAR_CSS).toContain('@media screen and (max-width: 760px)');
    const print = CALENDAR_CSS.slice(CALENDAR_CSS.indexOf('@media print'));
    expect(print).toMatch(/\.kids, \.views, \.nav button, #print, #close-btn \{ display: none; \}/); // on paper, without the JS
    // Nor while measuring for print in a narrow window.
    const phone = CALENDAR_CSS.slice(CALENDAR_CSS.indexOf('@media screen and (max-width: 760px)'), CALENDAR_CSS.indexOf('@media print'));
    expect(phone.match(/^ {2}[^ /$][^{]*\{/gm).every((r) => r.split(', ').every((x) => x.trim().startsWith('html:not(.printing) ')))).toBe(true);
  });
  it('while printing: the buttons hidden, the page as wide as the paper', () => {
    expect(CALENDAR_CSS).toMatch(/html\.printing [^{]*#print[^{]*\{ display: none; \}/);
    expect(CALENDAR_CSS).toMatch(/html\.printing [^{]*#close-btn[^{]*\{ display: none; \}/);
    expect(CALENDAR_CSS).toMatch(/html\.printing [^{]*\.views[^{]*\{ display: none; \}/);
    expect(CALENDAR_CSS).toContain(`html.printing body { width: ${PRINT_PAGE.width}px;`);
  });
  it('shrinks what doesn\'t fit, never grows it', () => {
    expect(printScale({ width: PRINT_PAGE.width, height: PRINT_PAGE.height / 2 })).toBe(1);
    expect(printScale({ width: PRINT_PAGE.width, height: PRINT_PAGE.height * 2 })).toBe(0.5);
    expect(printScale({ width: PRINT_PAGE.width * 4, height: 10 })).toBe(0.25);
    expect(printScale({ width: 0, height: 0 })).toBe(1);
  });
});

describe('a month leaves off a week whose Monday to Friday are all another month', () => {
  // November 2026 starts on a Sunday: Oct 26–30 are all October.
  const NOV = at(10, 15);
  const d = { studentName: 'Sam', courses: [{ id: 'c', name: 'Art', grade: 90, assignments: [
    { id: 1, title: 'October one', due: iso(9, 27), status: 'pending' },
    { id: 2, title: 'November one', due: iso(10, 3), status: 'pending' },
  ] }] };
  const keys = (html) => [...html.matchAll(/data-day="([^"]+)"/g)].map((m) => m[1]);
  it('the calendar page: the row starts Nov 2, and its October work isn\'t counted', () => {
    const html = renderCalendar({ d, now: NOV, view: 'month', anchor: NOV });
    expect(keys(html)[0]).toBe('2026-11-02');
    expect(html).not.toContain('October one');
    expect(calendarCounts(d, {}, NOV, 'month', NOV)).toEqual({ done: 0, missing: 0, overdue: 1, open: 0 }); // Nov 3 only
  });
  it('the small month too', () => {
    const html = miniMonth({ d, now: NOV, anchor: NOV });
    expect(keys(html)[0]).toBe('2026-11-02');
    expect(keys(html)).toHaveLength(25);
  });
  it('a week with even one weekday this month stays, grayed days and all', () => {
    const dec = renderCalendar({ d, now: NOW, view: 'month', anchor: NOW }); // Dec 1 is a Tuesday
    expect(keys(dec)[0]).toBe('2026-11-30');
  });
  it('kept when the 1st falls on a weekend with work on it (the Weekend strip shows it)', () => {
    const sun = { studentName: 'Sam', courses: [{ id: 'c', name: 'Art', grade: 90, assignments: [{ id: 3, title: 'Sunday the 1st', due: iso(10, 1), status: 'pending' }] }] };
    const html = renderCalendar({ d: sun, now: NOV, view: 'month', anchor: NOV });
    expect(keys(html)[0]).toBe('2026-10-26');
    expect(html).toContain('Sunday the 1st');
  });
});

describe('missing and overdue work is filled light red', () => {
  it('the item and its key chip, over a test\'s or project\'s fill (that rule comes after)', () => {
    expect(CALENDAR_CSS).toContain('.ev.missing, .ev.overdue, .key.missing { background: #fee2e2; }');
    expect(CALENDAR_CSS.indexOf('.ev.missing, .ev.overdue, .key.missing { background')).toBeGreaterThan(CALENDAR_CSS.indexOf('.ev.project, .key.project {'));
    expect(CALENDAR_CSS).not.toContain('.key.done');
  });
});

describe('printing: a box to tick by hand before each piece of work not done yet', () => {
  const d = { studentName: 'Sam', courses: [{ id: 'c', name: 'Art', grade: 90, assignments: [
    { id: 1, title: 'Graded one', due: iso(11, 7), status: 'graded', score: 9, maxPoints: 10 },
    { id: 2, title: 'Missing one', due: iso(11, 8), status: 'missing' },
    { id: 3, title: 'Late one', due: iso(11, 8, 9), status: 'pending' },
    { id: 4, title: 'Coming one', due: iso(11, 10), status: 'pending' },
    { id: 5, title: 'Marked one', due: iso(11, 10, 9), status: 'pending' },
  ] }] };
  const html = renderCalendar({ d, marks: { turnedIn: ['5'] }, now: NOW, view: 'week', anchor: NOW });
  const box = (t) => new RegExp(`<span class="ev-box" aria-hidden="true"></span>(?:<span class="ev-mark"[^>]*>(?:[^<]|<img[^>]*>)*</span>)?<span class="ev-title">${t}<`).test(html);
  it('open, missing and overdue work gets one; done work doesn\'t', () => {
    expect([box('Coming one'), box('Missing one'), box('Late one')]).toEqual([true, true, true]);
    expect([box('Graded one'), box('Marked one')]).toEqual([false, false]);
  });
  it('custom tasks not ticked off yet too', () => {
    const tasks = [{ id: `t${at(11, 1).toString(36)}`, name: 'Piano', days: [1, 2, 3, 4, 5] }];
    const out = renderCalendar({ d: { courses: [] }, now: NOW, view: 'week', anchor: NOW, tasks, taskDone: [`mine:${tasks[0].id}:2026-12-07`] });
    const chunk = (k) => out.split(`data-day="${k}"`)[1].split('data-day="')[0];
    expect(chunk('2026-12-07')).not.toContain('ev-box');
    expect(chunk('2026-12-10')).toContain('ev-box');
  });
  it('only on paper (and while measuring for print)', () => {
    expect(CALENDAR_CSS).toMatch(/^\.ev-box \{ display: none;/m);
    const print = CALENDAR_CSS.slice(CALENDAR_CSS.indexOf('@media print'));
    expect(print).toMatch(/\.ev-box \{ display: inline-block;[^}]*border: 1\.5px solid/);
    expect(CALENDAR_CSS).toMatch(/html\.printing \.ev-box \{ display: inline-block;/);
  });
});

describe('the same icons and colors as Settings and the dashboard', () => {
  it('class names are tidied once, not twice ("BPL PE Health" is PE, not Health)', () => {
    const d = { courses: [
      { id: 'h', name: 'BPL PE Health', grade: 90, assignments: [] },
      { id: 'w', name: 'BPL PE Weights', grade: 90, assignments: [] },
    ] };
    const html = calendarLegend(d);
    expect(html).toContain('<span class="key c0"><span class="key-icon" aria-hidden="true">🏃</span>PE Health</span>');
  });
});
