# CardFlow Desktop Requirements

This document turns the handwritten notes into a reviewable specification. The items below describe the requested scope and do not imply that every requirement is already implemented.

## Functional requirements

1. **Offline desktop app:** Inventory and sales data remain in a local database on the device.
2. **Familiar interface:** Keep the app easy to use and consistent with the general look and feel of the current application.
3. **Inventory management:** Store cards and track whether each card is available or sold.
4. **File formats:** Import and export TXT, CSV, and Excel files.
5. **Multiple copies:** Support working with multiple files/batches. Clarify whether “multiple copies” means allowing duplicate card records; serial numbers are currently unique and duplicates are rejected.
6. **Supplier tracking:** Record the supplier from which each batch of cards was received.
7. **Sales database:** Track each card’s supplier, the company it was sold to, and the sale date.
8. **Named sales exports:** Name exported sales files after the recipient company and include the company and supplier in CSV, Excel, and PDF exports.
9. **Serial-number lookup:** Find a card by its serial number.
10. **Card credential lookup:** Search by serial number or PIN.
11. **PDF export:** Generate a PDF with one receipt-style card per 53 × 100 mm page, keeping the existing identifiers and sale details. Report an error if the details cannot fit rather than clipping them.
12. **Export metadata:** Include quantity, date, recipient company, supplier, file name/number, and batch number in exported files.
13. **Card recovery:** Find cards by serial number, PIN, or batch number.
14. **Internal card identifier:** Generate a unique Card ID for every card.
15. **Card ID lookup:** Retrieve a card directly by its Card ID.
16. **Inventory reports:** Show inventory quantities and card statuses, with review by category.
17. **Printable lists:** Print card lists and sales files.
18. **Advanced lookup and recovery:** Search by a single serial number or serial-number range (from–to), and by Card ID or Print ID.
19. **Sales date comparison:** Review sales for a specific date or compare sales across a from–to date range.
20. **Return to inventory:** Return a sold card after confirmation, preserving original sale membership and return history even after resale. A dedicated Bulk Return tab supports manual selection across pages or inclusive From–To ranges of serial numbers, Card IDs, or current Print IDs. Range returns require a preview and confirmation for all matches across pages, and reject changed previews atomically.
21. **Bulk sale:** Sell an entered quantity of the oldest available cards in one category to a specified company, with an optional sale supplier and sale date, then export TXT or PDF. The sale supplier is independent of each card's supplier. Both bulk and manually selected TXT/PDF sales must log the sale and original export format in SQLite. Select cards and record the sale atomically; insufficient inventory must not create a partial sale.
22. **Supplier orders:** A dedicated Orders tab stores company, one category per order, inserted quantity, import/order date, batch, and status. Successful TXT/Excel/CSV uploads automatically create Completed orders, grouping the same category across selected files and splitting different categories into separate orders. File selection alone, failed uploads, and uploads with no inserted cards must not create orders. Manual order creation is not available. Existing batches appear as Completed orders; previously created Pending orders retain exact-quantity receipt and cancellation support. CSV order-summary export must not create sales or change card status. Preserve order quantities and card associations after sales, returns, and restarts.

23. **Suppliers:** Manage suppliers separately from buyer companies, with unique names, editable notes, reversible deactivation, per-supplier order access, and total/available/sold card counts. Preserve existing contact details when editing suppliers. Replace fixed upload choices with active suppliers; validate active status atomically on import. Preserve supplier identity and history across renames and deactivation. Migrate legacy supplier/source values without creating suppliers from buyer names. Display the sale supplier separately from the supplier on each card; preserve historical sale values.
24. **Manual database backup:** Allow choosing a destination folder and save a consistent, uniquely named SQLite snapshot while the app is running. Cancel without creating a backup; report the resulting path or any failure. Include cards, suppliers, orders, and sales without exposing PINs in the UI.
25. **In-app restore:** Select and validate a compatible SQLite backup, warn and require confirmation before replacing data, retain a safety snapshot of current data, report its location, and restart. Cancellation leaves data unchanged.
26. **Daily backup and reminder:** Show backup status and a daily reminder; allow selecting a destination for verified daily snapshots while the app runs, including catch-up after reopening. Report and retry failures. Retain the seven most recent tracked automatic snapshots without deleting manual or changed files.
27. **PIN display:** Mask card PINs in the app except for their final four digits; retain full PINs for searching, exports, and printed lists.
28. **Delete supplier orders:** After confirmation, atomically delete an order and its linked cards. Block deletion if any linked card was ever sold, including returned cards, and preserve sales history. Reject a changed card count.
29. **TXT sale format:** Export serial number, PIN, and expiration date in that order as unquoted comma-separated rows without a header. Use LF between rows, no trailing newline, and a blank date if unavailable.

## Current implementation and follow-up

- **Available now:** Local SQLite storage, multi-file import, supplier and batch tracking, duplicate-serial rejection, generated Card IDs, and sales records with recipient company, date, and file number.
- **Current search:** Supports serial number, PIN, Card ID, and Print ID. Inclusive identifier ranges are available for Bulk Return. Batch-number lookup and range search in general Inventory are not implemented yet.
- **Reports and exports:** Inventory summaries, sales summaries by company and date range, and TXT, CSV, Excel, and PDF exports are available.
- **Clarification needed:** Does “multiple copies” mean duplicate records for the same card, or importing/working with multiple files and batches? The current system rejects duplicate serial numbers.
