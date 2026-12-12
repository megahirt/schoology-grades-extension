# Release notes

What's new in each version of Snoopy's Grades for Schoology (called Grades
Dashboard for Schoology before 2.0), newest first.

The section for a version is written before that version is tagged: it
becomes the What's new note the extension shows once after updating, the
App Store's What's New, the Firefox release notes and the top of the
GitHub release. Format: `scripts/release-notes.mjs`.

## 2.1.0 — December 12, 2026

### ✨ New

- 📅 A calendar: a week or a month of work by due date, opened from a new Calendar section on the dashboard with a small month view. It prints on one page, with boxes to tick off by pencil.
- 🎨 Pick a color and an icon for each class in Settings → Classes; they show beside each class and on the calendar.
- ✅ Custom tasks: repeating to-dos like band practice or reading minutes, shown in Due soon and on the calendar.
- 🗓️ A Tests & projects section under Due soon, and Due soon now covers the next two school days.
- 🖨️ Parents can print several kids at once, up to three to a page with cut lines.
- 📂 The first class opens by itself the first time you see your grades each session.

### 🛠️ Fixed

- 🔥 Hot off the press shows the past 4 school days, at most 10 grades.

## 2.0.0 — December 5, 2026

### ✨ New

- 🐶 A new name and a new face: Grades Dashboard for Schoology is now **Snoopy's Grades for Schoology**, with Snoopy, our helpful family dog, as the icon. Everything else works just as before.
- 🙈 A new setting hides Overdue work more than a week past its due date, for teachers who leave up assignments that don't apply. It's off unless you turn it on.
- 🖨️ The printed page has Snoopy at the top and uses the space better: when one side has little to show, the sections even out so the page stays balanced.
- 🐾 This week's progress shows one bigger paw print walking across.
- 🌐 The website moved to snoopysgrades.com, with a Meet Snoopy page and a few how-to guides.

### 🛠️ Fixed

- ✖️ On a computer the panel closes with its arrow tab; the × shows only on phones and narrow windows.
- 🔒 Links from teacher-written Schoology content open only if they are ordinary web links.
- 🧹 The extension forgets people who haven't signed in on this browser for 90 days.
- ⚡ The dashboard reads its saved data once per update, so it redraws faster.

## 1.8.0 — December 4, 2026

### ✨ New

- 🌶️ **Hot off the press** shows every grade from the past week, newest first, with how long ago it came in. It replaces Doing well and Not so good.
- 🔥 An A or A+ gets a fire 🔥, a grade below your passing grade shows in red with a surprised face 😮, and grades at your "doing well" level show in green.
- 🏖️ The week skips school breaks, so the Monday after a holiday still shows the grades from before it.
- ⏰ Due soon fits each item on one line, and work due today counts down in hours, then minutes.
- ⚡ Refreshing is faster for families with more than one child: every child's grades are read at once, and the child on screen shows first.
- 🚪 When you're signed out of Schoology, the dashboard shows a Log in link instead of old grades.
- 🎉 Celebrations and the progress-bar rocket play a little longer.

### 🛠️ Fixed

- ✅ Finished quizzes and tests no longer show as Overdue.
- 🔒 Switching child in another Schoology tab during a refresh can no longer mix up one child's work with another's.
- 📶 When Schoology is busy for a moment, work you turned in no longer shows as Overdue.
- 🐢 Opening Schoology pages refreshes at most once an hour, so Schoology switches between your children less often.

## 1.7.0 — November 22, 2026

### ✨ New

- 🏷️ A small badge shows where each assignment is turned in: S for Schoology, G for Google, Δ for DeltaMath, or a globe for another online tool.
- ⌛ Due soon lists work you can turn in online first, within each day.

### 🛠️ Fixed

- ✅ Work done on paper or in class no longer shows as Overdue. Once its due date passes it counts as done, unless the teacher marks it Missing.
- 📊 This week's progress bar and each class's checks count that work as done, shown as "done offline".
- 📬 Paper and in-class work no longer shows under Submitted, not graded yet.

## 1.6.0 — November 21, 2026

### ✨ New
- 📰 **What's new:** after each update, a short note like this one shows what changed.
- 📶 A thin bar under the tabs while grades refresh, instead of the big Refreshing box.

### 🛠️ Fixed
- 😬 Overdue leaves out work handed in on paper, and tests that can't be turned in online.
- 👨‍👩‍👧 Opening a child's class page no longer starts a full refresh.
- 📱 On phones, the header buttons get their own row under the greeting.

## 1.5.0 — November 21, 2026

### ✨ New
- 🖨️ **Print** a one-page sheet in color, with a box to tick off each item and a Doing well section. Look for the ![Print button](docs/release-notes/print-button.png) at the top of the dashboard.
- 👀 **Try it first:** Settings can show demo data before you sign in to Schoology.
- 🧭 A simpler toolbar button that opens the dashboard.
- 🌐 A new website: schoology.hirtfamily.net

### 🛠️ Fixed
- 📱 On phones, tapping a link closes the dashboard so you can see the page.
- 🍎 Clearer setup steps on Mac.

## 1.4.1 — November 18, 2026

### ✨ New
- 🍎 **Safari:** now on the App Store for Mac, iPhone and iPad.

## 1.4.0 — November 18, 2026

### ✨ New
- 🎃 **Holiday logos** on the dashboard and in Settings, for a few days around each holiday.
- 🏷️ Overdue shows each item's class.
- 🚦 **Overdue work limit** in Family rules: past that many overdue items, the verdict is NO-GO.

### 🛠️ Fixed
- ⚙️ Small improvements to Settings.

## 1.3.0 — November 17, 2026

### ✨ New
- 😬 **Overdue:** a new section right after Missing work.

### 🛠️ Fixed
- 💛 The thanks box in Settings starts closed.

## 1.2.4 — November 16, 2026

### 🛠️ Fixed
- 📱 A sharper dashboard and icons in Safari on iPhone.
- 📸 On phones, Share saves the picture when it can't be copied or shared.

## 1.2.3 — November 15, 2026

### ✨ New
- 🌟 **New since you last looked:** new items fade in, and good news gets one small celebration.
- 🚀 The rocket flies along the week's bar when more work gets done.
- ☑️ Students can mark work done. It stays in its list, crossed out, with Undo.
- 🪪 A compact name card with a progress bar, and child tabs that stay at the top.

### 🛠️ Fixed
- 📱 On phones, the dashboard fills the screen at a readable size.
- ❌ A clearer Close button.

## 1.2.2 — November 15, 2026

### 🛠️ Fixed
- 💙 A tidier About card in Settings, with Send feedback and Visit the website buttons.

## 1.2.1 — November 14, 2026

### ✨ New
- 🦊 **Firefox:** on Firefox Add-ons, for computers and Android.

## 1.2.0 — November 14, 2026

### ✨ New
- 🌐 **Chrome and Edge:** on the Chrome Web Store.
- ℹ️ An About section in Settings.

## 1.1.1 — November 10, 2026

### 🛠️ Fixed
- 🔒 Asks for access to fewer Schoology addresses.

## 1.1.0 — November 10, 2026

### ✨ New
- 🗓️ Each class shows this week's work.
- 🚀 The rocket logo in the dashboard header.

### 🛠️ Fixed
- 🎯 This week's ring counts Missing work too.
- 📸 Shared pictures look right.

## 1.0.1 — November 10, 2026

### 🛠️ Fixed
- 🔒 No longer asks for access to every website.
- 🖼️ A crisper icon in the Chrome Web Store.

## 1.0.0 — November 10, 2026

The first release.

### ✨ New
- 📋 **One dashboard** right on Schoology: Missing work, Due soon and every class's grade on one page.
- 🚦 **GO / NO-GO** for parents: one look says whether homework is under control.
- 📈 Each class shows its quarter and semester grades and a trend line. Click it for a chart of every graded assignment.
- ⏳ **Submitted, not graded yet** shows work waiting on the teacher, and **Doing well** shows recent good grades.
- 🎯 This week's ring and records cheer on work turned in, extra credit too.
- 📸 **Share** a picture of the dashboard.
- 👨‍👩‍👧 Switch between children, and parent and student sign-ins keep their data apart.
- 🏫 Works with a school's own Schoology address.
- 🎚️ Family rules in Settings: passing grade, Doing well and the Missing work limit.
- 🔒 Everything is worked out on your device. Nothing is sent anywhere.
