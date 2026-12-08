export const formatLocalDateTime = (timestamp, periods = { am: 'AM', pm: 'PM' }) => {
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) throw new Error('Invalid order creation time.');
  const part = (value) => String(value).padStart(2, '0');
  const hour = date.getHours();
  return `${date.getFullYear()}-${part(date.getMonth() + 1)}-${part(date.getDate())} ${part(hour % 12 || 12)}:${part(date.getMinutes())}:${part(date.getSeconds())} ${hour < 12 ? periods.am : periods.pm}`;
};

export const filePart = (value) =>
  String(value || '').trim().replace(/[\\/:*?"<>|]/g, '-').replace(/\s+/g, '_') || 'cards';

export function txtFileName(cards, company, date, categoryLabels) {
  const categories = [...new Set(cards.map((card) =>
    (Object.hasOwn(categoryLabels, card.category) && categoryLabels[card.category]) || card.category))];
  const timestamp = formatLocalDateTime(date).replaceAll(' ', '_').replaceAll(':', '-');
  return [filePart(company), ...categories.map(filePart), cards.length, timestamp].join('_') + '.txt';
}

export const formatCardTxt = (cards) => cards.map((card) => {
  const serial = String(card.serial ?? '');
  const pin = String(card.pin ?? '');
  const expiresOn = String(card.expiresOn ?? '');
  if (!/^\d{10,11}$/.test(serial) || !/^\d{13,18}$/.test(pin) ||
      (expiresOn && !/^\d{4}-\d{2}-\d{2}$/.test(expiresOn))) {
    throw new Error('A card has an invalid serial, PIN, or expiration date for TXT export.');
  }
  return `${serial},${pin},${expiresOn}`;
}).join('\n');
