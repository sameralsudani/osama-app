# CardFlow Desktop User Guide

This guide covers launching the app and working with inventory, sales, exports, and reports. The interface starts in Arabic. Use the language button at the top of the window to switch between Arabic and English; refreshing or restarting returns it to Arabic.

Dropdowns are searchable: click a field and type part of a name or value, then select a matching option with the mouse or arrow keys and Enter. Press Escape to cancel an unfinished search. Typed text is not a selection; choose an option before submitting a form.

Tables show a row number starting at 1. Numbering follows the current filtered list and continues across pages; it is not a permanent record ID.

## 1. Launch the app

### From the project

Install Node.js and npm, then run these commands from the project directory:

```bash
npm install
npm run dev
```

This starts the Vite renderer and opens the Electron desktop window. Installing dependencies requires an internet connection the first time; after installation, the app runs locally and offline.

### Launch an installed desktop build

After installing the package for your operating system, open the app from Applications on macOS or the Start menu on Windows. The packaged app does not require npm commands.

On the first launch after installing or updating to a version with sign-in, set a password of at least eight characters; existing data is not deleted. Save the displayed recovery code somewhere safe outside the device and confirm that you saved it before completing setup. The code is not shown again; if you forget the password, choose **Forgot password** and enter the code to set a new password. The same code remains valid after recovery. Keep it private.

The login protects access through the app only: the database and backups are not encrypted, and someone with access to local files can copy or modify them or bypass the login. Use operating-system account and disk protection. The login settings belong to this device and are not included in database backups; restoring a backup does not change the local password. On a new installation, set up a new password and recovery code before restoring data. Keep a safe copy of `login.json` from the app's local data folder separately if you need to preserve the login settings; without it, the recovery code cannot verify the account.

Use **Sign out** in the top bar to return to the login screen. Confirming clears unuploaded files and unsaved changes; saved data remains.

On Windows, a fresh installation starts with an empty local database. To update an existing installation, first use **Backup** and store the backup safely, close the app, then run the newer installer under the same Windows account without uninstalling the app or resetting its data. The installer and database use separate locations, so an update preserves the existing database. Updates are manual; each release must have a newer version. The installer is unsigned and Windows may display a security warning.

The protected Windows 0.1.16 installer uses a native Windows password screen, without PowerShell, before installing or updating. This password is separate from the app's sign-in password. Incorrect passwords and cancellation stop installation; silent installation is blocked. The installer check can be bypassed and does not encrypt the app or its data. A standard build using `npm run dist:win` does not include this custom check. See [protected installer build instructions](protected-windows-installer.md).

To build packages from the project:

- Windows (64-bit NSIS installer): `npm run dist:win`
- Current operating system (macOS, Windows, or Linux): `npm run dist`

Build outputs are written to `release`.

> `npm run web:dev` opens only the browser renderer. Card management requires Electron and the local SQLite database; use `npm run dev` for normal operation.

## 2. Home dashboard

The dashboard shows total, available, and sold cards; sales for today; inventory totals by category; and recent sale files. The inventory summary lists only categories with available cards; the overall totals still include every category. The installed app version appears in the footer. Use the language button at the top of the window to switch between Arabic and English. Use the sidebar to move between Inventory, Import, Sales, and Reports.

Open **Inventory by Category** in the sidebar to see active categories with available cards and their counts. Categories without available cards and deleted categories are not shown. Switch between **List view** and **Folder view**, then open a category to see its available cards in Inventory & Search. The view choice lasts until the app is restarted.

## 3. Import cards

1. Open **Import Cards**.
2. Use **Choose Excel and CSV files** for `.xls`, `.xlsx`, or `.csv` files, and **Choose TXT files** for `.txt` files. You can select multiple files in each section.
   Alternatively, use **Paste card content**, choose the category to apply to every pasted card, paste TXT-style content such as `serial,PIN,expiration date` per line, and choose **Add to upload queue**. Select a supplier before uploading pasted cards. Pasted cards join other queued cards in the same category; use the remove button to remove a pasted entry before upload.
3. The app groups cards of the same category across all selected files into one queue row. Each row shows its source files, category, quantity, detected expiration dates, and automatically generated batch number in `YYYYMMDD-001` format. If the cards have different dates, each distinct detected date is shown.
4. Select an active **Supplier** from the managed list, then choose **Upload all** or **Upload** on an individual category row to import only that category. If any pending cards lack an expiration date, the missing-expiration column appears; enter the missing date on that category's queue row. It applies only to cards without a date. Use **Manage suppliers** to add or edit suppliers. Supplier selection remains optional when unknown, except for pasted cards. Each category is a separate order with its own batch number. Removing a file removes its remaining cards from the queue.
5. Follow each category's waiting, uploading, completed, or error status. Categories upload sequentially, and an error does not stop the others. Successfully processed categories are removed from the pending queue and are not uploaded again; fix errors and use **Upload all** or the affected row's **Upload** button to retry. Files that cannot be parsed or do not contain valid cards show an error in the selected-files list. If batch generation fails, use **Retry** on the affected row before uploading. Completed results remain visible until the queue is changed.
6. To start over, choose **Reset upload queue** and confirm. This clears pending files and cards, completed results, and duplicate review details, but does not delete cards from inventory. Reset is unavailable while files are being prepared or uploaded.

The importer extracts serial number, PIN, category, and expiration date from supported card-file formats. It also supports provider TXT files with a five-column metadata row (category in the third field), followed by card rows as `serial,PIN,DD/MM/YYYY`; those expiration dates are converted to `YYYY-MM-DD`. SMS voucher expiry dates in `DD-MM-YYYY` format are also converted to `YYYY-MM-DD`; the message timestamp is not used as the expiration date. Serial numbers must contain 10 or 11 digits, PINs 13–18 digits, and a category must be present. Duplicate serial numbers and invalid rows are skipped. Each upload reports inserted, duplicate, and invalid counts.

When a completed category has duplicates, choose **Review duplicates** to see every skipped occurrence and the matching card's inventory details at upload time. Search by serial number or Card ID and use the page controls for longer lists. PINs are not shown. Repeated serials within the selected files also appear in the list. Review results are temporary and disappear when the queue changes or the app restarts. To review an earlier file, re-import it; cards already added since the earlier import will now also count as duplicates.

Known categories are shown by their labels, such as `30000IQD`, `70000IQD`, `150000IQD`, `200000IQD`, and `500000IQD`, throughout the app and in exports. Their internal codes are retained for inventory and filtering. For header-based TXT and CSV files, the product category is used before the denomination so each card appears in the correct category. Categories without a known label retain their original name.

Every inserted card receives a generated Card ID, such as `CARD-00000001`. Importing does not delete existing data.

### Categories

Open **Categories** in the sidebar to search, add, or edit category names. The first column numbers the visible rows starting at 1. To add one, enter the product code used in files (uppercase letters, digits, hyphens, or underscores) and a unique display name. Codes cannot be changed after creation; editing a name leaves existing cards and orders linked to the same code. New codes and names are recognized in supported file formats and are available when pasting cards. Review the import queue before uploading. Previous names remain recognizable for imports after renaming and cannot be reused for another category.

Edited names appear on existing records throughout the app and in new CSV exports and PDF receipts. Existing exported files are not changed. A receipt's amount is shown only when the current name has the form `70000IQD`; other names show the amount as unavailable.

Category customizations are included in database backups and are cleared by **Reset all data**. Restoring an older backup without category customizations restores the built-in categories.

Use **Delete** and confirm to remove a category from the current list, including built-in categories. Existing cards, orders, names, and category codes are kept, and new imports still work. Select **Deleted categories** and choose **Restore** to return it to the current list. Deleted categories remain available for pasted imports and inventory operations. Deletion status is included in backups and cleared by a data reset.

### Suppliers

The **Suppliers** tab manages card suppliers, separately from the company buying the cards.

- Use **Add supplier** or **Edit supplier** to save a unique name and optional notes. Previously saved contact details remain visible and are preserved when editing.
- Each row shows its order count and total, available, and sold card quantities. These quantities reflect current inventory; sales and returns update available/sold totals.
- Use the page controls to browse 25, 50, or 100 suppliers at a time. Search and status filters return to the first page.
- **View orders** opens Orders filtered to that supplier. The supplier filter also includes inactive suppliers so their history remains accessible.
- **Deactivate supplier** requires confirmation, keeps all cards and orders, and removes the supplier from new-upload choices. **Reactivate supplier** restores that choice.
- Existing card supplier names, or legacy source values when supplier is blank, are migrated into the list automatically. Sales buyer companies are not added as suppliers. Renaming a supplier retains its stable links to cards and orders, which display the updated supplier name.

### Buyer companies

Open **Companies** to search, add, or edit the companies that buy cards. They are separate from card suppliers. Choose a saved company for every new sale; add it first if the list is empty. The ZIP PIN column is masked by default; use the eye icon to show or hide it. A dash means no PIN has been set.

Existing nonblank buyer names from sales are added automatically, combining names that differ only by surrounding spaces or English letter case. Renaming a company updates its linked sales and current sold-card displays without changing their history. New receipts and exports use the updated name; previously exported files do not change. Buyer companies and their links are included in backups and removed by **Reset all data**.

### Supplier orders

Open **Orders** to track supplier receipts separately from customer sales.

1. Choose **Import Cards**, select TXT, CSV, or Excel files, and select the supplier company. Cards are grouped by category across all selected files. A file containing multiple categories is split into separate orders.
2. Choose **Upload all**. A successful category upload automatically creates a **Completed** order containing only newly inserted cards in that category, with the supplier, batch number, and import date. Selecting files alone does not save orders; uploads that insert no cards do not create an order.
3. Open **Orders** to search and review these orders. Use the controls to show 25, 50, or 100 orders per page; the table headings and controls stay visible while scrolling. The first column numbers the filtered rows continuously across pages, independently of the order numbers. New orders show their creation date and 12-hour time in the computer's current time zone. Older orders without a recorded creation time show only their original date. Manual order creation is not available. **Import Cards** on this page takes you back to the upload workflow.
4. Choose **Preview cards** on an order to view its linked cards, expiration dates, and current availability or sale status. PINs are masked. Search by serial number, Card ID, PIN, or Print ID and use the page controls for larger orders; orders without linked cards show an empty list. **Delete card** permanently removes a card after confirmation and reduces the order quantity. Cards with any sales history cannot be deleted, even after return. The last card cannot be deleted individually; use **Delete order** instead, subject to its separate rules.
5. **Export CSV summary** saves the order's number, company, category, quantity, order date, creation timestamp in UTC when available, status, and batch. It does not export PINs, create a sale, or change card status. Cancelling the save dialog changes nothing.

Use **Delete order** to permanently remove an order and all its linked cards after reviewing the count and confirming. Return every currently sold card in the order before deleting it. Deletion also permanently removes those cards from all past sale details, changing sale counts; sale records remain, including records with no cards. Cards belonging to other orders are unaffected. Previously exported files are not changed. Create a backup before deleting. Pending or cancelled orders with no linked cards can also be deleted.

Each successful order deletion now saves a report in the same database transaction. Open **Order deletion reports** from Supplier Orders to see the original order number, supplier, category, quantity, batch, status, order date, deletion time (UTC), and number of deleted cards. **View details** shows the saved cards, even after restarting or renaming the supplier. **Export deletion report CSV** includes the full order and all deleted card details; PINs are masked on screen and in print, but the CSV contains full PINs, so keep it secure. **Print list** prints all cards in the selected report, not just the current page. Reports are included in database backups and removed by a full database reset. Orders deleted before this feature was enabled have no deletion reports.

Pending orders created previously retain their **Receive cards** and **Cancel order** actions. Receiving those older orders still requires exactly the expected category and quantity, without duplicates or invalid cards. Enter an expiration date in the receipt dialog if any received cards lack one; existing dates are preserved.

Existing batches appear as Completed orders, grouped by supplier, category, and batch, using the earliest recorded import date. Older cards without a batch are grouped by supplier, category, and import date. Unknown supplier/batch values display a dash. Ordinary imports also create Completed orders for the cards actually inserted, excluding skipped duplicates/invalid rows. Order quantities and card associations remain unchanged after sales and returns, but deleting an individual eligible card reduces its order quantity.

## 4. Browse and search inventory

Open **Inventory & Search**. Search by Card ID, serial number, PIN, or Print ID; partial values are accepted. Filter the results by status (available/sold) and category.

Inventory follows the Reports layout: filters above one scrollable table and a single pagination footer below it. The footer shows the result range and total; there is no separate result summary or duplicate top pagination. Card selection and sale/export/return actions remain available.

For sold cards, the **Company** column shows which company bought the card; **Supplier** remains the card's source.

Click a Card ID, serial number, Print ID, order number, or batch number in the tables to copy it. A confirmation appears beside the identifier when copying succeeds.

Card PINs in the app's tables are masked except for their last four digits. Search still uses the full PIN, and exported files and printed lists contain the full PIN; protect them accordingly.

The table displays 25 cards per page by default. Pagination controls above and below the table let you choose 25, 50, or 100 cards per page, move to the previous/next page, or jump directly to a page. The table headings and pagination stay visible while scrolling the inventory. Changing search, filters, or page size returns to the first page. Only available cards can be selected. Selections remain in place when moving between pages. **Record sale & export TXT** and **Record sale & export PDF** ask for the recipient and sale date, record the cards as sold, then open a save dialog for the chosen format. If you cancel the save dialog or saving fails, the sale remains recorded. **Export CSV** exports a spreadsheet-friendly file without changing card status.

Select cards from only one category for each sale, print, or inventory CSV export. If the selection spans categories, change it before proceeding.

To print cards for a company, select available cards and choose **Record sale & print cards**. Enter the recipient and date and confirm; the app records the sale with its Print ID before opening the printer dialog. If printing is canceled or fails, the cards remain sold. Retrieve the sale in **Sales & Printing** to print it again with the same Print ID. A successful response means the print job was sent to the printer, not that physical printing was verified.

## 5. Record a sale

1. In Inventory, select the available cards to sell.
2. Select **Record Sale**.
3. Select a saved recipient company (required), and enter the sale date. The date defaults to today.
4. Verify the selected-card count and choose **Confirm Sale**.

Selected cards change to **Sold**, and the app creates a sale record with a file/print number such as `P-20261130-00001`.

### Sell a quantity without selecting cards

Open **Bulk Sale**. Choose a category, enter the quantity (for example, 100), select a saved recipient company, and enter the sale date. **Sale export format** defaults to **TXT**; select **PDF** if preferred. The form shows the available count for that category. Choose **Confirm sale & save TXT/PDF**.

The app selects exactly that many of the oldest available cards (import time, then Card ID), records one sale with its chosen export format, and opens the file save dialog. TXT contains **serial number, PIN, expiration date** in that order, comma-separated and without a header. If stock has changed and there are not enough available cards, nothing is sold. Canceling or failing to save the file leaves the sale recorded; retrieve it from **Sales & Printing** to export again without creating another sale. The sales table shows the original TXT/PDF format; direct-print sales and older sales without a recorded format show a dash. To print, open the saved PDF or retrieve the sale and choose **Print cards**.

For several separate TXT sales, choose **Multiple TXT files**, select one buyer, then select the categories and enter a quantity for each. All categories are shown, including those with no available cards, which cannot be selected. Each selected category records one sale; all share the buyer and sale date. Use a row's **Export sale** button to record and save only that sale as a regular TXT. **Export all TXT files** exports only selected categories and lets you choose between saving regular TXT files to a selected folder and creating one PIN-protected ZIP containing separate TXT files. Canceling the export choice or folder picker records nothing. If stock is insufficient for any selected category, none of the batch is recorded.

Set a six-digit ZIP PIN when adding a company; edit an existing company to set or change it. Protected exports automatically use that company's saved PIN. Share the PIN with the recipient through a separate channel. The app encrypts saved PINs using the operating system and includes the encrypted values in database backups. They may not be readable after restoring on another computer or user account; edit the company and set its PIN again if needed. Secure operating-system storage must be available.

The ZIP uses AES-256 encryption, but the six-digit numeric PIN is weak and can be guessed offline. Do not use this option for highly sensitive files. The recipient needs 7-Zip or WinZip to open the archive; Windows File Explorer does not support this AES-encrypted format. The TXT filenames inside the ZIP remain visible. Batch filenames use the same company, category, quantity, and local export timestamp format as individual TXT exports; duplicate names get a numbered suffix. If the archive cannot be created after sales are recorded, re-export the affected sales from **Sales & Printing**, rather than recording them again. A row exported individually follows the single-sale rule: canceling or failing to save does not undo its sale.

### Return a sold card

In **Inventory & Search**, filter by **Sold**, find the card, and choose **Return to inventory**. Confirm to make it available again. Cancel leaves it unchanged. Only return a card if the buyer no longer has a usable copy.

The original sale retains the card and shows it as **Returned**, even if it is sold again later, unless its supplier order is deleted. Historical sale counts remain the original quantities until such deletion; dashboard available/sold totals reflect current inventory. A return does not revoke previously exported files.

### Return multiple cards

Open **Bulk Return**. This tab lists only sold cards. Search by Card ID, serial, PIN, or print number, or filter by category. The table headings and pagination stay visible while scrolling the cards. Select individual cards or use the header checkbox to select the current page. Selection is independent of sale selections and remains across pages and searches.

Choose **Return selected cards**, review the selected count and usable-copy warning, then confirm. Cancel leaves all cards unchanged. All selected cards are returned together; if any card is missing or no longer sold, none are returned. Sale records and original quantities remain intact unless the supplier order is later deleted.

To return an entire print, choose **Return entire print by Print ID**, enter its Print ID, and choose **Preview Print ID**. Review the count and choose **Return all matching cards**, then confirm. The return includes all pages but only cards still sold in that sale; cards already returned or resold to another buyer are excluded. If the matching cards change after preview, nothing is returned until you preview again.

For a single card, choose **Return by single serial number** or **Return by single Card ID**, enter the identifier and preview it, then confirm the return. Single serial numbers are matched exactly, including leading zeroes. Only currently sold cards are matched.

For range-based returns, change **Card selection method** to **Return by identifier range**. Choose **Serial Number**, **Card ID**, or **Print ID**, enter **From** and **To**, then choose **Preview range**. Either endpoint order is accepted, including highest first as listed in the table; both endpoints are included. Preview rows keep their existing newest-Card-ID-first order. Serial numbers and Card IDs are compared numerically; Print IDs are ordered by date, then sequence.

Review the total and paginated preview, then choose **Return all matching cards**. Confirmation returns every match across all pages, not only the visible page. Print ID ranges match only each card's current sale, excluding cards already returned or resold outside that range. If matching cards or their sales change after the preview, no cards are returned; preview again. Editing the identifier type or either endpoint also requires a fresh preview.

## 6. Retrieve and export a sale file

1. Open **Sales & Printing**.
   The sales list shows the categories of the cards still linked to each sale; older mixed-category sales can show multiple categories.
2. Search by company or file number; optionally filter by category, buyer company, and start and end date. Category filtering includes a mixed-category sale if any linked card matches; the sale's full card count remains shown. These two filters apply only to Sales & Printing, not Reports.
3. Select **Return all cards** on a sale row to preview returning every card from that Print ID that is still sold. Cards already returned or resold are excluded; confirm only if the buyer no longer has usable copies. The original sale history remains.
4. Select **View details** on a sale row to display its cards in a popup. The Company column shows the buyer for that sale; Supplier remains the source of each card. Close the popup to return to the sales list.
5. Choose TXT, CSV, Excel, or PDF. A system dialog lets you choose where to save the export.

The sales list and retrieved cards have independent page controls. The table headings and page controls stay visible while scrolling either list. Printing or exporting includes all cards in the selected category, not just the current page. Print List also includes all matching sales.

For older sales containing multiple categories, choose a category in the sale details before printing or exporting. Only that category is included; the original sale and Print ID remain unchanged.

TXT filenames use company, category tag, card count, and the local export date and 12-hour time, for example `Ali_co_50000IQD_1300_2026-11-24_05-16-18_PM.txt`. Batch exports add a numbered suffix when needed to prevent overwrites. PDF filenames use company, card count, category tag, and the local export timestamp, for example `Ali_co_2_10000IQD_2026_11_24_12_16_18.pdf`. Categories without a known tag use their original name. Neither filename includes the Print ID. CSV and Excel filenames use available details such as company, Print ID, and date. Re-exports and reprints reuse the sale's original Print ID. TXT exports contain **serial number,PIN,expiration date**, one unquoted row per card without a header or Print ID, including when re-exporting a sale. Lines use LF separators; the final row has no trailing newline. A missing expiration date leaves the third field blank. Invalid serials, PINs, or non-ISO expiration dates cause the export to fail visibly. CSV and Excel include each card's **Supplier**, along with Card ID, category, file number, sale date, and batch. PDFs show each card's supplier on the card. Use **Print cards** for receipt-style cards or **Print List** for the displayed sale list.

PDFs and direct card printing use one English receipt-style card with the Asiacell logo per 53 × 100 mm page, regardless of app language. Each receipt shows when the document was generated in the computer's local time, in addition to the sale date. The amount and full PIN are centered above the card and sale details. The amount comes from the card category, for example `10000IQD` shows `AsiaCell - 10000IQD`; categories without a known monetary amount show `Unavailable`. The category label and card identifiers remain in the details. If the details are too long to fit, the export reports an error instead of clipping them.

## 7. Reports and date comparisons

**Export Excel** on the Reports page saves one `.xlsx` file of the sold, printed, or exported cards that match the current filters (search, category, company, From, and To). With a category selected, only cards in that category are included. Clear the filters to export everything since the beginning. Before saving, a popup lets you tick the columns to include (all are ticked by default); choose **Confirm export** or **Cancel**. The file is always in English, even when the app is in Arabic (names you entered stay as written). Each row has the serial number, category, card ID, file/print ID, sale date, company, supplier, export format, batch, expiry date, status, and return date. A card that was returned and sold again has a row for each sale. PINs are not included. Sales removed by deleting a supplier order or resetting the database are not included.

Large exports run in the background and can take time; keep the app open until it reports success or an error. When a report exceeds Excel's worksheet row limit, it continues on additional sheets in the same file.

Reports uses exactly the same filters as Sales: search, category, company, From, and To. Search by buyer company or file/print ID. Reports and Sales keep separate search text.

The Reports table follows the Sales table's layout and styling, including export format and **View details**, with an additional registered card-supplier column.

Open **Reports** and set a start and end date, or leave the dates blank for all periods. You can also filter by card category and buyer company. When a category is selected, card counts include only matching cards, and only sales with at least one matching card appear. The report uses a single detailed sales table containing each sale's file/print ID, buyer, categories, card suppliers, sale source, date, and matching card count, without separate summary cards. Sales History has independent page controls; its headings and controls stay visible while scrolling the list. Printing includes the full filtered history. Open a sale from the table to retrieve and export its cards.

## 8. Database and backups

Data is stored in `cards.sqlite` under the application’s user-data directory:

- macOS: `~/Library/Application Support/Card Inventory`
- Windows: `%APPDATA%\Card Inventory`
- Linux: `~/.config/Card Inventory`

Open **Data management** at the bottom of the sidebar and choose **Back up database**, then select a destination folder. The app creates a uniquely named `.sqlite` snapshot of the current database, including cards, suppliers, buyer companies, orders, and sale history, while the app is open. Cancelling the folder picker creates no backup. The app reports the saved location or an error; repeat the action whenever you want a manual backup.

Open the automatic-backup indicator in the top bar to see its status. Choose **Choose folder** to enable automatic backups and create the first one immediately. The app saves verified snapshots in a `CardFlow-automatic-backups` subfolder and shows the latest location or an error. It attempts another backup 24 hours after the last one while running, or when it next opens if one was missed. Failed attempts are retried while the app is open. The app keeps the seven most recent tracked automatic backups; manual backups are never deleted. If an older tracked file was changed, replaced, or its drive is unavailable, the app reports the problem instead of deleting it. Use **Change folder** to choose another destination.

When choosing a folder, the app stops tracking backups in folders that no longer exist and reports how many records were removed; it does not delete those files. Backups on a disconnected drive will no longer be managed automatically, so reconnect it first if you want to keep tracking them. Selecting the `CardFlow-automatic-backups` folder itself uses that folder rather than creating another inside it.

Choose a secure folder on a separate drive or a trusted cloud-synced location: a backup on the same computer may be lost with it. The backup contains card PINs and other sensitive data, so restrict access and protect it appropriately.

To restore in the installed app, open **Data management**, choose **Restore backup**, select a `.sqlite` backup, and confirm the warning. Restore replaces the current data and clears unuploaded files when the app restarts. The app validates the backup and saves a safety copy of the current data in `restore-safety-backups` within the app-data directory; its location is shown after restoration. Keep this copy secure: it is on the same computer and does not protect against device failure. Compatible older backups without buyer companies, category settings, or order timestamps are migrated during restore; incompatible or corrupt files are rejected. Cancelling leaves the current data unchanged.

In **Data management**, **Reset all data** deletes all cards, sales, orders, suppliers, buyer companies, and category customizations after confirmation. The app first creates and verifies a safety backup in `reset-safety-backups` in the app-data directory; if backup or verification fails, nothing is deleted. The app shows the backup location and reloads, clearing unuploaded files. Existing backup files and automatic-backup settings are kept, and new identifiers continue from their previous sequences. The safety backup contains full PINs and stays on the same computer; protect it and copy it elsewhere if needed. Use **Restore backup** to recover it.

## 9. Current search limitations

Search supports serial number, PIN, Card ID, and Print ID. Identifier ranges are available in Bulk Return. Direct batch-number lookup and range search in general Inventory are not currently available.

## 10. Troubleshooting

- **No data appears in the browser:** Launch with `npm run dev` instead of `npm run web:dev`.
- **Some rows were not imported:** Make sure the file contains a supported card format and valid serial number, PIN, and category.
- **Duplicate cards were skipped:** The app does not add a serial number already in the database; check the duplicate count in the import result.
- **An export was not saved:** Choose a destination in the system dialog. Cancelling the dialog cancels the export.

## 11. Activation and renewal

Starting with the protected Windows version 0.1.16, each successful installation starts **30 days** of access (exactly 30 × 24 hours), even if you sign in later. **Data management** shows the expiry date. No Activation ID or renewal file is needed.

For another 30 days, make a backup, close the app, and run **the same installer using the same installation password** under the same Windows account. Reinstall the application only: **do not uninstall it or reset its data**. Existing cards, sales, orders, companies, login, and backup settings stay separate from the application files and are retained. Reinstalling before expiry also starts another 30 days.

At expiry, normal inventory, sales, and reporting access is blocked. Your saved data is not deleted. After signing in, you can still make a SQLite backup, export all saved business data as JSON, or sign out. The JSON export contains full card PINs and sale/deletion history; keep it private. JSON is a readable data export, not a restorable SQLite backup; use the backup button for restoration.

App restarts, later sign-ins, resetting data, and restoring backups do not restart the period; only a successful installation does. The installer records its date separately from SQLite, and the app protects its expiry/clock state using the operating system. Missing or invalid installation settings block normal access but leave backup/export available. New Windows accounts use separate data folders. Keep backups safe: reinstalling cannot protect against device failure or existing data corruption.

Keep the computer clock correct. Moving it backward by more than five minutes compared with its last recorded time blocks normal access until corrected. This is offline, tamperable control; the installation password controls ordinary reinstallation, not an administrator who can modify the app or its files.
