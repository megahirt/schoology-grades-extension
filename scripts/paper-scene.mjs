// paper-scene.mjs — the print view drawn as a real sheet of paper on a desk.
//
// Shared by site-screenshots.mjs (site/img/print-paper.png), store-assets.mjs
// (store/chrome/screenshot-6.png) and appstore-assets.mjs (the 4th iPhone
// and iPad screenshots). Everything is CSS and SVG filters: no photos.
// `src` is the flat capture of popup/print.html's .paper (Letter, 8.5×11).

// Light oak: stretched noise for the grain, tinted warm, plus soft light
// from the top left.
const WOOD_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1200">
  <filter id="g" x="0" y="0" width="100%" height="100%">
    <feTurbulence type="fractalNoise" baseFrequency="0.0025 0.09" numOctaves="4" seed="7" stitchTiles="stitch"/>
    <feColorMatrix values="0 0 0 0 0.45  0 0 0 0 0.29  0 0 0 0 0.14  0 0 0 1.1 -0.38"/>
  </filter>
  <rect width="100%" height="100%" filter="url(#g)"/>
</svg>`;

// Fine paper fibres, very faint.
const FIBRE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400">
  <filter id="f"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="3" stitchTiles="stitch"/>
  <feColorMatrix values="0 0 0 0 0.35  0 0 0 0 0.33  0 0 0 0 0.3  0 0 0 0.9 -0.35"/></filter>
  <rect width="100%" height="100%" filter="url(#f)"/>
</svg>`;

// Single quotes: these end up inside style="…" attributes.
const svgUrl = (svg) => `url('data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}')`;

// The desk, as a CSS background. `k` scales the grain with the image.
export function deskBackground(k = 1) {
  return [
    'radial-gradient(120% 90% at 20% 10%, rgba(255,250,240,0.35), rgba(255,250,240,0) 60%)',
    'radial-gradient(140% 120% at 50% 50%, rgba(0,0,0,0) 55%, rgba(70,40,15,0.22))',
    `${svgUrl(WOOD_SVG)} 0 0 / ${Math.round(1200 * k)}px ${Math.round(1200 * k)}px`,
    '#d8b98e',
  ].join(', ');
}

// One sheet `w` px wide (Letter: height = w × 11/8.5), turned `angle`
// degrees, placed by `style` (position it absolutely).
export function sheet(src, w, { angle = -2.2, style = '' } = {}) {
  const h = Math.round((w * 11) / 8.5);
  const s = w / 816; // 816 CSS px = 8.5 in
  const px = (n) => `${Math.max(1, Math.round(n * s))}px`;
  return `<div style="position:absolute;width:${w}px;height:${h}px;transform:rotate(${angle}deg);${style}">
    <div style="position:absolute;inset:0;background:#fff;box-shadow:
      0 ${px(1)} ${px(2)} rgba(40,25,10,0.18),
      0 ${px(10)} ${px(22)} rgba(60,35,10,0.22),
      ${px(-6)} ${px(30)} ${px(60)} rgba(60,35,10,0.18)"></div>
    <img src="${src}" style="position:absolute;inset:0;width:100%;height:100%;display:block">
    <div style="position:absolute;inset:0;pointer-events:none;mix-blend-mode:multiply;opacity:0.5;background:${svgUrl(FIBRE_SVG)} 0 0 / ${px(400)} ${px(400)}"></div>
    <div style="position:absolute;inset:0;pointer-events:none;background:linear-gradient(160deg, rgba(255,255,255,0) 40%, rgba(120,100,70,0.07))"></div>
  </div>`;
}
