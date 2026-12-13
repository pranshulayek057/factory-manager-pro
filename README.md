# Factory Manager Pro 2.2

A colourful, offline app for garment factory owners. It covers workers, attendance, piece-rate production, worker payments with receipts, factory and personal expenses, and a cashbook. It works on Android, iPhone and Windows/Mac, in English or हिन्दी.

**No login.** All data is saved on the device. **₹0 cost**, and it works with no internet once opened.

![PC dashboard](./pc-dashboard.png)

## What's new in 2.2
- **Auto-update with notification:** after you upload new files, every open or installed copy notices within minutes, updates itself and shows **"Updated to the latest version ✨"**.
  - If you're typing at that moment, it waits and shows a **Reload app** button instead.
  - Settings → About also has **Check for updates** and **Reload app**.
- **PIN lock:** Settings → **Security & PIN lock** lets you set a 4–6 digit PIN.
  - The lock screen has a big keypad (a keyboard works too).
  - Auto-lock options: when you leave the app, or after 1/5/15/30 minutes idle.
  - After 5 wrong tries it waits 30 seconds, doubling each time.
  - A **recovery code** resets a forgotten PIN. Change PIN, new recovery code and turn-off options are included.
- **Password-protected backups:** tick 🔐 *Protect backup with a password* before exporting. The file is AES-256 encrypted, so it's safe to keep on WhatsApp or Drive.
- **Quotes:** a random motivational quote with an emoji on the home screen and the lock screen (English or हिन्दी). Tap it for another.
- **Add categories anywhere:** a **+ New** button next to every category picker (home tracker, expense forms, production form), plus **Edit list** on the tracker.
- **Tidier sidebar:** it fits shorter laptop screens without scrolling, and shows the version number.

## What came in 2.1
- **Expense tracker on the home screen:** type an amount, tap a category and payment mode, then Save, for both factory and personal spending. It shows today / week / month totals, a 7-day chart, where the money went, and the latest expenses.
- **"Add expense" shortcut:** long-press the installed app icon → *Add expense* opens the tracker ready to type.
- **Edit every list:** Settings → *Customise lists* lets you add, rename or delete work categories, departments, units, attendance statuses, and factory/personal expense categories.
  - Renaming updates workers' rates automatically and, if you tick the box, past entries too. Amounts never change.
- **10 colour themes** (Royal, Emerald, Saffron, Rose, Ocean, Sunset, Aurora, Grape, Forest, Midnight) × Light / Dark / Auto.
- **Animations:** a moving colour background, cards that slide in one by one, numbers that count up, ripple buttons, sliding page changes, and a tick-and-confetti burst when you save.
- **Sound and vibration:** a soft tick on taps, a chime when saved, a "cash" sound for payments, and a buzz on errors.
  - Each can be switched off in Settings → *Sound & vibration*. Vibration works on Android phones.
- **Fixes:** typing could jump into the wrong box if a form opened slowly; saving the factory profile no longer reloads the page; every button is at least 44 px tall.

## 1. Put it on GitHub Pages
Everything is in **one flat folder (no subfolders)**:

1. Unzip, then open the `factory-manager-pro` folder.
2. GitHub → your repository → **Add file → Upload files**.
3. Press **Ctrl+A** in the folder and drag everything into the upload box. Same-name files are replaced.
4. Click **Commit changes**. Wait 1–3 minutes, then open your site.
   - If the old version still shows, close the app or tab and reopen it after a few minutes.
5. If you're uploading into a fresh repository: **Settings → Pages → Deploy from a branch → main → / (root) → Save**.

**Updating later:** upload the changed files and change `VERSION` in `sw.js` (e.g. `fmp-v2.2.1`). Every open copy then updates itself within minutes and shows a notification.

**Coming from an older version (2.0 or 2.1)?** The older version doesn't have auto-update yet, so after uploading, open the site once and **close and reopen it** (or press Ctrl+Shift+R). From 2.2 onward, updates are automatic.

## 2. Daily use
| Task | Where |
|---|---|
| Add an expense fast | Home → **Expense tracker** (or the **+** button → Add expense) |
| Attendance | Attendance → *Mark all P* → change exceptions → Save |
| Production | Production → Add production (rate fills in automatically) |
| Pay a worker → receipt | Payments → Payment → PDF / PNG / Print / WhatsApp / Share |
| Change categories, departments, units, statuses | Settings → **Customise lists** → ✎ edit / 🗑 delete / + Add new — or **+ New** next to any category picker |
| Lock the app with a PIN | Settings → **Security & PIN lock** (🔒 button in the top bar locks instantly) |
| Get the newest version | Automatic. Or Settings → About → **Check for updates** / **Reload app** |
| Colour theme, dark mode, language, sound, vibration | Settings → Appearance |
| Backup / move data to another phone or PC | Settings → Export JSON backup → Restore / merge backup on the other device |

**Accounting basis.** A worker payment automatically creates **one** linked "Labour / Worker Payment" factory expense. Editing or reversing the payment updates that expense, so nothing is counted twice. Unpaid earnings show as **Outstanding payables**. Receipts save their figures when the payment is recorded, so a re-download always matches the one you gave the worker.

## 3. Keep your data safe
- Export a backup every week (the top bar shows **Backup due** after 7 days). Keep the file in Google Drive, WhatsApp or email.
- A new or reset phone: install the app → Settings → **Restore / merge backup**. Restoring twice never makes duplicates.
- Never clear browser "site data" for github.io — that deletes the app's data.

## 4. Tests
25 logic tests and 40 browser checks, all passing, including a real "publish a new version while the app is open" update test (see `QA_REPORT.md`). Known limitations are in `KNOWN_LIMITATIONS.md`.

## Licences
App: MIT. Bundled: Chart.js and jsPDF (MIT); Inter, Plus Jakarta Sans and Noto Sans Devanagari fonts (SIL OFL, see `LICENSE-*`).
