// my-tasks.js — a student's own repeating tasks (band practice, vocabulary
// review, reading minutes): things Schoology doesn't track. Pure: no
// browser APIs. Kept on the device, per signed-in student (storage key
// myTasks); the settings page adds and removes them (options.js).
//
// A task: { id, name, days: [0..6] (0 = Sunday), time?: 'HH:MM', until?: 'YYYY-MM-DD' }.
// Each one shows in Due soon on its days with a "mine" tag, and is checked
// off like other work (the same done marks, id "mine:<task>:<date>"). A
// missed day quietly goes away: never Overdue or Missing. Tasks don't count
// toward GO/NO-GO, the week's bar, streaks or records.

export const SCHOOL_DAYS = [1, 2, 3, 4, 5];
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const NAME_MAX = 60;

const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// normalizeTask(input, id) -> a clean task, or null when it has no name or
// no days.
export function normalizeTask(input, id) {
  const name = String((input && input.name) || '').trim().replace(/\s+/g, ' ').slice(0, NAME_MAX);
  const days = [...new Set(((input && input.days) || []).map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6))].sort((a, b) => a - b);
  if (!name || !days.length) return null;
  const task = { id: String(id), name, days };
  if (/^([01]\d|2[0-3]):[0-5]\d$/.test(String(input.time || ''))) task.time = input.time;
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(input.until || ''))) task.until = input.until;
  return task;
}

// occurrences(tasks, now, until) -> Due-soon-shaped items, one per task per
// day from today up to `until` (exclusive), on the task's days and not past
// its end date. Due at its time, else at the end of the day.
export function occurrences(tasks, now, until) {
  const out = [];
  const day = new Date(now);
  day.setHours(0, 0, 0, 0);
  const end = new Date(until).getTime();
  for (; day.getTime() < end; day.setDate(day.getDate() + 1)) {
    const date = ymd(day);
    for (const t of tasks || []) {
      if (!t || !Array.isArray(t.days) || !t.days.includes(day.getDay())) continue;
      if (t.until && date > t.until) continue;
      out.push({ id: `mine:${t.id}:${date}`, title: t.name, due: `${date}T${t.time || '23:59'}:00`, mine: true, status: 'pending', courseName: '' });
    }
  }
  return out;
}

// withMyTasks(full, tasks, now, until) -> a copy of the summary with each
// task added to Due soon once, on its next day in the span (today's to
// dueToday, a later one to dueTomorrow): a daily task would otherwise fill
// Due soon with copies. Ticked off today, it stays struck through until
// tomorrow brings the next one.
// `until` is the end of Due soon's span (rules.js dueSoonEnd).
export function withMyTasks(full, tasks, now, until) {
  if (!tasks || !tasks.length) return full;
  const end = until || (() => { const d = new Date(now); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + 2); return d; })();
  const seen = new Set();
  const items = occurrences(tasks, now, end).filter((a) => {
    const task = a.id.split(':')[1];
    if (seen.has(task)) return false;
    seen.add(task);
    return true;
  });
  if (!items.length) return full;
  const today = ymd(new Date(now));
  return {
    ...full,
    dueToday: [...(full.dueToday || []), ...items.filter((a) => a.due.startsWith(today))],
    dueTomorrow: [...(full.dueTomorrow || []), ...items.filter((a) => !a.due.startsWith(today))],
  };
}

// repeatLabel(task) -> "School days", "Every day" or "Mon, Wed, Fri", with
// the time and end date when set.
export function repeatLabel(task) {
  const days = (task && task.days) || [];
  const same = (list) => list.length === days.length && list.every((d, i) => days[i] === d);
  const names = days.map((d) => new Date(2026, 10, 1 + d).toLocaleDateString(undefined, { weekday: 'short' })); // Nov 1 2026 is a Sunday
  const parts = [same(SCHOOL_DAYS) ? 'School days' : same(ALL_DAYS) ? 'Every day' : names.join(', ')];
  if (task.time) {
    const [h, m] = task.time.split(':').map(Number);
    parts.push(new Date(2026, 0, 1, h, m).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }));
  }
  if (task.until) {
    const [y, mo, d] = task.until.split('-').map(Number);
    parts.push(`until ${new Date(y, mo - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`);
  }
  return parts.join(' · ');
}
