const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('cardApp', {
  getDashboard: () => ipcRenderer.invoke('cards:dashboard'),
  listCards: (filters) => ipcRenderer.invoke('cards:list', filters),
  getCardsByIds: (ids) => ipcRenderer.invoke('cards:by-ids', ids),
  reserveBatchNumber: () => ipcRenderer.invoke('cards:reserve-batch-number'),
  importCards: (cards, metadata) =>
    ipcRenderer.invoke('cards:import', cards, metadata),
  recordSale: (sale) => ipcRenderer.invoke('cards:sell', sale),
  recordBulkSale: (sale) => ipcRenderer.invoke('cards:bulk-sell', sale),
  returnCard: (cardId) => ipcRenderer.invoke('cards:return', cardId),
  returnCards: (cardIds) => ipcRenderer.invoke('cards:bulk-return', cardIds),
  returnCardsByRange: (request) => ipcRenderer.invoke('cards:return-range', request),
  listSales: (filters) => ipcRenderer.invoke('sales:list', filters),
  getSaleCards: (saleId) => ipcRenderer.invoke('sales:cards', saleId),
  saveFile: (payload) => ipcRenderer.invoke('files:save', payload),
  savePdf: (payload) => ipcRenderer.invoke('files:save-pdf', payload),
});
