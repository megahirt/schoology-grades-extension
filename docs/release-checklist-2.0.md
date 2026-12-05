# Release checklist: 2.0.0 (Snoopy's Grades for Schoology)

Everything to do to release 2.0.0 and move all four store listings to the new
name and branding, in order. The text to paste is in each store's kit
(`store/<store>/README.md`). The images are already made and committed: the
site screenshots in `site/img/`, Chrome and Edge in `store/chrome/` and
`store/edge/`, and the App Store in `store/safari/iphone/` and
`store/safari/ipad/`.

The site screenshots were made with `RELEASE_VERSION=2.0.0 npm run
site:screenshots`, so the settings page shows Version 2.0.0.

The stores' listing pages (name, description, images) are **not** changed by
the release workflows. They upload the package and, for the App Store,
What's New. Everything under "Listings" below is done by hand.

## 1. Before tagging

- [ ] Merge the release-prep PR (`release-2.0`) into main.
- [ ] If you tag on a later day, change the date in the `## 2.0.0` heading
      of `RELEASE_NOTES.md` on main first.
- [ ] Look at the new images on main once:
  - [ ] the App Store banners, `store/safari/iphone/header-*.png` and
        `search-results-*.png`;
  - [ ] the marquee, `store/chrome/promo-marquee-1400x560.png`;
  - [ ] the small tile, `store/chrome/promo-small-440x280.png`.
- [ ] Run **Store status** and check that no store is still reviewing an
      earlier version. Don't cancel a review in progress: wait for it.

  ```bash
  gh workflow run store-status.yml --ref main
  ```

## 2. App Store: get version 2.0.0 ready *before* you approve Safari

The publish workflow submits for review as soon as you approve it, and
Apple only lets you change the app's name while a version is being
prepared. So set up 2.0.0 first. The workflow then finds that version and
uses it.

In [App Store Connect](https://appstoreconnect.apple.com), on the app's
page, do this for **macOS** and again for **iOS**:

- [ ] **+ Version**, then enter `2.0.0`.
- [ ] **App Information** (shared by both platforms):
  - [ ] Name: `Snoopy's Grades for Schoology`.
  - [ ] Subtitle: `Missing assignments & homework`.
- [ ] **Version information**: paste these from `store/safari/README.md`.
      For iOS, use the "your device" wording.
  - [ ] promotional text;
  - [ ] keywords;
  - [ ] description;
  - [ ] marketing URL `https://snoopysgrades.com/`;
  - [ ] privacy policy URL `https://snoopysgrades.com/privacy.html`.
- [ ] Screenshots: replace the old ones.
  - [ ] Mac: `store/safari/mac/screenshot-hero.png` first (the marquee's look
        at a size Apple takes), then `store/chrome/screenshot-1.png` …
        `screenshot-6.png`.
  - [ ] iPhone 6.3": `store/safari/iphone/screenshot-1.png` … `-4.png`.
  - [ ] iPad 13": `store/safari/ipad/screenshot-1.png` … `-4.png`.
- [ ] Leave What's New empty. The workflow fills it in from the release
      notes.
- [ ] Don't press Submit. The workflow does that.

## 3. Tag and approve

- [ ] Tag main and push the tag:

  ```bash
  git fetch origin && git tag v2.0.0 origin/main && git push origin v2.0.0
  ```

- [ ] The **Release** workflow first checks for the notes and for CI's
      passing runs, then builds, makes the GitHub Release and redeploys
      the site.
- [ ] Approve the four store workflows when GitHub asks. They go through
      the `release-approval` environment, under Actions, then Review
      deployments:
  - [ ] Publish Chrome;
  - [ ] Publish Edge;
  - [ ] Publish Firefox;
  - [ ] Publish Safari (Mac and iOS).

## 4. Listings: new name and branding, by hand

### Chrome Web Store ([dashboard](https://chrome.google.com/webstore/devconsole))

The name comes from the package. Check that the listing shows **Snoopy's
Grades for Schoology** once 2.0.0 is in.

- [ ] Store listing, description: paste from `store/chrome/README.md`.
- [ ] Store icon: `store/chrome/store-icon-128.png`.
- [ ] Screenshots: delete the old ones and upload `screenshot-1.png` …
      `screenshot-5.png`.
- [ ] Small promo tile: `promo-small-440x280.png` (Snoopy).
- [ ] Marquee: `promo-marquee-1400x560.png` (the new Snoopy banner).
- [ ] Homepage and support links: `https://snoopysgrades.com/`.
- [ ] Save draft, then submit. A listing-only change goes to review too.

### Microsoft Edge Add-ons ([Partner Center](https://partner.microsoft.com/dashboard/microsoftedge/overview))

- [ ] Store listings, English (United States): paste the description from
      `store/edge/README.md`. It's the Edge wording, with no other browser
      named.
- [ ] Extension logo: `store/edge/logo-300.png`.
- [ ] Screenshots: `store/chrome/screenshot-1.png` … `screenshot-6.png`.
- [ ] Small promotional tile: `store/chrome/promo-small-440x280.png`.
- [ ] Large promotional tile: `store/chrome/promo-marquee-1400x560.png`.
- [ ] Website and support URLs: `https://snoopysgrades.com/`.
- [ ] Publish.

### Firefox Add-ons ([Developer Hub](https://addons.mozilla.org/developers/))

- [ ] Edit Product Page:
  - [ ] Name: check that it says **Snoopy's Grades for Schoology**. If it
        still shows the old name, type the new one.
  - [ ] Summary and description: paste from `store/firefox/README.md`.
  - [ ] Homepage `https://snoopysgrades.com/`.
- [ ] Keep the URL slug as it is. Old links keep working.
- [ ] Icon: AMO takes the icon from the package. If it still shows the old
      one, upload `store/edge/logo-300.png`.
- [ ] Screenshots: delete the old ones and upload
      `store/chrome/screenshot-1.png` … `screenshot-6.png`.

### App Store (after Apple approves 2.0.0)

- [ ] Check that the app's page shows the new name, icon and screenshots
      on both Mac and iPhone.
- [ ] The wide banners are for App Store featuring, not the product page.
      Upload them where App Store Connect asks for them (a featuring
      nomination, or Apple asking for creative assets):
  - [ ] Header: `store/safari/iphone/header-1.png` … `-3.png`, 3840×1646.
  - [ ] Search Results: `store/safari/iphone/search-results-1.png` …
        `-3.png`, 3840×2560.

  Pick the one you like best of each set (green, light, deep).

## 5. After everything is live

- [ ] Open each store page and check the name, icon, images and version.
- [ ] Install from one store on a clean profile and check that the
      What's New note shows 2.0.0.
- [ ] Ask me to update the store links on the site: `site/links.js`, and
      `sameAs` in the JSON-LD on `site/index.html`. They still use the old
      store slugs. The old links redirect, so this isn't urgent.
- [ ] Delete this checklist, or keep it as the pattern for the next big
      release.
