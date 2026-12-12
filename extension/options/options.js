// options.js — the settings page (see the "Schoology Dashboard Settings"
// design): one page, saved automatically on every change.
//   Account · Family rules · Display · Privacy & data · About ·
//   Developer (dev builds only).

import browser from 'webextension-polyfill';
import { closeThisTab } from '../src/close-tab.js';
import { DEFAULT_SETTINGS, hasGradeData } from '../src/rules.js';
import { getSettings, setSettings, getDashboards, getAccount, getLiveTest, setSite, changedFor, getMyTasks, setMyTasks, getClassLook, setClassLook } from '../src/storage.js';
import { ICONS as CLASS_ICONS, PALETTE, classLooks } from '../src/class-look.js';
import { normalizeTask, repeatLabel, tasksFor, isExpired, moveTask } from '../src/my-tasks.js';
import { loadDemo, initials, feedbackHref, ABOUT_URL, REAL_SCHOOLOGY, MOCK_SCHOOLOGY } from '../src/dashboard-view.js';
import { holidayFor } from '../src/holidays.js';
import { escapeHtml } from '../src/html.js';
import { enterDemoMode, exitDemoMode, isDemoMode, hasNoSavedData } from '../src/demo-mode.js';
import npcLogo from '../icons/npc_icon_tiny.png';

const IS_DEV = typeof __DEV__ !== 'undefined' && __DEV__;  
const $ = (id) => document.getElementById(id);

let settings = { ...DEFAULT_SETTINGS, schoologyBase: REAL_SCHOOLOGY };


// --- Saving -----------------------------------------------------------------

let saveTimer = null;
function showSaved(state) {
  const el = $('save-state');
  el.classList.toggle('saving', state === 'saving');
  el.querySelector('span').textContent = state === 'saving' ? 'Saving…' : 'Changes save automatically';
}

async function save(patch) {
  settings = { ...settings, ...patch };
  showSaved('saving');
  await setSettings(settings);
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => showSaved('saved'), 400);
}

// --- Controls -----------------------------------------------------------------

// A slider with its value shown beside it. Saved values outside the range
// (from an older version) show at the nearest end.
function bindSlider(id, key, label = (v) => `${v}%`) {
  const input = $(id);
  const out = $(`${id}-out`);
  const min = Number(input.min);
  const max = Number(input.max);
  const show = () => { out.textContent = label(Number(input.value)); };
  input.value = Math.min(max, Math.max(min, Math.round(Number(settings[key]) || min)));
  show();
  input.addEventListener('input', show);
  input.addEventListener('change', () => {
    show();
    save({ [key]: Number(input.value) });
  });
}

function setSeg(seg, value) {
  for (const b of seg.querySelectorAll('button')) b.setAttribute('aria-checked', String(b.dataset.value === value));
}

function bindSeg(seg, key) {
  setSeg(seg, settings[key]);
  seg.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-value]');
    if (!b) return;
    setSeg(seg, b.dataset.value);
    save({ [key]: b.dataset.value });
  });
}

// An on/off switch (role="switch") for a true/false setting.
function bindSwitch(id, key) {
  const btn = $(id);
  const show = () => btn.setAttribute('aria-checked', String(settings[key] === true));
  show();
  btn.addEventListener('click', () => {
    save({ [key]: settings[key] !== true });
    show();
  });
}

// --- Account -------------------------------------------------------------------

function updatedText(dashboards) {
  let latest = null;
  for (const d of Object.values(dashboards)) if (d.updatedAt && (!latest || d.updatedAt > latest)) latest = d.updatedAt;
  if (!latest) return 'not refreshed yet';
  const when = new Date(latest);
  const time = when.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return when.toDateString() === new Date().toDateString()
    ? `last refreshed today, ${time}`
    : `last refreshed ${when.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}, ${time}`;
}

async function renderAccount() {
  const account = await getAccount();
  const dashboards = (await getDashboards()) || {};
  const site = (() => {
    try {
      return new URL(settings.schoologyBase).host;
    } catch {
      return settings.schoologyBase;
    }
  })();
  const kids = Object.entries(dashboards);
  // Family rules are for parents only; a student's dashboard uses the defaults.
  const uids = Object.keys((await getDashboards()) || {});
  const isParent = account ? account.type === 'parent' : uids.length > 0 && !(uids.length === 1 && uids[0] === 'self');
  $('rules').hidden = !isParent;
  $('rules-link').hidden = !isParent;
  // Own tasks (my-tasks.js): a student's own, or a parent's for each child.
  const isStudent = Boolean(account && account.type === 'student');
  const taskKids = isStudent ? [['self', 'me']] : isParent ? kids.map(([uid, d]) => [uid, (d.studentName || 'Student').split(' ')[0]]) : [];
  $('my-tasks').hidden = !taskKids.length;
  $('my-tasks-link').hidden = !taskKids.length;
  if (taskKids.length) await renderMyTasks(taskKids, isStudent);
  // Each class's color and icon (class-look.js), for the same children.
  const lookKids = taskKids.filter(([uid]) => dashboards[uid]);
  $('class-looks').hidden = !lookKids.length;
  $('class-looks-link').hidden = !lookKids.length;
  if (lookKids.length) await renderClassLooks(lookKids, isStudent, dashboards);
  const known = account && (account.type === 'parent' || account.type === 'student');
  $('account-status').classList.toggle('ok', Boolean(known));
  $('account-title').textContent = !account
    ? 'Not checked yet'
    : account.type === 'parent' ? 'Connected as a parent'
      : account.type === 'student' ? 'Connected as a student'
        : 'Not signed in to Schoology';
  const who = account && account.type === 'parent' ? ` · ${kids.length} ${kids.length === 1 ? 'child' : 'children'}` : '';
  $('account-detail').textContent = `${site}${who} · ${updatedText(dashboards)}`;
  // eslint-disable-next-line no-unsanitized/property -- every value from Schoology goes through escapeHtml above
  $('kids').innerHTML = kids.map(([, d]) => {
    // Classes with grades posted (the ones the dashboard shows).
    const shown = (d.courses || []).filter((c) => hasGradeData(c)).length;
    const pic = d.pictureUrl
      ? `<img class="avatar" src="${escapeHtml(d.pictureUrl)}" alt="">`
      : `<span class="avatar" aria-hidden="true">${escapeHtml(initials(d.studentName))}</span>`;
    return `<div class="kid">${pic}<div class="grow"><div class="strong">${escapeHtml(d.studentName || 'Student')}</div>` +
      `<div class="muted">${shown} ${shown === 1 ? 'class' : 'classes'}</div></div></div>`;
  }).join('');
}

// --- Buttons -------------------------------------------------------------------

$('refresh-btn').addEventListener('click', async () => {
  const btn = $('refresh-btn');
  btn.disabled = true;
  btn.textContent = 'Refreshing…';
  try {
    await browser.runtime.sendMessage({ type: 'refresh-now' });
  } catch {
    // The account box shows the result either way.
  }
  btn.disabled = false;
  btn.textContent = 'Refresh now';
  await renderAccount();
});

// Clear data asks in the page itself: window.confirm closes at once in
// some browsers (and in automated ones). Greyed out when nothing is saved;
// then Show demo data is offered next to it (src/demo-mode.js).
const confirmBox = $('clear-confirm');
$('clear-btn').addEventListener('click', () => {
  confirmBox.hidden = false;
  $('clear-cancel').focus();
});
$('clear-cancel').addEventListener('click', () => {
  confirmBox.hidden = true;
  $('clear-btn').focus();
});
$('clear-yes').addEventListener('click', async () => {
  await browser.storage.local.clear();
  // Reload so every setting shows its default again.
  window.location.reload();
});
$('demo-mode-btn').addEventListener('click', async () => {
  const btn = $('demo-mode-btn');
  btn.disabled = true;
  try {
    await enterDemoMode(browser, { dev: IS_DEV });
    $('clear-status').textContent = 'Demo mode is on. Schoology opens with the made-up students.';
    // Show it where families see it: on Schoology, in a new tab.
    await browser.tabs.create({ url: `${settings.schoologyBase || REAL_SCHOOLOGY}/` }).catch(() => {});
  } catch (err) {
    $('clear-status').textContent = `Could not load demo data: ${err.message || err}`;
  }
  btn.disabled = false;
  await renderDataState();
  await renderAccount();
});
$('demo-exit').addEventListener('click', async () => {
  await exitDemoMode(browser);
  window.location.reload();
});

async function renderDataState() {
  const [empty, demo] = await Promise.all([hasNoSavedData(browser).catch(() => false), isDemoMode().catch(() => false)]);
  $('clear-btn').disabled = empty;
  $('clear-btn').title = empty ? 'Nothing is saved' : '';
  if (empty) confirmBox.hidden = true;
  $('demo-mode-btn').hidden = !empty;
  $('demo-banner').hidden = !demo;
}

// --- Developer (dev builds only) ------------------------------------------------

function setupDev() {
  if (!IS_DEV) return;
  for (const el of document.querySelectorAll('.dev-only')) el.hidden = false;
  const v = browser.runtime.getManifest().version_name || '';
  const stamp = v.includes('-dev.') ? v.split('-dev.')[1].replace(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2}).*$/, '$2/$3 $4:$5') : '';
  $('dev-build').textContent = stamp ? `Dev builds only · built ${stamp} UTC` : 'Dev builds only';
  const seg = $('source-seg');
  setSeg(seg, settings.schoologyBase === MOCK_SCHOOLOGY ? 'mock' : 'real');
  seg.addEventListener('click', async (e) => {
    const b = e.target.closest('button[data-value]');
    if (!b) return;
    setSeg(seg, b.dataset.value);
    await save({ schoologyBase: b.dataset.value === 'mock' ? MOCK_SCHOOLOGY : REAL_SCHOOLOGY });
    setSite(settings.schoologyBase);
    await renderAccount();
  });
  const out = $('dev-result');
  $('live-test-btn').addEventListener('click', async () => {
    out.hidden = false;
    out.textContent = 'Running live connection test…';
    try {
      const stored = (await getSettings()) || {};
      const url = stored.lastGradesUrl || `${settings.schoologyBase}/home`;
      const evidence = await browser.runtime.sendMessage({ type: 'run-live-probe', url });
      out.textContent = JSON.stringify(evidence, null, 2);
      if (await getLiveTest()) out.textContent += `\n\nStored as liveTest at ${new Date().toISOString()}.`;
    } catch (err) {
      out.textContent = `Live test failed: ${err.message || err}`;
    }
  });
  $('demo-btn').addEventListener('click', async () => {
    out.hidden = false;
    try {
      await loadDemo(browser);
      out.textContent = 'Demo data loaded (made-up families).';
    } catch (err) {
      out.textContent = `Could not load demo data: ${err.message || err}`;
    }
    await renderAccount();
  });
}

// --- Own tasks (my-tasks.js) ------------------------------------------------------

// Whose tasks are shown: 'self' for a student; for a parent, the child
// picked (?kid= from the dashboard's +, else the first).
let taskKid = null;
let editingId = null;
const ICONS = {
  up: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 15l6-6 6 6"/></svg>',
  down: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
  edit: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/></svg>',
  trash: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
};

const readTasks = async () => tasksFor(await getMyTasks(), taskKid);
async function writeTasks(list) {
  const all = await getMyTasks();
  const base = all && typeof all === 'object' && !Array.isArray(all) ? all : {};
  await setMyTasks({ ...base, [taskKid]: list });
}

async function renderMyTasks(kids, isStudent) {
  const wanted = new URLSearchParams(location.search).get('kid');
  if (!kids.some(([uid]) => uid === taskKid)) taskKid = kids.some(([uid]) => uid === wanted) ? wanted : kids[0][0];
  const picker = $('task-kids');
  picker.hidden = isStudent || kids.length < 2;
  // eslint-disable-next-line no-unsanitized/property -- names go through escapeHtml
  picker.innerHTML = kids.map(([uid, n]) => `<button type="button" role="radio" data-kid="${escapeHtml(uid)}" aria-checked="${uid === taskKid}">${escapeHtml(n)}</button>`).join('');
  const tasks = await readTasks();
  const now = Date.now();
  // eslint-disable-next-line no-unsanitized/property -- task names go through escapeHtml
  $('task-list').innerHTML = tasks.length
    ? tasks.map((t, i) => {
      const on = !t.off && !isExpired(t, now);
      return `<li class="${on ? '' : 'off'}${t.id === editingId ? ' editing' : ''}" data-id="${escapeHtml(t.id)}">` +
        `<div class="order"><button type="button" data-move="-1" aria-label="Move up" title="Move up"${i === 0 ? ' disabled' : ''}>${ICONS.up}</button>` +
        `<button type="button" data-move="1" aria-label="Move down" title="Move down"${i === tasks.length - 1 ? ' disabled' : ''}>${ICONS.down}</button></div>` +
        `<div class="grow"><div class="strong">${escapeHtml(t.name)}</div><div class="muted">${escapeHtml(repeatLabel(t, now))}${t.off ? ' · off' : ''}</div></div>` +
        `<button type="button" class="switch" role="switch" data-toggle aria-checked="${on}" aria-label="${escapeHtml(t.name)} on"><span></span></button>` +
        `<button type="button" class="icon-only" data-edit aria-label="Edit ${escapeHtml(t.name)}" title="Edit">${ICONS.edit}</button>` +
        `<button type="button" class="icon-only trash" data-remove aria-label="Remove ${escapeHtml(t.name)}" title="Remove">${ICONS.trash}</button></li>`;
    }).join('')
    : '<li class="empty">No tasks yet. Add one below.</li>';
}

function setupMyTasks() {
  const days = [...document.querySelectorAll('#task-form .days button')];
  for (const b of days) b.addEventListener('click', () => b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true')));
  const fillForm = (t) => {
    $('task-name').value = t ? t.name : '';
    $('task-time').value = (t && t.time) || '';
    $('task-until').value = (t && t.until) || '';
    const on = t ? t.days : [1, 2, 3, 4, 5];
    for (const b of days) b.setAttribute('aria-pressed', String(on.includes(Number(b.dataset.day))));
    $('task-add').textContent = t ? 'Save' : 'Add';
    $('task-cancel').hidden = !t;
  };
  const stopEditing = () => { editingId = null; fillForm(null); };
  $('task-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const list = await readTasks();
    const old = editingId && list.find((t) => t.id === editingId);
    const task = normalizeTask({
      name: $('task-name').value,
      days: days.filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => Number(b.dataset.day)),
      time: $('task-time').value,
      until: $('task-until').value,
      off: Boolean(old && old.off),
    }, old ? old.id : `t${Date.now().toString(36)}`);
    if (!task) { $('task-name').focus(); return; }
    await writeTasks(old ? list.map((t) => (t.id === old.id ? task : t)) : [...list, task]);
    stopEditing();
    renderAccount();
  });
  $('task-cancel').addEventListener('click', () => { stopEditing(); renderAccount(); });
  $('task-kids').addEventListener('click', (e) => {
    const kid = e.target.closest('[data-kid]')?.dataset.kid;
    if (!kid || kid === taskKid) return;
    taskKid = kid;
    stopEditing();
    renderAccount();
  });
  $('task-list').addEventListener('click', async (e) => {
    const btn = e.target.closest('button');
    const id = btn && btn.closest('li[data-id]')?.dataset.id;
    if (!id) return;
    let list = await readTasks();
    const task = list.find((t) => t.id === id);
    if (!task) return;
    if (btn.dataset.move) {
      list = moveTask(list, id, Number(btn.dataset.move));
    } else if (btn.hasAttribute('data-toggle')) {
      const on = btn.getAttribute('aria-checked') === 'true';
      // Turning on an expired task clears its end date.
      const next = { ...task };
      if (on) next.off = true;
      else { delete next.off; if (isExpired(task)) delete next.until; }
      list = list.map((t) => (t.id === id ? next : t));
    } else if (btn.hasAttribute('data-edit')) {
      editingId = id;
      fillForm(task);
      $('task-name').focus();
      renderAccount();
      return;
    } else if (btn.hasAttribute('data-remove')) {
      list = list.filter((t) => t.id !== id);
      if (editingId === id) stopEditing();
    } else {
      return;
    }
    await writeTasks(list);
    renderAccount();
  });
}

// --- Menu highlight ---------------------------------------------------------------

// --- Classes: each class's color and icon (class-look.js) -------------------------

// Whose classes are shown: 'self' for a student; for a parent, the child
// picked (?kid=, else the first), as in Custom tasks.
let lookKid = null;
let lookDashboards = {};

async function renderClassLooks(kids, isStudent, dashboards) {
  lookDashboards = dashboards;
  const wanted = new URLSearchParams(location.search).get('kid');
  if (!kids.some(([uid]) => uid === lookKid)) lookKid = kids.some(([uid]) => uid === wanted) ? wanted : kids[0][0];
  const picker = $('look-kids');
  picker.hidden = isStudent || kids.length < 2;
  // eslint-disable-next-line no-unsanitized/property -- names go through escapeHtml
  picker.innerHTML = kids.map(([uid, n]) => `<button type="button" role="radio" data-kid="${escapeHtml(uid)}" aria-checked="${uid === lookKid}">${escapeHtml(n)}</button>`).join('');
  await drawClassLooks();
}

async function drawClassLooks() {
  const courses = ((lookDashboards[lookKid] || {}).courses) || [];
  const looks = classLooks(courses, (await getClassLook()) || {});
  // eslint-disable-next-line no-unsanitized/property -- class names go through escapeHtml; icons and colors are our own
  $('look-list').innerHTML = looks.size
    ? [...looks].map(([cid, l]) => {
      const name = escapeHtml(l.name || 'Class');
      const icons = CLASS_ICONS.map((i) => `<option value="${i.id}"${i.id === l.iconId ? ' selected' : ''}>${i.emoji} ${escapeHtml(i.label)}</option>`).join('');
      const swatches = PALETTE.map((p, n) => `<button type="button" role="radio" data-color="${p.id}" aria-checked="${n === l.color}" aria-label="${p.name}" title="${p.name}" style="--fill:${p.fill};--bar:${p.bar}"></button>`).join('');
      return `<li data-cid="${escapeHtml(cid)}" style="--bar:${l.bar}">` +
        `<select aria-label="Icon for ${name}">${icons}</select>` +
        `<span class="strong look-name">${name}</span>` +
        `<div class="swatches" role="radiogroup" aria-label="Color for ${name}">${swatches}</div></li>`;
    }).join('')
    : '<li class="empty">No classes yet.</li>';
}

// Saves this class's look: both its color and its icon, as shown now.
async function saveClassLook(li, change) {
  const cid = li.dataset.cid;
  const color = change.color || li.querySelector('.swatches [aria-checked="true"]')?.dataset.color;
  const icon = change.icon || li.querySelector('select').value;
  const all = (await getClassLook()) || {};
  await setClassLook({ ...all, [cid]: { color, icon } });
  showSaved('saved');
  await drawClassLooks();
}

function setupClassLooks() {
  $('look-kids').addEventListener('click', async (e) => {
    const b = e.target.closest('button[data-kid]');
    if (!b || b.dataset.kid === lookKid) return;
    lookKid = b.dataset.kid;
    for (const x of $('look-kids').querySelectorAll('button')) x.setAttribute('aria-checked', String(x === b));
    await drawClassLooks();
  });
  $('look-list').addEventListener('click', (e) => {
    const b = e.target.closest('.swatches button[data-color]');
    if (b) saveClassLook(b.closest('li'), { color: b.dataset.color });
  });
  $('look-list').addEventListener('change', (e) => {
    if (e.target.matches('select')) saveClassLook(e.target.closest('li'), { icon: e.target.value });
  });
}

function setupMenu() {
  const links = [...document.querySelectorAll('.side a')];
  const mark = () => {
    const id = (location.hash || '#account').slice(1);
    for (const a of links) a.classList.toggle('active', a.getAttribute('href') === `#${id}`);
  };
  window.addEventListener('hashchange', mark);
  mark();
}

// --- Start ------------------------------------------------------------------------

async function init() {
  const stored = (await getSettings()) || {};
  settings = { ...settings, ...stored };
  // The account box shows the Schoology site used last (each site has its
  // own account and data).
  setSite(settings.schoologyBase);
  bindSlider('grade-threshold', 'gradeThreshold');
  bindSlider('missing-threshold', 'missingThreshold', (v) => `${v} ${v === 1 ? 'item' : 'items'}`);
  bindSlider('overdue-threshold', 'overdueThreshold', (v) => `${v} items`);
  bindSlider('doing-well-percent', 'doingWellPercent');
  for (const seg of document.querySelectorAll('.seg[data-setting]')) bindSeg(seg, seg.dataset.setting);
  bindSwitch('hide-old-overdue', 'hideOldOverdue');
  $('credit-logo').src = npcLogo;
  // The logo at the top; on and just before a holiday, its picture
  // (holidays.js), and hovering it names the day.
  const holiday = holidayFor(Date.now());
  const logo = $('top-logo');
  if (holiday) {
    logo.src = browser.runtime.getURL(`icons/holidays/${holiday.slug}.webp`);
    logo.classList.add('holiday');
    logo.alt = holiday.name;
    logo.title = holiday.label;
    logo.removeAttribute('width');
  } else {
    logo.src = browser.runtime.getURL('icons/icon128.png');
  }
  $('close-btn').addEventListener('click', closeThisTab);
  $('about-site').href = ABOUT_URL;
  $('about-name').href = ABOUT_URL;
  $('feedback-link').href = feedbackHref(browser);
  $('version').textContent = `Version ${browser.runtime.getManifest().version}`;
  setupDev();
  setupMyTasks();
  setupClassLooks();
  setupMenu();
  await renderAccount();
  await renderDataState();
  // Opened at a section shown only once the account is known (e.g. #my-tasks).
  if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  requestAnimationFrame(() => document.body.classList.add('ready'));
  // Keep the account box and class list current if a refresh finishes.
  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    renderDataState();
    if ('settings' in changes) {
      const base = (changes.settings.newValue || {}).schoologyBase;
      if (base && base !== settings.schoologyBase) { settings = { ...settings, schoologyBase: base }; setSite(base); renderAccount(); }
    }
    if (changedFor(changes, ['dashboards', 'account'])) renderAccount();
  });
}

init();
