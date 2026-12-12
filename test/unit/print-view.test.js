import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { DEFAULT_SETTINGS } from '../../extension/src/rules.js';
import { renderPrintSheet, renderSlip, renderFamilyPages, familyPages, slipHeight, CUT_GAP, balanceColumns, fitToOnePage, shortenOptional, PAGE, PRINT_CSS } from '../../extension/src/print-view.js';

// The made-up demo family (anchored on 2026-11-06).
const demo = JSON.parse(readFileSync(new URL('../../extension/popup/demo-data.json', import.meta.url), 'utf8')).dashboards;
const NOW = Date.parse('2026-11-06T12:00:00');
const settings = { ...DEFAULT_SETTINGS, showGoNoGo: true, gradeVisibility: 'both' };

describe('print sheet', () => {
  it('lays out one child: name, verdict for a parent, the lists and the class grades', () => {
    const html = renderPrintSheet({ d: demo['demo-sam'], settings, isParentView: true, now: NOW });
    expect(html).toContain('Sam Rivera');
    expect(html).toMatch(/class="p-verdict nogo">NO-GO</);
    expect(html).toContain('Missing · 2');
    expect(html).toContain('Persuasive Essay Draft');
    expect(html).toMatch(/<th class="n">Quarter 2<\/th>/);
    expect(html).toMatch(/<td class="n low">55%<\/td>/); // below the passing grade, in red
    expect(html).not.toContain('Waiting on the teacher');
    expect(html).toContain('<section class="p-sec hot">');
    expect(html).toContain('<span class="p-t good">Chapter 9 Quiz</span>');
    expect(html).toContain('<span class="p-g">47/50 A 🔥 94%</span>');
    expect(html).toContain('<span class="p-g low">18/25 C- 😮 72%</span>'); // below the passing grade
    expect(html).toMatch(/<section class="p-sec missing">.*?<span class="p-box"/);
    expect(html).not.toMatch(/<section class="p-sec hot">(?:(?!<\/section>).)*p-box/); // boxes only on work to do
  });

  it('leaves out sections with nothing in them, and points to the website at the bottom', () => {
    const html = renderPrintSheet({ d: demo['demo-jamie'], settings, isParentView: true, now: NOW });
    expect(html).not.toContain('<section class="p-sec overdue">');
    expect(html).not.toContain('Recent low grades');
    expect(html).not.toContain('None');
    expect(html).toContain('<section class="p-sec missing">');
    expect(html).toMatch(/<div class="p-brand"><div><b>Snoopy&#39;s Grades<\/b><br>for Schoology<\/div><img class="p-logo" src="[^"]+" alt="" width="40" height="40"><\/div><\/header>/);
    expect(html).toMatch(/<footer class="p-foot">By <b>Snoopy&#39;s Grades for Schoology<\/b> · get it at <b>snoopysgrades\.com<\/b><\/footer>/);
  });

  it('shows no verdict to a student and no grades where grades are hidden', () => {
    const student = renderPrintSheet({ d: demo['demo-sam'], settings, isParentView: false, now: NOW });
    expect(student).not.toContain('p-verdict');
    const hidden = renderPrintSheet({ d: demo['demo-sam'], settings: { ...settings, gradeVisibility: 'parent' }, isParentView: false, now: NOW });
    expect(hidden).not.toMatch(/\d+%<\/td>/);
    expect(hidden).not.toContain('Recent low grades');
  });

  it('leaves out work the student marked turned in', () => {
    const before = renderPrintSheet({ d: demo['demo-sam'], settings, isParentView: false, now: NOW });
    const id = String(demo['demo-sam'].courses.flatMap((c) => c.assignments).find((a) => a.title === 'Persuasive Essay Draft').id);
    const after = renderPrintSheet({ d: demo['demo-sam'], settings, marks: { turnedIn: [id] }, isParentView: false, now: NOW });
    expect(before).toContain('Missing · 2');
    expect(after).toContain('Missing · 1');
  });

  it('prints on Letter paper', () => {
    expect(PRINT_CSS).toContain('@page { size: letter; margin: 0.4in; }');
    expect(PAGE).toEqual({ width: 739, height: 979 });
  });
});

// A stand-in for the laid-out sheet: each list item is 20 px tall.
function fakeSheet(counts, base = 100) {
  const doc = { createElement: () => fakeLi('more') };
  function fakeLi(cls = '') {
    const li = { className: cls, textContent: '', parent: null, remove() { this.parent.items.splice(this.parent.items.indexOf(this), 1); } };
    return li;
  }
  const uls = counts.map((n) => {
    const ul = { items: [], dataset: { total: String(n) } };
    ul.querySelectorAll = () => ul.items.filter((li) => li.className !== 'more');
    ul.querySelector = () => ul.items.find((li) => li.className === 'more') || null;
    ul.append = (li) => { li.parent = ul; ul.items.push(li); };
    for (let i = 0; i < n; i++) ul.append(fakeLi());
    return ul;
  });
  return {
    uls,
    style: {},
    ownerDocument: doc,
    querySelectorAll: (sel) => (sel === '[data-optional]' ? [] : uls),
    get scrollHeight() { return base + 20 * uls.reduce((t, ul) => t + ul.items.length, 0); },
  };
}

describe('fitToOnePage', () => {
  it('leaves a sheet that fits alone', () => {
    const sheet = fakeSheet([3, 2]);
    expect(fitToOnePage(sheet, 500)).toEqual({ trimmed: 0, scale: 1 });
    expect(sheet.style.zoom).toBeUndefined();
  });

  it('cuts the longest list first, keeping a "+N more" line, until it fits', () => {
    const sheet = fakeSheet([30, 5]);
    const r = fitToOnePage(sheet, 500); // room for 20 lines
    expect(r.scale).toBe(1);
    expect(sheet.scrollHeight).toBeLessThanOrEqual(500);
    const [long, short] = sheet.uls;
    expect(short.items).toHaveLength(5); // the short list keeps everything
    const more = long.items.at(-1);
    expect(more.className).toBe('more');
    expect(more.textContent).toBe(`+${30 - (long.items.length - 1)} more (see the dashboard)`);
  });

  it('shrinks the sheet when cutting every list to 3 still is not enough', () => {
    const sheet = fakeSheet([10, 10], 900);
    const r = fitToOnePage(sheet, 979);
    expect(sheet.uls.map((u) => u.items.filter((li) => li.className !== 'more').length)).toEqual([3, 3]);
    expect(r.scale).toBeLessThan(1);
    expect(sheet.scrollHeight * r.scale).toBeLessThanOrEqual(979);
    expect(sheet.style.zoom).toBe(String(r.scale));
  });
});

// A stand-in for the two columns: sections are { name, h } with h the height.
function fakeCols(left, right) {
  const col = (secs) => {
    const c = { children: [] };
    c.append = (...els) => { for (const el of els) { for (const o of cols.children) { const i = o.children.indexOf(el); if (i >= 0) o.children.splice(i, 1); } c.children.push(el); } };
    c.children = secs.map(([name, h]) => ({ name, getBoundingClientRect: () => ({ height: h }) }));
    return c;
  };
  const classes = new Set();
  const cols = { children: [col(left), col(right)], classList: { add: (c) => classes.add(c) }, classes };
  const names = () => cols.children.map((c) => c.children.map((s) => s.name));
  return { sheet: { querySelector: () => cols }, cols, names };
}

describe('balanceColumns', () => {
  it('keeps the to-do lists on the left when that is already the most even', () => {
    const f = fakeCols([['missing', 120], ['due', 120]], [['hot', 300], ['classes', 150]]);
    balanceColumns(f.sheet);
    expect(f.names()).toEqual([['missing', 'due'], ['hot', 'classes']]);
  });

  it('fills both columns when the to-do lists are left out (nothing missing, overdue or due)', () => {
    const f = fakeCols([], [['hot', 800], ['classes', 200]]);
    balanceColumns(f.sheet);
    expect(f.names()).toEqual([['hot'], ['classes']]);
  });

  it('moves a section across, in reading order, when one side is much taller', () => {
    const f = fakeCols([['missing', 600], ['overdue', 100], ['due', 200]], [['classes', 150]]);
    balanceColumns(f.sheet);
    expect(f.names()).toEqual([['missing'], ['overdue', 'due', 'classes']]);
  });

  it('gives a lone section the full width', () => {
    const f = fakeCols([], [['classes', 150]]);
    balanceColumns(f.sheet);
    expect(f.names()).toEqual([['classes'], []]);
    expect(f.cols.classes.has('one')).toBe(true);
  });
});

describe('Due soon on the print page', () => {
  it('names the day past tomorrow (Friday: Monday reads Mon) and calls the count Due soon', () => {
    const FRI = new Date(2026, 11, 11, 12, 0).getTime();
    const d = { studentName: 'Sam Rivera', courses: [{ id: 'c1', name: 'History', grade: 90, assignments: [{ id: 'm1', title: 'Map Quiz', status: 'pending', due: new Date(2026, 11, 14, 23, 59).toISOString() }] }] };
    const html = renderPrintSheet({ d, settings, isParentView: false, now: FRI });
    expect(html).toContain('Map Quiz');
    expect(html).toMatch(/History · Mon/);
    expect(html).not.toMatch(/History · Tomorrow/);
    expect(html).toContain('Due soon');
    expect(html).not.toContain('Due today or tomorrow');
  });
});

describe('Due soon order on the print page', () => {
  it('lists Monday before Tuesday on Sunday, whatever the points', () => {
    const SUN = new Date(2026, 11, 13, 12, 0).getTime();
    const at = (day) => new Date(2026, 11, day, 23, 59).toISOString();
    const d = { studentName: 'Sam Rivera', courses: [{ id: 'c1', name: 'History', grade: 90, assignments: [
      { id: 'big', title: 'Big Tuesday Test', status: 'pending', due: at(15), maxPoints: 100 },
      { id: 'small', title: 'Small Monday Homework', status: 'pending', due: at(14), maxPoints: 5 },
    ] }] };
    const html = renderPrintSheet({ d, settings, isParentView: false, now: SUN });
    expect(html.indexOf('Small Monday Homework')).toBeLessThan(html.indexOf('Big Tuesday Test'));
  });
});

describe('Tests & projects on the print page', () => {
  it('lists the test due next week after Due soon, with its weekday', () => {
    const WED = new Date(2026, 11, 9, 12, 0).getTime();
    const due = new Date(2026, 11, 15, 8, 0).toISOString();
    const d = { studentName: 'Sam Rivera', courses: [{ id: 'c1', name: 'Chemistry', grade: 90, assignments: [{ id: 't5', title: 'Unit 5 Test', status: 'pending', due }] }] };
    const html = renderPrintSheet({ d, settings, isParentView: false, now: WED });
    expect(html).toContain('Tests &amp; projects');
    expect(html).toContain('Unit 5 Test');
    expect(html).toContain('Chemistry · Tue');
    expect(html.indexOf('Due soon')).toBeLessThan(html.indexOf('Tests &amp; projects'));
  });
});

describe('family print: up to 3 kids a page', () => {
  it('splits kids into pages of at most 3, as evenly as it can', () => {
    expect(familyPages(['a'])).toEqual([['a']]);
    expect(familyPages(['a', 'b'])).toEqual([['a', 'b']]);
    expect(familyPages(['a', 'b', 'c'])).toEqual([['a', 'b', 'c']]);
    expect(familyPages(['a', 'b', 'c', 'd'])).toEqual([['a', 'b'], ['c', 'd']]);
    expect(familyPages(['a', 'b', 'c', 'd', 'e'])).toEqual([['a', 'b', 'c'], ['d', 'e']]);
    expect(familyPages(['a', 'b', 'c', 'd', 'e', 'f', 'g'])).toEqual([['a', 'b', 'c'], ['d', 'e'], ['f', 'g']]);
    expect(familyPages([])).toEqual([]);
  });

  it('a strip is a third, a half or the whole page, less the cut lines', () => {
    expect(slipHeight(1)).toBe(PAGE.height);
    expect(slipHeight(2)).toBe(Math.floor((PAGE.height - CUT_GAP) / 2));
    expect(slipHeight(3)).toBe(Math.floor((PAGE.height - 2 * CUT_GAP) / 3));
  });

  it('a slip has the to-do lists first, recent grades only if room, and no class table', () => {
    const html = renderSlip({ d: demo['demo-sam'], settings, isParentView: true, now: NOW });
    expect(html).toContain('<section class="slip">');
    expect(html).toContain('Sam Rivera');
    expect(html).toMatch(/class="p-verdict nogo">NO-GO</);
    const order = ['p-sec missing', 'p-sec due', 'p-sec hot'].map((k) => html.indexOf(k));
    expect(order.every((i) => i > -1)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(html).toMatch(/<section class="p-sec hot" data-optional="1">/);
    expect(html).not.toContain('p-sec classes');
    expect(html).not.toContain('p-foot');
  });

  it('a slip with nothing to do says so', () => {
    const empty = { studentName: 'Alex Rivera', courses: [], updatedAt: new Date(NOW).toISOString() };
    expect(renderSlip({ d: empty, settings, isParentView: true, now: NOW })).toContain('Nothing missing, overdue or due soon.');
  });

  it('lays out pages of slips with dotted cut lines between them', () => {
    const html = renderFamilyPages([[{ html: '<section class="slip">A</section>' }, { html: '<section class="slip">B</section>' }]]);
    expect(html).toContain('<div class="paper"><div class="sheet family" data-slips="2">');
    expect(html.match(/class="cut"/g)).toHaveLength(1);
    expect(html).toContain('✂');
  });
});

describe('fitToOnePage with optional sections', () => {
  it('drops optional sections before cutting lists', () => {
    const sheet = fakeSheet([4, 4], 100);
    let dropped = false;
    sheet.querySelectorAll = (sel) => (sel === '[data-optional]' ? (dropped ? [] : [{ remove() { dropped = true; sheet.uls.pop(); } }]) : sheet.uls);
    const r = fitToOnePage(sheet, 200, { minItems: 2 }); // 100 + 4 lines fit once the second list is gone
    expect(dropped).toBe(true);
    expect(r.trimmed).toBe(0);
    expect(sheet.uls[0].items).toHaveLength(4);
  });

  it('cuts lists down to minItems', () => {
    const sheet = fakeSheet([6, 6], 100);
    fitToOnePage(sheet, 100, { minItems: 2 });
    expect(sheet.uls.map((u) => u.items.filter((li) => li.className !== 'more').length)).toEqual([2, 2]);
  });
});

// A slip with an optional section (Hot off the press) of n rows, 20 px each.
function fakeSlip(n, base = 100) {
  const list = fakeSheet([n], 0).uls[0];
  let present = true;
  const optional = { querySelector: () => list, remove() { present = false; } };
  return {
    list,
    get present() { return present; },
    ownerDocument: { createElement: () => ({ className: '', textContent: '', remove() { list.items.splice(list.items.indexOf(this), 1); } }) },
    querySelector: (sel) => (sel === '[data-optional]' && present ? optional : null),
    get scrollHeight() { return base + (present ? 20 * list.items.length : 0); },
  };
}

describe('shortenOptional: recent grades give way on a slip', () => {
  it('shortens the list with a "+N more" line, evening the columns out after each cut', () => {
    const slip = fakeSlip(8);
    let rebalanced = 0;
    const r = shortenOptional(slip, 200, { rebalance: () => { rebalanced += 1; } }); // room for 5 lines
    expect(r).toEqual({ cut: 4, dropped: false });
    expect(slip.scrollHeight).toBeLessThanOrEqual(200);
    expect(slip.list.items.at(-1).textContent).toBe('+4 more (see the dashboard)');
    expect(rebalanced).toBe(4);
  });

  it('keeps at least 2 rows, and drops the section when that is still too tall', () => {
    const slip = fakeSlip(8);
    const r = shortenOptional(slip, 140); // 2 rows and the "+N more" line don't fit
    expect(r.dropped).toBe(true);
    expect(slip.present).toBe(false);
    expect(slip.scrollHeight).toBe(100);
  });

  it('leaves a slip that fits alone', () => {
    const slip = fakeSlip(3);
    expect(shortenOptional(slip, 500)).toEqual({ cut: 0, dropped: false });
    expect(slip.list.items).toHaveLength(3);
  });
});
