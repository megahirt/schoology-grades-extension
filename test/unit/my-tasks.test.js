// my-tasks.test.js — own repeating tasks (src/my-tasks.js).
import { describe, it, expect } from 'vitest';
import { normalizeTask, occurrences, withMyTasks, repeatLabel, tasksFor, isExpired, moveTask, SCHOOL_DAYS } from '../../extension/src/my-tasks.js';

const at = (d, h = 12, m = 0) => new Date(2026, 11, d, h, m); // December 2026: 7 Mon … 13 Sun

describe('normalizeTask', () => {
  it('keeps a name, the days, an optional time and end date', () => {
    expect(normalizeTask({ name: '  Band practice ', days: [1, 3, 5], time: '18:30', until: '2027-01-31' }, 'id1'))
      .toEqual({ id: 'id1', name: 'Band practice', days: [1, 3, 5], time: '18:30', until: '2027-01-31' });
  });
  it('sorts and de-duplicates days, and drops a bad time or date', () => {
    expect(normalizeTask({ name: 'Vocab', days: [5, 1, 1, 9], time: '7pm', until: 'soon' }, 'x'))
      .toEqual({ id: 'x', name: 'Vocab', days: [1, 5] });
  });
  it('refuses a task with no name or no days', () => {
    expect(normalizeTask({ name: ' ', days: [1] }, 'a')).toBeNull();
    expect(normalizeTask({ name: 'Read', days: [] }, 'a')).toBeNull();
  });
  it('keeps a task turned off', () => {
    expect(normalizeTask({ name: 'Read', days: [1], off: true }, 'a')).toEqual({ id: 'a', name: 'Read', days: [1], off: true });
    expect(normalizeTask({ name: 'Read', days: [1], off: false }, 'a')).toEqual({ id: 'a', name: 'Read', days: [1] });
  });
  it('cuts a long name', () => {
    expect(normalizeTask({ name: 'x'.repeat(200), days: [1] }, 'a').name).toHaveLength(60);
  });
});

describe('occurrences', () => {
  const band = { id: 'b', name: 'Band practice', days: [1, 3, 5], time: '18:30' };
  const vocab = { id: 'v', name: 'Spanish vocab', days: SCHOOL_DAYS };
  it('lists each day from today up to the end, on the task\'s days', () => {
    // Wed Dec 9 noon, through the end of Thu (Due soon's span).
    const out = occurrences([band, vocab], at(9), at(11, 0));
    expect(out.map((o) => [o.title, o.due])).toEqual([
      ['Band practice', '2026-12-09T18:30:00'],
      ['Spanish vocab', '2026-12-09T23:59:00'],
      ['Spanish vocab', '2026-12-10T23:59:00'],
    ]);
    expect(out[0]).toMatchObject({ id: 'mine:b:2026-12-09', mine: true, status: 'pending' });
  });
  it('stops after the end date', () => {
    expect(occurrences([{ ...vocab, until: '2026-12-09' }], at(9), at(11, 0)).map((o) => o.due)).toEqual(['2026-12-09T23:59:00']);
  });
  it('none for a task turned off', () => {
    expect(occurrences([{ ...vocab, off: true }], at(9), at(11, 0))).toEqual([]);
  });
  it('none on a weekend for school days only', () => {
    expect(occurrences([vocab], at(12), at(13, 23))).toEqual([]);
  });
});

describe('withMyTasks', () => {
  it('adds each task once, on its next day: today\'s to dueToday, a later one to dueTomorrow', () => {
    const full = { dueToday: [{ id: 1, title: 'Worksheet' }], dueTomorrow: [] };
    const tasks = [{ id: 'v', name: 'Vocab', days: SCHOOL_DAYS }, { id: 'b', name: 'Band', days: [4] }];
    const out = withMyTasks(full, tasks, at(9), at(11, 0));
    expect(out.dueToday.map((a) => a.title)).toEqual(['Worksheet', 'Vocab']);
    expect(out.dueTomorrow.map((a) => [a.title, a.due])).toEqual([['Band', '2026-12-10T23:59:00']]);
    expect(full.dueToday).toHaveLength(1);
  });
  it('on a Friday, a Monday-only task shows as Monday\'s (Due soon runs to the next school day)', () => {
    const fri = at(11);
    const mon = new Date(2026, 11, 15, 0, 0); // dueSoonEnd: through Monday
    const out = withMyTasks({ dueToday: [], dueTomorrow: [] }, [{ id: 'm', name: 'Lab prep', days: [1] }], fri, mon);
    expect(out.dueToday).toEqual([]);
    expect(out.dueTomorrow.map((a) => a.due)).toEqual(['2026-12-14T23:59:00']);
  });
  it('is the same summary with no tasks', () => {
    const full = { dueToday: [], dueTomorrow: [] };
    expect(withMyTasks(full, [], at(9))).toBe(full);
  });
});

describe('repeatLabel', () => {
  it('names the common repeats, else the days', () => {
    expect(repeatLabel({ days: [1, 2, 3, 4, 5] })).toBe('School days');
    expect(repeatLabel({ days: [0, 1, 2, 3, 4, 5, 6] })).toBe('Every day');
    expect(repeatLabel({ days: [1, 3, 5], time: '18:30' })).toBe('Mon, Wed, Fri · 6:30 PM');
    expect(repeatLabel({ days: [6], until: '2027-01-31' }, at(9))).toBe('Sat · until Jan 31');
  });
});

describe('tasksFor', () => {
  it('is one child\'s list (a student is "self")', () => {
    const all = { self: [{ id: 'a' }], 2000001: [{ id: 'b' }] };
    expect(tasksFor(all, 'self')).toEqual([{ id: 'a' }]);
    expect(tasksFor(all, '2000001')).toEqual([{ id: 'b' }]);
    expect(tasksFor(all, 'other')).toEqual([]);
    expect(tasksFor(null, 'self')).toEqual([]);
  });
});

describe('isExpired', () => {
  it('is past its end date, not on it', () => {
    expect(isExpired({ until: '2026-12-08' }, at(9))).toBe(true);
    expect(isExpired({ until: '2026-12-09' }, at(9, 23))).toBe(false);
    expect(isExpired({}, at(9))).toBe(false);
  });
});

describe('moveTask', () => {
  const list = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  it('moves a task up or down one place', () => {
    expect(moveTask(list, 'b', -1).map((t) => t.id)).toEqual(['b', 'a', 'c']);
    expect(moveTask(list, 'b', 1).map((t) => t.id)).toEqual(['a', 'c', 'b']);
    expect(list.map((t) => t.id)).toEqual(['a', 'b', 'c']);
  });
  it('stays put at either end, or for an unknown id', () => {
    expect(moveTask(list, 'a', -1).map((t) => t.id)).toEqual(['a', 'b', 'c']);
    expect(moveTask(list, 'c', 1).map((t) => t.id)).toEqual(['a', 'b', 'c']);
    expect(moveTask(list, 'z', 1).map((t) => t.id)).toEqual(['a', 'b', 'c']);
  });
});

describe('repeatLabel when ended', () => {
  it('says when it ended', () => {
    expect(repeatLabel({ days: [1], until: '2026-12-08' }, at(9))).toBe('Mon · ended Dec 8');
  });
});

