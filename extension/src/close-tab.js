// close-tab.js — close an extension page that was opened in its own tab
// (Settings, the print page) and go back to Schoology: if a Schoology tab is
// open in this window, the one used last comes to the front first; the
// browser picks the tab to show otherwise.
import browser from 'webextension-polyfill';

export async function closeThisTab() {
  try {
    const me = await browser.tabs.getCurrent();
    const tabs = await browser.tabs.query({ currentWindow: true });
    const isSchoology = (t) => { try { return /schoology/i.test(new URL(t.url).hostname); } catch { return false; } };
    const back = tabs.filter((t) => (!me || t.id !== me.id) && isSchoology(t))
      .sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))[0];
    if (back) await browser.tabs.update(back.id, { active: true });
    if (me) { await browser.tabs.remove(me.id); return; }
  } catch { /* fall through */ }
  window.close();
}
