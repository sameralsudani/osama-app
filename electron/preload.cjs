const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('cardApp', {
  getVersion: () => ipcRenderer.invoke('app:version'),
  getLoginStatus: () => ipcRenderer.invoke('auth:status'),
  prepareLoginSetup: () => ipcRenderer.invoke('auth:prepare'),
  setupLogin: (password, code) => ipcRenderer.invoke('auth:setup', password, code),
  login: (password) => ipcRenderer.invoke('auth:login', password),
  recoverLogin: (code, password) => ipcRenderer.invoke('auth:recover', code, password),
  logout: () => ipcRenderer.invoke('auth:logout'),
  getLicenseStatus: () => ipcRenderer.invoke('license:status'),
  exportLicenseData: () => ipcRenderer.invoke('license:export-data'),
  onLicenseStatus: (listener) => {
    const handler = (_event, status) => listener(status);
    ipcRenderer.on('license:status', handler);
    return () => ipcRenderer.removeListener('license:status', handler);
  },
  copyIdentifier: (identifier) => ipcRenderer.invoke('clipboard:copy-identifier', identifier),
  getDashboard: () => ipcRenderer.invoke('cards:dashboard'),
  listCards: (filters) => ipcRenderer.invoke('cards:list', filters),
  getCardsByIds: (ids) => ipcRenderer.invoke('cards:by-ids', ids),
  reserveBatchNumber: () => ipcRenderer.invoke('cards:reserve-batch-number'),
  importCards: (cards, metadata) =>
    ipcRenderer.invoke('cards:import', cards, metadata),
  recordSale: (sale) => ipcRenderer.invoke('cards:sell', sale),
  recordBulkSale: (sale) => ipcRenderer.invoke('cards:bulk-sell', sale),
  exportBulkSalesZip: (sales) => ipcRenderer.invoke('sales:bulk-export-zip', sales),
  returnCard: (cardId) => ipcRenderer.invoke('cards:return', cardId),
  returnCards: (cardIds) => ipcRenderer.invoke('cards:bulk-return', cardIds),
  returnCardsByRange: (request) => ipcRenderer.invoke('cards:return-range', request),
  listSales: (filters) => ipcRenderer.invoke('sales:list', filters),
  getSaleCards: (saleId) => ipcRenderer.invoke('sales:cards', saleId),
  listSoldCardHistory: () => ipcRenderer.invoke('sales:card-history'),
  exportSalesHistory: (request) => ipcRenderer.invoke('sales:export-history', request),
  listOrders: (filters) => ipcRenderer.invoke('orders:list', filters),
  listOrderDeletionReports: () => ipcRenderer.invoke('orders:deletion-reports'),
  getOrderDeletionReport: (reportId) => ipcRenderer.invoke('orders:deletion-report', reportId),
  getOrderCards: (orderId, pagination) => ipcRenderer.invoke('orders:cards', orderId, pagination),
  deleteOrderCard: (orderId, cardId) => ipcRenderer.invoke('orders:delete-card', orderId, cardId),
  createOrder: (order) => ipcRenderer.invoke('orders:create', order),
  cancelOrder: (orderId) => ipcRenderer.invoke('orders:cancel', orderId),
  deleteOrder: (orderId, expectedCardCount) => ipcRenderer.invoke('orders:delete', orderId, expectedCardCount),
  fulfillOrder: (orderId, cards) => ipcRenderer.invoke('orders:fulfill', orderId, cards),
  listCategories: () => ipcRenderer.invoke('categories:list'),
  saveCategory: (category) => ipcRenderer.invoke('categories:save', category),
  setCategoryDeleted: (code, deleted) => ipcRenderer.invoke('categories:set-deleted', code, deleted),
  listCompanies: () => ipcRenderer.invoke('companies:list'),
  revealCompanyPin: (companyId) => ipcRenderer.invoke('companies:reveal-pin', companyId),
  saveCompany: (company) => ipcRenderer.invoke('companies:save', company),
  listSuppliers: () => ipcRenderer.invoke('suppliers:list'),
  saveSupplier: (supplier) => ipcRenderer.invoke('suppliers:save', supplier),
  setSupplierActive: (supplierId, active) => ipcRenderer.invoke('suppliers:set-active', supplierId, active),
  backupDatabase: () => ipcRenderer.invoke('database:backup'),
  getAutomaticBackupStatus: () => ipcRenderer.invoke('database:automatic-backup-status'),
  configureAutomaticBackup: () => ipcRenderer.invoke('database:configure-automatic-backup'),
  onAutomaticBackupStatus: (listener) => {
    const handler = (_event, status) => listener(status);
    ipcRenderer.on('database:automatic-backup-status', handler);
    return () => ipcRenderer.removeListener('database:automatic-backup-status', handler);
  },
  restoreDatabase: (language) => ipcRenderer.invoke('database:restore', language),
  resetDatabase: (language) => ipcRenderer.invoke('database:reset', language),
  saveFile: (payload) => ipcRenderer.invoke('files:save', payload),
  savePdf: (payload) => ipcRenderer.invoke('files:save-pdf', payload),
  printSaleCategory: (saleId, language, category) => ipcRenderer.invoke('sales:print', saleId, language, category),
});
