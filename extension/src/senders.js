// senders.js — who sent a message to the background, and which site it may
// act on (background.js onMessage).
//
// The extension's own pages (popup, dashboard, print, settings) may name a
// site. A content script only ever acts on the page it runs in, whatever its
// message says, so a Schoology page can't steer the background to another
// site.

// Whether `sender` is one of the extension's own pages: no tab and no page
// (the worker's own callers), or a page under the extension's base URL
// (`browser.runtime.getURL('')`). A sender in a tab whose URL is unknown is
// not trusted.
export function fromExtensionPage(sender, extensionBase) {
  const url = sender && (sender.url || (sender.tab && sender.tab.url));
  if (!url) return !(sender && sender.tab);
  return Boolean(extensionBase) && String(url).startsWith(extensionBase);
}

// The site (or page URL) a message may act on: what an extension page names,
// else the sending page's own URL (null when that is unknown).
export function requestedSite(named, sender, extensionBase) {
  if (fromExtensionPage(sender, extensionBase)) return named || null;
  return (sender && (sender.url || (sender.tab && sender.tab.url))) || null;
}
