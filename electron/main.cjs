const { app, BrowserWindow, clipboard, dialog, ipcMain, safeStorage } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const { Worker } = require('node:worker_threads');
const { createDatabase } = require('./database.cjs');
const { createBackup, createVerifiedBackup, restoreBackup } = require('./backup.cjs');
const { createAutomaticBackupManager } = require('./automatic-backup.cjs');
const { buildCardPdfHtml } = require('./card-pdf.cjs');
const { formatCardTxt, formatLocalDateTime, txtFileName } = require('./card-txt.mjs');
const { createEncryptedZip } = require('./secure-zip.cjs');
const { createLocalAuth } = require('./local-auth.cjs');
const { createLicenseManager } = require('./license.cjs');
const { validateSalesHistoryRequest } = require('./sales-history-columns.mjs');

let mainWindow;
let database;
let backupInProgress = false;
let restoreInProgress = false;
let resetInProgress = false;
let activeOperations = 0;
let automaticBackup;
let automaticBackupTimer;
let nextAutomaticAttempt = 0;
let bulkExportInProgress = false;
let historyExportInProgress = false;
let localAuth;
let authenticated = false;
let windowSession = 0;
let license;

async function licenseStatus(activate = false) {
  try {
    return await (activate ? license.activate() : license.status());
  } catch (error) {
    console.error('Unable to access activation settings:', error);
    return { activated: false, blocked: true, reason: 'storage', expiresAt: null, error: error.message };
  }
}

async function requireLicense() {
  const status = await licenseStatus();
  if (status.blocked) {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('license:status', status);
    throw new Error('App access has expired or activation is unavailable. Reinstall the app or export your data.');
  }
}

function requireSecureStorage() {
  if (!safeStorage?.isEncryptionAvailable() ||
      (process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text')) {
    throw new Error('Secure PIN storage is unavailable on this computer.');
  }
}

function companyZipPin(companyId) {
  const encrypted = database.getCompanyZipPin(companyId);
  if (!encrypted) throw new Error('Set a ZIP PIN for this company before exporting.');
  requireSecureStorage();
  let pin;
  try {
    pin = safeStorage.decryptString(Buffer.from(encrypted, 'base64'));
  } catch (error) {
    throw new Error('Cannot unlock this company ZIP PIN. Edit the company and set it again.', { cause: error });
  }
  if (!/^[0-9]{6}$/.test(pin)) throw new Error('Cannot unlock this company ZIP PIN. Edit the company and set it again.');
  return pin;
}

function requireLogin() {
  if (!authenticated) throw new Error('Sign in before accessing app data.');
}

function publishAutomaticBackupStatus() {
  if (authenticated && mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('database:automatic-backup-status', automaticBackup.status());
  }
}

async function runAutomaticBackup() {
  if (backupInProgress || restoreInProgress || resetInProgress || activeOperations || Date.now() < nextAutomaticAttempt) return;
  backupInProgress = true;
  try {
    const operation = automaticBackup.run();
    publishAutomaticBackupStatus();
    await operation;
    nextAutomaticAttempt = 0;
  } catch (error) {
    console.error('Automatic database backup failed:', error);
    nextAutomaticAttempt = Date.now() + 15 * 60 * 1000;
  } finally {
    backupInProgress = false;
    publishAutomaticBackupStatus();
  }
}

async function withCardDocument({ title, sale, cards, language }, action) {
  if (!Array.isArray(cards) || !cards.length) throw new Error('There are no cards to export.');
  const categoryTags = Object.fromEntries(database.listCategories().map(({ code, label }) => [code, label]));
  const html = buildCardPdfHtml({ title, sale, cards, language, categoryTags });
  const printWindow = new BrowserWindow({
    show: false,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  try {
    await printWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    const hasOverflow = await printWindow.webContents.executeJavaScript(
      `Array.from(document.querySelectorAll('.receipt')).some((receipt) => receipt.scrollHeight > receipt.clientHeight || receipt.scrollWidth > receipt.clientWidth)`
    );
    if (hasOverflow) throw new Error('Card details are too long to fit on a receipt-sized PDF page.');
    return await action(printWindow);
  } finally {
    printWindow.destroy();
  }
}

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

  mainWindow.on('close', (event) => {
    if (restoreInProgress || resetInProgress || backupInProgress || bulkExportInProgress) event.preventDefault();
  });
  mainWindow.on('closed', () => { authenticated = false; windowSession += 1; });
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  if (app.isPackaged) {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  } else {
    mainWindow.loadURL('http://127.0.0.1:5173');
  }
}

function registerHandlers() {
  ipcMain.handle('app:version', () => app.getVersion());
  ipcMain.handle('auth:status', async () => ({ configured: await localAuth.configured(), authenticated }));
  ipcMain.handle('auth:prepare', () => localAuth.prepareSetup());
  const completeLogin = async (action) => {
    const session = windowSession;
    await action();
    if (session !== windowSession) throw new Error('The login window was closed. Sign in again.');
    authenticated = true;
    await licenseStatus(true);
  };
  ipcMain.handle('auth:setup', async (_event, password, code) => {
    await completeLogin(() => localAuth.setup(password, code));
  });
  ipcMain.handle('auth:login', async (_event, password) => {
    await completeLogin(() => localAuth.login(password));
  });
  ipcMain.handle('auth:recover', async (_event, code, password) => {
    await completeLogin(() => localAuth.recover(code, password));
  });
  ipcMain.handle('auth:logout', () => {
    requireLogin();
    if (activeOperations || backupInProgress || restoreInProgress || resetInProgress || bulkExportInProgress) {
      throw new Error('Wait for the current operation to finish before signing out.');
    }
    authenticated = false;
    windowSession += 1;
  });
  ipcMain.handle('clipboard:copy-identifier', (_event, identifier) => {
    requireLogin();
    if (typeof identifier !== 'string' || !identifier.trim()) throw new Error('Invalid identifier.');
    clipboard.writeText(identifier);
  });
  const handle = (channel, handler) => ipcMain.handle(channel, async (...args) => {
    requireLogin();
    if (restoreInProgress) throw new Error('A database restore is in progress.');
    if (resetInProgress) throw new Error('A database reset is in progress.');
    activeOperations += 1;
    try {
      if (!['license:status', 'license:export-data', 'database:backup',
        'database:automatic-backup-status', 'database:configure-automatic-backup'].includes(channel)) {
        await requireLicense();
      }
      return await handler(...args);
    } finally {
      activeOperations -= 1;
    }
  });
  handle('license:status', () => licenseStatus());
  handle('license:export-data', async () => {
    const selection = await dialog.showSaveDialog(mainWindow, {
      defaultPath: `CardFlow-data-${new Date().toISOString().slice(0, 10)}.json`,
      filters: [{ name: 'JSON data export', extensions: ['json'] }],
    });
    if (selection.canceled) return { canceled: true };
    if (!selection.filePath) throw new Error('Select an export file.');
    await fs.writeFile(selection.filePath, JSON.stringify(database.exportData(), null, 2), { mode: 0o600 });
    return { canceled: false, filePath: selection.filePath };
  });
  handle('cards:dashboard', () => database.getDashboard());
  handle('cards:list', (_event, filters) => database.listCards(filters));
  handle('cards:by-ids', (_event, ids) => database.getCardsByIds(ids));
  handle('cards:reserve-batch-number', () => database.reserveBatchNumber());
  handle('cards:import', (_event, cards, metadata) =>
    database.importCards(cards, metadata)
  );
  handle('cards:sell', (_event, sale) => database.recordSale(sale));
  handle('cards:bulk-sell', (_event, sale) => database.recordBulkSale(sale));
  handle('sales:bulk-export-zip', async (_event, request) => {
    if (bulkExportInProgress) throw new Error('A bulk export is already in progress.');
    const format = request?.format ?? 'zip';
    if (!['zip', 'txt-folder'].includes(format)) throw new Error('Invalid bulk export format.');
    const password = format === 'zip' ? companyZipPin(request?.companyId) : undefined;
    bulkExportInProgress = true;
    try {
      const selection = await dialog.showOpenDialog(mainWindow, { properties: ['openDirectory', 'createDirectory'] });
      if (selection.canceled) return { canceled: true };
      if (selection.filePaths.length !== 1) throw new Error('No export folder was selected.');
      const directory = selection.filePaths[0];
      const categoryLabels = Object.fromEntries(database.listCategories().map(({ code, label }) => [code, label]));
      const exportDate = new Date();
      const saleRequest = { ...request };
      delete saleRequest.password;
      delete saleRequest.format;
      const sales = database.recordBulkSales(saleRequest);
      const entries = [];
      const entryNames = new Set();
      const results = [];
      for (const { sale, cards } of sales) {
        const baseName = txtFileName(cards, sale.company, exportDate, categoryLabels);
        let fileName = baseName;
        for (let suffix = 1; entryNames.has(fileName.normalize('NFC').toLocaleLowerCase('en-US')); suffix += 1) {
          if (suffix > 9999) throw new Error('Unable to create unique TXT filenames for the ZIP archive.');
          fileName = `${baseName.slice(0, -4)}_${suffix}.txt`;
        }
        try {
          const contents = formatCardTxt(cards);
          entries.push({ name: fileName, contents, resultIndex: results.length });
          entryNames.add(fileName.normalize('NFC').toLocaleLowerCase('en-US'));
          results.push({ sale, fileName, cardIds: cards.map((card) => card.id) });
        } catch (error) {
          results.push({ sale, fileName, cardIds: cards.map((card) => card.id), error: error.message });
        }
      }
      if (!entries.length) throw new Error('No TXT files could be created for export.');
      if (format === 'txt-folder') {
        for (const entry of entries) {
          const baseName = entry.name;
          let suffix = 0;
          while (true) {
            const fileName = suffix ? `${baseName.slice(0, -4)}_${suffix}.txt` : baseName;
            try {
              await fs.writeFile(path.join(directory, fileName), entry.contents, { flag: 'wx' });
              results[entry.resultIndex].fileName = fileName;
              break;
            } catch (error) {
              if (error.code !== 'EEXIST' || suffix >= 9999) {
                results[entry.resultIndex].error = error.message;
                break;
              }
              suffix += 1;
            }
          }
        }
        return { canceled: false, directoryPath: directory, results };
      }
      const archiveBaseName = `CardFlow_Exports_${formatLocalDateTime(exportDate).replaceAll(' ', '_').replaceAll(':', '-')}.zip`;
      let archivePath;
      for (let suffix = 0; ; suffix += 1) {
        archivePath = path.join(directory, suffix ? `${archiveBaseName.slice(0, -4)}_${suffix}.zip` : archiveBaseName);
        try {
          await createEncryptedZip({ outputPath: archivePath, entries, password });
          break;
        } catch (error) {
          if (error.code !== 'EEXIST' || suffix >= 9999) throw error;
        }
      }
      return { canceled: false, archivePath, results };
    } finally {
      bulkExportInProgress = false;
    }
  });
  handle('cards:return', (_event, cardId) => database.returnCard(cardId));
  handle('cards:bulk-return', (_event, cardIds) => database.returnCards(cardIds));
  handle('cards:return-range', (_event, request) => database.returnCardsByRange(request));
  handle('sales:list', (_event, filters) => database.listSales(filters));
  handle('sales:cards', (_event, saleId) => database.getSaleCards(saleId));
  handle('sales:card-history', () => database.listSoldCardHistory());
  handle('sales:export-history', async (_event, request) => {
    validateSalesHistoryRequest(request);
    if (historyExportInProgress) throw new Error('A sales history export is already in progress.');
    historyExportInProgress = true;
    let temporary;
    let temporaryDirectory;
    try {
      if (!request.saleIds.length) return { empty: true };
      const selection = await dialog.showSaveDialog(mainWindow, {
        defaultPath: `CardFlow_sales_${new Date().toLocaleDateString('en-CA')}.xlsx`,
        filters: [{ name: 'Excel workbook', extensions: ['xlsx'] }],
      });
      if (selection.canceled) return { canceled: true };
      if (!selection.filePath) throw new Error('Select an export file.');
      if (path.extname(selection.filePath).toLowerCase() !== '.xlsx') throw new Error('Choose an .xlsx export file.');
      temporaryDirectory = await fs.mkdtemp(path.join(path.dirname(selection.filePath), '.cardflow-report-'));
      temporary = path.join(temporaryDirectory, 'report.xlsx');
      const result = await new Promise((resolve, reject) => {
        const worker = new Worker(path.join(__dirname, 'sales-history-worker.cjs'), {
          workerData: { databasePath: path.join(app.getPath('userData'), 'cards.sqlite'), destination: selection.filePath, temporary, request },
        });
        let response;
        worker.on('message', (message) => { response = message; });
        worker.once('error', reject);
        worker.once('exit', (code) => {
          if (code !== 0 || !response) reject(new Error(`Sales history export stopped unexpectedly (code ${code}).`));
          else if (response.error) reject(new Error(response.error));
          else resolve(response.result);
        });
      });
      return result.empty ? result : { canceled: false, filePath: selection.filePath };
    } finally {
      try {
        if (temporaryDirectory) {
          try {
            await fs.unlink(temporary);
          } catch (error) {
            if (error.code !== 'ENOENT') throw error;
          }
          await fs.rmdir(temporaryDirectory);
        }
      } finally {
        historyExportInProgress = false;
      }
    }
  });
  handle('orders:list', (_event, filters) => database.listOrders(filters));
  handle('orders:deletion-reports', () => database.listOrderDeletionReports());
  handle('orders:deletion-report', (_event, reportId) => database.getOrderDeletionReport(reportId));
  handle('orders:cards', (_event, orderId, pagination) => database.getOrderCards(orderId, pagination));
  handle('orders:delete-card', (_event, orderId, cardId) => database.deleteOrderCard(orderId, cardId));
  handle('orders:create', (_event, order) => database.createOrder(order));
  handle('orders:cancel', (_event, orderId) => database.cancelOrder(orderId));
  handle('orders:delete', (_event, orderId, expectedCardCount) => database.deleteOrder(orderId, expectedCardCount));
  handle('orders:fulfill', (_event, orderId, cards) => database.fulfillOrder(orderId, cards));
  handle('categories:list', () => database.listCategories());
  handle('categories:save', (_event, category) => database.saveCategory(category));
  handle('categories:set-deleted', (_event, code, deleted) => database.setCategoryDeleted(code, deleted));
  handle('companies:list', () => database.listCompanies());
  handle('companies:reveal-pin', (_event, companyId) => companyZipPin(companyId));
  handle('companies:save', (_event, company) => {
    const { id, name, pin } = company || {};
    const fields = { id, name };
    if (pin !== undefined && pin !== '') {
      if (typeof pin !== 'string' || !/^[0-9]{6}$/.test(pin)) throw new Error('The ZIP password must be exactly 6 digits.');
      requireSecureStorage();
      fields.encryptedZipPin = safeStorage.encryptString(pin).toString('base64');
    } else if (fields.id === undefined) {
      throw new Error('Set a ZIP PIN for this company before exporting.');
    }
    database.saveCompany(fields);
    return database.listCompanies();
  });
  handle('suppliers:list', () => database.listSuppliers());
  handle('suppliers:save', (_event, supplier) => database.saveSupplier(supplier));
  handle('suppliers:set-active', (_event, supplierId, active) => database.setSupplierActive(supplierId, active));

  handle('database:backup', async () => {
    if (backupInProgress) throw new Error('A database backup is already in progress.');
    backupInProgress = true;
    try {
      const result = await dialog.showOpenDialog(mainWindow, {
        properties: ['openDirectory', 'createDirectory'],
      });
      if (result.canceled) return { canceled: true };
      if (result.filePaths.length !== 1) throw new Error('No backup folder was selected.');
      const destination = await createBackup(database, result.filePaths[0]);
      return { canceled: false, filePath: destination };
    } finally {
      backupInProgress = false;
    }
  });

  handle('database:automatic-backup-status', () => automaticBackup.status());

  handle('database:configure-automatic-backup', async () => {
    if (backupInProgress) throw new Error('A database backup is already in progress.');
    backupInProgress = true;
    try {
      const selection = await dialog.showOpenDialog(mainWindow, {
        properties: ['openDirectory', 'createDirectory'],
        ...(automaticBackup.status().directory ? { defaultPath: automaticBackup.status().directory } : {}),
      });
      if (selection.canceled) return { canceled: true };
      if (selection.filePaths.length !== 1) throw new Error('No backup folder was selected.');
      await automaticBackup.configure(selection.filePaths[0]);
      const operation = automaticBackup.run();
      publishAutomaticBackupStatus();
      await operation;
      nextAutomaticAttempt = 0;
      return { canceled: false, status: automaticBackup.status() };
    } catch (error) {
      nextAutomaticAttempt = Date.now() + 15 * 60 * 1000;
      throw error;
    } finally {
      backupInProgress = false;
      publishAutomaticBackupStatus();
    }
  });

  ipcMain.handle('database:restore', async (_event, language) => {
    requireLogin();
    if (restoreInProgress) throw new Error('A database restore is already in progress.');
    if (resetInProgress) throw new Error('A database reset is in progress.');
    if (backupInProgress) throw new Error('Wait for the current database backup to finish.');
    if (activeOperations) throw new Error('Wait for the current operation to finish before restoring.');
    if (!['ar', 'en'].includes(language)) throw new Error('Invalid application language.');
    restoreInProgress = true;
    try {
      await requireLicense();
      const selection = await dialog.showOpenDialog(mainWindow, {
        properties: ['openFile'],
        filters: [{ name: 'SQLite', extensions: ['sqlite', 'db'] }],
      });
      if (selection.canceled) return { canceled: true };
      if (selection.filePaths.length !== 1) throw new Error('No backup file was selected.');
      const english = language === 'en';
      const confirmation = await dialog.showMessageBox(mainWindow, {
        type: 'warning',
        title: english ? 'Restore database' : 'استعادة قاعدة البيانات',
        message: english ? 'Replace the current data with this backup?' : 'هل تريد استبدال البيانات الحالية بهذه النسخة الاحتياطية؟',
        detail: english
          ? 'Changes made after the backup will no longer be in the active database. A safety backup of the current data will be saved first. The app will restart and any unuploaded files will be cleared.'
          : 'لن تبقى التغييرات التي أُجريت بعد النسخة الاحتياطية في قاعدة البيانات النشطة. ستُحفظ نسخة أمان من البيانات الحالية أولًا. سيُعاد تشغيل التطبيق وستُزال الملفات التي لم تُرفع.',
        buttons: english ? ['Cancel', 'Restore and restart'] : ['إلغاء', 'استعادة وإعادة التشغيل'],
        defaultId: 0,
        cancelId: 0,
        noLink: true,
      });
      if (confirmation.response !== 1) return { canceled: true };
      const databasePath = path.join(app.getPath('userData'), 'cards.sqlite');
      const result = await restoreBackup(database, databasePath, selection.filePaths[0], path.join(app.getPath('userData'), 'restore-safety-backups'));
      const cleanupWarning = result.incompleteCleanupPath
        ? (english ? `\nTemporary file cleanup failed; remove this file and its SQLite sidecars securely: ${result.incompleteCleanupPath}` : `\nتعذر حذف ملف مؤقت؛ احذف هذا الملف وملفات SQLite المرافقة له بأمان: ${result.incompleteCleanupPath}`)
        : '';
      const completionDetail = (english ? `Safety backup of your previous data: ${result.safetyPath}` : `نسخة أمان من البيانات السابقة: ${result.safetyPath}`) + cleanupWarning;
      try {
        await dialog.showMessageBox(mainWindow, {
          type: result.incompleteCleanupPath ? 'warning' : 'info',
          title: english ? 'Restore complete' : 'اكتملت الاستعادة',
          message: english ? 'The data was restored. The app will restart.' : 'تمت استعادة البيانات. سيُعاد تشغيل التطبيق.',
          detail: completionDetail,
          buttons: ['OK'],
        });
      } catch (error) {
        console.error('Restore succeeded but the completion dialog failed:', error);
        dialog.showErrorBox(english ? 'Restore complete' : 'اكتملت الاستعادة', completionDetail);
      }
      try {
        app.relaunch();
      } catch (error) {
        console.error('Restore succeeded but the app could not restart:', error);
        dialog.showErrorBox(english ? 'Restart required' : 'يلزم إعادة التشغيل',
          (english ? 'Data was restored, but the app could not restart. Close and reopen it.\n' : 'تمت استعادة البيانات، لكن تعذرت إعادة تشغيل التطبيق. أغلق التطبيق وافتحه مجددًا.\n') + completionDetail);
        mainWindow.reload();
        return { canceled: false };
      }
      try {
        database.close();
      } catch (error) {
        console.error('Restore succeeded but the database could not be closed cleanly:', error);
        dialog.showErrorBox(english ? 'Database close warning' : 'تحذير عند إغلاق قاعدة البيانات',
          (english ? 'The data was restored, but the database did not close cleanly. Verify the data after restart.\n' : 'تمت استعادة البيانات، لكن لم تُغلق قاعدة البيانات بشكل سليم. تحقق من البيانات بعد إعادة التشغيل.\n') + completionDetail);
      }
      database = null;
      app.exit(0);
      return { canceled: false };
    } finally {
      restoreInProgress = false;
    }
  });

  ipcMain.handle('database:reset', async (_event, language) => {
    requireLogin();
    if (resetInProgress) throw new Error('A database reset is already in progress.');
    if (restoreInProgress) throw new Error('A database restore is in progress.');
    if (backupInProgress) throw new Error('Wait for the current database backup to finish.');
    if (activeOperations) throw new Error('Wait for the current operation to finish before resetting.');
    if (!['ar', 'en'].includes(language)) throw new Error('Invalid application language.');
    resetInProgress = true;
    const english = language === 'en';
    try {
      await requireLicense();
      const confirmation = await dialog.showMessageBox(mainWindow, {
        type: 'warning',
        title: english ? 'Reset all data' : 'إعادة تعيين جميع البيانات',
        message: english ? 'Delete all cards, sales, orders, suppliers, companies, and category customizations?' : 'هل تريد حذف جميع البطاقات والمبيعات والطلبات والموردين والشركات وتخصيصات الفئات؟',
        detail: english
          ? 'This removes all current data. A verified safety backup will be saved first. Automatic backup settings and existing backups will be kept, and identifiers will continue from their current numbers. The app will reload and any unuploaded files will be cleared.'
          : 'سيُحذف كل البيانات الحالية. ستُحفظ نسخة أمان متحقق منها أولًا. ستبقى إعدادات النسخ التلقائي والنسخ الموجودة، وستستمر المعرّفات بأرقام جديدة. ستُعاد تحميل واجهة التطبيق وستُزال الملفات التي لم تُرفع.',
        buttons: english ? ['Cancel', 'Reset data and reload'] : ['إلغاء', 'إعادة التعيين وإعادة التحميل'],
        defaultId: 0,
        cancelId: 0,
        noLink: true,
      });
      if (confirmation.response !== 1) return { canceled: true };
      const databasePath = path.join(app.getPath('userData'), 'cards.sqlite');
      const safetyPath = await createVerifiedBackup(database, databasePath, path.join(app.getPath('userData'), 'reset-safety-backups'));
      try {
        database.resetData();
      } catch (error) {
        throw new Error(`Reset failed. The safety backup is saved at ${safetyPath}: ${error.message}`, { cause: error });
      }
      const completionDetail = english ? `Safety backup of your previous data: ${safetyPath}` : `نسخة أمان من البيانات السابقة: ${safetyPath}`;
      try {
        await dialog.showMessageBox(mainWindow, {
          type: 'info',
          title: english ? 'Reset complete' : 'اكتملت إعادة التعيين',
          message: english ? 'The data was reset. The app will reload.' : 'تمت إعادة تعيين البيانات. ستُعاد تحميل واجهة التطبيق.',
          detail: completionDetail,
          buttons: ['OK'],
        });
      } catch (error) {
        console.error('Reset succeeded but the completion dialog failed:', error);
        dialog.showErrorBox(english ? 'Reset complete' : 'اكتملت إعادة التعيين', completionDetail);
      }
      try {
        mainWindow.reload();
      } catch (error) {
        console.error('Reset succeeded but the app could not reload:', error);
        dialog.showErrorBox(english ? 'Restart required' : 'يلزم إعادة التشغيل',
          (english ? 'Data was reset, but the app could not reload. Close and reopen it.\n' : 'تمت إعادة تعيين البيانات، لكن تعذرت إعادة تحميل التطبيق. أغلق التطبيق وافتحه مجددًا.\n') + completionDetail);
      }
      return { canceled: false };
    } finally {
      resetInProgress = false;
    }
  });

  handle('files:save', async (_event, { fileName, extension, data }) => {
    const result = await dialog.showSaveDialog(mainWindow, {
      defaultPath: path.basename(fileName),
      filters: [{ name: extension.toUpperCase(), extensions: [extension] }],
    });
    if (result.canceled || !result.filePath) return { canceled: true };
    await fs.writeFile(result.filePath, Buffer.from(data, 'base64'));
    return { canceled: false, filePath: result.filePath };
  });

  handle('files:save-pdf', async (_event, { fileName, title, sale, cards, language }) => {
    if (!Array.isArray(cards) || !cards.length) {
      throw new Error('There are no cards to export.');
    }
    if (typeof cards[0].category !== 'string' || !cards[0].category.trim() ||
        cards.some((card) => card.category !== cards[0].category)) {
      throw new Error('Select cards from only one category.');
    }

    const result = await dialog.showSaveDialog(mainWindow, {
      defaultPath: path.basename(fileName),
      filters: [{ name: 'PDF', extensions: ['pdf'] }],
    });
    if (result.canceled || !result.filePath) return { canceled: true };

    await withCardDocument({ title, sale, cards, language }, async (pdfWindow) => {
      const buffer = await pdfWindow.webContents.printToPDF({
        printBackground: true,
        pageSize: { width: 53000, height: 100000 },
        margins: { top: 0, bottom: 0, left: 0, right: 0 },
        preferCSSPageSize: true,
      });
      await fs.writeFile(result.filePath, buffer);
    });
    return { canceled: false, filePath: result.filePath };
  });

  handle('sales:print', async (_event, saleId, language, category) => {
    if (!Number.isSafeInteger(saleId) || saleId < 1) throw new Error('Invalid sale ID.');
    if (!['ar', 'en'].includes(language)) throw new Error('Invalid application language.');
    const details = database.getSaleCards(saleId);
    if (!details?.sale?.fileNumber) throw new Error('Sale with a Print ID was not found.');
    const { sale } = details;
    if (category !== undefined && (typeof category !== 'string' || !category.trim())) {
      throw new Error('Select a category from this sale.');
    }
    const cards = category === undefined ? details.cards : details.cards.filter((card) => card.category === category);
    if (!cards.length) throw new Error('Select a category from this sale.');
    if (typeof cards[0].category !== 'string' || !cards[0].category.trim() ||
        cards.some((card) => card.category !== cards[0].category)) {
      throw new Error('Select cards from only one category.');
    }
    const title = language === 'en'
      ? `Cards for ${sale.company} — ${sale.fileNumber}`
      : `بطاقات ${sale.company} — ${sale.fileNumber}`;
    return withCardDocument({ title, sale, cards, language }, (printWindow) => new Promise((resolve, reject) => {
      printWindow.webContents.print({
        silent: false,
        printBackground: true,
        pageSize: { width: 53000, height: 100000 },
        margins: { marginType: 'none' },
      }, (success, reason) => {
        if (success) resolve({ canceled: false });
        else if (reason === 'Print job canceled') resolve({ canceled: true });
        else reject(new Error(reason || 'Printing failed.'));
      });
    }));
  });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
  app.whenReady().then(async () => {
    app.setName('Card Inventory');
    if (!app.isPackaged && process.platform === 'darwin') {
      app.dock.setIcon(path.join(__dirname, '..', 'public', 'app-icon.png'));
    }
    database = createDatabase(path.join(app.getPath('userData'), 'cards.sqlite'));
    localAuth = createLocalAuth(path.join(app.getPath('userData'), 'login.json'));
    license = createLicenseManager({
      filePath: path.join(app.getPath('userData'), 'activation.dat'),
      installationPath: app.isPackaged && process.platform === 'win32'
        ? path.join(process.resourcesPath, 'installation.dat') : null,
      storage: safeStorage,
    });
    automaticBackup = createAutomaticBackupManager(database, path.join(app.getPath('userData'), 'automatic-backup-settings.json'));
    try {
      await automaticBackup.load();
    } catch (error) {
      console.error('Unable to load automatic backup settings:', error);
    }
    registerHandlers();
    createWindow();
    void runAutomaticBackup();
    automaticBackupTimer = setInterval(() => { void runAutomaticBackup(); }, 60 * 1000);

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });
}

app.on('before-quit', (event) => {
  if (restoreInProgress || resetInProgress || backupInProgress || bulkExportInProgress || historyExportInProgress) {
    event.preventDefault();
    return;
  }
  clearInterval(automaticBackupTimer);
  database?.close();
});
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
