// html.js — the one place that makes text and links safe to put in HTML.
//
// Everything shown comes from Schoology pages, which teachers write: put
// text through escapeHtml, and links through safeUrl, before they go into
// markup.

// Text (or an attribute value) as HTML: & < > " and ' escaped.
export function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// `url` if it is an http(s) address (and, given `origin`, on that origin),
// else null. A javascript: or data: link from a Schoology page must never
// become a link in the dashboard. Relative URLs resolve against `base`.
export function safeUrl(url, { base, origin } = {}) {
  if (!url) return null;
  let u;
  try {
    u = new URL(String(url), base || undefined);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  if (origin) {
    let want;
    try {
      want = new URL(origin).origin;
    } catch {
      return null;
    }
    if (u.origin !== want) return null;
  }
  return u.href;
}

// Whether a URL or path is Schoology's sign-in page ("/login" followed by
// a word break, "?", "#" or the end: /login, /login/ldap, /login?x=1).
export function isLoginPath(urlOrPath) {
  return /\/login(\b|\?|#|$)/i.test(String(urlOrPath || ''));
}
