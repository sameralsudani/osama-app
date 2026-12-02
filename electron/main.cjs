const { app, BrowserWindow, dialog, ipcMain } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const { createDatabase } = require('./database.cjs');

let mainWindow;
let database;

const escapeHtml = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]);

function createWindow() {
  const iconPath = path.join(
    __dirname,
    '..',
    app.isPackaged ? 'dist' : 'public',
    'app-icon.png'
  );
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 940,
    minWidth: 1050,
    minHeight: 700,
    backgroundColor: '#f5f7fb',
    title: 'Card Inventory',
    icon: iconPath,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  if (app.isPackaged) {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  } else {
    mainWindow.loadURL('http://127.0.0.1:5173');
  }
}

function registerHandlers() {
  ipcMain.handle('cards:dashboard', () => database.getDashboard());
  ipcMain.handle('cards:list', (_event, filters) => database.listCards(filters));
  ipcMain.handle('cards:by-ids', (_event, ids) => database.getCardsByIds(ids));
  ipcMain.handle('cards:reserve-batch-number', () => database.reserveBatchNumber());
  ipcMain.handle('cards:import', (_event, cards, metadata) =>
    database.importCards(cards, metadata)
  );
  ipcMain.handle('cards:sell', (_event, sale) => database.recordSale(sale));
  ipcMain.handle('cards:bulk-sell', (_event, sale) => database.recordBulkSale(sale));
  ipcMain.handle('cards:return', (_event, cardId) => database.returnCard(cardId));
  ipcMain.handle('cards:bulk-return', (_event, cardIds) => database.returnCards(cardIds));
  ipcMain.handle('cards:return-range', (_event, request) => database.returnCardsByRange(request));
  ipcMain.handle('sales:list', (_event, filters) => database.listSales(filters));
  ipcMain.handle('sales:cards', (_event, saleId) => database.getSaleCards(saleId));
  ipcMain.handle('orders:list', (_event, filters) => database.listOrders(filters));
  ipcMain.handle('orders:create', (_event, order) => database.createOrder(order));
  ipcMain.handle('orders:cancel', (_event, orderId) => database.cancelOrder(orderId));
  ipcMain.handle('orders:fulfill', (_event, orderId, cards) => database.fulfillOrder(orderId, cards));
  ipcMain.handle('suppliers:list', () => database.listSuppliers());
  ipcMain.handle('suppliers:save', (_event, supplier) => database.saveSupplier(supplier));
  ipcMain.handle('suppliers:set-active', (_event, supplierId, active) => database.setSupplierActive(supplierId, active));

  ipcMain.handle('files:save', async (_event, { fileName, extension, data }) => {
    const result = await dialog.showSaveDialog(mainWindow, {
      defaultPath: path.basename(fileName),
      filters: [{ name: extension.toUpperCase(), extensions: [extension] }],
    });
    if (result.canceled || !result.filePath) return { canceled: true };
    await fs.writeFile(result.filePath, Buffer.from(data, 'base64'));
    return { canceled: false, filePath: result.filePath };
  });

  ipcMain.handle('files:save-pdf', async (_event, { fileName, title, sale, cards, language }) => {
    if (!Array.isArray(cards) || !cards.length) {
      throw new Error('There are no cards to export.');
    }

    const isEnglish = language === 'en';
    const direction = isEnglish ? 'ltr' : 'rtl';
    const labels = isEnglish
      ? {
          serial: 'SERIAL NUMBER',
          pin: 'PIN',
          expiration: 'EXPIRATION',
          batch: 'BATCH',
          supplier: 'SUPPLIER',
          company: 'Company',
          saleSupplier: 'Sale supplier',
          date: 'Date',
          printId: 'Print ID',
          quantity: 'Cards',
          fallbackTitle: 'Card list',
        }
      : {
          serial: 'الرقم التسلسلي',
          pin: 'PIN',
          expiration: 'تاريخ الانتهاء',
          batch: 'الدفعة',
          supplier: 'المورد',
          company: 'الشركة',
          saleSupplier: 'مورد البيع',
          date: 'التاريخ',
          printId: 'رقم الطباعة',
          quantity: 'الكمية',
          fallbackTitle: 'قائمة البطاقات',
        };
    const rows = cards.map((card) => `
      <article class="card">
        <div class="brand">CARD INVENTORY <span>${escapeHtml(card.cardId)}</span></div>
        <div class="category">${escapeHtml(card.category)}</div>
        <div class="details">
          <div><small>${labels.serial}</small><strong>${escapeHtml(card.serial)}</strong></div>
          <div><small>${labels.pin}</small><strong>${escapeHtml(card.pin)}</strong></div>
          <div><small>${labels.expiration}</small><strong>${escapeHtml(card.expiresOn || '—')}</strong></div>
          <div><small>${labels.batch}</small><strong>${escapeHtml(card.batch || '—')}</strong></div>
          <div><small>${labels.supplier}</small><strong>${escapeHtml(card.supplier || '—')}</strong></div>
        </div>
      </article>
    `).join('');
    const saleDetails = sale ? `
      <p class="meta">${labels.company}: ${escapeHtml(sale.company)} &nbsp; | &nbsp; ${labels.saleSupplier}: ${escapeHtml(sale.source || '—')}
        &nbsp; | &nbsp; ${labels.date}: ${escapeHtml(sale.saleDate)} &nbsp; | &nbsp; ${labels.printId}: ${escapeHtml(sale.fileNumber)}
        &nbsp; | &nbsp; ${labels.quantity}: ${cards.length}</p>
    ` : '';
    const html = `<!doctype html><html lang="${isEnglish ? 'en' : 'ar'}" dir="${direction}"><meta charset="utf-8">
      <style>
        *{box-sizing:border-box}body{font-family:Arial,sans-serif;color:#14213d;padding:24px;direction:${direction}}
        h1{font-size:20px;margin:0 0 8px}.meta{font-size:11px;color:#667085;margin:0 0 18px}
        .grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}
        .card{border:1px solid #d8deea;border-radius:12px;padding:14px;break-inside:avoid}
        .brand{font-size:10px;font-weight:bold;color:#6b7280;display:flex;justify-content:space-between}
        .category{font-size:18px;font-weight:bold;color:#6246a5;margin:12px 0}
        .details{display:grid;gap:8px}.details div{display:flex;justify-content:space-between;gap:12px}
        small{font-size:9px;color:#667085;text-align:start}strong{font-size:11px;direction:ltr}
      </style><h1>${escapeHtml(title || labels.fallbackTitle)}</h1>${saleDetails}<section class="grid">${rows}</section></html>`;

    const result = await dialog.showSaveDialog(mainWindow, {
      defaultPath: path.basename(fileName),
      filters: [{ name: 'PDF', extensions: ['pdf'] }],
    });
    if (result.canceled || !result.filePath) return { canceled: true };

    const pdfWindow = new BrowserWindow({
      show: false,
      webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
    });
    try {
      await pdfWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
      const buffer = await pdfWindow.webContents.printToPDF({
        printBackground: true,
        pageSize: 'A4',
        margins: { top: 0.35, bottom: 0.35, left: 0.35, right: 0.35 },
      });
      await fs.writeFile(result.filePath, buffer);
    } finally {
      pdfWindow.destroy();
    }
    return { canceled: false, filePath: result.filePath };
  });
}

app.whenReady().then(() => {
  app.setName('Card Inventory');
  if (!app.isPackaged && process.platform === 'darwin') {
    app.dock.setIcon(path.join(__dirname, '..', 'public', 'app-icon.png'));
  }
  database = createDatabase(path.join(app.getPath('userData'), 'cards.sqlite'));
  registerHandlers();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', () => database?.close());
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
