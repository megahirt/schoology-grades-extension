// class-look.js — each class's color and icon, used by the calendar (its
// items, dots and key), the dashboard's small month, and Classes (the bar
// beside each class, the icon before its name).
//
// A best guess (colors in turn, an icon from the class's name) unless one
// was picked in Settings: storage key classLook = { [courseId]: { color,
// icon } } (palette and icon ids). Pure: no browser APIs.

import { cleanCourseNames } from './names.js';
import { hasGradeData } from './rules.js';

// The classes the dashboard's Classes lists: those with any grade data (a
// homeroom or club with no grades is left out). The calendar, its key, the
// small month and Settings show the same ones.
export function visibleCourses(courses) {
  return (courses || []).filter((c) => hasGradeData(c));
}

// Ten colors: a light fill (Settings' swatches) and a bar (beside a class,
// the calendar's items and dots). No red: red means missing or overdue.
export const PALETTE = [
  { id: 'blue', name: 'Blue', fill: '#dbeafe', bar: '#3b82f6' },
  { id: 'green', name: 'Green', fill: '#dcfce7', bar: '#22c55e' },
  { id: 'yellow', name: 'Yellow', fill: '#fef3c7', bar: '#f59e0b' },
  { id: 'pink', name: 'Pink', fill: '#fce7f3', bar: '#ec4899' },
  { id: 'purple', name: 'Purple', fill: '#ede9fe', bar: '#8b5cf6' },
  { id: 'orange', name: 'Orange', fill: '#ffedd5', bar: '#f97316' },
  { id: 'teal', name: 'Teal', fill: '#ccfbf1', bar: '#14b8a6' },
  { id: 'indigo', name: 'Indigo', fill: '#e0e7ff', bar: '#6366f1' },
  { id: 'lime', name: 'Lime', fill: '#ecfccb', bar: '#84cc16' },
  { id: 'cyan', name: 'Cyan', fill: '#cffafe', bar: '#06b6d4' },
];

// Class icons, in the order the best guess tries them: a more specific
// subject comes before a broader one sharing a word ("Computer Science"
// before science, "Language Arts" before languages and art, "Musical
// Theater" before music, "Health & PE" is PE). `re` is tried on the class's
// name in lowercase; "other" is the fallback.
export const ICONS = [
  { id: 'religion', emoji: '✝️', label: 'Bible & Theology', re: /\b(bible|theolog|religio|scripture|christian|faith|chapel|ministry)/ },
  { id: 'homeroom', emoji: '🏠', label: 'Advisory & Homeroom', re: /\b(advisory|homeroom|house|study hall|seminar|tutorial|flex|mentor)/ },
  { id: 'calculus', emoji: '📈', label: 'Calculus & Statistics', re: /\b(calculus|calc\b|statistic|stats\b|probability)/ },
  { id: 'math', emoji: '📐', label: 'Math', re: /\b(math|algebra|geometry|trig|arithmetic|pre-?algebra)/ },
  { id: 'anatomy', emoji: '🩺', label: 'Anatomy & Health Science', re: /\b(anatomy|physiology|medical|health science|nursing|sports medicine|biomed)/ },
  { id: 'agriculture', emoji: '🚜', label: 'Agriculture', re: /\b(agri|animal science|ffa\b|veterinar|farm)/ },
  { id: 'biology', emoji: '🧬', label: 'Biology', re: /\b(bio|life science|genetic|zoology|botany|marine)/ },
  { id: 'chemistry', emoji: '⚗️', label: 'Chemistry', re: /\bchem/ },
  { id: 'physics', emoji: '⚛️', label: 'Physics', re: /\bphysics\b/ },
  { id: 'earth', emoji: '🌋', label: 'Earth & Space', re: /\b(earth|geology|astronom|space|meteorolog)/ },
  { id: 'environment', emoji: '🌱', label: 'Environmental Science', re: /\b(environment|ecology|horticultur|sustainab)/ },
  { id: 'government', emoji: '🗳️', label: 'Government & Civics', re: /\b(government|civics|politic|gov\b)/ },
  { id: 'culinary', emoji: '🍳', label: 'Culinary & Family Studies', re: /\b(culinary|cooking|baking|food|consumer|fcs\b|home ec|child development)/ },
  { id: 'auto', emoji: '🚗', label: 'Automotive & Driver\'s Ed', re: /\b(auto|driver|mechanic)/ },
  { id: 'yearbook', emoji: '📸', label: 'Yearbook & Photography', re: /\b(yearbook|photo)/ },
  { id: 'journalism', emoji: '📰', label: 'Journalism', re: /\b(journalism|newspaper|news\b)/ },
  { id: 'cs', emoji: '💻', label: 'Computer Science & Technology', re: /\b(computer|coding|programming|software|web\b|cs\b|keyboarding|typing|tech)/ },
  { id: 'robotics', emoji: '🤖', label: 'Robotics', re: /\brobot/ },
  { id: 'engineering', emoji: '⚙️', label: 'Engineering', re: /\b(engineer|cad\b|drafting|manufactur)/ },
  { id: 'science', emoji: '🔬', label: 'Science', re: /\b(science|stem\b|lab\b)/ },
  { id: 'english', emoji: '📚', label: 'English & Literature', re: /\b(english|literature|lit\b|reading|language arts|ela\b)/ },
  { id: 'writing', emoji: '✍️', label: 'Writing', re: /\b(writing|composition|rhetoric)/ },
  { id: 'speech', emoji: '🎤', label: 'Speech & Debate', re: /\b(speech|debate|forensics|public speaking)/ },
  { id: 'history', emoji: '🏛️', label: 'History', re: /\b(history|ancient|medieval|civilization)/ },
  { id: 'world', emoji: '🌍', label: 'Geography & World Studies', re: /\b(geograph|world|global|cultures)/ },
  { id: 'law', emoji: '⚖️', label: 'Law', re: /\b(law\b|legal|criminal|justice)/ },
  { id: 'economics', emoji: '💰', label: 'Economics & Finance', re: /\b(econ|financ|money)/ },
  { id: 'business', emoji: '💼', label: 'Business', re: /\b(business|marketing|entrepreneur|accounting|management)/ },
  { id: 'psychology', emoji: '🧠', label: 'Psychology & Sociology', re: /\b(psych|sociolog|philosoph)/ },
  { id: 'social', emoji: '🤝', label: 'Social Studies', re: /\b(social studies|social science)/ },
  { id: 'asl', emoji: '🤟', label: 'Sign Language', re: /\b(asl\b|sign language)/ },
  { id: 'language', emoji: '🗣️', label: 'World Language', re: /\b(spanish|french|german|latin|chinese|mandarin|japanese|italian|korean|arabic|russian|portuguese|hebrew|greek|language|español|francais)/ },
  { id: 'theater', emoji: '🎭', label: 'Theater & Drama', re: /\b(theat|drama|acting|stagecraft)/ },
  { id: 'band', emoji: '🎺', label: 'Band', re: /\b(band|jazz|brass|percussion|winds?\b)/ },
  { id: 'choir', emoji: '🎶', label: 'Choir', re: /\b(choir|chorus|choral|vocal|singers)/ },
  { id: 'orchestra', emoji: '🎻', label: 'Orchestra', re: /\b(orchestra|strings|violin|cello)/ },
  { id: 'music', emoji: '🎵', label: 'Music', re: /\b(music|piano|guitar)/ },
  { id: 'dance', emoji: '💃', label: 'Dance', re: /\bdanc/ },
  { id: 'ceramics', emoji: '🏺', label: 'Ceramics & Sculpture', re: /\b(ceramic|pottery|sculpt)/ },
  { id: 'film', emoji: '🎬', label: 'Film & Media', re: /\b(film|video|media|broadcast|animation)/ },
  { id: 'art', emoji: '🎨', label: 'Art', re: /\b(art|arts|drawing|painting|design|studio)\b/ },
  { id: 'pe', emoji: '🏃', label: 'PE & Sports', re: /\b(physical education|p\.?e\.?(?=\W|$)|gym|fitness|sports?\b|athlet|weight|strength|conditioning)/ },
  { id: 'health', emoji: '🍎', label: 'Health', re: /\b(health|wellness|nutrition)/ },
  { id: 'shop', emoji: '🪚', label: 'Shop & Trades', re: /\b(wood|shop|construction|welding|carpentry|metal|electrical)/ },
  { id: 'study', emoji: '📝', label: 'Study Skills & Test Prep', re: /\b(study|skills|sat\b|act\b|test prep|prep\b|success)/ },
  { id: 'other', emoji: '📘', label: 'Other', re: null },
];

const ICON_BY_ID = new Map(ICONS.map((i) => [i.id, i]));
const PALETTE_INDEX = new Map(PALETTE.map((p, i) => [p.id, i]));

// guessIcon(name) -> an icon id: the first that matches, else 'other'.
export function guessIcon(name) {
  const n = String(name || '').toLowerCase();
  const hit = ICONS.find((i) => i.re && i.re.test(n));
  return hit ? hit.id : 'other';
}

// classLooks(courses, saved) -> Map course id (string) -> { color (palette
// index), colorId, fill, bar, iconId, icon (emoji), name (tidied) }. Colors
// go in turn by the class's place in the list, unless saved[courseId].color
// names one; the icon is the best guess unless saved names one.
export function classLooks(courses, saved = {}) {
  const map = new Map();
  const picks = saved && typeof saved === 'object' ? saved : {};
  visibleCourses(cleanCourseNames(courses || [])).forEach((c, i) => {
    if (!c) return;
    const id = String(c.id ?? c.name);
    const pick = picks[id] || {};
    const color = PALETTE_INDEX.has(pick.color) ? PALETTE_INDEX.get(pick.color) : i % PALETTE.length;
    const iconId = ICON_BY_ID.has(pick.icon) ? pick.icon : guessIcon(c.name);
    const p = PALETTE[color];
    map.set(id, { color, colorId: p.id, fill: p.fill, bar: p.bar, iconId, icon: ICON_BY_ID.get(iconId).emoji, name: c.name });
  });
  return map;
}
