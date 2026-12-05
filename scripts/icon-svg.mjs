// icon-svg.mjs — `npm run icons:svg`
//
// Wraps the Snoopy picture (site/img/snoopy-icon.png, a 1024 px square on
// the green background) in the two logo SVGs that everything else draws from:
//   site/img/icon.svg  1024 px JPEG inside: store art, the iOS app icon and
//                      the holiday icons (store-assets, appstore-assets,
//                      build-safari, holiday-icons) read this one.
//   site/img/logo.svg  256 px JPEG inside: the site's header and favicon, and
//                      the toolbar icons (render-icons).
// Both are the same 128-unit tile with rounded corners (rx 26), so the
// scripts that read them did not change when the rocket became Snoopy.
// After running this, run `npm run icons` and the store/site image scripts.
import { chromium } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(new URL('..', import.meta.url).pathname);
const png = readFileSync(path.join(ROOT, 'site/img/snoopy-icon.png')).toString('base64');

const browser = await chromium.launch();
async function jpeg(size, quality) {
  const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
  await page.setContent(`<body style="margin:0"><img src="data:image/png;base64,${png}" width="${size}" height="${size}" style="display:block"></body>`);
  await page.locator('img').evaluate((img) => img.decode());
  const buf = await page.screenshot({ type: 'jpeg', quality });
  await page.close();
  return buf.toString('base64');
}

const svg = (b64) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" role="img" aria-label="Snoopy's Grades logo: Snoopy, a white dog with black spots and a black patch over one eye">
  <!-- Made by scripts/icon-svg.mjs from site/img/snoopy-icon.png; don't edit by hand. -->
  <clipPath id="snoopy-tile"><rect width="128" height="128" rx="26"/></clipPath>
  <rect width="128" height="128" fill="#6b8f71" clip-path="url(#snoopy-tile)"/>
  <image width="128" height="128" clip-path="url(#snoopy-tile)" href="data:image/jpeg;base64,${b64}"/>
</svg>
`;

writeFileSync(path.join(ROOT, 'site/img/icon.svg'), svg(await jpeg(1024, 88)));
writeFileSync(path.join(ROOT, 'site/img/logo.svg'), svg(await jpeg(256, 85)));
await browser.close();
console.log('Wrote site/img/icon.svg and site/img/logo.svg.');
