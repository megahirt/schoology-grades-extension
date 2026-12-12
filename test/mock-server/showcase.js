// showcase.js — the "showcase" data set for the promo-site screenshots
// (scripts/site-screenshots.mjs). Made-up people only: the Rivera family
// and the usual made-up teachers. Never real student data.
//
// Unlike the test personas in server.js, every date here is relative to
// `now`. The screenshot script pins `now` (and the extension's clock) to one
// fixed day, so the pictures come out the same whenever they're taken.
//
//   parent persona:  Sam Rivera   (grade 10, 8 classes, GO: 1 Missing,
//                                  two classes up since Q1, lots of good work)
//                    Jamie Rivera (grade 7, 8 classes, NO-GO: 3 Missing and
//                                  Math below the passing line)
//                    Both have work spread over the whole month (`extra`),
//                    so the calendar is full: tests, quizzes, projects.
//   student persona: Sam Rivera, with exactly the data the parent sees.
//
// Each class lists a teacher, and some also list Mr. Ortiz (a department
// admin on many classes), so "Message the teacher" shows the chooser.
//
// Sam's work this week names its own assignment page (`page`, served by
// server.js): paper work past its due date ('none': done offline, not
// Overdue), two real Overdue items (Schoology and Google), and Due soon
// work turned in on Schoology, Google, DeltaMath ('tool', "DM:") or on
// paper. The site's "Only what you can still turn in" shot shows these.

const DAY = 24 * 60 * 60 * 1000;
const SUBMITTED = 'This student has completed assignment submission';
const PENDING = 'This student has made a submission that has not been graded.';

export const SHOWCASE_ADMINS = {
  9001: 'Ms. Teacher', 9100: 'Mr. Ortiz', 9301: 'Ms. Park', 9302: 'Mr. Chen', 9401: 'Mrs. Hall', 9402: 'Mr. Young',
};

function startOfDay(t) {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

// "11/03/26 11:59pm", the way Schoology prints a due date.
function due(t, time = '11:59pm') {
  const d = new Date(t);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const yy = String(d.getFullYear()).slice(2);
  return `${mm}/${dd}/${yy} ${time}`;
}

// "8/24/2026" (quarters) or "8/24/26" (semester), as Schoology prints them.
function shortDate(t, fullYear) {
  const d = new Date(t);
  const y = fullYear ? d.getFullYear() : String(d.getFullYear()).slice(2);
  return `${d.getMonth() + 1}/${d.getDate()}/${y}`;
}

// buildShowcase(now) -> { student, parent, admins(courseId) }
// kids: 3 adds a third child, Alex (for the family print page).
export function buildShowcase(now = Date.now(), { kids = 2 } = {}) {
  const today = startOfDay(now);
  // Semester 1 started 11 weeks ago; Quarter 1 ran 7.5 weeks, Quarter 2 is now.
  const semStart = today - 77 * DAY;
  const q1End = semStart + 52 * DAY;
  const q2Start = q1End + 5 * DAY;
  const q2End = q2Start + 57 * DAY;
  const semEnd = q2End + 4 * DAY;
  const S1 = `Semester 1: ${shortDate(semStart)} - ${shortDate(semEnd)}`;
  const Q1 = `Quarter 1: ${shortDate(semStart, true)} - ${shortDate(q1End, true)}`;
  const Q2 = `Quarter 2: ${shortDate(q2Start, true)} - ${shortDate(q2End, true)}`;

  let nextItem = 80000;
  // Graded work spread over Quarter 2 so far (oldest first), from percents.
  function graded(titles, percents, max = 20) {
    const span = Math.max(1, Math.round((today - 2 * DAY - q2Start) / DAY));
    return titles.map((title, i) => {
      const t = q2Start + Math.round(((i + 1) / (titles.length + 1)) * span) * DAY;
      // Every other one was turned in online, as in a class that uses
      // Schoology's Submissions box (so its box is trusted: assignment-page.js).
      return { id: String(nextItem++), title, kind: /quiz|test/i.test(title) ? 'assessment' : 'assignment', due: due(t), score: Math.round((percents[i] / 100) * max), max, ...(i % 2 ? { note: SUBMITTED } : {}) };
    });
  }
  const at = (days, extra) => ({ id: String(nextItem++), due: due(today + days * DAY), kind: 'assignment', ...extra });

  // Quarter 1 work (all graded), scattered around the Quarter 1 grade.
  const Q1_TITLES = ['Unit 1 Quiz', 'Homework Set 1', 'Unit 1 Project', 'Homework Set 2', 'Unit 2 Quiz', 'Homework Set 3'];
  const Q1_SPREAD = [-4, 3, -1, 4, -2, 1];
  function quarter1(q1) {
    const span = Math.round((q1End - semStart) / DAY);
    return Q1_TITLES.map((title, i) => ({
      id: String(nextItem++),
      title,
      kind: /quiz/i.test(title) ? 'assessment' : 'assignment',
      due: due(semStart + Math.round(((i + 1) / (Q1_TITLES.length + 1)) * span) * DAY),
      score: Math.max(0, Math.min(20, Math.round(((q1 + Q1_SPREAD[i]) / 100) * 20))),
      max: 20,
      ...(i % 2 ? { note: SUBMITTED } : {}), // every other one turned in online
    }));
  }

  function course(id, title, { q2, q1, sem }, items) {
    return {
      id, title, courseGrade: null,
      periods: [
        { id: `${id}1`, title: S1, grade: sem, items: [] },
        { id: `${id}2`, title: Q1, grade: q1, parentId: `${id}1`, items: quarter1(q1) },
        { id: `${id}3`, title: Q2, grade: q2, parentId: `${id}1`, items },
      ],
    };
  }

  const sam = {
    uid: '2000001',
    name: 'Sam Rivera',
    courses: [
      course('4001', 'Biology: Section 2', { q2: 91, q1: 84, sem: 88 }, [
        ...graded(['Cell Structure Lab', 'Mitosis Quiz', 'Microscope Drawings', 'Genetics Worksheet', 'Punnett Square Quiz'], [88, 92, 95, 90, 93]),
        at(-1, { title: 'DNA Model', score: 19, max: 20 }),
        at(-2, { title: 'Microscope Lab Practical', kind: 'assessment', page: 'none' }),
        at(0, { title: 'Lab Report: Osmosis', page: 'google', due: due(today, '8:00pm') }), // a few hours left
      ]),
      course('4002', 'Geometry: Section 4', { q2: 86, q1: 79, sem: 82 }, [
        ...graded(['Proofs Practice', 'Triangle Congruence Quiz', 'Similarity Worksheet', 'Unit 3 Test', 'Area Problems'], [80, 84, 88, 86, 90]),
        at(-2, { title: 'Circles Worksheet', note: SUBMITTED, score: 18, max: 20 }),
        at(-1, { title: 'Practice Set 7.2', page: 'google', max: 10 }),
        at(1, { title: 'Chapter 7 Review', page: 'none' }),
        at(1, { title: 'DM: Circle Theorems', page: 'tool', max: 10 }),
      ]),
      course('4003', 'English 10: Section 1', { q2: 89, q1: 90, sem: 89 }, [
        ...graded(['Reading Journal 4', 'Vocabulary Quiz 6', 'Essay Outline', 'Poetry Response', 'Vocabulary Quiz 7'], [90, 85, 92, 88, 90]),
        at(-10, { title: 'Book Talk Slides', note: PENDING, pending: true }),
        at(-1, { title: 'Argument Essay Draft', note: PENDING, pending: true }),
        at(2, { title: 'Reading Journal 6' }),
      ]),
      course('4004', 'World History: Section 3', { q2: 93, q1: 94, sem: 93 }, [
        ...graded(['Map Quiz: Europe', 'Primary Source Analysis', 'Unit 4 Test', 'Timeline Project', 'Chapter 9 Questions'], [95, 90, 92, 96, 91]),
        at(-3, { title: 'Map Quiz: Asia', kind: 'assessment', page: 'none' }),
        at(0, { title: 'Chapter 10 Notes', page: 'box' }),
      ]),
      course('4005', 'Spanish 2: Section 1', { q2: 84, q1: 86, sem: 85 }, [
        ...graded(['Vocabulario 4', 'Preterite Quiz', 'Conversation Recording', 'Reading Check', 'Vocabulario 5'], [86, 80, 90, 84, 85]),
        at(-4, { title: 'Workbook p. 112–113', exception: 'missing', max: 10 }),
        at(1, { title: 'Vocabulario 6 Quiz', kind: 'assessment', page: 'box' }),
      ]),
      course('4006', 'Health & PE: Section 6', { q2: 97, q1: 98, sem: 97 }, [
        ...graded(['Fitness Log 1', 'Nutrition Worksheet', 'Fitness Log 2', 'Team Sports Reflection', 'Fitness Log 3'], [100, 95, 100, 92, 100], 10),
        at(-1, { title: 'Fitness Log 4', page: 'none', max: 10 }),
      ]),
      course('4007', 'Art Foundations: Section 2', { q2: 95, q1: 96, sem: 95 }, [
        ...graded(['Contour Drawing', 'Value Scale', 'Still Life Sketch', 'Color Wheel', 'Artist Study'], [94, 96, 92, 98, 95]),
        at(-3, { title: 'Perspective Drawing', score: 20, max: 20 }),
        at(-2, { title: 'Sketchbook Check', page: 'none', max: 10 }),
      ]),
      course('4008', 'Computer Science: Section 1', { q2: 92, q1: 88, sem: 90 }, [
        ...graded(['Loops Practice', 'Functions Quiz', 'Debugging Lab', 'Lists Project', 'Unit 2 Test'], [90, 94, 88, 96, 92]),
        at(-1, { title: 'Pixel Art Program', note: SUBMITTED, score: 20, max: 20 }),
        at(-2, { title: 'Code Review Checklist', page: 'box', max: 10 }),
      ]),
      { id: '4009', title: 'Advisory 10: Section 1', courseGrade: null, periods: [] },
    ],
  };

  const jamie = {
    uid: '2000002',
    name: 'Jamie Rivera',
    courses: [
      course('5001', '07 English: Section 3', { q2: 88, q1: 90, sem: 89 }, [
        ...graded(['Grammar Check 5', 'Short Story Plan', 'Reading Log', 'Vocabulary Quiz', 'Grammar Check 6'], [90, 85, 88, 86, 92], 10),
        at(-5, { title: 'Poetry Analysis Essay', exception: 'missing', max: 25 }),
        at(0, { title: 'Independent Reading Log' }),
      ]),
      course('5002', '07 Math: Section 5', { q2: 71, q1: 78, sem: 75 }, [
        ...graded(['Ratios Practice', 'Proportions Quiz', 'Percent Worksheet', 'Unit 3 Test', 'Equations Practice'], [80, 68, 74, 65, 72]),
        at(-3, { title: 'Integers Homework', exception: 'missing', max: 10 }),
        at(-2, { title: 'Two-Step Equations Quiz', kind: 'assessment', score: 6, max: 10 }), // a low grade this week
        at(1, { title: 'Unit 4 Quiz', kind: 'assessment' }),
      ]),
      course('5003', '07 Science: Section 2', { q2: 85, q1: 82, sem: 83 }, [
        ...graded(['Ecosystem Diagram', 'Food Web Quiz', 'Lab Safety', 'Plant Cell Lab', 'Energy Worksheet'], [84, 88, 100, 80, 85]),
        at(-2, { title: 'Field Notes', exception: 'missing', max: 15 }),
        at(0, { title: 'Lab: Density' }),
      ]),
      course('5004', '07 Social Studies: Section 1', { q2: 90, q1: 91, sem: 90 }, [
        ...graded(['Ancient Rome Map', 'Chapter 5 Quiz', 'Roman Republic Notes', 'Primary Source', 'Chapter 6 Quiz'], [92, 88, 90, 86, 94]),
        // Turned in the week before and still waiting for a grade: shows under
        // "Submitted, not graded yet" (this week's work counts in the week's bar).
        at(-9, { title: 'Roman Forum Poster', note: PENDING, pending: true }),
        at(-1, { title: 'Aqueduct Model', note: PENDING, pending: true }),
      ]),
      course('5005', '07 Spanish: Section 4', { q2: 92, q1: 93, sem: 92 }, [
        ...graded(['Saludos Quiz', 'Family Tree', 'Numbers Practice', 'Vocabulario 3', 'Speaking Check'], [95, 90, 92, 88, 94]),
      ]),
      course('5006', '07 PE: Section 2', { q2: 96, q1: 97, sem: 96 }, [
        ...graded(['Mile Run', 'Fitness Log', 'Volleyball Skills', 'Fitness Log 2', 'Teamwork Reflection'], [95, 100, 92, 100, 95], 10),
      ]),
      course('5007', '07 Band: Section 1', { q2: 98, q1: 98, sem: 98 }, [
        ...graded(['Practice Log 1', 'Scales Check', 'Practice Log 2', 'Concert Piece Check', 'Practice Log 3'], [100, 95, 100, 98, 100], 10),
      ]),
      course('5008', '07 Technology: Section 3', { q2: 89, q1: 89, sem: 89 }, [
        ...graded(['Typing Test', 'Spreadsheet Basics', 'Slides Project', 'Internet Safety Quiz', 'Coding Intro'], [85, 90, 88, 92, 90]),
        at(2, { title: 'Digital Poster' }),
      ]),
      { id: '5009', title: 'House Group 1: Section 1', courseGrade: null, periods: [] },
    ],
  };

  // More work across the month, for a full calendar: graded and turned-in
  // work 8+ days back, and work 6 to 30 days ahead (tests, quizzes,
  // projects, homework). Kept out of the days around today, so Due soon and
  // Hot off the press show what they did before.
  const T = 'assessment';
  // `at`, on a school day: a weekend moves back to Friday for past work,
  // ahead to Monday for work to come (still clear of the days around today).
  const atSchool = (days, extra) => {
    const dow = new Date(today + days * DAY).getDay();
    const shift = dow === 6 ? (days < 0 ? -1 : 2) : dow === 0 ? (days < 0 ? -2 : 1) : 0;
    return at(days + shift, extra);
  };
  const extra = {
    4001: [atSchool(-18, { title: 'Enzymes Lab', score: 18, max: 20 }), atSchool(-13, { title: 'Photosynthesis Quiz', kind: T, score: 17, max: 20 }), atSchool(8, { title: 'Genetics Unit Test', kind: T }),
      atSchool(15, { title: 'Ecology Project' }), atSchool(22, { title: 'Lab Report: Enzymes' }), atSchool(29, { title: 'Cell Model Project' })],
    4002: [atSchool(-16, { title: 'Unit 6 Test', kind: T, score: 17, max: 20 }), atSchool(6, { title: 'Homework 8.1', max: 10 }), atSchool(9, { title: 'Unit 8 Quiz', kind: T }),
      atSchool(13, { title: 'Homework 8.3', max: 10 }), atSchool(20, { title: 'Unit 8 Test', kind: T }), atSchool(27, { title: 'Geometry in Art Project' })],
    4003: [atSchool(-17, { title: 'Reading Journal 5', score: 18, max: 20, note: SUBMITTED }), atSchool(7, { title: 'Argument Essay Final' }), atSchool(14, { title: 'Vocabulary Quiz 8', kind: T }),
      atSchool(21, { title: 'Novel Study Project' }), atSchool(28, { title: 'Reading Journal 7' })],
    4004: [atSchool(-15, { title: 'Chapter 8 Questions', score: 18, max: 20 }), atSchool(-8, { title: 'Map Quiz: Africa', kind: T, score: 19, max: 20 }), atSchool(6, { title: 'Chapter 11 Notes' }),
      atSchool(12, { title: 'Unit 5 Test', kind: T }), atSchool(19, { title: 'Revolutions Project' }), atSchool(26, { title: 'Chapter 12 Notes' })],
    4005: [atSchool(-12, { title: 'Vocabulario 5 Quiz', kind: T, score: 17, max: 20 }), atSchool(8, { title: 'Workbook p. 120–121', max: 10 }), atSchool(15, { title: 'Unit 4 Test', kind: T }),
      atSchool(23, { title: 'Cultural Project' })],
    4006: [atSchool(-14, { title: 'Fitness Log 0', score: 10, max: 10 }), atSchool(7, { title: 'Fitness Log 5', page: 'none', max: 10 }), atSchool(14, { title: 'Fitness Log 6', page: 'none', max: 10 }),
      atSchool(21, { title: 'Nutrition Project' })],
    4007: [atSchool(-11, { title: 'Shading Study', score: 19, max: 20, note: SUBMITTED }), atSchool(9, { title: 'Portfolio Check', page: 'none' }), atSchool(23, { title: 'Final Art Project' })],
    4008: [atSchool(-17, { title: 'Variables Quiz', kind: T, score: 18, max: 20 }), atSchool(-9, { title: 'Strings Lab', score: 19, max: 20, note: SUBMITTED }), atSchool(8, { title: 'Unit 3 Test', kind: T }),
      atSchool(16, { title: 'Game Design Project' }), atSchool(30, { title: 'Final Project Demo' })],
    5001: [atSchool(-12, { title: 'Grammar Check 4', score: 9, max: 10 }), atSchool(8, { title: 'Short Story Project' }), atSchool(15, { title: 'Vocabulary Quiz 8', kind: T })],
    5002: [atSchool(-15, { title: 'Unit 3 Quiz', kind: T, score: 14, max: 20 }), atSchool(6, { title: 'Homework 4.2', max: 10 }), atSchool(12, { title: 'Unit 4 Test', kind: T })],
    5003: [atSchool(-10, { title: 'Rock Cycle Quiz', kind: T, score: 17, max: 20 }), atSchool(9, { title: 'Science Fair Project' }), atSchool(20, { title: 'Unit 5 Test', kind: T })],
    5004: [atSchool(7, { title: 'Chapter 7 Quiz', kind: T }), atSchool(18, { title: 'Ancient Greece Project' })],
    5005: [atSchool(10, { title: 'Vocabulario 4 Quiz', kind: T })],
    5006: [atSchool(8, { title: 'Fitness Log 3', page: 'none', max: 10 })],
    5007: [atSchool(13, { title: 'Winter Concert', page: 'none' })],
    5008: [atSchool(-13, { title: 'Typing Test 2', kind: T, score: 17, max: 20 }), atSchool(11, { title: 'Coding Project' })],
  };
  for (const c of [...sam.courses, ...jamie.courses]) {
    if (extra[c.id]) c.periods[2].items.push(...extra[c.id]);
  }

  // Teachers. Mr. Ortiz is a department admin on several classes, so those
  // show the "which teacher?" chooser.
  const teacher = {
    4001: 9301, 4002: 9302, 4003: 9401, 4004: 9402, 4005: 9301, 4006: 9001, 4007: 9401, 4008: 9302,
    5001: 9401, 5002: 9402, 5003: 9301, 5004: 9302, 5005: 9301, 5006: 9001, 5007: 9401, 5008: 9402,
  };
  const withDept = new Set(['4001', '4002', '4005', '5001', '5002', '5003']);
  function admins(courseId) {
    const t = teacher[courseId] || 9001;
    const list = withDept.has(String(courseId)) ? [9100, t] : [t];
    return list.map((uid) => ({ uid: String(uid), name: SHOWCASE_ADMINS[uid] }));
  }

  const alex = {
    uid: '2000003',
    name: 'Alex Rivera',
    courses: [
      course('6001', '05 Reading: Section 2', { q2: 91, q1: 89, sem: 90 }, [
        ...graded(['Book Report Plan', 'Spelling Test 9', 'Reading Log', 'Vocabulary Quiz'], [92, 88, 100, 90], 10),
        at(0, { title: 'Spelling Practice' }),
        at(3, { title: 'Spelling Test 10', kind: 'assessment' }),
      ]),
      course('6002', '05 Math: Section 1', { q2: 84, q1: 86, sem: 85 }, [
        ...graded(['Fractions Practice', 'Decimals Quiz', 'Times Tables', 'Word Problems'], [80, 86, 95, 78]),
        at(-2, { title: 'Fractions Homework', exception: 'missing', max: 10 }),
        at(1, { title: 'Decimals Worksheet' }),
        at(4, { title: 'Chapter 4 Test', kind: 'assessment' }),
      ]),
      course('6003', '05 Science: Section 3', { q2: 93, q1: 90, sem: 91 }, [
        ...graded(['Weather Journal', 'Water Cycle Quiz', 'Cloud Poster'], [95, 90, 94]),
        at(2, { title: 'Solar System Project' }),
      ]),
      course('6004', '05 Art: Section 1', { q2: 98, q1: 97, sem: 98 }, [
        ...graded(['Color Wheel', 'Self Portrait'], [100, 96], 10),
      ]),
    ],
  };

  return {
    student: { name: sam.name, courses: sam.courses },
    parent: { children: kids >= 3 ? [sam, jamie, alex] : [sam, jamie] },
    admins,
  };
}
