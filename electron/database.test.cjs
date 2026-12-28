const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createDatabase } = require('./database.cjs');
const { createBackup, createVerifiedBackup, restoreBackup } = require('./backup.cjs');
const Database = require('better-sqlite3');

function saleFixture(database, sale) {
  const name = String(sale.company ?? '').trim();
  const company = name && (database.listCompanies().find((item) => item.name.toLowerCase() === name.toLowerCase())
    || database.saveCompany({ name }));
  return { ...sale, companyId: company?.id };
}

const recordSale = (database, sale) => database.recordSale(saleFixture(database, sale));
const recordBulkSale = (database, sale) => database.recordBulkSale(saleFixture(database, sale));

function withDatabase(run) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'card-inventory-'));
  const databasePath = path.join(directory, 'test.sqlite');
  const database = createDatabase(databasePath);
  try {
    run(database, databasePath);
  } finally {
    database.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

function addLegacySaleCard(databasePath, saleId, cardId) {
  const connection = new Database(databasePath);
  try {
    connection.transaction(() => {
      connection.prepare('INSERT INTO sale_cards (sale_id, card_id) VALUES (?, ?)').run(saleId, cardId);
      connection.prepare("UPDATE cards SET status = 'sold', sale_id = ? WHERE id = ?").run(saleId, cardId);
    })();
  } finally {
    connection.close();
  }
}

test('sold card history lists every sale entry, including returns and resales, without PINs', () => {
  withDatabase((database) => {
    database.importCards([
      { serial: '12345678901', pin: '01234567890123', category: 'EV1' },
      { serial: '12345678902', pin: '01234567890124', category: 'EV1' },
    ], { supplier: 'Card supplier' });
    recordSale(database, { cardIds: [1], company: 'Buyer', saleDate: '2026-01-01' });
    database.returnCard(1);
    recordSale(database, { cardIds: [1], company: 'Second buyer', saleDate: '2026-02-01' });
    const history = database.listSoldCardHistory();
    assert.deepEqual(history.map(({ serial, company, status }) => [serial, company, status]), [
      ['12345678901', 'Buyer', 'returned'],
      ['12345678901', 'Second buyer', 'sold'],
    ]);
    assert.equal(history[0].supplier, 'Card supplier');
    assert.ok(history.every((row) => !('pin' in row)));
  });
});

test('registered buyers are required and renames preserve both sale workflows and supplier history', () => {
  withDatabase((database) => {
    database.importCards([
      { serial: '12345678901', pin: '01234567890123', category: 'EV1' },
      { serial: '12345678902', pin: '01234567890123', category: 'EV1' },
    ], { supplier: 'Card supplier' });
    const buyer = database.saveCompany({ name: ' Buyer ' });
    assert.throws(() => database.saveCompany({ name: 'buyer' }), /already exists/);
    assert.throws(() => database.saveCompany({ name: ' ' }), /name is required/);
    assert.throws(() => database.saveCompany({ id: 999, name: 'Missing' }), /not found/);
    const manual = { cardIds: [1], saleDate: '2026-12-01' };
    const bulk = { category: 'EV1', quantity: 1, saleDate: '2026-12-01' };
    for (const [run, payload] of [[database.recordSale, manual], [database.recordBulkSale, bulk]]) {
      assert.throws(() => run({ ...payload, company: 'Buyer' }), /Select a company/);
      assert.throws(() => run({ ...payload, companyId: 999 }), /Company not found/);
      assert.throws(() => run({ ...payload, companyId: String(buyer.id) }), /Select a company/);
    }
    const sale = database.recordSale({ ...manual, companyId: buyer.id });
    const bulkSale = database.recordBulkSale({ ...bulk, companyId: buyer.id }).sale;
    database.saveCompany({ id: buyer.id, name: 'Renamed buyer' });
    assert.equal(database.listCompanies()[0].saleCount, 2);
    assert.deepEqual(database.listSales({ query: 'Renamed buyer' }).map((item) => item.id).sort(), [sale.id, bulkSale.id].sort());
    assert.equal(database.listSales({ query: 'Buyer' }).length, 2);
    for (const id of [sale.id, bulkSale.id]) {
      assert.equal(database.getSaleCards(id).sale.company, 'Renamed buyer');
    }
    assert.ok(database.getCardsByIds([1, 2]).every((card) => card.company === 'Renamed buyer' && card.supplier === 'Card supplier'));
    assert.ok(database.listCards().cards.every((card) => card.company === 'Renamed buyer'));
    assert.equal(database.listSuppliers()[0].name, 'Card supplier');
    database.resetData();
    assert.deepEqual(database.listCompanies(), []);
  });
});

test('legacy buyer names migrate once without changing sales, cards or suppliers', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'company-migration-'));
  const databasePath = path.join(directory, 'cards.sqlite');
  let database = createDatabase(databasePath);
  try {
    database.importCards([
      { serial: '12345678901', pin: '01234567890123', category: 'EV1' },
      { serial: '12345678902', pin: '01234567890123', category: 'EV1' },
    ], { supplier: 'Supplier' });
    recordSale(database, { cardIds: [1], company: 'Buyer', saleDate: '2026-12-01' });
    recordSale(database, { cardIds: [2], company: 'Buyer', saleDate: '2026-12-01' });
    database.close();
    const legacy = new Database(databasePath);
    legacy.exec("UPDATE sales SET company = '  bUYER  ' WHERE id = 2; ALTER TABLE sales DROP COLUMN company_id; DROP TABLE companies");
    legacy.close();
    database = createDatabase(databasePath);
    const [buyer] = database.listCompanies();
    assert.equal(database.listCompanies().length, 1);
    assert.equal(buyer.saleCount, 2);
    assert.ok(database.listSales().every((sale) => sale.companyId === buyer.id));
    assert.deepEqual(database.listSuppliers().map((supplier) => supplier.name), ['Supplier']);
    database.saveCompany({ id: buyer.id, name: 'New name' });
    database.close();
    database = createDatabase(databasePath);
    assert.deepEqual(database.listCompanies().map((company) => company.name), ['New name']);
    assert.ok(database.listCards().cards.every((card) => card.company === 'New name'));
    assert.equal(database.getSaleCards(1).cards[0].id, 1);
  } finally {
    database.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('company links survive backup and legacy backup migration rejects partial schemas', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'company-backup-'));
  const databasePath = path.join(directory, 'cards.sqlite');
  const database = createDatabase(databasePath);
  try {
    database.importCards([{ serial: '12345678901', pin: '01234567890123', category: 'EV1' }]);
    const buyer = database.saveCompany({ name: 'Buyer', encryptedZipPin: 'encrypted-value' });
    database.recordSale({ cardIds: [1], companyId: buyer.id, saleDate: '2026-12-01' });
    const backupPath = await createBackup(database, directory);
    database.saveCompany({ id: buyer.id, name: 'Changed' });
    await restoreBackup(database, databasePath, backupPath, path.join(directory, 'safety'));
    assert.equal(database.getSaleCards(1).sale.company, 'Buyer');
    assert.equal(database.getCompanyZipPin(buyer.id), 'encrypted-value');
    const oldCompanies = new Database(backupPath);
    oldCompanies.exec('ALTER TABLE companies DROP COLUMN zip_pin');
    oldCompanies.close();
    await restoreBackup(database, databasePath, backupPath, path.join(directory, 'safety'));
    assert.equal(database.getCompanyZipPin(buyer.id), null);
    const legacy = new Database(backupPath);
    legacy.exec('ALTER TABLE sales DROP COLUMN company_id');
    legacy.close();
    await assert.rejects(restoreBackup(database, databasePath, backupPath, path.join(directory, 'safety')), /schema differs/);
    const older = new Database(backupPath);
    older.exec('DROP TABLE companies; DROP TABLE category_overrides; DROP TABLE deleted_categories; DROP TABLE order_deletion_reports; ALTER TABLE supplier_orders DROP COLUMN created_at_utc');
    older.close();
    await restoreBackup(database, databasePath, backupPath, path.join(directory, 'safety'));
    assert.equal(database.listCompanies()[0].name, 'Buyer');
    assert.equal(database.getSaleCards(1).sale.company, 'Buyer');
    assert.deepEqual(database.listOrderDeletionReports(), []);
    const original = new Database(backupPath, { readonly: true });
    try {
      assert.equal(original.prepare("SELECT name FROM sqlite_master WHERE name = 'companies'").get(), undefined);
    } finally {
      original.close();
    }
  } finally {
    database.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('category names persist without changing card history and are searchable in orders', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'card-categories-'));
  const databasePath = path.join(directory, 'cards.sqlite');
  let database = createDatabase(databasePath);
  try {
    database.saveCategory({ code: 'EV80', label: '80000IQD', isNew: true });
    database.importCards([{ serial: '12345678901', pin: '01234567890123', category: 'EV80' }]);
    database.saveCategory({ code: 'EV80', label: 'New name', isNew: false });
    database.saveCategory({ code: 'EV70', label: 'Seventy', isNew: false });
    assert.equal(database.listOrders({ query: 'New name' })[0].category, 'EV80');
    assert.equal(database.listCards({}).cards[0].category, 'EV80');
    assert.throws(() => database.saveCategory({ code: 'EV80', label: 'Duplicate', isNew: true }), /already exists/);
    assert.throws(() => database.saveCategory({ code: 'BAD CODE', label: 'Name', isNew: true }), /Category code/);
    assert.throws(() => database.saveCategory({ code: 'OTHER', label: '70000IQD', isNew: true }), /conflicts/);
    assert.throws(() => database.saveCategory({ code: 'OTHER', label: '80000IQD', isNew: true }), /conflicts/);
    assert.throws(() => database.saveCategory({ code: 'MISSING', label: 'Name', isNew: false }), /not found/);
    database.close();
    database = createDatabase(databasePath);
    assert.equal(database.listCategories().find((item) => item.code === 'EV80').label, 'New name');
    assert.deepEqual(database.listCategories().find((item) => item.code === 'EV80').aliases, ['80000IQD']);
    assert.equal(database.listCategories().find((item) => item.code === 'EV70').label, 'Seventy');
    assert.equal(database.listCards({}).cards[0].category, 'EV80');
    database.resetData();
    assert.equal(database.listCategories().some((item) => item.code === 'EV80'), false);
    assert.equal(database.listCategories().find((item) => item.code === 'EV70').label, '70000IQD');
  } finally {
    database.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('category customizations survive backup and old backups remain restorable', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'category-restore-'));
  const databasePath = path.join(directory, 'cards.sqlite');
  const database = createDatabase(databasePath);
  try {
    database.saveCategory({ code: 'EV80', label: '80000IQD', isNew: true });
    database.setCategoryDeleted('EV80', true);
    const backupPath = await createBackup(database, directory);
    database.saveCategory({ code: 'EV80', label: 'Changed', isNew: false });
    database.setCategoryDeleted('EV80', false);
    await restoreBackup(database, databasePath, backupPath, path.join(directory, 'safety'));
    assert.equal(database.listCategories().find((item) => item.code === 'EV80').label, '80000IQD');
    assert.equal(database.listCategories().find((item) => item.code === 'EV80').deleted, true);
    const legacy = new Database(backupPath);
    legacy.exec('DROP TABLE deleted_categories');
    legacy.close();
    await restoreBackup(database, databasePath, backupPath, path.join(directory, 'safety'));
    assert.equal(database.listCategories().find((item) => item.code === 'EV80').deleted, false);
    const older = new Database(backupPath);
    older.exec('DROP TABLE category_overrides');
    older.close();
    await restoreBackup(database, databasePath, backupPath, path.join(directory, 'safety'));
    assert.equal(database.listCategories().some((item) => item.code === 'EV80'), false);
    const original = new Database(backupPath, { readonly: true });
    try {
      assert.equal(original.prepare("SELECT name FROM sqlite_master WHERE name = 'category_overrides'").get(), undefined);
    } finally {
      original.close();
    }
  } finally {
    database.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('deleting built-in and custom categories preserves history and permits imports', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'category-delete-'));
  const databasePath = path.join(directory, 'cards.sqlite');
  let database = createDatabase(databasePath);
  try {
    database.saveCategory({ code: 'EV80', label: '80000IQD', isNew: true });
    database.importCards([
      { serial: '12345678901', pin: '01234567890123', category: 'EV80' },
      { serial: '12345678902', pin: '01234567890124', category: 'EV70' },
    ], { batch: 'BATCH-1' });
    recordSale(database, { cardIds: [1], company: 'Buyer', saleDate: '2026-12-01' });
    database.setCategoryDeleted('EV80', true);
    database.setCategoryDeleted('EV70', true);
    assert.throws(() => database.setCategoryDeleted('MISSING', true), /not found/);
    assert.throws(() => database.setCategoryDeleted('EV80', 'yes'), /Invalid category operation/);
    assert.equal(database.getSaleCards(1).cards[0].category, 'EV80');
    assert.equal(database.listOrders({ query: '80000IQD' })[0].category, 'EV80');
    database.importCards([{ serial: '12345678903', pin: '01234567890125', category: 'EV80' }], { batch: 'BATCH-2' });
    assert.equal(database.getDashboard().total, 3);
    database.close();
    database = createDatabase(databasePath);
    assert.equal(database.listCategories().find((item) => item.code === 'EV80').deleted, true);
    assert.equal(database.listCategories().find((item) => item.code === 'EV70').deleted, true);
    database.setCategoryDeleted('EV80', false);
    assert.equal(database.listCategories().find((item) => item.code === 'EV80').deleted, false);
    assert.equal(database.listCards({ category: 'EV80' }).total, 2);
    database.resetData();
    assert.equal(database.listCategories().find((item) => item.code === 'EV70').deleted, false);
  } finally {
    database.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('opening a database from before category deletion keeps existing category settings', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'category-delete-upgrade-'));
  const databasePath = path.join(directory, 'cards.sqlite');
  let database = createDatabase(databasePath);
  try {
    database.saveCategory({ code: 'EV80', label: '80000IQD', isNew: true });
    database.close();
    const legacy = new Database(databasePath);
    legacy.exec('DROP TABLE deleted_categories');
    legacy.close();
    database = createDatabase(databasePath);
    assert.equal(database.listCategories().find((item) => item.code === 'EV80').label, '80000IQD');
    assert.equal(database.listCategories().find((item) => item.code === 'EV80').deleted, false);
    database.setCategoryDeleted('EV80', true);
    assert.equal(database.listCategories().find((item) => item.code === 'EV80').deleted, true);
  } finally {
    database.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('reset deletes application data atomically while retaining identifier sequences', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'card-reset-'));
  const databasePath = path.join(directory, 'cards.sqlite');
  const database = createDatabase(databasePath);
  let connection;
  try {
    const supplier = database.saveSupplier({ name: 'Supplier' });
    const firstBatch = database.reserveBatchNumber();
    database.importCards([
      { serial: '12345678901', pin: '01234567890123', category: 'EV5' },
      { serial: '12345678902', pin: '01234567890124', category: 'EV5' },
    ], { supplierId: supplier.id, batch: firstBatch });
    const sale = recordSale(database, { cardIds: [1], company: 'Buyer', saleDate: '2026-12-01' });
    connection = new Database(databasePath);
    connection.exec("CREATE TRIGGER prevent_sale_deletion BEFORE DELETE ON sales BEGIN SELECT RAISE(ABORT, 'reset blocked'); END");
    assert.throws(() => database.resetData(), /reset blocked/);
    assert.equal(database.getDashboard().total, 2);
    assert.equal(database.getSaleCards(sale.id).cards.length, 1);
    assert.equal(database.listOrders().length, 1);
    connection.exec('DROP TRIGGER prevent_sale_deletion');
    database.resetData();
    assert.equal(database.getDashboard().total, 0);
    assert.equal(database.listSales().length, 0);
    assert.equal(database.listOrders().length, 0);
    assert.equal(database.listSuppliers().length, 0);
    assert.ok(database.reserveBatchNumber() > firstBatch);
    const nextSupplier = database.saveSupplier({ name: 'New supplier' });
    assert.ok(nextSupplier.id > supplier.id);
    database.importCards([{ serial: '12345678903', pin: '01234567890125', category: 'EV5' }]);
    const newCard = database.listCards({}).cards[0];
    assert.ok(newCard.id > 2);
    assert.ok(recordSale(database, { cardIds: [newCard.id], company: 'Buyer', saleDate: '2026-12-01' }).id > sale.id);
  } finally {
    connection?.close();
    database.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('backs up a live WAL database with cards, suppliers, orders and sales', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'card-backup-'));
  const database = createDatabase(path.join(directory, 'cards.sqlite'));
  let snapshot;
  try {
    const supplier = database.saveSupplier({ name: 'Backup supplier', notes: 'Saved note' });
    database.importCards([
      { serial: '12345678901', pin: '01234567890123', category: 'EV5' },
      { serial: '12345678902', pin: '01234567890124', category: 'EV5' },
    ], { supplierId: supplier.id, batch: 'BATCH-1' });
    recordSale(database, { cardIds: [1], company: 'Buyer', source: 'Sale supplier', saleDate: '2026-12-01' });
    const backupPath = await createBackup(database, directory);
    const secondBackupPath = await createBackup(database, directory);
    assert.notEqual(backupPath, secondBackupPath);
    assert.match(path.basename(backupPath), /^CardFlow-backup-.*\.sqlite$/);
    database.returnCard(1);
    snapshot = new Database(backupPath, { readonly: true });
    assert.equal(snapshot.pragma('integrity_check', { simple: true }), 'ok');
    assert.equal(snapshot.prepare('SELECT COUNT(*) AS count FROM cards').get().count, 2);
    assert.equal(snapshot.prepare("SELECT COUNT(*) AS count FROM cards WHERE status = 'sold'").get().count, 1);
    assert.equal(snapshot.prepare('SELECT COUNT(*) AS count FROM sales').get().count, 1);
    assert.equal(snapshot.prepare('SELECT COUNT(*) AS count FROM sale_cards').get().count, 1);
    assert.equal(snapshot.prepare('SELECT COUNT(*) AS count FROM supplier_orders').get().count, 1);
    assert.equal(snapshot.prepare('SELECT notes FROM suppliers WHERE id = ?').get(supplier.id).notes, 'Saved note');
    assert.equal(snapshot.pragma('foreign_key_check').length, 0);
    assert.equal(database.getDashboard().sold, 0);
    await assert.rejects(database.backup(path.join(directory, 'missing', 'backup.sqlite')), /directory does not exist/);
  } finally {
    snapshot?.close();
    database.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('backup failure removes only the incomplete snapshot and reports the error', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'card-backup-error-'));
  try {
    const original = path.join(directory, 'keep.sqlite');
    fs.writeFileSync(original, 'keep');
    await assert.rejects(createBackup({ backup: async () => { throw new Error('Simulated backup failure'); } }, directory), /Simulated backup failure/);
    assert.deepEqual(fs.readdirSync(directory), ['keep.sqlite']);
    assert.equal(fs.readFileSync(original, 'utf8'), 'keep');
    await assert.rejects(createBackup({ backup: async () => {} }, path.join(directory, 'missing')), /ENOENT/);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('a safety backup must pass verification before reset can proceed', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'card-reset-verify-'));
  const databasePath = path.join(directory, 'cards.sqlite');
  const database = createDatabase(databasePath);
  try {
    database.importCards([{ serial: '12345678901', pin: '01234567890123', category: 'EV5' }]);
    const invalid = { backup: async (destination) => { fs.writeFileSync(destination, 'not a database'); } };
    await assert.rejects(createVerifiedBackup(invalid, databasePath, path.join(directory, 'safety')), /could not be verified/);
    assert.equal(database.getDashboard().total, 1);
    const valid = await createVerifiedBackup(database, databasePath, path.join(directory, 'safety'));
    const snapshot = new Database(valid, { readonly: true });
    try {
      assert.equal(snapshot.prepare('SELECT COUNT(*) AS count FROM cards').get().count, 1);
    } finally {
      snapshot.close();
    }
  } finally {
    database.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('restores a validated backup into a live database and keeps the pre-restore safety copy', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'card-restore-'));
  const databasePath = path.join(directory, 'current.sqlite');
  const current = createDatabase(databasePath);
  let restored;
  let safety;
  try {
    current.importCards([{ serial: '12345678901', pin: '01234567890123', category: 'EV5' }], { supplier: 'First supplier' });
    const backupPath = await createBackup(current, directory);
    current.importCards([{ serial: '12345678902', pin: '01234567890124', category: 'EV2' }], { supplier: 'Second supplier' });
    recordSale(current, { cardIds: [2], company: 'Buyer', saleDate: '2026-12-01' });
    const result = await restoreBackup(current, databasePath, backupPath, path.join(directory, 'safety'));
    assert.ok(fs.existsSync(backupPath));
    assert.equal(result.incompleteCleanupPath, undefined);
    safety = new Database(result.safetyPath, { readonly: true });
    assert.equal(safety.prepare('SELECT COUNT(*) AS count FROM cards').get().count, 2);
    assert.equal(safety.prepare('SELECT COUNT(*) AS count FROM sales').get().count, 1);
    safety.close();
    safety = null;
    assert.equal(current.getDashboard().total, 1);
    assert.equal(current.listSales().length, 0);
    assert.deepEqual(fs.readdirSync(path.join(directory, 'safety')).filter((name) => name.endsWith('.sqlite')), [path.basename(result.safetyPath)]);
    current.close();
    restored = createDatabase(databasePath);
    assert.equal(restored.getDashboard().total, 1);
    assert.equal(restored.listSuppliers()[0].name, 'First supplier');
  } finally {
    safety?.close();
    if (restored) restored.close(); else current.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('restore rejects invalid or current database files without replacing current data', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'card-restore-invalid-'));
  const databasePath = path.join(directory, 'current.sqlite');
  const database = createDatabase(databasePath);
  try {
    database.importCards([{ serial: '12345678901', pin: '01234567890123', category: 'EV5' }]);
    const safety = path.join(directory, 'safety');
    const invalid = path.join(directory, 'invalid.sqlite');
    const other = new Database(invalid);
    other.exec('CREATE TABLE unrelated (id INTEGER)');
    other.close();
    await assert.rejects(restoreBackup(database, databasePath, invalid, safety), /not a compatible CardFlow backup/);
    assert.deepEqual(fs.readdirSync(safety), []);
    const corrupt = path.join(directory, 'corrupt.sqlite');
    fs.writeFileSync(corrupt, 'not a sqlite database');
    await assert.rejects(restoreBackup(database, databasePath, corrupt, safety));
    await assert.rejects(restoreBackup(database, databasePath, databasePath, safety), /current database/);
    assert.equal(database.getDashboard().total, 1);
  } finally {
    database.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('restore rejects different schemas and stops if the safety backup fails', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'card-restore-safety-'));
  const databasePath = path.join(directory, 'current.sqlite');
  const database = createDatabase(databasePath);
  try {
    database.importCards([{ serial: '12345678901', pin: '01234567890123', category: 'EV5' }]);
    const backupPath = await createBackup(database, directory);
    const incompatiblePath = await createBackup(database, directory);
    const incompatible = new Database(incompatiblePath);
    incompatible.exec('ALTER TABLE cards ADD COLUMN future_column TEXT');
    incompatible.close();
    const safety = path.join(directory, 'safety');
    await assert.rejects(restoreBackup(database, databasePath, incompatiblePath, safety), /schema differs/);
    await assert.rejects(
      restoreBackup({ backup: async () => { throw new Error('safety backup failed'); } }, databasePath, backupPath, safety),
      /safety backup failed/
    );
    assert.equal(database.getDashboard().total, 1);
    assert.deepEqual(fs.readdirSync(safety).filter((name) => name.endsWith('.sqlite')), []);
  } finally {
    database.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('restore accepts equivalent schemas created by older migrations', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'card-restore-migrated-'));
  const oldPath = path.join(directory, 'old.sqlite');
  const currentPath = path.join(directory, 'current.sqlite');
  let old = createDatabase(oldPath);
  const current = createDatabase(currentPath);
  try {
    old.importCards([{ serial: '12345678901', pin: '01234567890123', category: 'EV5' }]);
    old.close();
    old = null;
    const legacy = new Database(oldPath);
    legacy.exec('ALTER TABLE sales DROP COLUMN export_format');
    legacy.close();
    old = createDatabase(oldPath);
    const backupPath = await createBackup(old, directory);
    await restoreBackup(current, currentPath, backupPath, path.join(directory, 'safety'));
    assert.equal(current.getDashboard().total, 1);
  } finally {
    old?.close();
    current.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('restores a pre-timestamp backup without modifying the original backup', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'order-timestamp-restore-'));
  const databasePath = path.join(directory, 'current.sqlite');
  const database = createDatabase(databasePath);
  try {
    database.importCards([{ serial: '12345678901', pin: '01234567890123', category: 'EV5' }]);
    const backupPath = await createBackup(database, directory);
    const legacy = new Database(backupPath);
    legacy.exec('ALTER TABLE supplier_orders DROP COLUMN created_at_utc');
    legacy.close();
    const incompatiblePath = path.join(directory, 'incompatible.sqlite');
    fs.copyFileSync(backupPath, incompatiblePath);
    const incompatible = new Database(incompatiblePath);
    incompatible.exec('ALTER TABLE cards ADD COLUMN unexpected TEXT');
    incompatible.close();
    database.importCards([{ serial: '12345678902', pin: '01234567890124', category: 'EV2' }]);
    await assert.rejects(restoreBackup(database, databasePath, incompatiblePath, path.join(directory, 'safety')), /schema differs/);
    assert.equal(database.getDashboard().total, 2);
    await restoreBackup(database, databasePath, backupPath, path.join(directory, 'safety'));
    assert.equal(database.getDashboard().total, 1);
    assert.equal(database.listOrders()[0].createdAtUtc, null);
    const original = new Database(backupPath, { readonly: true });
    try {
      assert.equal(original.pragma('table_info(supplier_orders)').some((column) => column.name === 'created_at_utc'), false);
    } finally {
      original.close();
    }
  } finally {
    database.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('an interrupted restore rolls back the live database and retains the safety copy', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'card-restore-interrupted-'));
  const databasePath = path.join(directory, 'current.sqlite');
  const database = createDatabase(databasePath);
  const originalBackup = Database.prototype.backup;
  try {
    database.importCards([{ serial: '12345678901', pin: '01234567890123', category: 'EV5' }]);
    const backupPath = await createBackup(database, directory);
    database.importCards([{ serial: '12345678902', pin: '01234567890124', category: 'EV2' }]);
    Database.prototype.backup = function (destination, options) {
      if (destination !== databasePath) return originalBackup.call(this, destination, options);
      let step = 0;
      return originalBackup.call(this, destination, { progress: () => {
        if (step++ === 0) return 1;
        throw new Error('Simulated interrupted restore');
      } });
    };
    const safety = path.join(directory, 'safety');
    await assert.rejects(restoreBackup(database, databasePath, backupPath, safety), /Simulated interrupted restore/);
    assert.equal(database.getDashboard().total, 2);
    const safetyFiles = fs.readdirSync(safety).filter((name) => name.endsWith('.sqlite'));
    assert.equal(safetyFiles.length, 1);
    const safetyDb = new Database(path.join(safety, safetyFiles[0]), { readonly: true });
    assert.equal(safetyDb.prepare('SELECT COUNT(*) AS count FROM cards').get().count, 2);
    safetyDb.close();
  } finally {
    Database.prototype.backup = originalBackup;
    database.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('imports valid cards, reports invalid rows, and skips duplicate serials', () => {
  withDatabase((database) => {
    const cards = [
      { serial: '12345678901', pin: '01234567890123', category: 'EV1' },
      { serial: '12345678901', pin: '11234567890123', category: 'EV1' },
      { serial: 'bad-serial', pin: '01234567890123', category: 'EV1' },
    ];

    const imported = database.importCards(cards, { source: 'Test source' });
    assert.equal(imported.inserted, 1);
    assert.equal(imported.duplicates, 1);
    assert.equal(imported.invalid, 1);
    assert.deepEqual(imported.duplicateCards, [{
      cardId: 'CARD-00000001', serial: '12345678901', category: 'EV1',
      batch: '', supplier: 'Test source', status: 'available', printId: null,
    }]);
    const result = database.listCards();
    assert.equal(result.total, 1);
    assert.equal(result.cards[0].cardId, 'CARD-00000001');
    assert.equal(result.cards[0].source, 'Test source');
  });
});

test('duplicate review retains every skipped occurrence and existing inventory details', () => {
  withDatabase((database) => {
    const existing = { serial: '12345678901', pin: '01234567890123', category: 'EV1' };
    const fresh = { serial: '12345678902', pin: '01234567890123', category: 'EV5' };
    database.importCards([existing], { supplier: 'Original supplier', batch: 'OLD' });
    const sale = recordSale(database, { cardIds: [1], company: 'Buyer', saleDate: '2026-12-01' });
    const result = database.importCards([
      { ...existing, category: 'EV5' }, fresh, fresh, existing, { ...existing, pin: 'invalid' },
    ], { supplier: 'New supplier', batch: 'NEW' });
    const freshCardId = database.listCards({ query: fresh.serial }).cards[0].cardId;
    assert.deepEqual([result.inserted, result.duplicates, result.invalid], [1, 3, 1]);
    assert.deepEqual(result.duplicateCards, [
      { cardId: 'CARD-00000001', serial: existing.serial, category: 'EV1', batch: 'OLD', supplier: 'Original supplier', status: 'sold', printId: sale.fileNumber },
      { cardId: freshCardId, serial: fresh.serial, category: 'EV5', batch: 'NEW', supplier: 'New supplier', status: 'available', printId: null },
      { cardId: 'CARD-00000001', serial: existing.serial, category: 'EV1', batch: 'OLD', supplier: 'Original supplier', status: 'sold', printId: sale.fileNumber },
    ]);
    assert.ok(result.duplicateCards.every((card) => !('pin' in card)));
    assert.equal(database.getDashboard().total, 2);
  });
});

test('duplicate review handles more than 900 different existing cards', () => {
  withDatabase((database) => {
    const cards = Array.from({ length: 901 }, (_, index) => ({
      serial: String(10000000000 + index), pin: '01234567890123', category: 'EV5',
    }));
    database.importCards(cards);
    const result = database.importCards(cards);
    assert.equal(result.duplicates, 901);
    assert.deepEqual(result.duplicateCards.map((card) => card.serial), cards.map((card) => card.serial));
    assert.equal(database.getDashboard().total, 901);
  });
});

test('creates pending supplier orders with reserved batches and only allows pending cancellation', () => {
  withDatabase((database) => {
    const metadata = { company: ' Supplier ', category: ' EV5 ', quantity: 2, orderDate: '2026-12-01' };
    const order = database.createOrder(metadata);
    assert.equal(order.status, 'pending');
    assert.equal(order.company, 'Supplier');
    assert.equal(order.category, 'EV5');
    assert.notEqual(order.batch, database.reserveBatchNumber());
    assert.equal(database.getDashboard().total, 0);
    assert.equal(database.listOrders({ query: order.orderNumber, status: 'pending' }).length, 1);
    assert.equal(database.cancelOrder(order.id).status, 'cancelled');
    assert.throws(() => database.cancelOrder(order.id), /Only pending/);
    assert.throws(() => database.fulfillOrder(order.id, []), /Only pending/);
    assert.throws(() => database.createOrder({ ...metadata, quantity: 1.5 }), /positive whole/);
    assert.throws(() => database.createOrder({ ...metadata, company: '' }), /Company name/);
    assert.throws(() => database.createOrder({ ...metadata, category: '' }), /category/);
    assert.throws(() => database.createOrder({ ...metadata, orderDate: '2026-02-30' }), /valid order date/);
    assert.throws(() => database.cancelOrder(999), /not found/);
    assert.equal(database.listOrders().length, 1);
  });
});

test('fulfills supplier orders with exact receipts without creating a sale', () => {
  withDatabase((database) => {
    const order = database.createOrder({ company: 'Supplier', category: 'EV5', quantity: 2, orderDate: '2026-12-01' });
    const result = database.fulfillOrder(order.id, [
      { serial: '12345678901', pin: '01234567890123', category: 'EV5' },
      { serial: '12345678902', pin: '01234567890123', category: 'EV5' },
    ]);
    assert.equal(result.order.status, 'completed');
    assert.equal(result.inserted, 2);
    assert.ok(database.listCards().cards.every((card) =>
      card.orderId === order.id && card.supplier === 'Supplier' && card.batch === order.batch && card.status === 'available'));
    assert.deepEqual(database.listSales(), []);
    assert.equal(database.listOrders().length, 1);
    assert.throws(() => database.fulfillOrder(order.id, []), /Only pending/);
    assert.throws(() => database.cancelOrder(order.id), /Only pending/);
    recordSale(database, { cardIds: [1], company: 'Buyer', saleDate: '2026-12-01' });
    database.returnCard(1);
    assert.equal(database.listOrders()[0].quantity, 2);
    assert.equal(database.listCards().cards.find((card) => card.id === 1).orderId, order.id);
  });
});

test('supplier fulfillment rejects quantity, category, invalid and duplicate receipts atomically', () => {
  withDatabase((database) => {
    const existing = { serial: '12345678900', pin: '01234567890123', category: 'EV5' };
    const first = { serial: '12345678901', pin: '01234567890123', category: 'EV5' };
    const second = { serial: '12345678902', pin: '01234567890123', category: 'EV5' };
    database.importCards([existing]);
    const order = database.createOrder({ company: 'Supplier', category: 'EV5', quantity: 2, orderDate: '2026-12-01' });
    for (const [cards, error] of [
      [[first], /quantity must exactly/],
      [[first, { ...second, category: 'EV2' }], /match the supplier order category/],
      [[first, { ...second, pin: 'invalid' }], /invalid or duplicate/],
      [[first, first], /invalid or duplicate/],
      [[first, existing], /invalid or duplicate/],
    ]) {
      assert.throws(() => database.fulfillOrder(order.id, cards), error);
      assert.equal(database.getDashboard().total, 1);
      assert.equal(database.listOrders({ status: 'pending' }).length, 1);
    }
    database.fulfillOrder(order.id, [first, second]);
    assert.equal(database.getDashboard().total, 3);
    assert.equal(database.listOrders({ status: 'pending' }).length, 0);
  });
});

test('ordinary imports create completed supplier orders per category for newly accepted cards only', () => {
  withDatabase((database) => {
    const started = Date.now();
    const cards = [
      { serial: '12345678901', pin: '01234567890123', category: 'EV1' },
      { serial: '12345678902', pin: '01234567890123', category: 'EV2' },
      { serial: '12345678903', pin: '01234567890123', category: 'EV1' },
      { serial: 'invalid', pin: '01234567890123', category: 'EV1' },
    ];
    assert.deepEqual(database.importCards(cards, { batch: 'BATCH-1', supplier: 'Supplier' }), { inserted: 3, duplicates: 0, invalid: 1, duplicateCards: [] });
    const orders = database.listOrders();
    assert.equal(orders.length, 2);
    assert.equal(orders.find((order) => order.category === 'EV1').quantity, 2);
    assert.ok(orders.every((order) => order.status === 'completed' && order.company === 'Supplier' && order.batch === 'BATCH-1'));
    assert.deepEqual(database.listOrders({ query: '2000iqd' }).map((order) => order.category), ['EV2']);
    assert.deepEqual(database.listOrders({ query: 'EV2' }).map((order) => order.category), ['EV2']);
    assert.ok(orders.every((order) => {
      const created = Date.parse(order.createdAtUtc);
      return order.createdAtUtc.endsWith('Z') && created >= started && created <= Date.now();
    }));
    for (const order of orders) {
      const received = database.listCards().cards.filter((card) => card.orderId === order.id);
      assert.equal(received.length, order.quantity);
      assert.ok(received.every((card) => card.category === order.category));
    }
    database.importCards(cards);
    database.importCards([{ serial: 'bad', pin: 'invalid', category: 'EV3' }]);
    assert.equal(database.listOrders().length, 2);
  });
});

test('lists only linked order cards with pagination and current status', () => {
  withDatabase((database) => {
    database.importCards([
      { serial: '12345678901', pin: '09090909090909', category: 'EV1', expiresOn: '2028-01-01' },
      { serial: '12345678902', pin: '19191919191919', category: 'EV1', expiresOn: '2028-02-01' },
      { serial: '12345678903', pin: '29292929292929', category: 'EV2' },
    ], { batch: 'BATCH-1' });
    const orders = database.listOrders();
    const order = orders.find((item) => item.category === 'EV1');
    recordSale(database, { cardIds: [1], company: 'Buyer', saleDate: '2026-12-01' });
    const first = database.getOrderCards(order.id, { limit: 1, offset: 0 });
    const second = database.getOrderCards(order.id, { limit: 1, offset: 1 });
    assert.equal(first.total, 2);
    assert.deepEqual(first.cards.map((card) => card.serial), ['12345678902']);
    assert.deepEqual(second.cards.map((card) => [card.serial, card.status, card.expiresOn]), [
      ['12345678901', 'sold', '2028-01-01'],
    ]);
    assert.deepEqual(database.getOrderCards(order.id, { query: '78901' }).cards.map((card) => card.serial), ['12345678901']);
    assert.equal(database.getOrderCards(order.id, { query: '12345678903' }).total, 0);
    assert.equal(database.getOrderCards(order.id, { query: 'CARD-00000002' }).total, 1);
    assert.equal(database.getOrderCards(orders.find((item) => item.category === 'EV2').id).total, 1);
    const empty = database.createOrder({ company: 'Supplier', category: 'EV5', quantity: 1, orderDate: '2026-12-01' });
    assert.deepEqual(database.getOrderCards(empty.id).cards, []);
    assert.throws(() => database.getOrderCards(999999), /not found/);
    assert.throws(() => database.getOrderCards('1'), /Invalid supplier order ID/);
    assert.throws(() => database.getOrderCards(), /Invalid supplier order ID/);
  });
});

test('deletes only never-sold order cards and updates the order quantity atomically', () => {
  withDatabase((database, databasePath) => {
    database.importCards([
      { serial: '12345678901', pin: '01234567890123', category: 'EV1' },
      { serial: '12345678902', pin: '11234567890123', category: 'EV1' },
      { serial: '12345678903', pin: '21234567890123', category: 'EV1' },
      { serial: '12345678904', pin: '31234567890123', category: 'EV2' },
    ]);
    const orders = database.listOrders();
    const order = orders.find((item) => item.category === 'EV1');
    const other = orders.find((item) => item.category === 'EV2');
    const sale = recordSale(database, { cardIds: [1], company: 'Buyer', saleDate: '2026-12-01' });
    assert.throws(() => database.deleteOrderCard(order.id, 1), /sales history/);
    database.returnCard(1);
    assert.throws(() => database.deleteOrderCard(order.id, 1), /sales history/);
    assert.throws(() => database.deleteOrderCard(order.id, 4), /not found in this order/);
    assert.throws(() => database.deleteOrderCard(order.id, 0), /Invalid card ID/);
    assert.throws(() => database.deleteOrderCard(other.id, 4), /last card/);

    const connection = new Database(databasePath);
    try {
      connection.exec("CREATE TRIGGER prevent_order_update BEFORE UPDATE ON supplier_orders BEGIN SELECT RAISE(ABORT, 'update blocked'); END");
      assert.throws(() => database.deleteOrderCard(order.id, 2), /update blocked/);
      assert.equal(database.getOrderCards(order.id).total, 3);
      connection.exec('DROP TRIGGER prevent_order_update');
    } finally {
      connection.close();
    }

    database.deleteOrderCard(order.id, 2);
    assert.equal(database.listOrders().find((item) => item.id === order.id).quantity, 2);
    assert.equal(database.getOrderCards(order.id).total, 2);
    assert.equal(database.getDashboard().total, 3);
    assert.equal(database.getSaleCards(sale.id).cards.length, 1);
    database.deleteOrderCard(order.id, 3);
    assert.equal(database.listOrders().find((item) => item.id === order.id).quantity, 1);
    assert.throws(() => database.deleteOrderCard(order.id, 1), /sales history/);
    assert.equal(database.getOrderCards(order.id).total, 1);
    assert.equal(database.getOrderCards(other.id).total, 1);
  });
});

test('migrates existing orders without inventing timestamps and persists new timestamps', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'order-timestamps-'));
  const databasePath = path.join(directory, 'cards.sqlite');
  let database = createDatabase(databasePath);
  try {
    database.importCards([{ serial: '12345678901', pin: '01234567890123', category: 'EV5' }]);
    database.close();
    database = null;
    const legacy = new Database(databasePath);
    legacy.exec('ALTER TABLE supplier_orders DROP COLUMN created_at_utc');
    legacy.close();
    database = createDatabase(databasePath);
    assert.equal(database.listOrders()[0].createdAtUtc, null);
    const pending = database.createOrder({ company: 'Supplier', category: 'EV5', quantity: 1, orderDate: '2026-12-01' });
    assert.match(pending.createdAtUtc, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    database.close();
    database = createDatabase(databasePath);
    assert.equal(database.listOrders().find((order) => order.id === pending.id).createdAtUtc, pending.createdAtUtc);
  } finally {
    database?.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('deleting an order removes only its linked cards and persists across restart', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'delete-order-'));
  const databasePath = path.join(directory, 'cards.sqlite');
  let database = createDatabase(databasePath);
  try {
    const supplier = database.saveSupplier({ name: 'Supplier' });
    database.importCards([
      { serial: '12345678901', pin: '01234567890123', category: 'EV1' },
      { serial: '12345678902', pin: '01234567890123', category: 'EV1' },
      { serial: '12345678903', pin: '01234567890123', category: 'EV2' },
    ], { supplierId: supplier.id, batch: 'BATCH-1' });
    const order = database.listOrders().find((item) => item.category === 'EV1');
    assert.equal(order.linkedCardCount, 2);
    const sale = recordSale(database, { cardIds: [1], company: 'Buyer', saleDate: '2026-12-01' });
    addLegacySaleCard(databasePath, sale.id, 3);
    database.returnCard(1);
    assert.deepEqual(database.deleteOrder(order.id, order.linkedCardCount), { deletedCards: 2 });
    const [deletionReport] = database.listOrderDeletionReports();
    assert.equal(deletionReport.orderNumber, order.orderNumber);
    assert.equal(deletionReport.supplier, 'Supplier');
    assert.equal(deletionReport.quantity, 2);
    assert.equal(deletionReport.deletedCardCount, 2);
    assert.equal(deletionReport.batch, 'BATCH-1');
    assert.match(deletionReport.deletedAt, /^\d{4}-\d{2}-\d{2}T/);
    const snapshot = database.getOrderDeletionReport(deletionReport.id);
    assert.deepEqual(snapshot.cards.map(({ serial }) => serial), ['12345678901', '12345678902']);
    assert.equal(snapshot.cards[0].pin, '01234567890123');
    database.saveSupplier({ id: supplier.id, name: 'Renamed supplier' });
    assert.equal(database.getOrderDeletionReport(deletionReport.id).supplier, 'Supplier');
    assert.equal(database.getDashboard().total, 1);
    assert.equal(database.listOrders().length, 1);
    assert.equal(database.listSuppliers()[0].totalCards, 1);
    database.close();
    database = createDatabase(databasePath);
    assert.deepEqual(database.getOrderDeletionReport(deletionReport.id), snapshot);
    assert.equal(database.listOrders().length, 1);
    assert.equal(database.listCards().cards[0].serial, '12345678903');
    assert.deepEqual(database.getSaleCards(sale.id).cards.map((card) => card.id), [3]);
    assert.equal(database.listSales()[0].count, 1);
    assert.throws(() => database.deleteOrder(order.id, 2), /not found/);
  } finally {
    database.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('order deletion reports are atomic, include empty orders, and are cleared by reset', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'delete-order-report-'));
  const databasePath = path.join(directory, 'cards.sqlite');
  const database = createDatabase(databasePath);
  const raw = new Database(databasePath);
  try {
    const order = database.createOrder({ company: 'Supplier', category: 'EV1', quantity: 1, orderDate: '2026-12-01' });
    assert.throws(() => database.deleteOrder(order.id, 1), /cards changed/);
    assert.deepEqual(database.listOrderDeletionReports(), []);
    raw.exec("CREATE TRIGGER block_report BEFORE INSERT ON order_deletion_reports BEGIN SELECT RAISE(ABORT, 'Report blocked'); END");
    assert.throws(() => database.deleteOrder(order.id, 0), /Report blocked/);
    assert.equal(database.listOrders().length, 1);
    assert.deepEqual(database.listOrderDeletionReports(), []);
    raw.exec('DROP TRIGGER block_report');
    raw.exec("CREATE TRIGGER block_order_delete BEFORE DELETE ON supplier_orders BEGIN SELECT RAISE(ABORT, 'Deletion blocked'); END");
    assert.throws(() => database.deleteOrder(order.id, 0), /Deletion blocked/);
    assert.equal(database.listOrders().length, 1);
    assert.deepEqual(database.listOrderDeletionReports(), []);
    raw.exec('DROP TRIGGER block_order_delete');
    database.deleteOrder(order.id, 0);
    const [report] = database.listOrderDeletionReports();
    assert.equal(report.quantity, 1);
    assert.equal(report.deletedCardCount, 0);
    assert.deepEqual(database.getOrderDeletionReport(report.id).cards, []);
    assert.throws(() => database.getOrderDeletionReport(0), /Invalid/);
    assert.throws(() => database.getOrderDeletionReport(999), /not found/);
    database.resetData();
    assert.deepEqual(database.listOrderDeletionReports(), []);
  } finally {
    raw.close();
    database.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('existing databases index sale history by card for order deletion', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'delete-order-index-'));
  const databasePath = path.join(directory, 'cards.sqlite');
  let database = createDatabase(databasePath);
  try {
    database.importCards([{ serial: '12345678901', pin: '01234567890123', category: 'EV1' }]);
    const order = database.listOrders()[0];
    const sale = recordSale(database, { cardIds: [1], company: 'Buyer', saleDate: '2026-12-01' });
    database.returnCard(1);
    database.close();
    const legacy = new Database(databasePath);
    legacy.exec('DROP INDEX idx_sale_cards_card');
    legacy.close();

    database = createDatabase(databasePath);
    assert.equal(database.getSaleCards(sale.id).cards[0].status, 'returned');
    const connection = new Database(databasePath);
    try {
      connection.pragma('foreign_keys = ON');
      const plans = [
        connection.prepare('EXPLAIN QUERY PLAN DELETE FROM cards WHERE order_id = ?').all(order.id),
        connection.prepare('EXPLAIN QUERY PLAN DELETE FROM sale_cards WHERE card_id IN (SELECT id FROM cards WHERE order_id = ?)').all(order.id),
      ];
      for (const plan of plans) {
        assert.ok(plan.some(({ detail }) => /SEARCH sale_cards USING .*INDEX .*card_id=\?/.test(detail)), JSON.stringify(plan));
      }
    } finally {
      connection.close();
    }
    assert.deepEqual(database.deleteOrder(order.id, 1), { deletedCards: 1 });
    assert.deepEqual(database.getSaleCards(sale.id).cards, []);
  } finally {
    database.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('restoring an older backup adds the sale-card index without changing the backup', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'legacy-sale-index-'));
  const databasePath = path.join(directory, 'cards.sqlite');
  const database = createDatabase(databasePath);
  try {
    database.importCards([{ serial: '12345678901', pin: '01234567890123', category: 'EV1' }]);
    const backupPath = await createBackup(database, directory);
    const legacy = new Database(backupPath);
    legacy.exec('DROP INDEX idx_sale_cards_card');
    legacy.close();
    database.importCards([{ serial: '12345678902', pin: '01234567890123', category: 'EV2' }]);
    await restoreBackup(database, databasePath, backupPath, path.join(directory, 'safety'));
    assert.equal(database.getDashboard().total, 1);
    const original = new Database(backupPath, { readonly: true });
    try {
      assert.equal(original.prepare("SELECT COUNT(*) AS count FROM sqlite_master WHERE name = 'idx_sale_cards_card'").get().count, 0);
    } finally {
      original.close();
    }
  } finally {
    database.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('order deletion requires all sold cards to be returned and removes their past sale entries', () => {
  withDatabase((database, databasePath) => {
    database.importCards([
      { serial: '12345678901', pin: '01234567890123', category: 'EV1' },
      { serial: '12345678902', pin: '01234567890123', category: 'EV1' },
      { serial: '12345678903', pin: '01234567890123', category: 'EV2' },
    ]);
    const order = database.listOrders().find((item) => item.category === 'EV1');
    assert.throws(() => database.deleteOrder(order.id, 1), /cards changed/);
    assert.throws(() => database.deleteOrder(order.id, undefined), /Review the order/);
    const sale = recordSale(database, { cardIds: [1, 2], company: 'Buyer', saleDate: '2026-12-01' });
    addLegacySaleCard(databasePath, sale.id, 3);
    assert.throws(() => database.deleteOrder(order.id, 2), /sold cards/);
    database.returnCard(1);
    assert.throws(() => database.deleteOrder(order.id, 2), /sold cards/);
    const resale = recordSale(database, { cardIds: [1], company: 'Other buyer', saleDate: '2026-12-02' });
    database.returnCard(1);
    database.returnCard(2);
    assert.deepEqual(database.deleteOrder(order.id, 2), { deletedCards: 2 });
    assert.equal(database.getDashboard().total, 1);
    assert.equal(database.listOrders().length, 1);
    assert.deepEqual(database.getSaleCards(sale.id).cards.map((card) => card.id), [3]);
    assert.deepEqual(database.getSaleCards(resale.id).cards, []);
    assert.equal(database.listSales().find((item) => item.id === sale.id).count, 1);
    assert.equal(database.listSales().find((item) => item.id === resale.id).count, 0);
    assert.deepEqual(database.listSales().find((item) => item.id === sale.id).categories, ['EV2']);
    assert.deepEqual(database.listSales().find((item) => item.id === resale.id).categories, []);
    assert.equal(database.getCardsByIds([3])[0].status, 'sold');
  });
});

test('orders without linked cards can be deleted without removing inventory', () => {
  withDatabase((database) => {
    database.importCards([{ serial: '12345678901', pin: '01234567890123', category: 'EV1' }]);
    const pending = database.createOrder({ company: 'Supplier', category: 'EV5', quantity: 3, orderDate: '2026-12-01' });
    const cancelled = database.createOrder({ company: 'Supplier', category: 'EV2', quantity: 1, orderDate: '2026-12-01' });
    database.cancelOrder(cancelled.id);
    for (const order of [pending, cancelled]) {
      assert.equal(database.listOrders().find((item) => item.id === order.id).linkedCardCount, 0);
      assert.deepEqual(database.deleteOrder(order.id, 0), { deletedCards: 0 });
    }
    assert.equal(database.getDashboard().total, 1);
    assert.equal(database.listOrders().length, 1);
  });
});

test('order deletion rolls back linked card removal if deleting the order fails', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'delete-order-rollback-'));
  const databasePath = path.join(directory, 'cards.sqlite');
  const database = createDatabase(databasePath);
  try {
    database.importCards([{ serial: '12345678901', pin: '01234567890123', category: 'EV1' }]);
    const order = database.listOrders()[0];
    const sale = recordSale(database, { cardIds: [1], company: 'Buyer', saleDate: '2026-12-01' });
    database.returnCard(1);
    const connection = new Database(databasePath);
    connection.exec("CREATE TRIGGER reject_order_deletion BEFORE DELETE ON supplier_orders BEGIN SELECT RAISE(ABORT, 'Deletion blocked'); END");
    connection.close();
    assert.throws(() => database.deleteOrder(order.id, 1), /Deletion blocked/);
    assert.equal(database.getDashboard().total, 1);
    assert.equal(database.listOrders()[0].id, order.id);
    assert.equal(database.getSaleCards(sale.id).cards[0].status, 'returned');
  } finally {
    database.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('legacy batches become completed orders once and order state persists across restarts', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'supplier-orders-'));
  const databasePath = path.join(directory, 'test.sqlite');
  let database;
  try {
    database = createDatabase(databasePath);
    database.importCards([
      { serial: '12345678901', pin: '01234567890123', category: 'EV1' },
      { serial: '12345678902', pin: '01234567890123', category: 'EV1' },
      { serial: '12345678903', pin: '01234567890123', category: 'EV2' },
    ], { batch: 'OLD-BATCH', supplier: 'Legacy supplier' });
    recordSale(database, { cardIds: [1], company: 'Buyer', saleDate: '2026-12-01' });
    database.close();
    database = null;
    const legacy = new Database(databasePath);
    legacy.exec('DROP INDEX idx_cards_order; ALTER TABLE cards DROP COLUMN order_id; DROP TABLE supplier_orders;');
    const insertLegacy = legacy.prepare("INSERT INTO cards (serial, pin, category, imported_at) VALUES (?, '01234567890123', 'EV1', ?)");
    insertLegacy.run('12345678904', '2026-11-29 10:00:00');
    insertLegacy.run('12345678905', '2026-11-30 10:00:00');
    legacy.close();
    database = createDatabase(databasePath);
    assert.equal(database.listOrders().length, 4);
    assert.equal(database.listOrders().find((order) => order.category === 'EV1' && order.batch === 'OLD-BATCH').quantity, 2);
    assert.deepEqual(database.listOrders().filter((order) => order.batch === '').map((order) => [order.company, order.quantity, order.orderDate]), [
      ['', 1, '2026-11-30'], ['', 1, '2026-11-29'],
    ]);
    assert.ok(database.listCards().cards.every((card) => Number.isSafeInteger(card.orderId)));
    assert.equal(database.getDashboard().sold, 1);
    const pending = database.createOrder({ company: 'New supplier', category: 'EV5', quantity: 10, orderDate: '2026-12-01' });
    database.close();
    database = createDatabase(databasePath);
    assert.equal(database.listOrders().length, 5);
    assert.equal(database.listOrders({ status: 'pending' })[0].id, pending.id);
  } finally {
    database?.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('suppliers support validated edits and reversible deactivation without duplicate names', () => {
  withDatabase((database) => {
    const supplier = database.saveSupplier({ name: ' Source A ', contact: ' sales@example.test ', notes: ' Delivery notes ' });
    assert.equal(supplier.name, 'Source A');
    assert.equal(supplier.contact, 'sales@example.test');
    assert.equal(supplier.notes, 'Delivery notes');
    assert.equal(supplier.active, true);
    assert.throws(() => database.saveSupplier({ name: 'source a' }), /already exists/);
    assert.throws(() => database.saveSupplier({ name: ' ' }), /name is required/);
    assert.throws(() => database.saveSupplier({ id: 999, name: 'Missing' }), /not found/);
    assert.throws(() => database.setSupplierActive('1', false), /Invalid supplier ID/);
    assert.throws(() => database.setSupplierActive(supplier.id, 'false'), /active status/);
    database.setSupplierActive(supplier.id, false);
    const edited = database.saveSupplier({ id: supplier.id, name: 'Source B', contact: 'Updated contact', notes: '' });
    assert.equal(edited.active, false);
    assert.equal(edited.name, 'Source B');
    assert.equal(edited.notes, '');
    database.setSupplierActive(supplier.id, true);
    assert.equal(database.listSuppliers().length, 1);
    assert.equal(database.listSuppliers()[0].active, true);
  });
});

test('supplier IDs link single-category orders and current inventory totals through sales, renames and deactivation', () => {
  withDatabase((database) => {
    const supplier = database.saveSupplier({ name: 'Original source' });
    const cards = [
      { serial: '12345678901', pin: '01234567890123', category: 'EV1' },
      { serial: '12345678902', pin: '01234567890123', category: 'EV2' },
      { serial: '12345678903', pin: '01234567890123', category: 'EV1' },
    ];
    database.importCards(cards, { supplierId: supplier.id, batch: 'BATCH-1' });
    assert.ok(database.listCards().cards.every((card) =>
      card.supplierId === supplier.id && card.source === supplier.name && card.supplier === supplier.name));
    assert.equal(database.listOrders({ supplierId: supplier.id }).length, 2);
    const other = database.saveSupplier({ name: 'Other source' });
    assert.equal(database.listOrders({ supplierId: other.id }).length, 0);
    const sale = recordSale(database, { cardIds: [1], company: 'Buyer, not a supplier', saleDate: '2026-12-01' });
    let stats = database.listSuppliers().find((row) => row.id === supplier.id);
    assert.deepEqual([stats.orderCount, stats.totalCards, stats.availableCards, stats.soldCards], [2, 3, 2, 1]);
    database.saveSupplier({ id: supplier.id, name: 'Renamed source', contact: 'Contact', notes: 'Notes' });
    assert.ok(database.listOrders({ supplierId: supplier.id }).every((order) => order.company === 'Renamed source'));
    assert.equal(database.getCardsByIds([1])[0].source, 'Renamed source');
    assert.equal(database.getSaleCards(sale.id).cards[0].source, 'Renamed source');
    assert.equal(database.getSaleCards(sale.id).sale.company, 'Buyer, not a supplier');
    database.setSupplierActive(supplier.id, false);
    const extra = [{ serial: '12345678904', pin: '01234567890123', category: 'EV1' }];
    assert.throws(() => database.importCards(extra, { supplierId: supplier.id }), /inactive/);
    assert.throws(() => database.importCards(extra, { supplier: 'Renamed source' }), /inactive/);
    assert.throws(() => database.importCards(extra, { supplierId: 999 }), /not found/);
    assert.equal(database.listCards().total, 3);
    assert.equal(database.listOrders({ supplierId: supplier.id }).length, 2);
    database.returnCard(1);
    stats = database.listSuppliers().find((row) => row.id === supplier.id);
    assert.deepEqual([stats.orderCount, stats.totalCards, stats.availableCards, stats.soldCards], [2, 3, 3, 0]);
    database.setSupplierActive(supplier.id, true);
    database.importCards(extra, { supplierId: supplier.id });
    assert.equal(database.listSuppliers().find((row) => row.id === supplier.id).totalCards, 4);
  });
});

test('migrates supplier and source names once and preserves renamed inactive suppliers across restarts', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'supplier-migration-'));
  const databasePath = path.join(directory, 'test.sqlite');
  let database;
  try {
    database = createDatabase(databasePath);
    database.importCards([{ serial: '12345678901', pin: '01234567890123', category: 'EV1' }], { supplier: 'Asiacell' });
    database.importCards([{ serial: '12345678902', pin: '01234567890123', category: 'EV2' }], { source: 'Old source' });
    recordSale(database, { cardIds: [2], company: 'Buyer only', saleDate: '2026-12-01' });
    database.close();
    database = null;
    const legacy = new Database(databasePath);
    legacy.exec(`
      DROP INDEX idx_cards_supplier;
      DROP INDEX idx_orders_supplier;
      ALTER TABLE cards DROP COLUMN supplier_id;
      ALTER TABLE supplier_orders DROP COLUMN supplier_id;
      DROP TABLE suppliers;
      UPDATE cards SET supplier = ' asiacell ' WHERE id = 1;
      UPDATE supplier_orders SET company = ' ASIACELL ' WHERE id = 1;
      UPDATE cards SET supplier = '' WHERE id = 2;
      UPDATE supplier_orders SET company = '' WHERE id = 2;
    `);
    legacy.close();
    database = createDatabase(databasePath);
    const suppliers = database.listSuppliers();
    assert.equal(suppliers.length, 2);
    const supplier = suppliers.find((row) => row.name.toLowerCase() === 'asiacell');
    assert.equal(supplier.totalCards, 1);
    assert.equal(supplier.orderCount, 1);
    const oldSource = suppliers.find((row) => row.name === 'Old source');
    assert.equal(oldSource.orderCount, 1);
    assert.equal(oldSource.soldCards, 1);
    assert.equal(database.listOrders({ supplierId: oldSource.id })[0].company, 'Old source');
    database.saveSupplier({ id: supplier.id, name: 'New source name', contact: 'Saved contact', notes: 'Saved notes' });
    database.setSupplierActive(supplier.id, false);
    database.close();
    database = createDatabase(databasePath);
    assert.equal(database.listSuppliers().length, 2);
    const persisted = database.listSuppliers().find((row) => row.id === supplier.id);
    assert.equal(persisted.name, 'New source name');
    assert.equal(persisted.contact, 'Saved contact');
    assert.equal(persisted.notes, 'Saved notes');
    assert.equal(persisted.active, false);
    assert.equal(database.listCards().cards.find((card) => card.id === 1).source, 'New source name');
    assert.equal(database.listSales()[0].company, 'Buyer only');
  } finally {
    database?.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('reserves unique daily batch numbers and advances past existing batch IDs', () => {
  withDatabase((database) => {
    const now = new Date();
    const prefix = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;

    assert.equal(database.reserveBatchNumber(), `${prefix}-001`);
    assert.equal(database.reserveBatchNumber(), `${prefix}-002`);

    database.importCards([
      { serial: '12345678901', pin: '01234567890123', category: 'EV1' },
    ], { batch: `${prefix}-010` });

    assert.equal(database.reserveBatchNumber(), `${prefix}-011`);
  });
});

test('records card sales atomically and allows searches by card and print ID', () => {
  withDatabase((database) => {
    const inserted = database.importCards([
      { serial: '12345678901', pin: '01234567890123', category: 'EV1' },
      { serial: '12345678902', pin: '11234567890123', category: 'EV1' },
    ]);
    assert.equal(inserted.inserted, 2);
    assert.deepEqual(database.listSales(), []);

    const sale = recordSale(database, {
      cardIds: [1, 2],
      company: 'North Shop',
      source: 'Main supplier',
      saleDate: '2026-11-30',
    });

    assert.equal(sale.count, 2);
    assert.equal(database.listCards({ query: sale.fileNumber }).total, 2);
    assert.equal(database.listCards({ query: 'CARD-00000001' }).cards[0].status, 'sold');
    assert.equal(database.listSales({ fromDate: '2026-11-30', toDate: '2026-11-30' })[0].count, 2);
    assert.deepEqual(database.listSales({ fromDate: '2026-11-30', toDate: '2026-11-30' })[0].categories, ['EV1']);
    assert.equal(database.getSaleCards(sale.id).cards.length, 2);
    assert.equal(database.getSaleCards(sale.id).cards[0].status, 'sold');
    assert.equal(database.getCardsByIds([1, 2]).length, 2);
    assert.throws(
      () => recordSale(database, { cardIds: [1], company: 'Another Shop', saleDate: '2026-11-30' }),
      /already been sold/
    );
    assert.equal(database.getDashboard().sold, 2);
  });
});

test('groups sale cards by category and registered supplier for report filtering', () => {
  withDatabase((database) => {
    const firstSupplier = database.saveSupplier({ name: 'Supplier A' });
    const secondSupplier = database.saveSupplier({ name: 'Supplier B' });
    database.importCards([
      { serial: '12345678901', pin: '01234567890123', category: 'EV1' },
      { serial: '12345678902', pin: '01234567890124', category: 'EV1' },
    ], { supplierId: firstSupplier.id });
    database.importCards([
      { serial: '12345678903', pin: '01234567890125', category: 'EV1' },
    ], { supplierId: secondSupplier.id });
    recordSale(database, {
      cardIds: [1, 2, 3],
      company: 'North Shop',
      saleDate: '2026-11-30',
    });

    const { cardGroups } = database.listSales({ includeCardGroups: true })[0];
    assert.deepEqual(cardGroups.sort((a, b) => a.category.localeCompare(b.category) || a.supplierId - b.supplierId), [
      { category: 'EV1', supplierId: firstSupplier.id, count: 2 },
      { category: 'EV1', supplierId: secondSupplier.id, count: 1 },
    ]);
  });
});

test('new sales reject mixed categories without changing inventory', () => {
  withDatabase((database) => {
    database.importCards([
      { serial: '12345678901', pin: '01234567890123', category: 'EV1' },
      { serial: '12345678902', pin: '01234567890123', category: 'EV2' },
    ]);
    for (const exportFormat of [null, 'txt', 'pdf']) {
      assert.throws(() => recordSale(database, { cardIds: [1, 2], company: 'Buyer', saleDate: '2026-12-01', exportFormat }), /only one category/);
    }
    assert.equal(database.listSales().length, 0);
    assert.ok(database.getCardsByIds([1, 2]).every((card) => card.status === 'available'));
  });
});

test('TXT and PDF sales log the chosen format for manual and bulk sales', () => {
  withDatabase((database) => {
    database.importCards(Array.from({ length: 4 }, (_, index) => ({
      serial: String(12345678000 + index), pin: '01234567890123', category: 'EV1',
    })));
    const metadata = { company: 'Company', source: 'Supplier', saleDate: '2026-11-30' };
    for (const [index, exportFormat] of ['txt', 'pdf'].entries()) {
      const manual = recordSale(database, { ...metadata, cardIds: [index * 2 + 1], exportFormat });
      const bulk = recordBulkSale(database, { ...metadata, category: 'EV1', quantity: 1, exportFormat });
      for (const sale of [manual, bulk.sale]) {
        assert.equal(sale.exportFormat, exportFormat);
        assert.equal(database.listSales().find((entry) => entry.id === sale.id).exportFormat, exportFormat);
        const details = database.getSaleCards(sale.id);
        assert.equal(details.sale.exportFormat, exportFormat);
        assert.equal(details.cards.length, 1);
        assert.equal(details.cards[0].status, 'sold');
      }
    }
    assert.equal(database.listSales().length, 4);
    assert.equal(database.getDashboard().sold, 4);
  });
});

test('unsupported sale export formats do not create a sale or sell cards', () => {
  withDatabase((database) => {
    database.importCards([{ serial: '12345678901', pin: '01234567890123', category: 'EV1' }]);
    const metadata = { company: 'Company', saleDate: '2026-11-30', exportFormat: 'exe' };
    assert.throws(() => recordSale(database, { ...metadata, cardIds: [1] }), /Choose TXT or PDF/);
    assert.throws(() => recordBulkSale(database, { ...metadata, category: 'EV1', quantity: 1 }), /Choose TXT or PDF/);
    assert.equal(database.listSales().length, 0);
    assert.equal(database.getDashboard().available, 1);
  });
});

test('multiple bulk sales are separate and roll back together when combined stock is insufficient', () => {
  withDatabase((database) => {
    database.importCards([
      { serial: '12345678901', pin: '01234567890123', category: 'EV1' },
      { serial: '12345678902', pin: '01234567890123', category: 'EV1' },
      { serial: '12345678903', pin: '01234567890123', category: 'EV1' },
      { serial: '12345678904', pin: '01234567890123', category: 'EV2' },
    ]);
    const company = database.saveCompany({ name: 'Buyer' });
    const request = { companyId: company.id, source: 'Source', saleDate: '2026-12-01' };
    assert.throws(() => database.recordBulkSales({ ...request, rows: [
      { category: 'EV1', quantity: 2 }, { category: 'EV1', quantity: 2 },
    ] }), /Not enough available cards/);
    assert.throws(() => database.recordBulkSales({ ...request, rows: [
      { category: 'EV1', quantity: 1 }, { category: 'EV2', quantity: 0 },
    ] }), /positive whole number/);
    assert.deepEqual(database.listSales(), []);
    assert.equal(database.getDashboard().available, 4);
    const results = database.recordBulkSales({ ...request, rows: [
      { category: 'EV1', quantity: 2 }, { category: 'EV1', quantity: 1 }, { category: 'EV2', quantity: 1 },
    ] });
    assert.equal(results.length, 3);
    assert.deepEqual(results.map(({ cards }) => cards.map((card) => card.id)), [[1, 2], [3], [4]]);
    assert.equal(new Set(results.map(({ sale }) => sale.fileNumber)).size, 3);
    assert.ok(results.every(({ sale }) => sale.companyId === company.id && sale.exportFormat === 'txt'));
    assert.equal(database.getDashboard().sold, 4);
  });
});

test('bulk sales select exactly the oldest available cards from one category and retain history', () => {
  withDatabase((database) => {
    database.importCards(Array.from({ length: 105 }, (_, index) => ({
      serial: String(12345678000 + index), pin: '01234567890123',
      category: index === 1 ? 'EV2' : 'EV1',
    })));
    recordSale(database, { cardIds: [1], company: 'Earlier buyer', saleDate: '2026-11-30' });
    const result = recordBulkSale(database, {
      quantity: 100, category: 'EV1', company: ' Bulk buyer ', source: ' Supplier ', saleDate: '2026-11-30',
    });
    assert.equal(result.sale.count, 100);
    assert.equal(result.sale.company, 'Bulk buyer');
    assert.equal(result.sale.source, 'Supplier');
    assert.deepEqual(result.cards.map((card) => card.id).sort((a, b) => a - b),
      Array.from({ length: 100 }, (_, index) => index + 3));
    assert.ok(result.cards.every((card) => card.status === 'sold' && card.category === 'EV1'));
    assert.equal(database.listSales().find((sale) => sale.id === result.sale.id).count, 100);
    assert.equal(database.listCards({ category: 'EV1', status: 'available' }).total, 3);
    assert.equal(database.getCardsByIds([2])[0].status, 'available');
    database.returnCard(3);
    const resale = recordBulkSale(database, { quantity: 1, category: 'EV1', company: 'Resale buyer', saleDate: '2026-12-01' });
    assert.equal(resale.cards[0].id, 3);
    assert.equal(database.getSaleCards(result.sale.id).cards.find((card) => card.id === 3).status, 'returned');
  });
});

test('bulk sale validation and insufficient inventory leave cards and sales unchanged', () => {
  withDatabase((database) => {
    database.importCards([{ serial: '12345678901', pin: '01234567890123', category: 'EV1' }]);
    const sale = { quantity: 1, category: 'EV1', company: 'Buyer', saleDate: '2026-11-30' };
    for (const quantity of [0, -1, 1.5, '1', NaN, Number.MAX_SAFE_INTEGER + 1]) {
      assert.throws(() => recordBulkSale(database, { ...sale, quantity }), /positive whole number/);
    }
    assert.throws(() => recordBulkSale(database, { ...sale, category: '' }), /Select a card category/);
    assert.throws(() => recordBulkSale(database, { ...sale, quantity: 2 }), /Not enough available cards/);
    assert.throws(() => recordBulkSale(database, { ...sale, category: 'EV2' }), /Not enough available cards/);
    assert.throws(() => recordBulkSale(database, { ...sale, company: ' ' }), /Select a company/);
    assert.throws(() => recordBulkSale(database, { ...sale, saleDate: '' }), /valid sale date/);
    assert.equal(database.listSales().length, 0);
    assert.equal(database.getDashboard().available, 1);
    recordBulkSale(database, sale);
    assert.throws(() => recordBulkSale(database, sale), /Not enough available cards/);
    assert.equal(database.listSales().length, 1);
  });
});

test('serial range preview is inclusive, numeric, sold-only and returns matches beyond the visible page', () => {
  withDatabase((database) => {
    database.importCards(Array.from({ length: 41 }, (_, index) => ({
      serial: String(9999999980 + index), pin: '01234567890123', category: 'EV1',
    })));
    const sale = recordSale(database, { cardIds: Array.from({ length: 40 }, (_, index) => index + 1), company: 'Buyer', saleDate: '2026-11-30' });
    const range = { type: 'serial', from: '10000000019', to: '9999999985' };
    const preview = database.listCards({ returnRange: range, limit: 10 });
    assert.deepEqual(preview, database.listCards({ returnRange: { ...range, from: range.to, to: range.from }, limit: 10 }));
    assert.equal(preview.cards.length, 10);
    assert.equal(preview.total, 35);
    assert.deepEqual(preview.returnMatches.map((card) => card.id), Array.from({ length: 35 }, (_, index) => 40 - index));
    assert.equal(database.getDashboard().sold, 40);
    assert.deepEqual(database.returnCardsByRange({ range, matches: preview.returnMatches }), { count: 35 });
    assert.equal(database.getDashboard().sold, 5);
    assert.equal(database.getSaleCards(sale.id).cards.filter((card) => card.status === 'returned').length, 35);
    assert.equal(database.listSales()[0].count, 40);
  });
});

test('single serial and Card ID returns match exactly and reject stale previews', () => {
  withDatabase((database) => {
    database.importCards([
      { serial: '0123456789', pin: '01234567890123', category: 'EV1' },
      { serial: '00123456789', pin: '11234567890123', category: 'EV1' },
      { serial: '12345678901', pin: '21234567890123', category: 'EV1' },
    ]);
    recordSale(database, { cardIds: [1, 2, 3], company: 'Buyer', saleDate: '2026-11-30' });
    const serialRange = { type: 'serialExact', from: '0123456789', to: '0123456789' };
    const preview = database.listCards({ returnRange: serialRange });
    assert.deepEqual(preview.returnMatches.map((card) => card.id), [1]);
    assert.deepEqual(database.returnCardsByRange({ range: serialRange, matches: preview.returnMatches }), { count: 1 });
    assert.equal(database.getCardsByIds([2])[0].status, 'sold');
    assert.throws(() => database.listCards({ returnRange: { ...serialRange, to: '00123456789' } }), /valid serial/);
    assert.throws(() => database.listCards({ returnRange: { ...serialRange, from: '123' } }), /valid serial/);
    const idRange = { type: 'cardIdExact', from: 'card-00000002', to: 'card-00000002' };
    const idPreview = database.listCards({ returnRange: idRange });
    assert.deepEqual(idPreview.returnMatches.map((card) => card.id), [2]);
    assert.throws(() => database.listCards({ returnRange: { ...idRange, to: 'CARD-00000003' } }), /valid Card ID/);
    database.returnCard(2);
    recordSale(database, { cardIds: [2], company: 'New buyer', saleDate: '2026-12-01' });
    assert.throws(() => database.returnCardsByRange({ range: idRange, matches: idPreview.returnMatches }), /changed.*Preview/);
    assert.equal(database.getCardsByIds([2, 3]).filter((card) => card.status === 'sold').length, 2);
  });
});

test('Card ID ranges include endpoints and exclude already returned or available cards', () => {
  withDatabase((database) => {
    database.importCards(Array.from({ length: 5 }, (_, index) => ({
      serial: String(12345678000 + index), pin: '01234567890123', category: 'EV1',
    })));
    recordSale(database, { cardIds: [1, 2, 3, 4], company: 'Buyer', saleDate: '2026-11-30' });
    database.returnCard(3);
    const range = { type: 'cardId', from: 'CARD-00000005', to: 'card-00000002' };
    assert.deepEqual(database.listCards({ returnRange: range }),
      database.listCards({ returnRange: { ...range, from: range.to, to: range.from } }));
    assert.deepEqual(database.listCards({ returnRange: range }).returnMatches.map((card) => card.id), [4, 2]);
    const exact = { type: 'cardId', from: 'CARD-00000002', to: 'CARD-00000002' };
    const preview = database.listCards({ returnRange: exact });
    assert.equal(preview.total, 1);
    database.returnCardsByRange({ range: exact, matches: preview.returnMatches });
    assert.equal(database.getCardsByIds([2])[0].status, 'available');
  });
});

test('Print ID ranges use date then sequence and only current sales, not historical resale membership', () => {
  withDatabase((database) => {
    database.importCards(Array.from({ length: 6 }, (_, index) => ({
      serial: String(12345678000 + index), pin: '01234567890123', category: 'EV1',
    })));
    const later = recordSale(database, { cardIds: [1], company: 'Later', saleDate: '2026-12-02' });
    const earlier = recordSale(database, { cardIds: [2, 3], company: 'Earlier', saleDate: '2026-12-01' });
    const outside = recordSale(database, { cardIds: [4], company: 'Outside', saleDate: '2026-12-03' });
    database.returnCard(3);
    const resale = recordSale(database, { cardIds: [3], company: 'Resale', saleDate: '2026-12-03' });
    const sameDateRange = { type: 'printId', from: resale.fileNumber, to: outside.fileNumber };
    assert.deepEqual(database.listCards({ returnRange: sameDateRange }).returnMatches.map((card) => card.id), [4, 3]);
    const range = { type: 'printId', from: later.fileNumber, to: earlier.fileNumber };
    const preview = database.listCards({ returnRange: range });
    assert.deepEqual(preview, database.listCards({ returnRange: { ...range, from: range.to, to: range.from } }));
    assert.deepEqual(preview.returnMatches.map((card) => card.id), [2, 1]);
    database.returnCardsByRange({ range, matches: preview.returnMatches });
    assert.equal(database.getCardsByIds([3])[0].status, 'sold');
    assert.equal(database.getSaleCards(earlier.id).cards.length, 2);
  });
});

test('a single Print ID returns all currently sold cards across pages and rejects a stale preview', () => {
  withDatabase((database) => {
    database.importCards(Array.from({ length: 32 }, (_, index) => ({
      serial: String(12345678000 + index), pin: '01234567890123', category: 'EV1',
    })));
    const sale = recordSale(database, { cardIds: Array.from({ length: 31 }, (_, index) => index + 1), company: 'Buyer', saleDate: '2026-12-01' });
    database.returnCard(1);
    recordSale(database, { cardIds: [1, 32], company: 'Other buyer', saleDate: '2026-12-02' });
    const range = { type: 'printId', from: sale.fileNumber, to: sale.fileNumber };
    const preview = database.listCards({ returnRange: range, limit: 10 });
    assert.equal(preview.cards.length, 10);
    assert.equal(preview.returnMatches.length, 30);
    assert.ok(preview.returnMatches.every((card) => card.saleId === sale.id));
    database.returnCard(2);
    assert.throws(() => database.returnCardsByRange({ range, matches: preview.returnMatches }), /changed.*Preview/);
    assert.equal(database.getCardsByIds([3])[0].status, 'sold');
    const refreshed = database.listCards({ returnRange: range, limit: 10 });
    assert.deepEqual(database.returnCardsByRange({ range, matches: refreshed.returnMatches }), { count: 29 });
    assert.equal(database.listCards({ returnRange: range }).total, 0);
    assert.equal(database.getCardsByIds([1, 32]).filter((card) => card.status === 'sold').length, 2);
    assert.equal(database.getSaleCards(sale.id).cards.length, 31);
  });
});

test('range return rejects a changed preview even when the same cards have been resold', () => {
  withDatabase((database) => {
    database.importCards([
      { serial: '12345678901', pin: '01234567890123', category: 'EV1' },
      { serial: '12345678902', pin: '01234567890123', category: 'EV1' },
    ]);
    const sale = recordSale(database, { cardIds: [1, 2], company: 'Buyer', saleDate: '2026-11-30' });
    const range = { type: 'cardId', from: 'CARD-00000001', to: 'CARD-00000002' };
    const preview = database.listCards({ returnRange: range });
    database.returnCard(1);
    assert.throws(() => database.returnCardsByRange({ range, matches: preview.returnMatches }), /changed.*Preview/);
    recordSale(database, { cardIds: [1], company: 'New buyer', saleDate: '2026-12-01' });
    assert.throws(() => database.returnCardsByRange({ range, matches: preview.returnMatches }), /changed.*Preview/);
    assert.equal(database.getCardsByIds([1])[0].status, 'sold');
    assert.equal(database.getSaleCards(sale.id).cards.find((card) => card.id === 2).status, 'sold');
  });
});

test('invalid and empty return ranges cannot change inventory', () => {
  withDatabase((database) => {
    const ranges = [
      { type: 'serial', from: 'abc', to: '12345678901' },
      { type: 'cardId', from: '1', to: 'CARD-00000002' },
      { type: 'cardId', from: 'CARD-00000000', to: 'CARD-00000001' },
      { type: 'printId', from: 'P-20260230-00001', to: 'P-20261201-00002' },
      { type: 'printId', from: 'P-20261201-00000', to: 'P-20261201-00001' },
      { type: 'invalid', from: '1', to: '2' },
    ];
    for (const range of ranges) assert.throws(() => database.listCards({ returnRange: range }));
    const range = { type: 'cardId', from: 'CARD-00000001', to: 'CARD-00000002' };
    assert.equal(database.listCards({ returnRange: range }).total, 0);
    assert.throws(() => database.returnCardsByRange({ range, matches: [] }), /Preview a non-empty/);
    assert.throws(() => database.returnCardsByRange({ matches: [{ id: 1, saleId: 1 }] }), /Choose serial/);
    assert.equal(database.listSales().length, 0);
  });
});

test('bulk returns restore selected cards across sales and preserve original sale history', () => {
  withDatabase((database) => {
    database.importCards(Array.from({ length: 4 }, (_, index) => ({
      serial: String(12345678000 + index), pin: '01234567890123', category: 'EV1',
    })));
    const first = recordSale(database, { cardIds: [1, 2], company: 'First buyer', saleDate: '2026-11-30', exportFormat: 'txt' });
    const second = recordSale(database, { cardIds: [3, 4], company: 'Second buyer', saleDate: '2026-11-30', exportFormat: 'pdf' });
    assert.deepEqual(database.returnCards([1, 3, 1]), { count: 2 });
    assert.ok(database.getCardsByIds([1, 3]).every((card) => card.status === 'available' && card.saleId === null));
    assert.ok(database.getCardsByIds([2, 4]).every((card) => card.status === 'sold'));
    for (const [sale, returnedId] of [[first, 1], [second, 3]]) {
      const history = database.getSaleCards(sale.id);
      assert.equal(history.cards.length, 2);
      assert.equal(history.cards.find((card) => card.id === returnedId).status, 'returned');
      assert.ok(history.cards.find((card) => card.id === returnedId).returnedAt);
      assert.equal(history.sale.exportFormat, sale.exportFormat);
    }
    assert.equal(database.getDashboard().available, 2);
    assert.ok(database.listSales().every((sale) => sale.count === 2));
  });
});

test('bulk returns reject invalid selections and roll back the entire return if any card cannot be returned', () => {
  withDatabase((database) => {
    database.importCards(Array.from({ length: 3 }, (_, index) => ({
      serial: String(12345678000 + index), pin: '01234567890123', category: 'EV1',
    })));
    const sale = recordSale(database, { cardIds: [1, 2], company: 'Buyer', saleDate: '2026-11-30' });
    for (const invalid of [null, [], '1', ['1'], [1, 0], [1, 1.5], [1, -2]]) {
      assert.throws(() => database.returnCards(invalid), /Select at least one valid sold card/);
    }
    for (const [ids, error] of [[[1, 999], /Card not found/], [[1, 3], /Only sold cards/]]) {
      assert.throws(() => database.returnCards(ids), error);
      assert.ok(database.getCardsByIds([1, 2]).every((card) => card.status === 'sold'));
      assert.ok(database.getSaleCards(sale.id).cards.every((card) => card.status === 'sold' && card.returnedAt === null));
    }
    database.returnCards([1]);
    assert.throws(() => database.returnCards([2, 1]), /Only sold cards/);
    assert.equal(database.getCardsByIds([2])[0].status, 'sold');
  });
});

test('returns sold cards without losing sale membership after resale', () => {
      withDatabase((database, databasePath) => {
        database.importCards([
          { serial: '12345678901', pin: '01234567890123', category: 'EV1' },
          { serial: '12345678902', pin: '11234567890123', category: 'EV2' },
          { serial: '12345678903', pin: '21234567890123', category: 'EV,legacy' },
        ]);
        assert.throws(() => database.returnCard(1), /Only sold cards/);
        assert.throws(() => database.returnCard(999), /Card not found/);
        assert.throws(() => database.returnCard('1'), /Invalid card ID/);
        const sale = recordSale(database, { cardIds: [1], company: 'Original buyer', saleDate: '2026-11-30' });
        addLegacySaleCard(databasePath, sale.id, 2);
        addLegacySaleCard(databasePath, sale.id, 3);
        database.returnCard(1);
        assert.throws(() => database.returnCard(1), /Only sold cards/);
        assert.equal(database.getCardsByIds([1])[0].status, 'available');
        assert.equal(database.getCardsByIds([1])[0].saleId, null);
        assert.deepEqual(database.listCards({ query: sale.fileNumber, status: 'available' }).cards.map((card) => card.id), [1]);
        assert.equal(database.getDashboard().sold, 2);
        assert.equal(database.listSales()[0].count, 3);
        assert.deepEqual(new Set(database.listSales()[0].categories), new Set(['EV1', 'EV2', 'EV,legacy']));
        const returned = database.getSaleCards(sale.id).cards.find((card) => card.id === 1);
        assert.equal(returned.status, 'returned');
        assert.equal(returned.printId, sale.fileNumber);
        assert.ok(returned.returnedAt);
        const nextSale = recordSale(database, { cardIds: [1], company: 'Next buyer', saleDate: '2026-12-01' });
        assert.equal(database.getSaleCards(sale.id).cards.find((card) => card.id === 1).status, 'returned');
        assert.equal(database.getSaleCards(nextSale.id).cards[0].status, 'sold');
        assert.equal(database.getSaleCards(sale.id).cards.find((card) => card.id === 1).printId, sale.fileNumber);
        assert.equal(database.getSaleCards(nextSale.id).cards[0].printId, nextSale.fileNumber);
        assert.equal(database.listCards({ query: sale.fileNumber }).total, 3);
        assert.deepEqual(database.listCards({ query: sale.fileNumber, status: 'sold', limit: 1, offset: 1 }).cards.map((card) => card.id), [2]);
        assert.equal(database.listCards({ query: '3456789', status: 'sold' }).total, 3);
        assert.equal(database.listCards({ query: '11234567890123', status: 'sold' }).cards[0].id, 2);
        assert.deepEqual(database.listSales().find((item) => item.id === nextSale.id).categories, ['EV1']);
        assert.deepEqual(new Set(database.listSales().find((item) => item.id === sale.id).categories), new Set(['EV1', 'EV2', 'EV,legacy']));
      });
    });

    test('migrates existing sold cards into persistent sale history', () => {
      const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'card-history-'));
      const databasePath = path.join(directory, 'test.sqlite');
      let database;
      try {
        database = createDatabase(databasePath);
        database.importCards([{ serial: '12345678901', pin: '01234567890123', category: 'EV1' }]);
        const sale = recordSale(database, { cardIds: [1], company: 'Existing buyer', saleDate: '2026-11-30' });
        database.close();
        database = null;
        const legacy = new Database(databasePath);
        legacy.exec('DROP TABLE sale_cards; ALTER TABLE sales DROP COLUMN export_format;');
        legacy.close();
        database = createDatabase(databasePath);
        database.returnCards([1]);
        database.close();
        database = createDatabase(databasePath);
        assert.equal(database.getCardsByIds([1])[0].status, 'available');
        assert.equal(database.getSaleCards(sale.id).cards[0].status, 'returned');
        assert.equal(database.getSaleCards(sale.id).sale.exportFormat, null);
        assert.equal(database.listSales()[0].count, 1);
        const nextSale = recordBulkSale(database, { quantity: 1, category: 'EV1', company: 'TXT buyer', saleDate: '2026-12-01', exportFormat: 'txt' });
        database.close();
        database = createDatabase(databasePath);
        assert.equal(database.getSaleCards(nextSale.sale.id).sale.exportFormat, 'txt');
      } finally {
        database?.close();
        fs.rmSync(directory, { recursive: true, force: true });
      }
    });
