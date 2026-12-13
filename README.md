# Factory Manager Pro 2.4

A colourful, offline app for garment factory owners. It covers workers, attendance, piece-rate production, worker payments with receipts, **sales bills with customer dues**, factory and personal expenses, **My Money** (what came from your own pocket) and a cashbook. It works on Android, iPhone and Windows/Mac, in English or हिन्दी.

**No login.** All data is saved on the device. **₹0 cost**, and it works with no internet once opened.

![PC dashboard](./pc-dashboard.png)

## What's new in 2.4
- **🛍️ Sales:** a new page (and a **+ New sale** button on Home and in the ➕ menu).
  - Write a bill: customer / party name, mobile, any number of items (item, quantity, unit, rate), discount and notes. Totals add up as you type.
  - Enter **money received now** (or tap *Full amount* / *Nothing now*). The rest is shown as **Due**.
  - Every bill gets a number (BILL-0001, BILL-0002 …) and a status: **Paid**, **Part paid** or **Not paid**.
  - **Receive payment later** on one bill, or from the **Customers** tab for a customer (it clears their oldest bill first). It can never take more than what is due.
  - **Bill as PDF or image, WhatsApp, Share.** Customers tab has a 💬 **Remind** button that sends the customer a WhatsApp message listing their due bills.
  - Edit or delete a bill (its payments go with it; **Undo** and the Recycle bin work as usual).
  - Item names are a list you can edit (Settings → Customise lists → *Sale items*), and the app remembers the last rate for each item.
- **👛 Paid from: My pocket / 🏭 Factory cash-bank** on every worker payment, factory expense, the home expense tracker, and **Money went into** on every sale payment.
  - "My pocket" money is still a factory expense (so profit is right) but does **not** change the factory cash box in the cashbook.
  - Settings → 👛 My Money sets the usual choice (starts on *My pocket*).
- **👛 My Money page:** every rupee in and out in one list — sales money, worker payments, factory bills, personal spending — grouped by day with 👛 / 🏭 tags.
  - Top card: **came into my pocket**, **went out of my pocket**, the change, and **my own money put into the factory**.
  - Tabs: Everything / Money in / Money out; filter by My pocket or Factory; "Where my pocket money went" chart; CSV and PDF.
  - Buttons to record **I put money into factory** and **I took money from factory**.
- **Reports:** Financial summary now shows Sales billed, Money collected, **Profit (sales − expenses)**, and what customers still owe you. The cashbook includes cash sales put into the factory.
- **Home:** Sales today, Customers owe you, a New sale tile, and sales in Recent activity. The bottom bar is now Home · Attendance · ➕ · Sales · My Money (Production and Payments are in ➕ and ☰).
- **Fix:** search boxes (Workers, Payments) no longer lose the cursor after each letter.

![Sale bill](./pc-sale-bill.png)
![My Money on a phone](./phone-my-money.png)

## What came in 2.3
- **Delete buttons** 🗑️ on workers, production entries, payments, factory expenses, cashbook entries and personal expenses.
  - Each delete asks first, with an optional reason.
  - Deleting a payment also removes its linked factory expense, so totals stay correct.
  - Deleting a worker with history lets you choose **Mark inactive** (recommended) or **Delete with all records**.
- **Undo:** after any delete, tap **↩ Undo** in the message at the bottom.
- **Recycle bin:** Settings → ♻️ Recycle bin lists everything deleted, with **Restore** and **Delete forever** buttons plus **Empty bin**.

## What came in 2.2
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
| Delete something / bring it back | 🗑️ button on the row → Undo right away, or Settings → ♻️ Recycle bin → Restore |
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
26 logic tests and 44 browser checks, all passing, including a real "publish a new version while the app is open" update test (see `QA_REPORT.md`). Known limitations are in `KNOWN_LIMITATIONS.md`.

## Licences
App: MIT. Bundled: Chart.js and jsPDF (MIT); Inter, Plus Jakarta Sans and Noto Sans Devanagari fonts (SIL OFL, see `LICENSE-*`).
