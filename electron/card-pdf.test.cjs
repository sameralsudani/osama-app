const assert = require('node:assert/strict');
const test = require('node:test');
const { buildCardPdfHtml } = require('./card-pdf.cjs');

test('receipt PDF preserves each card and sale identifier, full PIN and escaped metadata', () => {
  const cards = [
    { cardId: 'CARD-00000001', serial: '12345678901', pin: '01234567890123', category: 'EV5', expiresOn: '2028-10-31', batch: '20261201-001', supplier: 'A & B' },
    { cardId: 'CARD-00000002', serial: '12345678902', pin: '00034567890123', category: 'EV5' },
  ];
  const sale = { company: '<Buyer>', source: 'Seller', saleDate: '2026-12-01', fileNumber: 'P-20261201-00001' };
  const html = buildCardPdfHtml({ cards, sale, language: 'en', title: 'Sale' });
  assert.equal((html.match(/<article class="receipt">/g) || []).length, 2);
  for (const card of cards) {
    assert.ok(html.includes(card.cardId));
    assert.ok(html.includes(card.serial));
    assert.ok(html.includes(card.pin));
  }
  assert.ok(html.includes('A &amp; B'));
  assert.ok(html.includes('Company: <span dir="auto">&lt;Buyer&gt;</span>'));
  assert.ok(html.includes(`Print ID: <span dir="ltr">${sale.fileNumber}</span>`));
  assert.ok(!html.includes('Cards for '));
  assert.ok(html.includes(sale.saleDate));
  assert.ok(html.includes('20261201-001'));
  assert.ok(html.includes('2028-10-31'));
  assert.ok(html.includes('Expiry: <span dir="ltr">—</span>'));
});

test('receipts remain English with the reference logo when the app is in Arabic', () => {
  const html = buildCardPdfHtml({
    cards: [{ cardId: 'CARD-00000001', serial: '12345678901', pin: '01234567890123', category: 'EV5' }],
    language: 'ar',
  });

  assert.ok(html.includes('<html lang="en" dir="ltr">'));
  assert.ok(html.includes('data:image/png;base64,'));
  assert.ok(html.includes('aria-label="Asiacell"'));
  assert.ok(html.includes('Pin Code'));
  assert.ok(!html.includes('رمز PIN'));
  assert.ok(html.includes('<div class="pin" dir="ltr">01234567890123</div>'));
  assert.ok(html.includes('<span dir="ltr">CARD-00000001</span>'));
  assert.ok(!html.includes('رقم الطباعة'));
});

test('receipts show the category denomination without changing its code', () => {
  const html = buildCardPdfHtml({
    cards: [
      { category: 'EV10', cardId: 'CARD-00000001' },
      { category: 'EV50', cardId: 'CARD-00000002' },
      { category: 'Custom & plan', cardId: 'CARD-00000003' },
      { category: 'EVD1', cardId: 'CARD-00000004' },
    ],
  });
  assert.ok(html.includes('AsiaCell - 10000IQD'));
  assert.ok(html.includes('AsiaCell - 50000IQD'));
  assert.ok(html.includes('Category: <span dir="ltr">EV10</span>'));
  assert.ok(html.includes('Category: <span dir="ltr">Custom &amp; plan</span>'));
  assert.equal((html.match(/<strong dir="auto">Unavailable<\/strong>/g) || []).length, 2);
});
