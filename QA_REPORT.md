# QA Test Report — Factory Manager Pro v2.8 (on-device, optional encrypted sync)

**v2.15.0 (1 Jan 2027):** the entry lists in every section, the day-range drop-down, the start update check, and the Home-only popup, festival wish and install rules. 137 to 141 checks passed in Chrome at 1366 px, 360 px and 390 px (Hindi), run once with today's date and once with the clock set to 30 Dec 2026. Recent and month totals matched their rows, the chosen range was kept, taps opened the right entry, the popup waited for Home and for the PIN, and install showed only on phones without the app. A real update from 2.14.0 kept all records. A reload after a newer version went online opened only the new version, with the start screen kept meanwhile. Offline starts took 0.5 s. Not tested on a real phone.

**v2.14.0 (1 Jan 2027):** month entry list on Factory, Personal and Total Expenses: 55 checks passed in Chrome at each of 1366 px (dark), 360 px (dark, touch) and 390 px (Hindi, light, touch). The list total, the rows and the day totals all matched the headline. Sorting, search, the month arrows, filters, opening an entry and adding a new one all worked. Not tested on a real phone.

**v2.13.1 (31 Dec 2026):** Back and PIN lock: 87 checks passed in Chrome at 1366 px, 360 px (touch) and 390 px (Hindi, touch). Back closes a form or the menu first, then opens Home from any page, and on Home asks before the app closes. This also works after a reload and after closing a form with its X. The PIN is asked only after the chosen auto-lock time. A clock set ahead, the lock button and “When I leave the app” still ask at once. Not tested on a real phone.

**v2.13.0 (30 Dec 2026):** graph choice on every dashboard: 235 checks passed in Chrome at each of 1366 px, 360 px (dark, touch) and 390 px (Hindi, touch). In all five views the totals were the same and matched the headline figures; taps opened the right entries; the choice was kept after a reload; 59 views of the other graphs were drawn. The v2.11.0 and v2.12.0 suites passed again. Not tested on a real phone.

**v2.12.0 (30 Dec 2026):** calculator in amount, rate and quantity fields: 28 sums and wrong inputs checked in Node, and 123 checks passed in Chrome at 1366 px, 360 px (dark, touch) and 390 px (Hindi, touch): expense, Home tracker, sale bill, production, worker payment, adjustment, new item, stock purchase and salary. Unfinished sums were not saved. The v2.11.0 suite also passed again. Not tested on a real phone.

**v2.11.0 (30 Dec 2026):** expense dashboard, category pages, filters, date box, receipts, signature, stamp and update note: 91 checks passed at each of 1366 px (dark), 360 px (dark, touch) and 390 px (light, हिन्दी, touch) in Chrome. Real update from v2.10.0 with data: installed by itself, all records unchanged, note shown once, then used offline. Older checks were run again; the ones that read words from the receipt PDF no longer apply, because receipts are now drawn as pictures. Not tested here: a real phone, iPhone, a real printer, live Google sync.

**v2.10.0 (24 Dec 2026):** Salary section and slips: 56 checks passed in Chrome at 390 px and 1366 px (piece-rate and monthly salary, bonus, deduction, part payment, advance, double tap, previous month, delete and restore, balance carried to the next month, linked factory expense total, PDF / PNG / JPG files, Hindi). Not tested on physical phones or printers.

**v2.9.5 (23 Dec 2026):** swipe to close, Back button, typed-entry protection and label links checked with real touch events in Chrome at 390 px, and forms on a 1366 px screen in light and dark. All 14 pages open at phone width with no script errors, missing files or sideways scroll. Not tested on physical phones.

Run on 14 Dec 2026 in a Linux cloud workspace: Node 22 and headless Google Chrome via Playwright. Two suites:
- `tests/core.test.mjs` (Node, real IndexedDB behaviour via `fake-indexeddb`): 44/44 passed. Adds Google/Firebase sync (two devices with the same account merging both ways, simultaneous saves rejected and retried, unchanged cloud copy not re-downloaded, encrypted storage, other accounts walled off, silent token refresh, revoked sign-in reported), automatic daily backups with 7-daily + 8-weekly retention, restore with later entries moved to the Recycle bin, multi-item production with remembered rates (atomic), pay-for-chosen-work vs other-amount allocation, and device sync (two devices merging both ways, edits, deletes, permanent-delete tombstones, encrypted cloud copy, wrong password, different owners never mixing, erase disconnects) against a simulated GitHub gist API.
- `tests/e2e_qa.py` (Chrome against the real app over HTTP, with service worker): 44/44 checks passed.
- `tests/e2e_v24.py` (Chrome; sales, owner funds, Cash Flow flows on desktop and a 390 px phone): 21/21 checks passed.
- `tests/e2e_v25.py` (Chrome; inventory, supplier dues, stock out via sales, profit dashboard, Total Expenses with quick periods and month totals, optional Paid-from setting, phone layout): 41/41 checks passed.
- `tests/e2e_v26.py` (Chrome; Dues page both ways, age highlighting, Home dues card, bill with previous dues in PDF / image / WhatsApp text, customer / supplier / worker statements as PDF and image, receive-payment updates dues by the exact amount, Hindi, 390 px phone with no sideways scroll and 44 px taps): 37/37 checks passed.
- `tests/e2e_v27.py` (Chrome, PC + 390 px phone): 33/33 checks passed. It covers:
  - ‹ › arrows on tab rows;
  - multi-item production form with the total, remembered rates and auto-fill;
  - pay for 3 of 4 kurtas, including the over-quantity warning;
  - receipt PDF, PNG and WhatsApp text saying what the payment is for;
  - other-amount receipt;
  - PC ↔ phone sync through a simulated GitHub: encrypted secret gist, wrong password refused, data, edits, settings and deletes travelling both ways, another owner isolated, turning sync off keeps data;
  - phone layout and 44 px controls.

**Not tested against the real GitHub from this workspace:** no GitHub key can be created here. The real-account check is step 11 of the checklist below.

- `tests/e2e_v28.py` (Chrome, PC + 390 px phone, Google sign-in page and Firebase simulated): 17/17 checks passed. It covers the sign-in round trip, password choose/enter, wrong password refused, the phone receiving all PC data, a phone entry reaching the PC by itself, the cloud backup list, download, restore + Recycle bin, and turning sync off while keeping data.
- **Live check on the real site** with the real Google sign-in and Firebase: see the delivery notes. The Firebase project, security rules, authorised domain and OAuth client were set up and checked in the console.

**v2.7.1 fix (found while checking the live site):** opening a file of the site directly (e.g. `/sw.js` or `/README.md`) in a browser that already had the app made the old service worker save that file as the app's start page, so the app showed text instead of opening. Now only the app's own page is cached as the start page, and other files open as themselves. Re-tested: open sw.js, README.md and a screenshot, then open the app → the app shows; offline → the app still opens.

**v2.7 notes:**
- Two test runs failed once each because the test clicked before the screen was ready (the receipt WhatsApp button; the sale form's second item row in `e2e_v24`). Both passed on rerun, on both the source and the flat folder. These were test-timing issues, not app errors.
- The original `e2e_qa.py` was updated for the new multi-item production form (same checks, new field selectors).

**v2.6 defects found and fixed during testing:** the Dues icon on the Home card rendered huge; the kind filter chips were squeezed on phones; in the statement image the age label overlapped the next row, and in the PDFs (statement and bill) long descriptions or rates ran into the amount column — all fixed and re-checked visually.

**Note:** one run of `e2e_v24.py` failed two sale-form checks when all suites ran back-to-back (the test typed into the second item row before it appeared). It passed 21/21 on two reruns, against both the flat folder and the source. This is a test-timing issue, not an app error.

**v2.5 defects found and fixed:** the menu became too long for laptop screens (Workers/Settings scrolled out of view) — tightened for mouse screens; long note text in the profit dashboard broke onto a separate line; items with no sales showed ₹0.00 profit instead of “—”.

**v2.4 defects found and fixed:** typing in a search box (Workers, Payments) lost the cursor after every letter because the page redrew; a negative zero showed in the cashbook outflow when every payment came from the owner's pocket; bill numbers wrapped onto three lines in the sales table.

**v2.2 defects found and fixed:** the “Check for updates” button lost its reference to itself after the check (it couldn't re-enable); file-picker text had low contrast in dark mode; the sidebar scrolled on 870 px-tall screens.

**v2.1 defects found and fixed:**
1. Typing could land in the wrong box when a form opened slowly (the mobile number went into Worker ID in 1 of 8 stress runs). Autofocus now never moves the cursor away from a box you already chose, and never pops up the keyboard on phones.
2. The sound/vibration switches had zero size.
3. The tracker's Factory/Personal tabs were 40 px tall.
4. A data refresh after saving replayed the page entrance animation.
5. Saving the factory profile reloaded the page, which could interrupt the next action.

**v2.0 defects found and fixed:**
1. The mobile menu button showed on PC.
2. Tab buttons were 40 px tall (below 44 px).
3. The cashbook listed future dates up to the month end.
4. The attendance "Mark all" buttons wrapped onto two rows on PC.
5. The production chart line dipped below zero between points.
6. Menu section headings and the dashboard greeting stayed in English in Hindi mode.
7. Receipts in your previous build changed after a back-dated entry. Receipts now store their figures when the payment is recorded (Test 17).

**Status key.** `PASS` = run here and passed. `MANUAL-ON-DEVICE` = needs a real phone/PC feature that a headless browser cannot open (install dialog, share sheet, printer). Each such row has steps for you.

| # | Test case | Verification method | Actual result | Status |
|---|---|---|---|---|
| 1 | Integer-paisa money maths | Node: 3×₹0.10, ₹1.005, "1,234.56", 2.5×₹40, 1.333×₹45.67, 1,000-step sum, Indian format | 30 paise exact; ₹1.005 → 101 paise; ₹60.88; ₹1,23,456.78 | PASS |
| 2 | Worker IDs and validation | Node + browser form | WRK-001/002 generated; duplicate ID, 5-digit mobile and 1-letter name rejected; avatars shown | PASS |
| 3 | Custom lists + **list editor** | Node + browser: add, rename, delete in Settings → Customise lists | Renaming “Shirt stitching” updated the worker’s rate and 1 past entry (amounts unchanged); “Also rename in past entries” option shown; new category added; personal category deleted; built-in statuses and the Labour category are protected; audit log written | PASS |
| 4 | Old rates never change | Node + browser | Old entry stays ₹40 after the rate becomes ₹45; form auto-fills ₹40; 12.5 pcs shows ₹500.00 | PASS |
| 5 | Editing production needs a reason and is logged | Node | Empty reason refused; edit history + audit log written; void removes it from earnings | PASS |
| 6 | Bulk attendance | Node + browser | One record per worker per day; re-saving writes nothing; UI “Mark all P” → Present today = 2 | PASS |
| 7 | Attendance change history | Node | P → H recorded with who and when + audit log | PASS |
| 8 | Attendance doesn’t change earnings | Node | Earnings ₹200 before and after | PASS |
| 9 | Monthly attendance summary | Node | P=2, H=1, A=1, custom OT=1, 3.5 present-day equivalent | PASS |
| 10 | Worker account | Node | Earned ₹4,000 · Paid ₹1,750 · Advance ₹500 · Remaining ₹1,750; ledger balance matches | PASS |
| 11 | One linked factory expense per payment | Node + browser | Exactly 1 “Labour / Worker Payment” expense with mode, date, worker; can’t be edited separately | PASS |
| 12 | Double-tap / retry protection | Node: same txnId ×3 | 1 payment, 1 expense | PASS |
| 13 | Editing a payment updates its expense | Node | Expense becomes ₹2,500 Cash; still only 1 | PASS |
| 14 | Reversal | Node + browser | Reason required; payment kept as “reversed”; expense reversed; totals ₹0 | PASS |
| 15 | No double counting | Node | Expenses ₹4,500 (each payment once); ₹2,000 unpaid shown only as a liability | PASS |
| 16 | Bonus/deduction adjustments | Node | Note required; balance changes; no cash expense created | PASS |
| 17 | Receipts stay the same | Node + browser | `RCP-YYYYMMDD-XXXX`; figures unchanged after later **and back-dated** production; re-downloaded PNG byte-identical | PASS |
| 18 | Receipt PDF / PNG / JPG / Print / WhatsApp / Share | Browser (phone size, via the + button) | Valid PDF (4.2 KB), PNG (157 KB), JPG (105 KB), also offline. **You:** on Android tap *Share* and *WhatsApp*; on PC tap *Print* | PASS (files) · MANUAL-ON-DEVICE (share sheet, WhatsApp, printer) |
| 19 | Cashbook | Node + browser | ₹10,000 + ₹5,000 − ₹2,300 = ₹12,700; −₹50 counting difference; UI −₹10 shown | PASS |
| 20 | Cash vs Bank/UPI | Node | Cash and digital modes fully separate; withdrawals move bank → cash | PASS |
| 21 | Personal expenses separate | Node + browser | Not in factory totals or cashbook; bill photo stored | PASS |
| 22 | All-or-nothing saves | Node | A failed save leaves no partial record | PASS |
| 23 | Data survives closing the browser | Browser: real Chrome profile closed and reopened | Worker still there after a full restart | PASS |
| 24 | Backup/restore logic; CSV safety | Node | Restore is lossless, repeat restore writes 0, newer entry wins, bad file rejected; CSV safe in Excel | PASS |
| 25 | Move data via backup file (phone ↔ PC) | Browser: export → erase all → restore | Status chip “Backup due” → “Backed up today”; 9/9 records restored; second restore adds no duplicates | PASS |
| 26 | Erase all data is protected | Node + browser | Wrong text keeps data; typing `ERASE` wipes records and photos | PASS |
| 27 | No login + Install button | Browser: opens straight to the dashboard; simulated install offer → button appears → opens install prompt → disappears after install; never shown when already installed. **You:** install on your phone and PC and check the button is gone | PASS · MANUAL-ON-DEVICE (real install dialog) |
| 28 | Themes, language | Browser | 10 colour themes × light/dark apply instantly and survive reload; Auto follows the device’s dark mode live; Hindi menu and titles | PASS |
| 29 | Phone and PC layouts | Browser: 9 screens × 360/390/768/1440 px × light/dark × EN/HI = 144 renders | No sideways scroll, every control ≥ 44 px, bottom bar + “+” on phones / sidebar on PC, bundled fonts load, 0 JS errors. Startup 36–44 ms warm, 74 ms first load | PASS |
| 30 | Offline / Airplane Mode | Browser: service worker, manifest, icons, install screenshots; go offline → reload, add entry, chart, PDF | Everything works offline; offline entries survive reloads | PASS |
| 31 | Home expense tracker + “Add expense” shortcut | Browser | ₹120 factory (Transport, UPI) and ₹75 personal expenses saved from the home screen appear in their lists; the shortcut link opens the tracker with the amount box focused | PASS |
| 32 | Sound & vibration | Browser (vibration and audio monitored) | Taps and saves produced 4 vibrations and 6 sounds; with both switched off in Settings, a save produced none. **You:** feel the vibration on an Android phone | PASS · MANUAL-ON-DEVICE (feel/hear on phone) |
| 33 | PIN security (logic) | Node | Only salted PBKDF2-SHA256 hashes stored (PIN never saved); wrong PIN rejected; lock-out 5 tries → 30 s → doubling to 15 min; recovery codes; AES-256 backup encryption with wrong-password rejection | PASS |
| 34 | Add a category from any form | Browser | “+ New” on home tracker, factory expense form and production form: the new category is saved and selected at once | PASS |
| 35 | Quotes | Browser | Random quote + emoji on home; tap shows another; Hindi quote in Hindi mode | PASS |
| 36 | PIN lock | Browser | Set PIN → must confirm saving the recovery code → Lock now hides the app (rest of page inert) → wrong PIN refused → keypad or keyboard unlocks → still locked after reload → “Forgot?” + recovery code sets a new PIN → auto-lock on leaving the app → turn off with current PIN | PASS |
| 37 | Password-protected backup | Browser | Encrypted file contains no readable names; wrong password refused; right password restores | PASS |
| 38 | Auto-update | Browser: a copy of the site is served, the app is opened, then a new version is published | Detected → installed → app reloads itself → “Updated to the latest version · v2.2.0 ✨”; old cache removed. While a form is being typed in, it doesn't reload: a “New version ready · Reload app” bar appears instead | PASS |
| 39 | Delete, Undo, Recycle bin | Node + browser | Production entry deleted (earnings drop) → Undo restores; payment delete removes the payment and its linked expense together; worker with records defaults to “Mark inactive”, or deletes with all records (attendance, production, payments, linked expenses) in one step; recycle bin lists items, Restore brings a worker back with every record, Delete forever removes for good; linked expenses can only be deleted through their payment; every delete/restore is in the audit log | PASS |
| 40 | Paid from my pocket | Node + browser | Pocket-paid worker payment and expense count in factory expenses and the worker balance but not in the factory cashbook; editing a payment to “My pocket” moves its linked expense too; old records count as factory money; form defaults to the Settings choice | PASS |
| 41 | Sales bills | Node + browser | Multi-item bill with decimal quantity and dozens, discount, money received now; live totals; BILL-0001 numbering; blank rows ignored; empty bill, zero quantity, discount above total and received above total refused; a double tap with the same form saves one bill | PASS |
| 42 | Customer dues | Node + browser | Pay later per bill or per customer (oldest bill first); can't receive more than due; edit can't drop a bill below what was received; customer names match regardless of case/spaces; Customers tab totals | PASS |
| 43 | Sales in the cashbook | Node | Cash sales put into the factory raise expected cash; money kept in the owner's pocket doesn't; UPI sales appear under UPI in reconciliation | PASS |
| 44 | My Money | Node + browser | Money in/out, net, came into / went out of my pocket, own money put into the factory, owner ⇄ factory moves, worker payments counted once, “where my pocket money went”; tabs and filters; CSV/PDF; no sideways scroll on a 390 px phone | PASS |
| 45 | Bill delete, Undo, bill files | Node + browser | Deleting a bill removes its payments too; Undo restores both; a lone payment can't be restored without its bill; Sale items list rename updates past bills; backups include sales; bill PDF and PNG download | PASS |
| 46 | Inventory & profit | Node + browser | Opening + purchases − used − sold (dozens→pieces) = stock on hand; weighted average cost; bill discount spread over lines; cost of goods sold, gross profit, margin % and markup % checked to the paisa; low-stock alert; untracked sale lines reported; a renamed item stays linked on bill edit; unit can't change after entries | PASS |
| 47 | Supplier dues | Node + browser | Buy on credit, pay part now; pay later per purchase or per supplier (oldest first); can't pay more than due; purchase edit can't go below paid; supplier payments protected from the Expenses screen; delete purchase + Undo; a lone payment can't be restored without its purchase | PASS |
| 48 | Stock item delete | Node | Item, its entries and supplier payments deleted together and restored together; sale bills untouched; stock categories customisable (rename flows to items); backups include inventory | PASS |
| 49 | Total Expenses (Expense Ledger) | Node + browser | Business + personal + salaries + supplier payments in one register; totals, owner/business split, category shares = 100 %, newest first, monthly Business vs Personal; filters, live search that keeps focus, tap-to-open the source record | PASS |

## 10-minute check on your own devices
1. Open the site on your **PC** → click **Install app** → the app opens in its own window → the Install button is gone.
2. On your **Android phone** in Chrome → **Install app** → open it from the home screen.
3. Turn on **Airplane Mode** → open the app → add a worker → close and reopen → the worker is still there.
4. Record a payment → **Share** → WhatsApp; also try **PDF** and **Print**.
5. **Sales:** ➕ → New sale → add 2 items, enter part payment, choose 👤 Owner funds → Save → the bill shows the due → **WhatsApp** / **PDF** → later tap **Receive** to clear it.
6. **Cash Flow:** open it from the ☰ menu → check *came to owner funds* / *paid from owner funds* match what you entered.
7. Settings → **Export JSON backup** on the phone → send the file to your PC → on the PC: Settings → **Restore / merge backup**.
8. **Inventory:** Stock → New item (e.g. Cotton fabric, meters) → Stock purchase 100 × ₹120, pay ₹5,000 now → Suppliers tab shows the due → Pay. Make a sale of an inventory item and check that its stock goes down.
9. **Expense Ledger:** check the timeline lists salaries, supplier payments and personal expenses, and that By category adds up to 100 %.
11. **Device sync (real GitHub):** On the PC, open Settings → Sync between devices → Create GitHub key, then paste the key, choose a sync password and tap Connect. On the phone, enter the same key and password. Add a production entry on the phone; within about a minute (or after reopening the app) it appears on the PC.
