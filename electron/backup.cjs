const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const Database = require('better-sqlite3');
const { CATEGORY_SCHEMA } = require('./category-schema.cjs');
const { migrateCompanies } = require('./company-schema.cjs');
const { ORDER_DELETION_REPORT_SCHEMA } = require('./order-deletion-schema.cjs');

const REQUIRED_TABLES = {
  cards: ['id', 'serial', 'pin', 'category', 'expires_on', 'batch', 'source', 'supplier', 'status', 'sale_id', 'order_id', 'supplier_id', 'imported_at'],
  sales: ['id', 'file_number', 'company', 'source', 'sale_date', 'export_format', 'created_at'],
  suppliers: ['id', 'name', 'contact', 'notes', 'active'],
  supplier_orders: ['id', 'company', 'category', 'quantity', 'order_date', 'status', 'batch', 'supplier_id'],
  sale_cards: ['sale_id', 'card_id', 'returned_at'],
  batch_sequences: ['batch_date', 'last_sequence'],
};

function validateBackup(db, current, { allowLegacyOrderTimestamp = false, allowLegacyCategories = false, allowLegacyCompanies = false, allowLegacySaleCardIndex = false, allowLegacyDeletionReports = false } = {}) {
  if (db.pragma('integrity_check', { simple: true }) !== 'ok') throw new Error('Backup database failed its integrity check.');
  if (db.pragma('foreign_key_check').length) throw new Error('Backup database has invalid relationships.');
  for (const [table, columns] of Object.entries(REQUIRED_TABLES)) {
    const schema = db.prepare("SELECT type FROM sqlite_master WHERE name = ?").get(table);
    if (schema?.type !== 'table') throw new Error('Selected file is not a compatible CardFlow backup.');
    const available = new Set(db.pragma(`table_info(${table})`).map((column) => column.name));
    if (columns.some((column) => !available.has(column))) throw new Error('Selected file is not a compatible CardFlow backup.');
  }
  const schema = (connection) => {
    const objects = connection.prepare(
      "SELECT type, name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name"
    ).all();
    return objects.map((object) => {
      if (object.type !== 'table') return object;
      const columns = connection.prepare(
        'SELECT name, type, "notnull", dflt_value, pk, hidden FROM pragma_table_xinfo(?) ORDER BY name'
      ).all(object.name);
      const foreignKeys = connection.prepare(
        'SELECT "table", "from", "to", on_update, on_delete, match FROM pragma_foreign_key_list(?) ORDER BY "from", "table", "to"'
      ).all(object.name);
      const indexes = connection.prepare(
        'SELECT name, "unique", origin, partial FROM pragma_index_list(?) ORDER BY name'
      ).all(object.name).map((index) => ({
        ...index,
        columns: connection.prepare(
          'SELECT name, "desc", coll, key FROM pragma_index_xinfo(?) ORDER BY seqno'
        ).all(index.name),
      }));
      const checks = (object.sql.match(/CHECK\s*\([^()]*\)/gi) || [])
        .map((check) => check.replace(/\s+/g, '').toLowerCase()).sort();
      return { type: object.type, name: object.name, columns, foreignKeys, indexes, checks };
    });
  };
  const backupSchema = schema(db);
  const currentSchema = schema(current);
  if (allowLegacyDeletionReports && !backupSchema.some((object) => object.name === 'order_deletion_reports')) {
    const index = currentSchema.findIndex((object) => object.name === 'order_deletion_reports' && object.type === 'table');
    if (index !== -1) currentSchema.splice(index, 1);
  }
  if (allowLegacySaleCardIndex && !backupSchema.some((object) => object.type === 'index' && object.name === 'idx_sale_cards_card')) {
    const index = currentSchema.findIndex((object) => object.type === 'index' && object.name === 'idx_sale_cards_card');
    if (index !== -1) currentSchema.splice(index, 1);
    const saleCards = currentSchema.find((object) => object.type === 'table' && object.name === 'sale_cards');
    saleCards.indexes = saleCards.indexes.filter((item) => item.name !== 'idx_sale_cards_card');
  }
  const backupOrders = backupSchema.find((object) => object.type === 'table' && object.name === 'supplier_orders');
  const currentOrders = currentSchema.find((object) => object.type === 'table' && object.name === 'supplier_orders');
  if (allowLegacyOrderTimestamp && !backupOrders.columns.some((column) => column.name === 'created_at_utc')) {
    currentOrders.columns = currentOrders.columns.filter((column) => column.name !== 'created_at_utc');
  }
  if (allowLegacyCategories) {
    for (const name of ['category_overrides', 'deleted_categories']) {
      if (!backupSchema.some((object) => object.name === name)) {
        const index = currentSchema.findIndex((object) => object.name === name && object.type === 'table');
        if (index !== -1) currentSchema.splice(index, 1);
      }
    }
  }
  const backupSales = backupSchema.find((object) => object.type === 'table' && object.name === 'sales');
  if (allowLegacyCompanies && !backupSchema.some((object) => object.name === 'companies') &&
      !backupSales.columns.some((column) => column.name === 'company_id')) {
    const index = currentSchema.findIndex((object) => object.name === 'companies' && object.type === 'table');
    if (index !== -1) currentSchema.splice(index, 1);
    const currentSales = currentSchema.find((object) => object.type === 'table' && object.name === 'sales');
    currentSales.columns = currentSales.columns.filter((column) => column.name !== 'company_id');
    currentSales.foreignKeys = currentSales.foreignKeys.filter((key) => key.from !== 'company_id');
  }
  const backupCompanies = backupSchema.find((object) => object.type === 'table' && object.name === 'companies');
  if (allowLegacyCompanies && backupCompanies && !backupCompanies.columns.some((column) => column.name === 'zip_pin')) {
    const currentCompanies = currentSchema.find((object) => object.type === 'table' && object.name === 'companies');
    currentCompanies.columns = currentCompanies.columns.filter((column) => column.name !== 'zip_pin');
  }
  if (db.pragma('user_version', { simple: true }) !== current.pragma('user_version', { simple: true }) ||
      JSON.stringify(backupSchema) !== JSON.stringify(currentSchema)) {
    throw new Error('Backup database schema differs from this app version.');
  }
}

async function createBackup(database, directory) {
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const destination = path.join(directory, `CardFlow-backup-${timestamp}-${randomUUID()}.sqlite`);
  const file = await fs.open(destination, 'wx', 0o600);
  try {
    await file.close();
    await database.backup(destination);
  } catch (error) {
    try {
      await fs.unlink(destination);
    } catch (cleanupError) {
      throw new AggregateError([error, cleanupError], `Backup failed and the incomplete file could not be removed: ${destination}`);
    }
    throw error;
  }
  return destination;
}

async function createVerifiedBackup(database, databasePath, directory) {
  await fs.mkdir(directory, { recursive: true, mode: 0o700 });
  const backupPath = await createBackup(database, directory);
  let backup;
  let current;
  try {
    backup = new Database(backupPath, { readonly: true, fileMustExist: true });
    current = new Database(databasePath, { readonly: true, fileMustExist: true });
    validateBackup(backup, current);
  } catch (error) {
    throw new Error(`Safety backup could not be verified at ${backupPath}: ${error.message}`, { cause: error });
  } finally {
    backup?.close();
    current?.close();
  }
  return backupPath;
}

async function restoreBackup(database, databasePath, selectedPath, safetyDirectory) {
  if (await fs.realpath(databasePath) === await fs.realpath(selectedPath)) {
    throw new Error('Select a backup file, not the current database.');
  }
  const selected = new Database(selectedPath, { readonly: true, fileMustExist: true });
  let stagedPath;
  try {
    await fs.mkdir(safetyDirectory, { recursive: true, mode: 0o700 });
    stagedPath = await createBackup(selected, safetyDirectory);
  } finally {
    selected.close();
  }
  let staged;
  let restored = false;
  let result;
  let failure;
  try {
    staged = new Database(stagedPath, { fileMustExist: true });
    const currentPageSize = new Database(databasePath, { readonly: true, fileMustExist: true });
    try {
      validateBackup(staged, currentPageSize, { allowLegacyOrderTimestamp: true, allowLegacyCategories: true, allowLegacyCompanies: true, allowLegacySaleCardIndex: true, allowLegacyDeletionReports: true });
      if (!staged.pragma('table_info(supplier_orders)').some((column) => column.name === 'created_at_utc')) {
        staged.exec('ALTER TABLE supplier_orders ADD COLUMN created_at_utc TEXT');
      }
      staged.exec(CATEGORY_SCHEMA);
      staged.exec(ORDER_DELETION_REPORT_SCHEMA);
      migrateCompanies(staged);
      staged.exec('CREATE INDEX IF NOT EXISTS idx_sale_cards_card ON sale_cards(card_id)');
      validateBackup(staged, currentPageSize);
      if (staged.pragma('page_size', { simple: true }) !== currentPageSize.pragma('page_size', { simple: true })) {
        throw new Error('Backup database page size is incompatible with the current database.');
      }
    } finally {
      currentPageSize.close();
    }
    const safetyPath = await createBackup(database, safetyDirectory);
    try {
      await staged.backup(databasePath);
    } catch (error) {
      throw new Error(`Restore failed. The safety backup is saved at ${safetyPath}: ${error.message}`, { cause: error });
    }
    restored = true;
    result = { safetyPath };
  } catch (error) {
    failure = error;
  } finally {
    staged?.close();
    try {
      for (const suffix of ['', '-wal', '-shm']) await fs.rm(`${stagedPath}${suffix}`, { force: true });
    } catch (error) {
      if (failure) failure = new AggregateError([failure, error], `Restore failed and temporary backup cleanup failed at ${stagedPath}: ${failure.message}`);
      else if (restored) result.incompleteCleanupPath = stagedPath;
      else failure = error;
    }
  }
  if (failure) throw failure;
  return result;
}

module.exports = { createBackup, createVerifiedBackup, restoreBackup };
