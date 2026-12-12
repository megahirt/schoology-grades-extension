// options-link.test.js — where the settings page opens (src/options-link.js).
import { describe, it, expect } from 'vitest';
import { optionsPath } from '../../extension/src/options-link.js';

describe('optionsPath', () => {
  it('opens at a section, for a child', () => {
    expect(optionsPath('my-tasks', '2000002')).toBe('options/options.html?kid=2000002#my-tasks');
    expect(optionsPath('my-tasks', 'self')).toBe('options/options.html?kid=self#my-tasks');
    expect(optionsPath('my-tasks')).toBe('options/options.html#my-tasks');
  });
  it('drops a child id that is not a plain id', () => {
    expect(optionsPath('my-tasks', 'a&b=c')).toBe('options/options.html#my-tasks');
    expect(optionsPath('my-tasks', '../x')).toBe('options/options.html#my-tasks');
  });
  it('is null for no section or one that is not a plain name (open the page as usual)', () => {
    expect(optionsPath('')).toBeNull();
    expect(optionsPath(undefined, 'self')).toBeNull();
    expect(optionsPath('x"><script>', 'self')).toBeNull();
  });
});
