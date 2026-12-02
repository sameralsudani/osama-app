const fs = require('node:fs');
const path = require('node:path');
const categoryTags = require('./assets/category-tags.json');

const logo = fs.readFileSync(path.join(__dirname, 'assets', 'asiacell-logo.png')).toString('base64');

const escapeHtml = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]);

function buildCardPdfHtml({ sale, cards }) {
  const labels = {
    amount: 'Amount', category: 'Category', pin: 'Pin Code', serial: 'Serial', expiration: 'Expiry',
    cardId: 'Card ID', batch: 'Batch', supplier: 'Supplier', company: 'Company',
    saleSupplier: 'Sale supplier', date: 'Date', printId: 'Print ID', quantity: 'Cards',
  };
  const detail = (label, value, ltr = false) =>
    `<div>${label}: <span${ltr ? ' dir="ltr"' : ' dir="auto"'}>${escapeHtml(value || '—')}</span></div>`;
  const rows = cards.map((card) => {
    const tag = Object.hasOwn(categoryTags, card.category) ? categoryTags[card.category] : '';
    const amount = /^\d+IQD$/.test(tag) ? `AsiaCell - ${tag}` : 'Unavailable';
    return `
    <article class="receipt">
      <header>
        <div class="brand" role="img" aria-label="Asiacell"></div>
      </header>
      <div class="amount">${labels.amount}<br><strong dir="auto">${escapeHtml(amount)}</strong></div>
      <div class="pin-label">${labels.pin}</div>
      <div class="pin" dir="ltr">${escapeHtml(card.pin)}</div>
      <div class="details">
        ${detail(labels.category, card.category, true)}
        ${detail(labels.serial, card.serial, true)}
        ${detail(labels.expiration, card.expiresOn, true)}
        ${detail(labels.cardId, card.cardId, true)}
        ${detail(labels.batch, card.batch, true)}
        ${detail(labels.supplier, card.supplier)}
        ${sale ? [
          detail(labels.company, sale.company),
          detail(labels.saleSupplier, sale.source),
          detail(labels.date, sale.saleDate, true),
          detail(labels.printId, sale.fileNumber, true),
          detail(labels.quantity, cards.length, true),
        ].join('') : ''}
      </div>
    </article>
  `;
  }).join('');
  return `<!doctype html><html lang="en" dir="ltr"><head><meta charset="utf-8">
    <style>
      @page { size: 53mm 100mm; margin: 0 }
      * { box-sizing: border-box }
      body { margin: 0; font-family: Arial, sans-serif; color: #000; direction: ltr }
      .receipt { width: 53mm; height: 100mm; padding: 2mm; overflow: hidden; break-after: page }
      .receipt:last-child { break-after: auto }
      header { text-align: center; border-bottom: 1px solid #000; padding-bottom: 2mm }
      .brand { width: 31mm; height: 14mm; margin: 0 auto; background: url("data:image/png;base64,${logo}") center / contain no-repeat }
      .amount, .pin-label { text-align: center; font-size: 10px }
      .amount { padding-top: 2mm }
      .pin-label { padding-top: 1mm }
      .pin { text-align: center; font-size: 15px; font-weight: bold; letter-spacing: .3px; overflow-wrap: anywhere }
      .details { border-top: 1px solid #000; padding-top: 1mm; font-size: 9px; line-height: 1.25; overflow-wrap: anywhere }
      .details span { unicode-bidi: isolate }
    </style></head><body>${rows}</body></html>`;
}

module.exports = { buildCardPdfHtml };
