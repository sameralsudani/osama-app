export const SALES_HISTORY_COLUMNS = [
  { key: 'number', header: '#', value: (_card, index) => index + 1 },
  { key: 'serial', header: 'Serial number', value: (card) => card.serial },
  { key: 'category', header: 'Category', value: (card, _index, label) => label(card.category) },
  { key: 'cardId', header: 'Card ID', value: (card) => card.cardId },
  { key: 'printId', header: 'File/Print ID', value: (card) => card.printId },
  { key: 'saleDate', header: 'Sale date', value: (card) => card.saleDate },
  { key: 'company', header: 'Company', value: (card) => card.company || '' },
  { key: 'supplier', header: 'Supplier', value: (card) => card.supplier || '' },
  { key: 'exportFormat', header: 'Export format', value: (card) => card.exportFormat?.toUpperCase() || '' },
  { key: 'batch', header: 'Batch', value: (card) => card.batch || '' },
  { key: 'expiresOn', header: 'Expiry date', value: (card) => card.expiresOn || '' },
  { key: 'status', header: 'Status', value: (card) => card.status === 'returned' ? 'Returned' : 'Sold' },
  { key: 'returnedAt', header: 'Returned at', value: (card) => card.returnedAt || '' },
];

export function validateSalesHistoryRequest(request) {
  if (!request || !Array.isArray(request.saleIds) ||
      request.saleIds.some((id) => !Number.isSafeInteger(id) || id < 1) ||
      typeof request.category !== 'string' || !Array.isArray(request.columns) ||
      !request.columns.length || request.columns.some((key) => !SALES_HISTORY_COLUMNS.some((column) => column.key === key))) {
    throw new Error('Invalid sales history export request.');
  }
}
