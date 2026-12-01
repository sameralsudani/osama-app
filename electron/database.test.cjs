const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createDatabase } = require('./database.cjs');
const Database = require('better-sqlite3');

function withDatabase(run) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'card-inventory-'));
  const database = createDatabase(path.join(directory, 'test.sqlite'));
  try {
    run(database);
  } finally {
    database.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

test('imports valid cards, reports invalid rows, and skips duplicate serials', () => {
  withDatabase((database) => {
    const cards = [
      { serial: '12345678901', pin: '01234567890123', category: 'EV1' },
      { serial: '12345678901', pin: '11234567890123', category: 'EV1' },
      { serial: 'bad-serial', pin: '01234567890123', category: 'EV1' },
    ];

    assert.deepEqual(database.importCards(cards, { source: 'Test source' }), {
      inserted: 1,
      duplicates: 1,
      invalid: 1,
    });
    const result = database.listCards();
    assert.equal(result.total, 1);
    assert.equal(result.cards[0].cardId, 'CARD-00000001');
    assert.equal(result.cards[0].source, 'Test source');
  });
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
      { serial: '12345678902', pin: '11234567890123', category: 'EV2' },
    ]);
    assert.equal(inserted.inserted, 2);
    assert.deepEqual(database.listSales(), []);

    const sale = database.recordSale({
      cardIds: [1, 2],
      company: 'North Shop',
      source: 'Main supplier',
      saleDate: '2026-11-30',
    });

    assert.equal(sale.count, 2);
    assert.equal(database.listCards({ query: sale.fileNumber }).total, 2);
    assert.equal(database.listCards({ query: 'CARD-00000001' }).cards[0].status, 'sold');
    assert.equal(database.listSales({ fromDate: '2026-11-30', toDate: '2026-11-30' })[0].count, 2);
    assert.equal(database.getSaleCards(sale.id).cards.length, 2);
    assert.equal(database.getSaleCards(sale.id).cards[0].status, 'sold');
    assert.equal(database.getCardsByIds([1, 2]).length, 2);
    assert.throws(
      () => database.recordSale({ cardIds: [1], company: 'Another Shop', saleDate: '2026-11-30' }),
      /already been sold/
    );
    assert.equal(database.getDashboard().sold, 2);
  });
});

test('TXT and PDF sales log the chosen format for manual and bulk sales', () => {
  withDatabase((database) => {
    database.importCards(Array.from({ length: 4 }, (_, index) => ({
      serial: String(12345678000 + index), pin: '01234567890123', category: 'EV1',
    })));
    const metadata = { company: 'Company', source: 'Supplier', saleDate: '2026-11-30' };
    for (const [index, exportFormat] of ['txt', 'pdf'].entries()) {
      const manual = database.recordSale({ ...metadata, cardIds: [index * 2 + 1], exportFormat });
      const bulk = database.recordBulkSale({ ...metadata, category: 'EV1', quantity: 1, exportFormat });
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
    assert.throws(() => database.recordSale({ ...metadata, cardIds: [1] }), /Choose TXT or PDF/);
    assert.throws(() => database.recordBulkSale({ ...metadata, category: 'EV1', quantity: 1 }), /Choose TXT or PDF/);
    assert.equal(database.listSales().length, 0);
    assert.equal(database.getDashboard().available, 1);
  });
});

test('bulk sales select exactly the oldest available cards from one category and retain history', () => {
  withDatabase((database) => {
    database.importCards(Array.from({ length: 105 }, (_, index) => ({
      serial: String(12345678000 + index), pin: '01234567890123',
      category: index === 1 ? 'EV2' : 'EV1',
    })));
    database.recordSale({ cardIds: [1], company: 'Earlier buyer', saleDate: '2026-11-30' });
    const result = database.recordBulkSale({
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
    const resale = database.recordBulkSale({ quantity: 1, category: 'EV1', company: 'Resale buyer', saleDate: '2026-12-01' });
    assert.equal(resale.cards[0].id, 3);
    assert.equal(database.getSaleCards(result.sale.id).cards.find((card) => card.id === 3).status, 'returned');
  });
});

test('bulk sale validation and insufficient inventory leave cards and sales unchanged', () => {
  withDatabase((database) => {
    database.importCards([{ serial: '12345678901', pin: '01234567890123', category: 'EV1' }]);
    const sale = { quantity: 1, category: 'EV1', company: 'Buyer', saleDate: '2026-11-30' };
    for (const quantity of [0, -1, 1.5, '1', NaN, Number.MAX_SAFE_INTEGER + 1]) {
      assert.throws(() => database.recordBulkSale({ ...sale, quantity }), /positive whole number/);
    }
    assert.throws(() => database.recordBulkSale({ ...sale, category: '' }), /Select a card category/);
    assert.throws(() => database.recordBulkSale({ ...sale, quantity: 2 }), /Not enough available cards/);
    assert.throws(() => database.recordBulkSale({ ...sale, category: 'EV2' }), /Not enough available cards/);
    assert.throws(() => database.recordBulkSale({ ...sale, company: ' ' }), /Company name is required/);
    assert.throws(() => database.recordBulkSale({ ...sale, saleDate: '' }), /valid sale date/);
    assert.equal(database.listSales().length, 0);
    assert.equal(database.getDashboard().available, 1);
    database.recordBulkSale(sale);
    assert.throws(() => database.recordBulkSale(sale), /Not enough available cards/);
    assert.equal(database.listSales().length, 1);
  });
});

test('serial range preview is inclusive, numeric, sold-only and returns matches beyond the visible page', () => {
  withDatabase((database) => {
    database.importCards(Array.from({ length: 41 }, (_, index) => ({
      serial: String(9999999980 + index), pin: '01234567890123', category: 'EV1',
    })));
    const sale = database.recordSale({ cardIds: Array.from({ length: 40 }, (_, index) => index + 1), company: 'Buyer', saleDate: '2026-11-30' });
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

test('Card ID ranges include endpoints and exclude already returned or available cards', () => {
  withDatabase((database) => {
    database.importCards(Array.from({ length: 5 }, (_, index) => ({
      serial: String(12345678000 + index), pin: '01234567890123', category: 'EV1',
    })));
    database.recordSale({ cardIds: [1, 2, 3, 4], company: 'Buyer', saleDate: '2026-11-30' });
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
    const later = database.recordSale({ cardIds: [1], company: 'Later', saleDate: '2026-12-02' });
    const earlier = database.recordSale({ cardIds: [2, 3], company: 'Earlier', saleDate: '2026-12-01' });
    const outside = database.recordSale({ cardIds: [4], company: 'Outside', saleDate: '2026-12-03' });
    database.returnCard(3);
    const resale = database.recordSale({ cardIds: [3], company: 'Resale', saleDate: '2026-12-03' });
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

test('range return rejects a changed preview even when the same cards have been resold', () => {
  withDatabase((database) => {
    database.importCards([
      { serial: '12345678901', pin: '01234567890123', category: 'EV1' },
      { serial: '12345678902', pin: '01234567890123', category: 'EV1' },
    ]);
    const sale = database.recordSale({ cardIds: [1, 2], company: 'Buyer', saleDate: '2026-11-30' });
    const range = { type: 'cardId', from: 'CARD-00000001', to: 'CARD-00000002' };
    const preview = database.listCards({ returnRange: range });
    database.returnCard(1);
    assert.throws(() => database.returnCardsByRange({ range, matches: preview.returnMatches }), /changed.*Preview/);
    database.recordSale({ cardIds: [1], company: 'New buyer', saleDate: '2026-12-01' });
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
    const first = database.recordSale({ cardIds: [1, 2], company: 'First buyer', saleDate: '2026-11-30', exportFormat: 'txt' });
    const second = database.recordSale({ cardIds: [3, 4], company: 'Second buyer', saleDate: '2026-11-30', exportFormat: 'pdf' });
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
    const sale = database.recordSale({ cardIds: [1, 2], company: 'Buyer', saleDate: '2026-11-30' });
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
      withDatabase((database) => {
        database.importCards([
          { serial: '12345678901', pin: '01234567890123', category: 'EV1' },
          { serial: '12345678902', pin: '11234567890123', category: 'EV2' },
        ]);
        assert.throws(() => database.returnCard(1), /Only sold cards/);
        assert.throws(() => database.returnCard(999), /Card not found/);
        assert.throws(() => database.returnCard('1'), /Invalid card ID/);
        const sale = database.recordSale({ cardIds: [1, 2], company: 'Original buyer', saleDate: '2026-11-30' });
        database.returnCard(1);
        assert.throws(() => database.returnCard(1), /Only sold cards/);
        assert.equal(database.getCardsByIds([1])[0].status, 'available');
        assert.equal(database.getCardsByIds([1])[0].saleId, null);
        assert.equal(database.getDashboard().sold, 1);
        assert.equal(database.listSales()[0].count, 2);
        const returned = database.getSaleCards(sale.id).cards.find((card) => card.id === 1);
        assert.equal(returned.status, 'returned');
        assert.ok(returned.returnedAt);
        const nextSale = database.recordSale({ cardIds: [1], company: 'Next buyer', saleDate: '2026-12-01' });
        assert.equal(database.getSaleCards(sale.id).cards.find((card) => card.id === 1).status, 'returned');
        assert.equal(database.getSaleCards(nextSale.id).cards[0].status, 'sold');
        assert.equal(database.listCards({ query: sale.fileNumber }).total, 2);
      });
    });

    test('migrates existing sold cards into persistent sale history', () => {
      const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'card-history-'));
      const databasePath = path.join(directory, 'test.sqlite');
      let database;
      try {
        database = createDatabase(databasePath);
        database.importCards([{ serial: '12345678901', pin: '01234567890123', category: 'EV1' }]);
        const sale = database.recordSale({ cardIds: [1], company: 'Existing buyer', saleDate: '2026-11-30' });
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
        const nextSale = database.recordBulkSale({ quantity: 1, category: 'EV1', company: 'TXT buyer', saleDate: '2026-12-01', exportFormat: 'txt' });
        database.close();
        database = createDatabase(databasePath);
        assert.equal(database.getSaleCards(nextSale.sale.id).sale.exportFormat, 'txt');
      } finally {
        database?.close();
        fs.rmSync(directory, { recursive: true, force: true });
      }
    });
