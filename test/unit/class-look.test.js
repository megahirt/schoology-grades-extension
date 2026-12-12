// class-look.test.js — each class's color and icon (src/class-look.js):
// a best guess, or what was picked in Settings.
import { describe, it, expect } from 'vitest';
import { PALETTE, ICONS, guessIcon, classLooks } from '../../extension/src/class-look.js';

describe('the choices', () => {
  it('10 light colors, each with a darker bar, no red (red means missing or overdue)', () => {
    expect(PALETTE).toHaveLength(10);
    for (const p of PALETTE) {
      expect(p.id).toMatch(/^[a-z]+$/);
      expect(p.name).toBeTruthy();
      expect(p.fill).toMatch(/^#[0-9a-f]{6}$/);
      expect(p.bar).toMatch(/^#[0-9a-f]{6}$/);
    }
    expect(PALETTE.map((p) => p.id)).not.toContain('red');
    expect(new Set(PALETTE.map((p) => p.id)).size).toBe(10);
  });
  it('30 to 50 class icons, each an emoji with a name', () => {
    expect(ICONS.length).toBeGreaterThanOrEqual(30);
    expect(ICONS.length).toBeLessThanOrEqual(50);
    expect(new Set(ICONS.map((i) => i.id)).size).toBe(ICONS.length);
    for (const i of ICONS) {
      expect(i.emoji).toBeTruthy();
      expect(i.label).toBeTruthy();
    }
  });
});

describe('guessIcon', () => {
  const cases = {
    'Algebra 2': 'math', '07 Math': 'math', 'Geometry': 'math', 'AP Calculus BC': 'calculus', 'Statistics': 'calculus',
    'Biology': 'biology', 'Life Science': 'biology', 'Anatomy & Physiology': 'anatomy', 'Chemistry': 'chemistry', 'AP Physics 1': 'physics',
    'Earth Science': 'earth', 'Astronomy': 'earth', 'Environmental Science': 'environment', 'Animal Science': 'agriculture', '07 Science': 'science',
    'Physical Science': 'science', 'Computer Science': 'cs', '07 Technology': 'cs', 'Web Design': 'cs', 'Robotics': 'robotics', 'Engineering Design': 'engineering',
    'American Literature': 'english', 'English 10': 'english', '07 English': 'english', 'Language Arts': 'english', 'World Literature': 'english',
    'Creative Writing': 'writing', 'Speech & Debate': 'speech', 'Journalism': 'journalism', 'Yearbook': 'yearbook', 'Digital Photography': 'yearbook',
    'United States History': 'history', 'World History': 'history', 'Geography': 'world', 'Government': 'government', 'Civics': 'government',
    'Political Science': 'government', 'Criminal Justice': 'law', 'Economics': 'economics', 'Personal Finance': 'economics', 'Accounting': 'business',
    'Marketing': 'business', 'Psychology': 'psychology', 'Sociology': 'psychology', '07 Social Studies': 'social',
    'Spanish 2': 'language', 'French 1': 'language', 'Latin': 'language', 'Mandarin Chinese': 'language', 'ASL 1': 'asl',
    'Art Foundations': 'art', 'Studio Art': 'art', 'Graphic Design': 'art', 'Ceramics': 'ceramics', 'Film Studies': 'film',
    'Music Theory': 'music', '07 Band': 'band', 'Jazz Band': 'band', 'Concert Choir': 'choir', 'Orchestra': 'orchestra', 'Musical Theater': 'theater',
    'Drama': 'theater', 'Dance': 'dance', 'Physical Education': 'pe', 'Health & PE': 'pe', '07 PE': 'pe', 'Weight Training': 'pe', 'Health': 'health',
    'Woodshop': 'shop', 'Welding': 'shop', 'Automotive Technology': 'auto', "Driver's Ed": 'auto', 'Culinary Arts': 'culinary',
    'Family and Consumer Science': 'culinary', 'Bible': 'religion', 'Theology': 'religion', 'Advisory 11': 'homeroom', 'House Group 1': 'homeroom',
    'Study Hall': 'homeroom', 'SAT Prep': 'study', 'Underwater Basket Weaving': 'other',
  };
  for (const [name, id] of Object.entries(cases)) {
    it(`${name} → ${id}`, () => expect(guessIcon(name)).toBe(id));
  }
  it('every icon but "other" is some class\'s guess', () => {
    const guessed = new Set(Object.values(cases));
    expect(ICONS.map((i) => i.id).filter((id) => !guessed.has(id))).toEqual([]);
  });
});

describe('classLooks', () => {
  const courses = [{ id: 1, name: 'Algebra 2: Section 5', grade: 90 }, { id: 2, name: 'Biology', grade: 80 }, { id: '3', name: '07 Band', grade: 99 }];
  it('a best guess: colors in turn, the icon from the name (section numbers left off)', () => {
    const looks = classLooks(courses);
    expect(looks.get('1')).toMatchObject({ color: 0, fill: PALETTE[0].fill, bar: PALETTE[0].bar, iconId: 'math', icon: '📐' });
    expect(looks.get('2')).toMatchObject({ color: 1, iconId: 'biology' });
    expect(looks.get('3')).toMatchObject({ color: 2, iconId: 'band' });
  });
  it('only the classes Classes shows (with grades), colors in turn among them', () => {
    const looks = classLooks([{ id: 'h', name: 'Homeroom' }, ...courses]);
    expect(looks.has('h')).toBe(false);
    expect(looks.get('1').color).toBe(0);
  });
  it('colors come round again after 10 classes', () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ id: i, name: `Class ${i}`, grade: 90 }));
    expect(classLooks(many).get('11').color).toBe(1);
  });
  it('what was picked in Settings wins; an unknown pick falls back to the guess', () => {
    const looks = classLooks(courses, { 1: { color: 'teal', icon: 'chemistry' }, 2: { color: 'nope', icon: 'nope' } });
    expect(looks.get('1')).toMatchObject({ color: PALETTE.findIndex((p) => p.id === 'teal'), iconId: 'chemistry', icon: '⚗️' });
    expect(looks.get('2')).toMatchObject({ color: 1, iconId: 'biology' });
  });
});
