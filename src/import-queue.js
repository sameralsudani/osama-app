export function getImportOrders(files, batches) {
  const orders = new Map();
  for (const file of files) {
    for (const card of file.cards) {
      if (!orders.has(card.category)) {
        orders.set(card.category, {
          category: card.category,
          cards: [],
          files: new Map(),
          hasPastedContent: false,
          ...batches.get(card.category),
        });
      }
      const order = orders.get(card.category);
      order.cards.push(card);
      order.files.set(file.id, file.file.name);
      if (file.kind === 'paste') order.hasPastedContent = true;
    }
  }
  return [...orders.values()].map((order) => ({
    ...order,
    files: [...order.files.values()],
    expirationDates: [...new Set(order.cards.map((card) => card.expiresOn).filter(Boolean))].sort(),
  }));
}

export function removeUploadedCategory(files, category) {
  return files.map((file) => ({
    ...file,
    cards: file.cards.filter((card) => card.category !== category),
  })).filter((file) => file.cards.length || file.errorMessage);
}

export function withMissingExpirationDate(cards, expirationDate) {
  if (!cards.some((card) => !card.expiresOn)) return cards;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(expirationDate) ? new Date(`${expirationDate}T00:00:00Z`) : null;
  if (!date || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== expirationDate) {
    throw new Error('Enter an expiration date for cards without one.');
  }
  return cards.map((card) => card.expiresOn ? card : { ...card, expiresOn: expirationDate });
}

export async function uploadImportOrders(orders, upload, update) {
  for (const order of orders) update(order, { state: 'pending' });
  let succeeded = 0;
  for (const order of orders) {
    update(order, { state: 'uploading' });
    try {
      const result = await upload(order);
      succeeded += 1;
      update(order, { state: 'completed', result });
    } catch (error) {
      update(order, { state: 'failed', error });
    }
  }
  return succeeded;
}
