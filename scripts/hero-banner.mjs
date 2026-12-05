// hero-banner.mjs — the wide store banners with Snoopy as the main image:
// a big Snoopy tile on the left, the name and one line beside him, and a
// faint trail of paw prints walking in. Used by store-assets.mjs (the
// Chrome/Edge marquee) and appstore-assets.mjs (the App Store header and
// search-results images). Snoopy comes from site/img/snoopy-icon.png
// (1024×1024), so he stays sharp at any banner size.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SNOOPY = `data:image/png;base64,${readFileSync(path.join(ROOT, 'site/img/snoopy-icon.png')).toString('base64')}`;

// The paw from the dashboard's week progress (extension/src/dashboard-sections.js).
const PAW = '<ellipse cx="12" cy="15.5" rx="5" ry="4.3"/><ellipse cx="5.6" cy="9.6" rx="2.1" ry="2.5" transform="rotate(-25 5.6 9.6)"/>' +
  '<ellipse cx="9.8" cy="6" rx="2.2" ry="2.6" transform="rotate(-8 9.8 6)"/><ellipse cx="14.2" cy="6" rx="2.2" ry="2.6" transform="rotate(8 14.2 6)"/>' +
  '<ellipse cx="18.4" cy="9.6" rx="2.1" ry="2.5" transform="rotate(25 18.4 9.6)"/>';

// A line of paw prints from (x, y), stepping right and a little up,
// alternating left and right feet. `size` is one print's width.
export function pawTrail({ x, y, size, steps, color, rise = 0.18 }) {
  let out = '';
  for (let i = 0; i < steps; i++) {
    const px = x + i * size * 1.45;
    const py = y - i * size * rise + (i % 2 ? size * 0.55 : 0);
    out += `<svg viewBox="0 0 24 24" width="${size}" height="${size}" style="position:absolute;left:${Math.round(px)}px;top:${Math.round(py)}px;fill:${color}" aria-hidden="true">` +
      `<g transform="rotate(${80 + (i % 2 ? 12 : -12)} 12 12)">${PAW}</g></svg>`;
  }
  return out;
}

// Snoopy and the words, laid out in a row and centred in `box` (the area
// that must stay readable, e.g. Apple's art safe area).
//   icon   Snoopy's tile size in px
//   name   the name's font size in px ("for Schoology" is 0.55 of it)
//   line   one line under the name (font 0.42 of the name)
//   small  an optional smaller line
export function heroBlock(box, { icon, name, line, small = '', gap = Math.round(icon * 0.11) }) {
  return `<div class="hero" style="left:${box.x}px;top:${box.y}px;width:${box.w}px;height:${box.h}px;gap:${gap}px">
    <img class="snoopy" src="${SNOOPY}" alt="" style="width:${icon}px;height:${icon}px;border-radius:${Math.round(icon * 0.2)}px;box-shadow:0 0 0 ${Math.max(3, Math.round(icon * 0.022))}px rgba(255,255,255,0.95), 0 ${Math.round(icon * 0.05)}px ${Math.round(icon * 0.14)}px rgba(0,0,0,0.3)">
    <div class="hero-words">
      <div class="hero-name" style="font-size:${name}px">Snoopy&#39;s Grades</div>
      <div class="hero-for" style="font-size:${Math.round(name * 0.55)}px">for Schoology</div>
      <div class="hero-line" style="font-size:${Math.round(name * 0.42)}px">${line}</div>
      ${small ? `<div class="hero-small" style="font-size:${Math.round(name * 0.3)}px">${small}</div>` : ''}
    </div>
  </div>`;
}

export const HERO_CSS = `
  .hero { position: absolute; display: flex; align-items: center; justify-content: center; box-sizing: border-box; }
  .snoopy { display: block; flex: none; object-fit: cover; }
  .hero-words { display: flex; flex-direction: column; min-width: 0; }
  .hero-name { color: var(--hero-name, inherit); font-weight: 800; letter-spacing: -0.02em; line-height: 1.02; white-space: nowrap; }
  .hero-for { font-weight: 500; opacity: 0.9; line-height: 1.1; margin-top: 0.08em; }
  .hero-line { font-weight: 500; line-height: 1.25; margin-top: 0.7em; }
  .hero-small { opacity: 0.8; line-height: 1.3; margin-top: 0.8em; }`;
