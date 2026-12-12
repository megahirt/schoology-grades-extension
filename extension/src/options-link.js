// options-link.js — where the settings page opens when a dashboard button
// asks for one section of it (the background's `open-options` message):
// `section` is a section's id (e.g. "my-tasks"), `kid` a child's uid ('self'
// for a student). Only plain names and ids are used; anything else opens the
// page as usual (null) or leaves the child out.

export function optionsPath(section, kid) {
  if (!/^[a-z-]+$/.test(String(section || ''))) return null;
  const child = /^[\w-]+$/.test(String(kid || '')) ? `?kid=${kid}` : '';
  return `options/options.html${child}#${section}`;
}
