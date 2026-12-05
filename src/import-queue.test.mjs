import test from 'node:test';
import assert from 'node:assert/strict';
import { getImportOrders, removeUploadedCategory, uploadImportOrders, withMissingExpirationDate } from './import-queue.js';

test('groups each category across files and keeps its batch and source files', () => {
  const files = [
    { id: 1, file: { name: 'one.csv' }, cards: [{ category: 'EV5', serial: 'a' }, { category: 'EV10', serial: 'b' }] },
    { id: 2, file: { name: 'two.csv' }, cards: [{ category: 'EV5', serial: 'c' }] },
  ];
  const batches = new Map([['EV5', { batchNumber: 'batch-1' }], ['EV10', { batchNumber: 'batch-2' }]]);
  const orders = getImportOrders(files, batches);
  assert.deepEqual(orders.map((order) => [order.category, order.batchNumber, order.cards.map((card) => card.serial), order.files]), [
    ['EV5', 'batch-1', ['a', 'c'], ['one.csv', 'two.csv']],
    ['EV10', 'batch-2', ['b'], ['one.csv']],
  ]);
  assert.deepEqual(getImportOrders(files.slice(1), batches)[0].files, ['two.csv']);
});

test('shows every distinct detected expiration date per category', () => {
  const files = [
    { id: 1, file: { name: 'one.csv' }, cards: [
      { category: 'EV5', expiresOn: '2028-12-31' },
      { category: 'EV5', expiresOn: '' },
      { category: 'EV10', expiresOn: '' },
    ] },
    { id: 2, file: { name: 'two.csv' }, cards: [
      { category: 'EV5', expiresOn: '2027-11-30' },
      { category: 'EV5', expiresOn: '2028-12-31' },
    ] },
  ];
  const orders = getImportOrders(files, new Map());
  assert.deepEqual(orders.find((order) => order.category === 'EV5').expirationDates, ['2027-11-30', '2028-12-31']);
  assert.deepEqual(orders.find((order) => order.category === 'EV10').expirationDates, []);
  assert.deepEqual(getImportOrders(files.slice(0, 1), new Map())[0].expirationDates, ['2028-12-31']);
});

test('removing an uploaded category retains other categories and file errors', () => {
  const files = [
    { id: 1, file: { name: 'one.csv' }, cards: [{ category: 'EV5' }, { category: 'EV10' }] },
    { id: 2, file: { name: 'two.csv' }, cards: [{ category: 'EV5' }] },
    { id: 3, file: { name: 'bad.csv' }, cards: [], errorMessage: 'Invalid file' },
  ];
  const remaining = removeUploadedCategory(files, 'EV5');
  assert.deepEqual(remaining.map((file) => file.id), [1, 3]);
  assert.deepEqual(remaining[0].cards, [{ category: 'EV10' }]);
  assert.equal(remaining[1].errorMessage, 'Invalid file');
});

test('marks grouped orders containing pasted cards for supplier validation', () => {
  const files = [
    { id: 1, kind: 'text', file: { name: 'one.txt' }, cards: [{ category: 'EV5' }, { category: 'EV10' }] },
    { id: 2, kind: 'paste', file: { name: 'Pasted content' }, cards: [{ category: 'EV5' }] },
  ];
  const orders = getImportOrders(files, new Map());
  assert.equal(orders.find((order) => order.category === 'EV5').hasPastedContent, true);
  assert.equal(orders.find((order) => order.category === 'EV10').hasPastedContent, false);
  assert.equal(getImportOrders(removeUploadedCategory(files, 'EV5'), new Map())[0].hasPastedContent, false);
});

test('requires a valid fallback date only for cards missing expiration', () => {
  const cards = [{ expiresOn: '2029-01-02' }, { expiresOn: '' }];
  assert.throws(() => withMissingExpirationDate(cards, ''), /expiration date/);
  assert.throws(() => withMissingExpirationDate(cards, '2028-02-30'), /expiration date/);
  assert.deepEqual(withMissingExpirationDate(cards, '2028-02-29'), [
    { expiresOn: '2029-01-02' }, { expiresOn: '2028-02-29' },
  ]);
  assert.deepEqual(cards, [{ expiresOn: '2029-01-02' }, { expiresOn: '' }]);
  assert.deepEqual(withMissingExpirationDate([cards[0]], ''), [cards[0]]);
});

test('uploads categories sequentially, reports each result and continues after failures', async () => {
  const orders = [{ category: 'EV5' }, { category: 'EV10' }, { category: 'EV15' }];
  const events = [];
  let releaseFirst;
  const first = new Promise((resolve) => { releaseFirst = resolve; });
  const run = uploadImportOrders(orders, async (order) => {
    events.push(`start:${order.category}`);
    if (order.category === 'EV5') await first;
    if (order.category === 'EV10') throw new Error('Import failed');
    return { inserted: 1, duplicates: 0, invalid: 0 };
  }, (order, status) => events.push(`${status.state}:${order.category}`));
  assert.deepEqual(events, ['pending:EV5', 'pending:EV10', 'pending:EV15', 'uploading:EV5', 'start:EV5']);
  releaseFirst();
  assert.equal(await run, 2);
  assert.deepEqual(events, [
    'pending:EV5', 'pending:EV10', 'pending:EV15',
    'uploading:EV5', 'start:EV5', 'completed:EV5',
    'uploading:EV10', 'start:EV10', 'failed:EV10',
    'uploading:EV15', 'start:EV15', 'completed:EV15',
  ]);
});

test('retrying failed categories does not re-upload categories already removed from the queue', async () => {
  const files = [{ id: 1, file: { name: 'cards.csv' }, cards: [
    { category: 'EV5' }, { category: 'EV10' },
  ] }];
  let remaining = files;
  const attempts = [];
  const statuses = new Map();
  const upload = async (order) => {
    attempts.push(order.category);
    if (order.category === 'EV10' && attempts.filter((category) => category === 'EV10').length === 1) {
      throw new Error('Retry needed');
    }
    remaining = removeUploadedCategory(remaining, order.category);
    return { inserted: 1, duplicates: 0, invalid: 0 };
  };
  const update = (order, status) => statuses.set(order.category, status);
  assert.equal(await uploadImportOrders(getImportOrders(remaining, new Map()), upload, update), 1);
  assert.equal(statuses.get('EV10').state, 'failed');
  assert.equal(statuses.get('EV10').error.message, 'Retry needed');
  assert.equal(await uploadImportOrders(getImportOrders(remaining, new Map()), upload, update), 1);
  assert.deepEqual(attempts, ['EV5', 'EV10', 'EV10']);
  assert.deepEqual(remaining, []);
});
