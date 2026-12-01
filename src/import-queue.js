export function getImportOrders(files, batches) {
  const orders = new Map();
  for (const file of files) {
    for (const card of file.cards) {
      if (!orders.has(card.category)) {
        orders.set(card.category, {
          category: card.category,
          cards: [],
          files: new Map(),
          ...batches.get(card.category),
        });
      }
      const order = orders.get(card.category);
      order.cards.push(card);
      order.files.set(file.id, file.file.name);
    }
  }
  return [...orders.values()].map((order) => ({
    ...order,
    files: [...order.files.values()],
  }));
}

export function removeUploadedCategory(files, category) {
  return files.map((file) => ({
    ...file,
    cards: file.cards.filter((card) => card.category !== category),
  })).filter((file) => file.cards.length || file.errorMessage);
}
