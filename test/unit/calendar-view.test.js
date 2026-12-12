// calendar-view.test.js — the calendar page's week and month (src/calendar-view.js).
import { describe, it, expect } from 'vitest';
import { calendarDays, calendarItems, calendarCounts, renderCalendar, shiftAnchor, dayKey } from '../../extension/src/calendar-view.js';

const at = (m, d, h = 12) => new Date(2026, m, d, h).getTime(); // 2026: Dec 7 is a Monday
const NOW = at(11, 9); // Wed Dec 9, noon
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
  it('week: a column a day, today marked, states and a tag on big work, escaped', () => {
    const html = renderCalendar({ d, marks: {}, now: NOW, view: 'week', anchor: NOW, showGrades: true });
    expect(html).toContain('class="cal week"');
    expect(html).toMatch(/class="day today"[^>]*data-day="2026-12-09"/);
    expect(html).toContain('Worksheet &lt;5&gt;');
    expect(html).toMatch(/class="ev missing"/);
    expect(html).toMatch(/class="ev done"[^>]*>.*Worksheet 4.*90%/s);
    expect(html).toMatch(/Chapter 4 Test<\/span><span class="tag test">test<\/span>/);
    expect(html).toContain('Math'); // tidy class name
  });
  it('hides percents when grades are hidden', () => {
    expect(renderCalendar({ d, marks: {}, now: NOW, view: 'week', anchor: NOW, showGrades: false })).not.toContain('90%');
  });
  it('month: a cell a day, with "+N more" past 3', () => {
    const many = { studentName: 'Sam', courses: [{ id: 'c', name: 'Art', assignments: [1, 2, 3, 4, 5].map((i) => ({ id: i, title: `Sketch ${i}`, due: iso(11, 14), status: 'pending' })) }] };
    const html = renderCalendar({ d: many, marks: {}, now: NOW, view: 'month', anchor: NOW });
    expect(html).toContain('class="cal month"');
    expect(html).toContain('+2 more');
    expect((html.match(/class="day[" ]/g) || []).length).toBe(35);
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
    expect(html).toMatch(/class="ev done task"/);
    expect(html).toMatch(/class="ev skipped task"/);
    expect(html).toContain('Custom task');
    expect(calendarCounts(d, {}, NOW, 'week', NOW, { tasks: [odd], done: [doneOn('2026-12-07')] })).toEqual({ done: 1, missing: 0, overdue: 0, open: 3 });
  });
});
