# Known limitations (honest list)

| Area | Limitation | What to do |
|---|---|---|
| PIN lock | The PIN stops other people from opening the app on your device. The data inside the browser is not itself encrypted: someone with your unlocked device and technical skills (browser developer tools) could still read it. If you forget both the PIN and the recovery code, the only way back in is to erase the device and restore a backup. | Keep the recovery code safe. Use password-protected backups for files you store or share. |
| Updating from v2.0/2.1 | Those versions don't have auto-update, so the first switch needs one manual close and reopen (or Ctrl+Shift+R). | From v2.2 onward it's automatic. |
| Device sync | Optional. **Sign in with Google** (recommended, v2.8) or GitHub. Without sync, data lives only in the browser on each device. | Settings → **Sync between devices**. Without sync, move data with **Export / Restore backup**. |
| Browser storage | Clearing browser/site data, or uninstalling the browser, deletes the app's data. iPhone may clear storage of apps not opened for several weeks. | Install the app, open it regularly, keep backup files outside the phone. |
| Two devices editing the SAME record | Sync keeps the most recently saved version of that record (going by each device's clock). It does not merge the fields. New entries made on both devices are always kept. | Keep the date/time on your phone and PC set automatically. Avoid editing the same entry on two devices at the same moment. |
| Hindi in PDF | PDF receipts use built-in PDF fonts: `₹` prints as `Rs.` and Hindi names as `?`. | Use the **PNG/JPG** receipt for Hindi names — it shows ₹ and Hindi correctly. |
| Hindi coverage | Menus, titles and main labels are translated; some help texts and your own entries stay as typed. | — |
| WhatsApp | A web page can't attach a file to WhatsApp automatically. The app opens the chat with a summary and downloads the PNG for you to attach. | On Android, **Share** attaches the PDF directly. |
| Install button | Shown only when the browser allows installing (Chrome/Edge on Android and PC, Safari on iPhone). Firefox on PC has no install option. | Use Chrome or Edge. |
| Receipt numbers | `RCP-YYYYMMDD-XXXX` uses 4 characters of the payment's unique ID: about 1 in 65,000 chance of two receipts on the same day sharing a number. | The full ID is in the payment record and CSV export. |
| Bill photos | Compressed and stored on the device + in backups (if ticked). | Tick "Include bill photos" when exporting. |
| Tests not runnable here | Real install dialog, share sheet, printer, iPhone. | 10-minute checklist at the end of `QA_REPORT.md`. |

## Sales and My Money (v2.4)
- Bills are simple sale bills, not GST tax invoices: there is no GSTIN, HSN code or tax split yet.
- (Fixed in v2.5: stock is tracked and sales reduce it.)
- “Change in my pocket” is the change during the dates you pick (money in minus money out), not a running wallet balance, because the app doesn't know how much cash you had in your pocket to begin with.
- Old entries made before v2.4 have no “Paid from” choice, so they count as 🏭 factory money. Edit an old payment or expense to switch it to 👛 My pocket.

## Inventory and Expense Ledger (v2.5)
- Cost of goods sold uses the **weighted average cost** of all purchases (and costed production) up to the end date, not FIFO lots. Profit on an item can shift a little when later purchases change the average.
- Stock is allowed to go below zero, which flags a missing purchase or production entry. The sale form warns, and the item shows "check stock", but the bill still saves.
- No batch/lot, colour/size variants, multiple warehouses or GST input credit yet.
- Items made in your own factory show profit only when you enter a cost per unit for the "Produced" entry. Otherwise "—" is shown instead of guessing.
- Only pieces ↔ dozens convert automatically; any other unit must match the item's stock unit.

## Item-wise rates, pay-for-work and device sync (v2.7)
- **Pay for work done.** A payment can name the items it pays for, e.g. 3 of 5 kurtas.
  - "Other amount" payments and advances are used for the **oldest** unpaid work first, so an item's "unpaid" quantity can show a fraction (e.g. 40.75 pieces) after a part payment.
  - If you change the amount of a pay-for-work payment, it becomes an "Other amount" payment. The edit is recorded in the audit log.
- **The sync password cannot be recovered.** The app and GitHub never store it. If you forget it:
  1. Turn sync off.
  2. Delete the gist named "Factory Manager Pro — encrypted sync" on github.com.
  3. Connect again with a new password. Your device keeps its data.
- **Bill photos are not synced.** They stay on the device where they were added, and are included in backup files when "Include bill photos" is ticked.
- **The PIN lock is per device.** Theme, language and sound settings are also per device. Factory profile, lists, workers and all entries are synced.
- **Sync needs internet.** Offline changes are kept and sent automatically when the device is back online. With very large data (tens of thousands of entries) the first sync can take a few seconds.
- **Your GitHub key is stored only on the device you paste it into.** If a device is lost:
  1. Delete the key on GitHub (Settings → Developer settings → Tokens).
  2. Create a new key and connect your other devices again.

## Sign in with Google sync (v2.8)
- **Where the data is kept:** a free Firebase (Google) project owned by the app's publisher. It is **encrypted with each owner's sync password** before it leaves the device, and the security rules below let each Google account reach only its own folder. Neither the publisher nor Google can read the data.
- **Free limits:** Google's free Spark plan allows 1 GiB of stored data, 50,000 reads/day and 20,000 writes/day for the whole project. A factory's data plus 15 backups is usually a few MB, and each device uses a few hundred operations a day. If the limits were ever reached, sync pauses until the next day. Nothing is charged, because the project has no billing account.
- **The sign-in screen shows the publisher's support email,** because Google requires one for apps that use "Sign in with Google".
- **Sign-in leaves the app briefly:** you go to Google's own page and come back, once per device. If you sign out of Google everywhere, or remove the app's access in your Google account, the app asks you to sign in again.
- **Restore** brings back how everything looked on the backup day. Entries made later go to the Recycle bin, and bill photos are not part of cloud backups.
- **Firestore security rules** (already published in the project):

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{uid}/{document=**} {
      allow read, write: if request.auth != null && request.auth.uid == uid;
    }
  }
}
```
