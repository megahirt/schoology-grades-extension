import { describe, it, expect } from 'vitest';
import { escapeHtml, safeUrl, isLoginPath } from '../../extension/src/html.js';

describe('html helpers', () => {
  it('escapes all five HTML characters', () => {
    expect(escapeHtml(`<a href="x" title='y'>&</a>`)).toBe('&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;&lt;/a&gt;');
    expect(escapeHtml(null)).toBe('');
  });

  it('safeUrl keeps http(s) links and drops every other scheme', () => {
    expect(safeUrl('https://app.schoology.com/assignment/1')).toBe('https://app.schoology.com/assignment/1');
    expect(safeUrl('/assignment/1', { base: 'https://app.schoology.com' })).toBe('https://app.schoology.com/assignment/1');
    expect(safeUrl('http://localhost:8123/x')).toBe('http://localhost:8123/x');
    for (const bad of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', ' javascript:alert(1)', 'data:text/html,<b>x</b>', 'vbscript:x', 'file:///etc/passwd', '', null, 'not a url']) {
      expect(safeUrl(bad), String(bad)).toBeNull();
    }
  });

  it('safeUrl with an origin only allows that site', () => {
    const origin = 'https://app.schoology.com';
    expect(safeUrl('/messages/new/course/1?recipient_uids=2', { base: origin + '/', origin })).toBe('https://app.schoology.com/messages/new/course/1?recipient_uids=2');
    expect(safeUrl('https://evil.example/messages/new/course/1', { base: origin + '/', origin })).toBeNull();
    expect(safeUrl('//evil.example/messages/new/', { base: origin + '/', origin })).toBeNull();
  });

  it('isLoginPath spots Schoology sign-in pages', () => {
    for (const yes of ['/login', '/login/ldap', '/login?school=1', 'https://app.schoology.com/login#x']) expect(isLoginPath(yes), yes).toBe(true);
    for (const no of ['/home', '/loginx', '/grades/grades', '', null]) expect(isLoginPath(no), String(no)).toBe(false);
  });
});
