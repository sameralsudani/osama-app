const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { Worker } = require('node:worker_threads');
const XLSX = require('xlsx');
const { createDatabase } = require('./database.cjs');
const { exportSalesHistory } = require('./sales-history-export.cjs');

test('streams filtered sales, including returned and resold cards, into separate Excel sheets', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'card-report-'));
  const databasePath = path.join(directory, 'cards.sqlite');
  const database = createDatabase(databasePath);
  try {
    database.importCards([
      { serial: '12345678901', pin: '01234567890123', category: 'EV1' },
      { serial: '12345678902', pin: '01234567890124', category: 'EV2' },
    ], { supplier: 'Card supplier' });
    const buyer = database.saveCompany({ name: '=Buyer _x0041_ & <Co>' });
    const first = database.recordSale({ cardIds: [1], companyId: buyer.id, saleDate: '2026-01-01' });
    const other = database.recordSale({ cardIds: [2], companyId: buyer.id, saleDate: '2026-01-01' });
    database.returnCard(1);
    const second = database.recordSale({ cardIds: [1], companyId: buyer.id, saleDate: '2026-02-01' });
    database.saveCategory({ code: 'EV1', label: 'Renamed category', isNew: false });
    const destination = path.join(directory, 'history.xlsx');
    const result = await exportSalesHistory(databasePath, destination, {
      saleIds: [first.id, second.id, other.id], category: 'EV1', columns: ['status', 'serial', 'number', 'supplier'],
    }, 1);
    assert.equal(result.count, 2);
    const workbook = XLSX.readFile(destination);
    assert.deepEqual(workbook.SheetNames, ['Sales', 'Sales 2']);
    const data = workbook.SheetNames.map((name) => XLSX.utils.sheet_to_json(workbook.Sheets[name], { header: 1 }));
    assert.deepEqual(data, [
      [['#', 'Serial number', 'Supplier', 'Status'], [1, '12345678901', 'Card supplier', 'Returned']],
      [['#', 'Serial number', 'Supplier', 'Status'], [2, '12345678901', 'Card supplier', 'Sold']],
    ]);
    assert.ok(!JSON.stringify(data).includes('01234567890123'));
    const renamed = path.join(directory, 'renamed.xlsx');
    await exportSalesHistory(databasePath, renamed, { saleIds: [first.id], category: '', columns: ['category', 'company'] });
    const renamedSheet = XLSX.readFile(renamed).Sheets.Sales;
    assert.equal(renamedSheet.A2.v, 'Renamed category');
    assert.equal(renamedSheet.B2.v, '=Buyer _x0041_ & <Co>');
    assert.equal(renamedSheet.B2.t, 's');
    const empty = await exportSalesHistory(databasePath, destination, {
      saleIds: [first.id], category: 'EV9', columns: ['serial'],
    });
    assert.equal(empty.empty, true);
    assert.deepEqual(XLSX.readFile(destination).SheetNames, ['Sales', 'Sales 2']);
    await assert.rejects(exportSalesHistory(databasePath, destination, {
      saleIds: [first.id], category: '', columns: ['pin'],
    }), /Invalid sales history/);
    const occupied = path.join(directory, 'occupied.tmp');
    fs.writeFileSync(occupied, 'leave unchanged');
    await assert.rejects(exportSalesHistory(databasePath, destination, {
      saleIds: [first.id], category: '', columns: ['serial'],
    }, 1, occupied), /EEXIST/);
    assert.equal(fs.readFileSync(occupied, 'utf8'), 'leave unchanged');
    fs.unlinkSync(occupied);
    const conflict = path.join(directory, 'conflict.xlsx');
    fs.mkdirSync(conflict);
    await assert.rejects(exportSalesHistory(databasePath, conflict, {
      saleIds: [first.id], category: '', columns: ['serial'],
    }));
    assert.deepEqual(fs.readdirSync(directory).filter((file) => file.endsWith('.tmp')), []);
  } finally {
    database.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('exports through an Electron worker without loading report rows into the renderer', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'card-report-worker-'));
  const databasePath = path.join(directory, 'cards.sqlite');
  const database = createDatabase(databasePath);
  try {
    database.importCards([{ serial: '12345678901', pin: '01234567890123', category: 'EV1' }]);
    const buyer = database.saveCompany({ name: 'Buyer' });
    const sale = database.recordSale({ cardIds: [1], companyId: buyer.id, saleDate: '2026-01-01' });
    const destination = path.join(directory, 'worker.xlsx');
    const worker = new Worker(path.join(__dirname, 'sales-history-worker.cjs'), {
      workerData: { databasePath, destination, request: { saleIds: [sale.id], category: '', columns: ['serial'] } },
    });
    const message = await new Promise((resolve, reject) => {
      worker.once('message', resolve);
      worker.once('error', reject);
      worker.once('exit', (code) => { if (code) reject(new Error(`Worker exited ${code}`)); });
    });
    assert.equal(message.error, undefined);
    assert.equal(message.result.count, 1);
    assert.equal(XLSX.readFile(destination).Sheets.Sales.A2.v, '12345678901');
  } finally {
    database.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
