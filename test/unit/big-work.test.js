// big-work.test.js — unit tests for extension/src/big-work.js (SPEC: Tests & projects).
import { describe, it, expect } from 'vitest';
import { bigKind, categoryTitle } from '../../extension/src/big-work.js';

describe('bigKind', () => {
  const cases = {
    test: [
      ['WWI / 1920s Test', 'Assignments'],
      ['Unit 1b Test', 'Tests (45%)'],
      ['USA States Quiz #2 (East)', 'Test'],
      ['Exam', 'Quizzes/Tests/Projects'],
      ['Honors English 10 2026 S1 Exam', 'Assessments'],
      ['Biblical Narrative Open Notes Quiz', 'Quizzes'],
      ['Scales', 'Playing Tests'],
      ['Final Exam', ''],
      ['Chapter 3 Midterm', ''],
    ],
    review: [
      ['Unit 5 Test Review', 'Tests/Quizzes'],
      ['Exam Review', 'Homework'],
      ['Gimkit Exam Review VOCAB', 'Participation'],
      ['Chapter 4 Study Guide', 'Tests'],
    ],
    project: [
      ['Persuasive Speech', 'Assessments'],
      ['Christmas Presentation', 'Projects/Presentations'],
      ['Final PRINTED essays', 'Homework'],
      ['Research paper', ''],
      ['Science Fair', 'Projects'],
      ['Book Review Presentation', 'Projects'],
      ['Book review essay', 'Homework'],
    ],
    null: [
      ['5.5 Lesson Check (on paper)', 'Lesson Checks'],
      ['Supreme Court Analysis', 'Work'],
      ['Contest entry', ''],
      ['Final reflection', 'Homework'],
      ['Vocabulary review', 'Homework'],
      ['Reading log', 'Assessments'],
    ],
  };
  for (const [kind, list] of Object.entries(cases)) {
    for (const [title, category] of list) {
      it(`${title} (${category || 'no category'}) → ${kind}`, () => {
        expect(bigKind(title, category)).toBe(kind === 'null' ? null : kind);
      });
    }
  }
});

describe('categoryTitle', () => {
  it('finds the grading category by id', () => {
    expect(categoryTitle({ categoryId: '7-12' }, { categories: [{ id: '7-12', title: 'Tests (45%)' }] })).toBe('Tests (45%)');
  });
  it('is empty when there is none', () => {
    expect(categoryTitle({ categoryId: '9' }, { categories: [{ id: '7-12', title: 'Tests' }] })).toBe('');
    expect(categoryTitle({}, {})).toBe('');
  });
});
