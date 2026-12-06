// big-work.js — tells tests, projects and test reviews from ordinary work,
// for the dashboard's Tests & projects section (SPEC: Tests & projects).
// Grade data only: the assignment's title and its grading category's title.
// Whole words, any case, with plurals ("Tests (45%)", "Quizzes", "essays").

const TEST_WORDS = /\b(tests?|quiz(?:zes)?|exams?|midterms?)\b/i;
const PROJECT_CATEGORY = /\b(projects?|presentations?)\b/i;
const PROJECT_TITLE = /\b(projects?|presentations?|speech(?:es)?|essays?|reports?)\b|(?<!\bon\s)\bpapers?\b/i;
const REVIEW = /\b(reviews?|study\s+guides?)\b/i;

// The item's grading-category title ('' when none), matched the way
// grade-history.js does.
export function categoryTitle(a, course) {
  const id = String((a && (a.categoryId || a.periodId)) || '');
  if (!id) return '';
  const cat = ((course && course.categories) || []).find((c) => String(c.id) === id);
  return (cat && cat.title) || '';
}

// 'test' | 'project' | 'review' | null.
// A category whose only test-like word is "assessment" doesn't make a test
// on its own (schools file speeches and reading logs there too): the title
// must have a test word. "Final" alone is not a test word ("Final Exam" is
// a test through "exam").
export function bigKind(title, category = '') {
  const t = String(title || '');
  const c = String(category || '');
  const titleTest = TEST_WORDS.test(t);
  const categoryTest = TEST_WORDS.test(c);
  if (REVIEW.test(t)) return titleTest || categoryTest ? 'review' : null;
  if (titleTest) return 'test';
  if (PROJECT_TITLE.test(t)) return 'project';
  if (categoryTest) return 'test';
  if (PROJECT_CATEGORY.test(c)) return 'project';
  return null;
}

function dueTime(a) {
  const t = Date.parse((a && a.due) || '');
  return Number.isNaN(t) ? Infinity : t;
}

// Items by due date; a review moves right under the first test in the same
// class due at or after it (prep: true), else keeps its place.
export function orderAhead(items) {
  const sorted = [...(items || [])].sort((x, y) => dueTime(x) - dueTime(y));
  const under = new Map(); // test item -> reviews
  const placed = new Set();
  for (const r of sorted) {
    if (r.bigKind !== 'review') continue;
    const test = sorted.find((x) => x.bigKind === 'test' && x.courseId === r.courseId && dueTime(x) >= dueTime(r));
    if (!test) continue;
    if (!under.has(test)) under.set(test, []);
    under.get(test).push(r);
    placed.add(r);
  }
  const out = [];
  for (const a of sorted) {
    if (placed.has(a)) continue;
    out.push({ a, prep: false });
    for (const r of under.get(a) || []) out.push({ a: r, prep: true });
  }
  return out;
}
