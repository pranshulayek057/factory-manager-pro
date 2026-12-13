# Factory Manager Pro v2

Offline Progressive Web App for small garment factory owners, covering:
- workers and their piece rates
- attendance
- piece-rate production
- worker payments and advances, with an automatically linked factory expense
- personal expenses (kept separate)
- a physical cash vs Bank/UPI cashbook
- PDF/PNG/JPG receipts

It works on Android phones, iPhones and Windows/Mac PCs, in English or हिन्दी, with 5 colour themes in light, dark or auto mode.

**No login.** All data is stored **on the device** in the browser's IndexedDB. Nothing is sent anywhere. To move data between phone and PC, or to keep it safe, use **Settings → Export JSON backup** and **Restore / merge backup**.

**Running cost: ₹0.** It's a static website on GitHub Pages. All fonts and libraries are bundled, so it runs fully in Airplane Mode.

![PC dashboard](./pc-dashboard.png)

---

## 1. Put it on GitHub Pages (step by step)

Everything is in **one flat folder (no subfolders)**, so you can drag it straight into GitHub.

1. **Unzip** the zip on your PC. Open the `factory-manager-pro` folder: you'll see 49 files and no subfolders.
2. On GitHub, open your repository **factory-manager-pro**.
3. **Delete the old files first** (old file names like `styles.css` would otherwise stay behind). The fastest way:
   1. **Settings → General** → rename the repository to `factory-manager-pro-old` → **Rename**.
   2. **+ (top right) → New repository** → name `factory-manager-pro` → **Public** → **Create repository**.
4. On the new repository, click **uploading an existing file** (or **Add file → Upload files**).
5. In the unzipped folder press **Ctrl+A** to select all 49 files, drag them into the upload box, and wait until every file shows in the list.
6. Click **Commit changes**.
7. **Settings → Pages** → Source **Deploy from a branch** → Branch **main**, folder **/ (root)** → **Save**.
8. After 1–3 minutes open **https://pranshulayek057.github.io/factory-manager-pro/**
   - If the old app still appears, close all its tabs and reopen. GitHub can take up to 10 minutes to show changes.
9. Click **Install app** (PC and Android) — the button disappears once it's installed. On iPhone: Safari → Share → **Add to Home Screen**.

**Updating later:** upload the changed files (same names) and change `VERSION` in `sw.js` (e.g. `fmp-v2.0.2`) so installed apps refresh.

## 2. Daily use

| Task | Where |
|---|---|
| Set factory name, address, phone, logo (shown on receipts) | Settings → Factory profile |
| Add workers, departments, piece rates per category | Workers → Add worker |
| Attendance for everyone in 2 taps | Attendance → *Mark all P* → change exceptions → Save |
| Production (rate auto-fills, total is calculated) | Production → Add production, or the **+** button on phones |
| Pay a worker / advance → receipt | Payments → Payment → receipt opens (PDF, PNG, JPG, Print, WhatsApp, Share) |
| Other factory expenses | Factory Expenses → Add expense |
| Own household spending (kept separate) | Personal Expenses |
| Cash in hand vs expected; Cash vs Bank/UPI | Reports & Cashbook |
| Theme, colour, language, backup, install | Settings |

**Accounting basis.** A worker payment or advance automatically creates **one** linked "Labour / Worker Payment" factory expense (cash basis). Editing or reversing the payment updates that expense, so nothing is counted twice. Unpaid earnings appear only as **Outstanding payables** (a liability). Receipts save their figures when the payment is recorded, so a re-downloaded receipt always matches the one you gave the worker.

## 3. Keeping your data safe (important — no cloud)

- **Back up weekly:** Settings → **Export JSON backup**. Keep the file in Google Drive, WhatsApp it to yourself, email it, or put it on a pen drive. The top bar shows **Backup due** after 7 days without a backup.
- **Phone lost or reset:** install the app on the new phone → Settings → **Restore / merge backup** → choose your latest backup file.
- **Use on both phone and PC:** export on one device and restore on the other. Restoring **merges**: newer entries win, nothing is deleted, and restoring the same file twice creates no duplicates.
- **Don't** clear browser data or site data for github.io — that deletes the app's data. Installing the app also helps protect its storage.
- **Erase all data** (Settings → About) needs you to type `ERASE`. Download a backup first.

## 4. What's in the folder

| Files | Purpose |
|---|---|
| `index.html`, `manifest.json`, `sw.js` | App page, install details, offline support |
| `app.css`, `theme-boot.js` | Design, themes and animations |
| `app.js`, `views.js`, `overview.js`, `workers.js`, `attendance.js`, `production.js`, `payments.js`, `expenses.js`, `personal.js`, `reports.js`, `settings.js`, `common.js` | Screens |
| `db.js`, `repo.js`, `calc.js`, `money.js`, `backup.js`, `util.js` | Data storage and accounting rules |
| `dom.js`, `i18n.js`, `receipts.js` | UI helpers, English/Hindi, receipts |
| `chart.umd.min.js`, `jspdf.umd.min.js` | Charts and PDF (bundled, work offline) |
| `*.woff2` | Fonts (bundled, work offline) |
| `icon-*.png`, `apple-touch-icon.png`, `maskable-512x512.png`, `screenshot-*.png` | App icons and install-dialog pictures |
| `pc-dashboard.png`, `phone-*.png`, `*.md`, `LICENSE*` | Documentation only |

## 5. Tests

The automated tests (23 logic tests and 27 browser checks, all passing) are kept out of this upload folder so it stays simple. Results are in [`QA_REPORT.md`](./QA_REPORT.md); limitations are in [`KNOWN_LIMITATIONS.md`](./KNOWN_LIMITATIONS.md).

## Licences
App code: MIT. Bundled: Chart.js (MIT), jsPDF (MIT), Inter / Plus Jakarta Sans / Noto Sans Devanagari (SIL Open Font License, see `the `LICENSE-*` files).
