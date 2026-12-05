// personas.js — the mock server's test personas (server.js): made-up
// students, a parent with two children, their classes and grades, and the
// class admins. All names, titles and grades here are made-up test data,
// never real student data. The richer promo-site data is in showcase.js.

export const S1 = 'Semester 1: 8/24/26 - 12/19/26';
export const SUBMITTED = 'This student has completed assignment submission';
// Made-up class admins for the "Message the teacher" chooser.
export const ADMIN_NAMES = { 9001: 'Ms. Teacher', 9100: 'Mr. Ortiz', 9301: 'Ms. Park', 9302: 'Mr. Chen', 9401: 'Mrs. Hall', 9402: 'Mr. Young' };
export const CLASS_TEACHER = { 3001: 9301, 3002: 9302, 3101: 9401, 3102: 9402 };
export function courseAdmins(courseId) {
  const t = CLASS_TEACHER[courseId];
  const list = t ? [9100, t] : [9001];
  return list.map((uid) => ({ uid: String(uid), name: ADMIN_NAMES[uid] }));
}

export const PENDING = 'This student has made a submission that has not been graded.';

export const Q1 = 'Quarter 1: 8/24/2026 - 10/14/2026';
export const Q2 = 'Quarter 2: 10/19/2026 - 12/15/2026';

// quarters: { semester, q1 } — nest Quarter 1 and Quarter 2 inside Semester 1
// like live Schoology. `grade` is then the Quarter 2 grade (what GO/NO-GO
// uses) and `semester` the Semester 1 grade shown beside it.
export function course(id, title, grade, items, { courseGrade = null, quarters = null } = {}) {
  if (!quarters) return { id, title, courseGrade, periods: [{ id: `${id}1`, title: S1, grade, items }] };
  return {
    id, title, courseGrade,
    periods: [
      { id: `${id}1`, title: S1, grade: quarters.semester, items: [] },
      { id: `${id}2`, title: Q1, grade: quarters.q1, parentId: `${id}1`, items: [] },
      { id: `${id}3`, title: Q2, grade, parentId: `${id}1`, items },
    ],
  };
}

export const STUDENT = {
  name: 'Alex Student',
  courses: [
    course('1001', 'Algebra 2: Section 5', 68, [
      { id: '5001', title: 'Quadratics Quiz', kind: 'assessment', due: '10/20/26 11:59pm', score: 6, max: 10 },
      { id: '5002', title: 'Factoring Worksheet', kind: 'assignment', due: '10/27/26 11:59pm', score: 7, max: 10, note: SUBMITTED },
      { id: '5003', title: 'Practice Set (optional)', kind: 'assignment', due: '10/29/26 11:59pm', exception: 'excused' },
    ], { quarters: { semester: 74, q1: 80 } }),
    course('1002', 'American Literature: Section 4', 82, [
      { id: '5101', title: 'Persuasive Essay Draft', kind: 'assignment', due: '11/03/26 11:25am', exception: 'missing' },
      { id: '5102', title: 'Rhetoric Analysis', kind: 'assignment', due: '10/22/26 11:00am', score: 42, max: 50, note: SUBMITTED },
      { id: '5103', title: 'Vocabulary Quiz 7', kind: 'assessment', due: '10/24/26', score: 9, max: 10 },
      { id: '5104', title: 'Reading Response 3', kind: 'discussion', due: '10/15/26 12:30pm', score: 0, max: 5, hidden: true },
      { id: '5105', title: 'Poetry Journal', kind: 'assignment', due: '10/30/26 8:00am', note: PENDING, pending: true },
    ]),
    course('1003', 'United States History: Section 2', 95, [
      { id: '5201', title: 'Unit 3 Test', kind: 'assessment', due: '10/23/26 11:59pm', score: 95, max: 100 },
      { id: '5202', title: 'Map Project', kind: 'assignment', due: '10/16/26 11:59pm', letter: 'A' },
      // Past due, no grade, nothing submitted. Their own pages differ
      // (ASSIGNMENT_PAGES): the field trip form is handed in on paper (no
      // Submissions box), so it isn't Overdue; the notes are.
      { id: '5203', title: 'Field Trip Form', kind: 'assignment', due: '11/10/26 11:59pm' },
      { id: '5204', title: 'Primary Source Notes', kind: 'assignment', due: '11/11/26 11:59pm' },
    ]),
    { id: '1004', title: 'Advisory 11: Section 1', courseGrade: null, periods: [] },
  ],
};

// Assignment pages, as live Schoology draws them
// (extension/src/assignment-page.js). /assignment/<id> leads to:
//   'none'       the classic page with no Submissions box (paper work)
//   'box'        the classic page with an empty Submissions box
//   'submitted'  the classic page listing turned-in work
//   'google'     the newer page (/assignments/<id>/info), handing off to Google
//   'tool'       an outside tool (/external_tool/<n>/launch), 403 for a parent
// Showcase items name theirs with `page` (showcase.js).
export const ASSIGNMENT_PAGES = { 5203: 'none', 5204: 'box' };
// A second student, for signing out and in as someone else.
export const STUDENT2 = { name: 'Riley Student', courses: STUDENT.courses.filter((c) => c.id === '1001' || c.id === '1003') };
// Each persona's own Schoology user id (made up).
export const USER_UID = { student: '3000001', student2: '3000002', parent: '1000001' };

export const PARENT = {
  children: [
    {
      uid: '2000001',
      name: 'Sam Rivera',
      courses: [
        course('3001', 'American Literature: Section 4', 55, [
          { id: '6001', title: 'Persuasive Essay Draft', due: '11/03/26 11:25am', exception: 'missing', note: PENDING, pending: true },
          { id: '6002', title: 'Unit 2 Essay', due: '10/29/26 7:45am', exception: 'missing', hidden: true },
          { id: '6003', title: 'Character Map', due: '10/20/26 11:59pm', score: 5, max: 10 },
        ]),
        course('3002', 'United States History: Section 2', 88, [
          { id: '6101', title: 'Unit 3 Test', due: '10/23/26 11:59pm', score: 88, max: 100 },
        ]),
        { id: '3003', title: 'House Group 1: Section 1', courseGrade: null, periods: [] },
      ],
    },
    {
      uid: '2000002',
      name: 'Jamie Rivera',
      courses: [
        course('3101', '07 English: Section 3', 96, [
          { id: '7001', title: 'Poetry Analysis Essay', due: '10/27/26 7:45am', exception: 'missing' },
          { id: '7002', title: 'Grammar Check', due: '10/20/26 11:59pm', score: 10, max: 10 },
        ]),
        course('3102', '07 Math: Section 5', 92, [
          { id: '7101', title: 'Ratios Quiz', due: '10/21/26 11:59pm', score: 23, max: 25 },
        ]),
      ],
    },
  ],
};
