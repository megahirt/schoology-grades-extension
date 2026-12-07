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
  // A review needs a test to be for; else it's ordinary work, unless the
  // title names a project ("Book Review Presentation").
  if (REVIEW.test(t)) return titleTest || categoryTest ? 'review' : PROJECT_TITLE.test(t) ? 'project' : null;
  if (titleTest) return 'test';
  if (PROJECT_TITLE.test(t)) return 'project';
  if (categoryTest) return 'test';
  if (PROJECT_CATEGORY.test(c)) return 'project';
  return null;
}
