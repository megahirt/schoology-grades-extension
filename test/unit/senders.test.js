// Which site a message may act on (src/senders.js): a Schoology page can't
// name another site; the extension's own pages can.
import { describe, it, expect } from 'vitest';
import { fromExtensionPage, requestedSite, printSite } from '../../extension/src/senders.js';

const BASE = 'chrome-extension://abcdef/';
const page = { url: 'https://app.schoology.com/course/1/materials', tab: { id: 3, url: 'https://app.schoology.com/course/1/materials' } };
const popup = { url: `${BASE}popup/popup.html` };

describe('senders', () => {
  it('trusts only the extension pages', () => {
    expect(fromExtensionPage(popup, BASE)).toBe(true);
    expect(fromExtensionPage(undefined, BASE)).toBe(true);
    expect(fromExtensionPage({}, BASE)).toBe(true);
    expect(fromExtensionPage(page, BASE)).toBe(false);
    // In a tab, but no URL known: not trusted.
    expect(fromExtensionPage({ tab: { id: 3 } }, BASE)).toBe(false);
    // A look-alike address is not the extension.
    expect(fromExtensionPage({ url: 'chrome-extension://abcdefg/popup.html' }, BASE)).toBe(false);
  });

  it('a content script acts on its own page, whatever it names', () => {
    expect(requestedSite('https://evil.example', page, BASE)).toBe(page.url);
    expect(requestedSite('https://school.example', popup, BASE)).toBe('https://school.example');
    expect(requestedSite(undefined, popup, BASE)).toBe(null);
    expect(requestedSite('https://evil.example', { tab: { id: 3 } }, BASE)).toBe(null);
  });
});

describe('printSite', () => {
  const known = ['https://app.schoology.com', 'https://schoology.example.org'];
  it('prints the site the panel shows when the family already has it', () => {
    // The panel on the school's page switched to the parent account on app.schoology.com.
    expect(printSite('https://app.schoology.com', 'https://schoology.example.org', known)).toBe('https://app.schoology.com');
  });
  it('keeps the allowed site for an unknown, missing or bad name', () => {
    expect(printSite('https://evil.example.com', 'https://app.schoology.com', known)).toBe('https://app.schoology.com');
    expect(printSite(null, 'https://app.schoology.com', known)).toBe('https://app.schoology.com');
    expect(printSite('not a url', 'https://app.schoology.com', known)).toBe('https://app.schoology.com');
  });
});
