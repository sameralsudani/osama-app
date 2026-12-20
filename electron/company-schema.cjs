function migrateCompanies(db) {
  db.transaction(() => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS companies (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL COLLATE NOCASE UNIQUE
      )
    `);
    if (!db.pragma('table_info(companies)').some((column) => column.name === 'zip_pin')) {
      db.exec('ALTER TABLE companies ADD COLUMN zip_pin TEXT');
    }
    if (!db.pragma('table_info(sales)').some((column) => column.name === 'company_id')) {
      db.exec('ALTER TABLE sales ADD COLUMN company_id INTEGER REFERENCES companies(id)');
    }
    db.exec(`
      INSERT OR IGNORE INTO companies (name)
        SELECT DISTINCT trim(company) FROM sales
        WHERE company_id IS NULL AND trim(company) <> '';
      UPDATE sales SET company_id = (
        SELECT id FROM companies WHERE name = trim(sales.company) COLLATE NOCASE
      ) WHERE company_id IS NULL AND trim(company) <> '';
    `);
  }).immediate();
}

module.exports = { migrateCompanies };
