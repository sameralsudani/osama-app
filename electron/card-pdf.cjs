const escapeHtml = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]);

function buildCardPdfHtml({ title, sale, cards, language }) {
  const isEnglish = language === 'en';
  const direction = isEnglish ? 'ltr' : 'rtl';
  const labels = isEnglish
    ? {
        amount: 'Amount', pin: 'Pin Code', serial: 'Serial', expiration: 'Expiry',
        cardId: 'Card ID', batch: 'Batch', supplier: 'Supplier', company: 'Company',
        saleSupplier: 'Sale supplier', date: 'Date', printId: 'Print ID', quantity: 'Cards',
        fallbackTitle: 'Card list',
      }
    : {
        amount: 'الفئة', pin: 'رمز PIN', serial: 'الرقم التسلسلي', expiration: 'تاريخ الانتهاء',
        cardId: 'معرّف البطاقة', batch: 'الدفعة', supplier: 'المورد', company: 'الشركة',
        saleSupplier: 'مورد البيع', date: 'التاريخ', printId: 'رقم الطباعة', quantity: 'الكمية',
        fallbackTitle: 'قائمة البطاقات',
      };
  const detail = (label, value, ltr = false) =>
    `<div>${label}: <span${ltr ? ' dir="ltr"' : ' dir="auto"'}>${escapeHtml(value || '—')}</span></div>`;
  const rows = cards.map((card) => `
    <article class="receipt">
      <header>
        <div class="brand">CARD INVENTORY</div>
        <div class="title">${escapeHtml(title || labels.fallbackTitle)}</div>
      </header>
      <div class="amount">${labels.amount}<br><strong dir="auto">${escapeHtml(card.category)}</strong></div>
      <div class="pin-label">${labels.pin}</div>
      <div class="pin" dir="ltr">${escapeHtml(card.pin)}</div>
      <div class="details">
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
  `).join('');
  return `<!doctype html><html lang="${isEnglish ? 'en' : 'ar'}" dir="${direction}"><head><meta charset="utf-8">
    <style>
      @page { size: 53mm 100mm; margin: 0 }
      * { box-sizing: border-box }
      body { margin: 0; font-family: Arial, sans-serif; color: #000; direction: ${direction} }
      .receipt { width: 53mm; height: 100mm; padding: 2mm; overflow: hidden; break-after: page }
      .receipt:last-child { break-after: auto }
      header { text-align: center; border-bottom: 1px solid #000; padding-bottom: 2mm }
      .brand { font-size: 15px; font-weight: bold }
      .title { font-size: 9px; overflow-wrap: anywhere }
      .amount, .pin-label { text-align: center; font-size: 10px }
      .amount { padding-top: 2mm }
      .pin-label { padding-top: 1mm }
      .pin { text-align: center; font-size: 15px; font-weight: bold; letter-spacing: .3px; overflow-wrap: anywhere }
      .details { border-top: 1px solid #000; padding-top: 1mm; font-size: 9px; line-height: 1.25; overflow-wrap: anywhere }
      .details span { unicode-bidi: isolate }
    </style></head><body>${rows}</body></html>`;
}

module.exports = { buildCardPdfHtml };
