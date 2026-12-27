const ORDER_DELETION_REPORT_SCHEMA = `
  CREATE TABLE IF NOT EXISTS order_deletion_reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL UNIQUE,
    order_number TEXT NOT NULL,
    supplier TEXT NOT NULL,
    category TEXT NOT NULL,
    quantity INTEGER NOT NULL,
    order_date TEXT NOT NULL,
    batch TEXT NOT NULL,
    status TEXT NOT NULL,
    deleted_at TEXT NOT NULL,
    deleted_card_count INTEGER NOT NULL,
    cards_json TEXT NOT NULL
  );
`;

module.exports = { ORDER_DELETION_REPORT_SCHEMA };
