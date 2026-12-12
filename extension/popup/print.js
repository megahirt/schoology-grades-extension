// print.js — the print page (popup/print.html?site=<origin>&uid=<child>):
// one child's dashboard on one sheet of Letter paper (src/print-view.js).
// A parent with two or more children gets a box per child in the bar, with
// the child they were looking at ticked. One child ticked: that child's
// sheet. Two or more: a strip per child, up to 3 a page, with a dotted cut
// line between them (?uids=a,b keeps the choice). With one child the page
// opens the print dialog by itself once it's laid out; with several it
// waits for the Print button, so the boxes are seen first (?auto=0 always
// waits, for tests). Nothing leaves the device: it reads the same local
// storage as the dashboard.

import browser from 'webextension-polyfill';
import { renderPrintSheet, renderSlip, renderFamilyPages, familyPages, slipHeight, balanceColumns, fitToOnePage, PRINT_CSS } from '../src/print-view.js';
import { escapeHtml } from '../src/html.js';
import { closeThisTab } from '../src/close-tab.js';
import { setSite, getSettings, getDashboards, getTurnedIn, getMarkedDone, storageGet } from '../src/storage.js';
import { effectiveSettings, isStudentAccount, familyDueDates } from '../src/rules.js';

// Storage reads the API from globalThis.browser.
if (!globalThis.browser) globalThis.browser = browser;

const style = document.createElement('style');
style.textContent = PRINT_CSS;
document.head.append(style);

async function main() {
  const params = new URLSearchParams(window.location.search);
  const site = params.get('site');
  if (site) setSite(site);
  const dashboards = (await getDashboards()) || {};
  const uids = Object.keys(dashboards);
  const uid = uids.includes(params.get('uid')) ? params.get('uid') : uids[0];
  const sheet = document.getElementById('sheet');
  const btn = document.getElementById('print-btn');
  btn.addEventListener('click', () => window.print());
  document.getElementById('close-btn').addEventListener('click', () => { closeThisTab(); });
  if (!uid) {
    sheet.innerHTML = '<p>No grades to print yet. Open Schoology, let the dashboard refresh, then press Print again.</p>';
    btn.disabled = true;
    return;
  }
  const account = await storageGet('account', null);
  const settings = effectiveSettings(await getSettings(), { isStudent: isStudentAccount(account, dashboards) });
  const isParentView = uids.length > 1 || uid !== 'self';
  const marks = { turnedIn: ((await getTurnedIn()) || {})[uid], done: ((await getMarkedDone()) || {})[uid] };
  const schoolDueDates = familyDueDates(dashboards);
  if (uids.length > 1) {
    await parentPrint({ params, dashboards, uids, uid, settings: { ...settings, schoolDueDates } });
    return;
  }
  await drawSheet({ d: dashboards[uid], settings: { ...settings, schoolDueDates }, marks, isParentView });
  if (params.get('auto') !== '0') setTimeout(() => window.print(), 300);
}

// One child on one sheet, cut to fit.
async function drawSheet({ d, settings, marks, isParentView, quiet = false }) {
  const pagesEl = document.getElementById('pages');
  pagesEl.innerHTML = '<div class="paper"><div id="sheet" class="sheet"></div></div>';
  const sheet = document.getElementById('sheet');
  // School breaks are found from every child's due dates (rules.js).
  // eslint-disable-next-line no-unsanitized/property -- renderPrintSheet escapes every value from Schoology
  sheet.innerHTML = renderPrintSheet({ d, settings, marks, isParentView });
  document.title = `${d.studentName || 'Grades'} – Snoopy's Grades`;
  if (document.fonts && document.fonts.ready) await document.fonts.ready;
  balanceColumns(sheet);
  const { trimmed, scale } = fitToOnePage(sheet);
  document.body.dataset.fit = JSON.stringify({ trimmed, scale });
  if (!quiet) {
    document.getElementById('bar-text').textContent = trimmed
      ? 'One page, Letter size. Some long lists are cut short to fit.'
      : 'One page, Letter size.';
  }
}

// A parent with several children: a box per child, the one they were
// looking at ticked. One ticked: that child's sheet. More: a slip per child
// (renderSlip), up to 3 a page. Each slip is cut to its strip like the
// one-child sheet is cut to its page, except that recent grades go first
// and lists keep at least 2 items.
async function parentPrint({ params, dashboards, uids, uid, settings }) {
  const turnedIn = (await getTurnedIn()) || {};
  const markedDone = (await getMarkedDone()) || {};
  const pagesEl = document.getElementById('pages');
  const extra = document.getElementById('bar-extra');
  const wanted = (params.get('uids') || '').split(',').filter((u) => uids.includes(u));
  const picked = new Set(wanted.length ? wanted : [uid]);
  document.getElementById('bar-text').textContent = '';
  // eslint-disable-next-line no-unsanitized/property -- names are escaped
  extra.innerHTML = uids.map((u) => `<label><input type="checkbox" value="${escapeHtml(u)}"${picked.has(u) ? ' checked' : ''}> ${escapeHtml((dashboards[u].studentName || 'Student').split(' ')[0])}</label>`).join('');
  const draw = async () => {
    const chosen = uids.filter((u) => picked.has(u));
    document.getElementById('print-btn').disabled = !chosen.length;
    if (chosen.length === 1) {
      const u = chosen[0];
      await drawSheet({ d: dashboards[u], settings, marks: { turnedIn: turnedIn[u], done: markedDone[u] }, isParentView: true, quiet: true });
      return;
    }
    const pages = familyPages(chosen);
    // eslint-disable-next-line no-unsanitized/property -- renderSlip escapes every value from Schoology
    pagesEl.innerHTML = renderFamilyPages(pages.map((page) => page.map((u) => ({
      html: renderSlip({ d: dashboards[u], settings, marks: { turnedIn: turnedIn[u] }, isParentView: true }),
    }))));
    document.title = "Family – Snoopy's Grades";
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    const fits = [];
    for (const sheet of pagesEl.querySelectorAll('.sheet.family')) {
      const h = slipHeight(Number(sheet.dataset.slips));
      for (const slip of sheet.querySelectorAll('.slip')) {
        slip.style.height = `${h}px`;
        const inner = slip.querySelector('.slip-in');
        balanceColumns(inner);
        // Too tall: recent grades give way first. Their list is shortened
        // (down to 2, with a "+N more" line), the columns evened out again
        // each time; if that's not enough they go altogether. Then the to-do
        // lists are cut (fitToOnePage).
        const tall = () => inner.scrollHeight > h + 1;
        const optional = inner.querySelector('[data-optional]');
        if (tall() && optional) {
          const ul = optional.querySelector('ul[data-list]');
          const rows = () => [...ul.querySelectorAll('li:not(.more)')];
          while (tall() && rows().length > 2) {
            rows().at(-1).remove();
            let more = ul.querySelector('li.more');
            if (!more) { more = document.createElement('li'); more.className = 'more'; ul.append(more); }
            more.textContent = `+${Number(ul.dataset.total) - rows().length} more (see the dashboard)`;
            balanceColumns(inner);
          }
          if (tall()) { optional.remove(); balanceColumns(inner); }
        }
        fits.push(fitToOnePage(inner, h, { minItems: 2 }));
      }
    }
    document.body.dataset.fit = JSON.stringify(fits);
  };
  extra.addEventListener('change', (e) => {
    const box = e.target;
    if (!box || box.type !== 'checkbox') return;
    if (box.checked) picked.add(box.value); else picked.delete(box.value);
    const url = new URL(window.location.href);
    url.searchParams.set('uids', uids.filter((u) => picked.has(u)).join(','));
    window.history.replaceState(null, '', url.href);
    draw().catch(() => {});
  });
  await draw();
}

main().catch((e) => {
  document.getElementById('sheet').textContent = `Couldn't lay out the page: ${e && e.message ? e.message : e}`;
});
