# Known limitations (honest list)

| Area | Limitation | What to do |
|---|---|---|
| PIN lock | The PIN stops other people from opening the app on your device. The data inside the browser is not itself encrypted: someone with your unlocked device and technical skills (browser developer tools) could still read it. If you forget both the PIN and the recovery code, the only way back in is to erase the device and restore a backup. | Keep the recovery code safe. Use password-protected backups for files you store or share. |
| Updating from v2.0/2.1 | Those versions don't have auto-update, so the first switch needs one manual close and reopen (or Ctrl+Shift+R). | From v2.2 onward it's automatic. |
| No login / no cloud | Data lives only in the browser on each device. Phone and PC don't sync automatically. | Move data with **Export / Restore backup** (merge, no duplicates). Back up weekly. |
| Browser storage | Clearing browser/site data, or uninstalling the browser, deletes the app's data. iPhone may clear storage of apps not opened for several weeks. | Install the app, open it regularly, keep backup files outside the phone. |
| Two devices editing the same record | A restore keeps the newer version of each record (no field-by-field merge). | Use one main device for entries and the other mainly for viewing, or restore before you start editing. |
| Hindi in PDF | PDF receipts use built-in PDF fonts: `₹` prints as `Rs.` and Hindi names as `?`. | Use the **PNG/JPG** receipt for Hindi names — it shows ₹ and Hindi correctly. |
| Hindi coverage | Menus, titles and main labels are translated; some help texts and your own entries stay as typed. | — |
| WhatsApp | A web page can't attach a file to WhatsApp automatically. The app opens the chat with a summary and downloads the PNG for you to attach. | On Android, **Share** attaches the PDF directly. |
| Install button | Shown only when the browser allows installing (Chrome/Edge on Android and PC, Safari on iPhone). Firefox on PC has no install option. | Use Chrome or Edge. |
| Receipt numbers | `RCP-YYYYMMDD-XXXX` uses 4 characters of the payment's unique ID: about 1 in 65,000 chance of two receipts on the same day sharing a number. | The full ID is in the payment record and CSV export. |
| Bill photos | Compressed and stored on the device + in backups (if ticked). | Tick "Include bill photos" when exporting. |
| Tests not runnable here | Real install dialog, share sheet, printer, iPhone. | 10-minute checklist at the end of `QA_REPORT.md`. |

## Sales and My Money (v2.4)
- Bills are simple sale bills, not GST tax invoices: there is no GSTIN, HSN code or tax split yet.
- Stock is not tracked: selling items does not reduce any stock count.
- “Change in my pocket” is the change during the dates you pick (money in minus money out), not a running wallet balance, because the app doesn't know how much cash you had in your pocket to begin with.
- Old entries made before v2.4 have no “Paid from” choice, so they count as 🏭 factory money. Edit an old payment or expense to switch it to 👛 My pocket.

## Inventory and Expense Ledger (v2.5)
- Cost of goods sold uses the **weighted average cost** of all purchases (and costed production) up to the end date, not FIFO lots. Profit on an item can shift a little when later purchases change the average.
- Stock is allowed to go below zero, which flags a missing purchase or production entry. The sale form warns, and the item shows "check stock", but the bill still saves.
- No batch/lot, colour/size variants, multiple warehouses or GST input credit yet.
- Items made in your own factory show profit only when you enter a cost per unit for the "Produced" entry. Otherwise "—" is shown instead of guessing.
- Only pieces ↔ dozens convert automatically; any other unit must match the item's stock unit.
