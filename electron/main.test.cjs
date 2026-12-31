const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const { createDatabase } = require('./database.cjs');
const { createBackup, restoreBackup } = require('./backup.cjs');
const Database = require('better-sqlite3');
const activationStorage = {
  isEncryptionAvailable: () => true,
  getSelectedStorageBackend: () => 'test',
  encryptString: (text) => Buffer.from(`protected:${text}`),
  decryptString: (value) => {
    if (!value.toString().startsWith('protected:')) throw new Error('Invalid protected data.');
    return value.toString().slice(10);
  },
};

async function configureLogin(handlers) {
  const code = await handlers.get('auth:prepare')();
  await handlers.get('auth:setup')(null, 'test password', code);
}

test('expiry permits backup/export and reinstalling restores access without changing data or login', async () => {
  const { createLicenseManager } = require('./license.cjs');
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'card-license-ipc-'));
  const db = createDatabase(path.join(directory, 'cards.sqlite'));
  const start = Date.UTC(2026, 11, 26);
  let time = start;
  const installationPath = path.join(directory, 'installation.dat');
  const install = (installedAt) => fs.writeFileSync(installationPath, ((BigInt(installedAt) + 11644473600000n) * 10000n).toString(16).padStart(16, '0'));
  let resolveReady;
  const ready = new Promise((resolve) => { resolveReady = resolve; });
  const handlers = new Map();
  const messages = [];
  class Window {
    constructor() {
      this.webContents = { setWindowOpenHandler() {}, send: (...args) => messages.push(args) };
      resolveReady();
    }
    on() {}
    isDestroyed() { return false; }
    loadFile() {}
    reload() {}
    static getAllWindows() { return []; }
  }
  const mainPath = path.join(__dirname, 'main.cjs');
  const mainRequire = createRequire(mainPath);
  const electron = {
    app: { isPackaged: true, requestSingleInstanceLock: () => true, whenReady: () => Promise.resolve(),
      on() {}, setName() {}, getPath: () => directory },
    safeStorage: activationStorage,
    BrowserWindow: Window,
    ipcMain: { handle: (channel, handler) => handlers.set(channel, handler) },
    dialog: {
      showOpenDialog: async () => ({ canceled: false, filePaths: [directory] }),
      showSaveDialog: async (_window, options) => ({
        canceled: false,
        filePath: path.join(directory, options.filters[0].extensions[0] === 'xlsx' ? 'history.xlsx' : 'data.json'),
      }),
      showMessageBox: async () => ({ response: 1 }),
    },
  };
  try {
    install(start);
    db.importCards([{ serial: '12345678901', pin: '01234567890123', category: 'EV1' }]);
    const buyer = db.saveCompany({ name: 'Existing buyer' });
    const sale = db.recordSale({ cardIds: [1], companyId: buyer.id, saleDate: '2026-12-26' });
    const salesBeforeReinstall = db.listSales();
    const ordersBeforeReinstall = db.listOrders();
    vm.runInNewContext(fs.readFileSync(mainPath, 'utf8'), {
      require: (id) => {
        if (id === 'electron') return electron;
        if (id === './database.cjs') return { createDatabase: () => db };
        if (id === './license.cjs') return { createLicenseManager: (options) =>
          createLicenseManager({ ...options, installationPath, now: () => time }) };
        return mainRequire(id);
      },
      __dirname, process, Buffer, console, setInterval: () => 1, clearInterval() {},
    }, { filename: mainPath });
    await ready;
    await assert.rejects(handlers.get('license:status')(null), /Sign in/);
    await configureLogin(handlers);
    const loginBeforeReinstall = fs.readFileSync(path.join(directory, 'login.json'));
    const active = await handlers.get('license:status')(null);
    assert.equal(active.blocked, false);
    assert.equal((await handlers.get('cards:dashboard')(null)).total, 1);
    const report = await handlers.get('sales:export-history')(null, { saleIds: [sale.id], category: '', columns: ['serial'] });
    assert.equal(report.canceled, false);
    assert.equal(require('xlsx').readFile(report.filePath).Sheets.Sales.A2.v, '12345678901');
    time = start + 30 * 24 * 60 * 60 * 1000;
    await assert.rejects(handlers.get('cards:dashboard')(null), /expired/);
    await assert.rejects(handlers.get('cards:import')(null, [], {}), /expired/);
    await assert.rejects(handlers.get('sales:export-history')(null, { saleIds: [sale.id], category: '', columns: ['serial'] }), /expired/);
    await assert.rejects(handlers.get('database:restore')(null, 'en'), /expired/);
    await assert.rejects(handlers.get('database:reset')(null, 'en'), /expired/);
    assert.equal((await handlers.get('license:status')(null)).reason, 'expired');
    assert.ok(messages.some(([channel, status]) => channel === 'license:status' && status.blocked));
    const backup = await handlers.get('database:backup')(null);
    assert.ok(fs.existsSync(backup.filePath));
    const exported = await handlers.get('license:export-data')(null);
    assert.equal(JSON.parse(fs.readFileSync(exported.filePath, 'utf8')).cards[0].serial, '12345678901');
    assert.equal(handlers.has('license:renew'), false);
    install(time);
    const reinstalled = await handlers.get('license:status')(null);
    assert.equal(reinstalled.blocked, false);
    assert.equal(Date.parse(reinstalled.expiresAt), time + 30 * 24 * 60 * 60 * 1000);
    assert.equal((await handlers.get('auth:status')()).authenticated, true);
    assert.ok(fs.readFileSync(path.join(directory, 'login.json')).equals(loginBeforeReinstall));
    await handlers.get('auth:login')(null, 'test password');
    assert.equal((await handlers.get('cards:dashboard')(null)).total, 1);
    assert.equal(db.listCards().cards[0].pin, '01234567890123');
    assert.deepEqual(db.listSales(), salesBeforeReinstall);
    assert.deepEqual(db.listOrders(), ordersBeforeReinstall);
    assert.equal(db.listCompanies()[0].name, 'Existing buyer');
    await handlers.get('database:reset')(null, 'en');
    assert.equal((await handlers.get('license:status')(null)).expiresAt, reinstalled.expiresAt);
    assert.equal(db.getDashboard().total, 0);
  } finally {
    db.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('restore IPC cancels safely, blocks conflicting operations, and restarts after success', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'card-restore-ipc-'));
  const databasePath = path.join(directory, 'cards.sqlite');
  let seed = createDatabase(databasePath);
  let reopened;
  try {
    seed.importCards([{ serial: '12345678901', pin: '01234567890123', category: 'EV5' }]);
    const backupPath = await createBackup(seed, directory);
    seed.importCards([{ serial: '12345678902', pin: '01234567890124', category: 'EV2' }]);
    seed.close();
    seed = null;

    const handlers = new Map();
    const dialogs = [];
    let openDialog;
    let confirmation = 0;
    let relaunches = 0;
    let exits = 0;
    let copiedIdentifier;
    let clipboardError;
    let resolveReady;
    const windowEvents = new Map();
    const ready = new Promise((resolve) => { resolveReady = resolve; });
    class Window {
      constructor() {
        this.webContents = { setWindowOpenHandler() {}, send() {} };
        resolveReady();
      }
      on(name, handler) { windowEvents.set(name, handler); }
      isDestroyed() { return false; }
      loadFile() {}
      static getAllWindows() { return []; }
    }
    const app = {
      isPackaged: true,
      requestSingleInstanceLock: () => true,
      whenReady: () => Promise.resolve(),
      on() {},
      setName() {},
      getVersion: () => '0.1.2-test',
      getPath: () => directory,
      relaunch: () => { relaunches += 1; },
      exit: () => { exits += 1; },
    };
    const electron = {
      app,
      safeStorage: activationStorage,
      BrowserWindow: Window,
      ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
      clipboard: { writeText: (value) => {
        if (clipboardError) throw clipboardError;
        copiedIdentifier = value;
      } },
      dialog: {
        showOpenDialog: () => openDialog(),
        showMessageBox: async (_window, options) => {
          dialogs.push(options);
          return { response: options.type === 'warning' && options.buttons.length === 2 ? confirmation : 0 };
        },
        showErrorBox: (_title, message) => { throw new Error(message); },
      },
    };
    const mainPath = path.join(__dirname, 'main.cjs');
    const mainRequire = createRequire(mainPath);
    const context = {
      require: (id) => id === 'electron' ? electron : mainRequire(id),
      __dirname, process, Buffer, console, setInterval: () => 1, clearInterval() {},
    };
    vm.runInNewContext(fs.readFileSync(mainPath, 'utf8'), context, { filename: mainPath });
    await ready;
    await new Promise((resolve) => setImmediate(resolve));
    await assert.rejects(handlers.get('cards:dashboard')(null), /Sign in/);
    await assert.rejects(handlers.get('database:restore')(null, 'en'), /Sign in/);
    assert.throws(() => handlers.get('clipboard:copy-identifier')(null, 'CARD-1'), /Sign in/);
    await configureLogin(handlers);
    windowEvents.get('closed')();
    await assert.rejects(handlers.get('cards:dashboard')(null), /Sign in/);
    await assert.rejects(handlers.get('auth:login')(null, 'wrong password'), /Incorrect/);
    await handlers.get('auth:login')(null, 'test password');
    assert.equal((await handlers.get('cards:dashboard')(null)).total, 2);
    handlers.get('auth:logout')();
    await assert.rejects(handlers.get('cards:dashboard')(null), /Sign in/);
    await assert.rejects(handlers.get('database:reset')(null, 'en'), /Sign in/);
    await handlers.get('auth:login')(null, 'test password');
    assert.equal(await handlers.get('app:version')(), '0.1.2-test');
    const copyIdentifier = handlers.get('clipboard:copy-identifier');
    copyIdentifier(null, '000012345678901');
    assert.equal(copiedIdentifier, '000012345678901');
    assert.throws(() => copyIdentifier(null, ''), /Invalid identifier/);
    assert.throws(() => copyIdentifier(null, 123), /Invalid identifier/);
    clipboardError = new Error('Clipboard unavailable');
    assert.throws(() => copyIdentifier(null, 'CARD-001'), /Clipboard unavailable/);
    clipboardError = null;
    const pendingOrder = await handlers.get('orders:create')(null, {
      company: 'Supplier', category: 'EV10', quantity: 1, orderDate: '2026-12-01',
    });

    const orderList = await handlers.get('orders:list')(null);
    assert.equal(orderList.find((order) => order.id === pendingOrder.id).linkedCardCount, 0);
    const importedOrder = orderList.find((order) => order.category === 'EV5');
    const orderCards = await handlers.get('orders:cards')(null, importedOrder.id, { query: '12345678901' });
    assert.equal(orderCards.total, 1);
    await assert.rejects(handlers.get('orders:delete-card')(null, importedOrder.id, orderCards.cards[0].id), /last card/);
    const deleted = await handlers.get('orders:delete')(null, pendingOrder.id, 0);
    assert.equal(deleted.deletedCards, 0);
    const [deletionReport] = await handlers.get('orders:deletion-reports')(null);
    assert.equal(deletionReport.orderId, pendingOrder.id);
    assert.equal(deletionReport.deletedCardCount, 0);
    const deletionDetails = await handlers.get('orders:deletion-report')(null, deletionReport.id);
    assert.deepEqual(deletionDetails.cards, []);
    const restore = handlers.get('database:restore');
    const configure = handlers.get('database:configure-automatic-backup');
    let cancelConfiguration;
    openDialog = () => new Promise((resolve) => { cancelConfiguration = resolve; });
    const configuring = configure(null);
    await assert.rejects(restore(null, 'en'), /current database backup/);
    assert.throws(() => handlers.get('auth:logout')(), /current operation/);
    cancelConfiguration({ canceled: true, filePaths: [] });
    assert.equal((await configuring).canceled, true);
    assert.equal((await handlers.get('database:automatic-backup-status')(null)).directory, null);
    openDialog = async () => ({ canceled: false, filePaths: [directory] });
    const configured = await configure(null);
    assert.equal(configured.canceled, false);
    assert.ok(fs.existsSync(configured.status.lastBackupPath));
    assert.equal(configured.status.directory, directory);
    let cancelPicker;
    let pickerOpened;
    const picker = new Promise((resolve) => { pickerOpened = resolve; });
    openDialog = () => new Promise((resolve) => { cancelPicker = resolve; pickerOpened(); });
    const pending = restore(null, 'en');
    await picker;
    await assert.rejects(handlers.get('cards:dashboard')(null), /restore is in progress/);
    await assert.rejects(restore(null, 'en'), /already in progress/);
    cancelPicker({ canceled: true, filePaths: [] });
    assert.equal((await pending).canceled, true);
    assert.equal((await handlers.get('cards:dashboard')(null)).total, 2);

    openDialog = async () => ({ canceled: false, filePaths: [backupPath] });
    assert.equal((await restore(null, 'en')).canceled, true);
    assert.equal((await handlers.get('cards:dashboard')(null)).total, 2);
    assert.equal(relaunches, 0);

    const activationBeforeRestore = await handlers.get('license:status')(null);
    confirmation = 1;
    assert.equal((await restore(null, 'en')).canceled, false);
    assert.equal(relaunches, 1);
    assert.equal(exits, 1);
    const activationAfterRestore = await handlers.get('license:status')(null);
    assert.equal(activationAfterRestore.installedAt, activationBeforeRestore.installedAt);
    assert.equal(activationAfterRestore.expiresAt, activationBeforeRestore.expiresAt);
    const safetyPath = fs.readdirSync(path.join(directory, 'restore-safety-backups'))
      .find((name) => name.endsWith('.sqlite'));
    assert.ok(safetyPath);
    assert.ok(dialogs.at(-1).detail.includes(safetyPath));
    reopened = createDatabase(databasePath);
    assert.equal(reopened.getDashboard().total, 1);
  } finally {
    seed?.close();
    reopened?.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('reset IPC requires confirmation and a verified backup, preserves settings, and reloads', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'card-reset-ipc-'));
  const databasePath = path.join(directory, 'cards.sqlite');
  let seed = createDatabase(databasePath);
  let reopened;
  let snapshot;
  try {
    seed.importCards([{ serial: '12345678901', pin: '01234567890123', category: 'EV5' }], { supplier: 'Supplier', batch: 'BATCH-1' });
    const company = seed.saveCompany({ name: 'Buyer' });
    const sale = seed.recordSale({ cardIds: [1], companyId: company.id, saleDate: '2026-12-01' });
    seed.close();
    seed = null;
    const handlers = new Map();
    const dialogs = [];
    let response = 0;
    let deferredConfirmation;
    let reloads = 0;
    const appEvents = new Map();
    let resolveReady;
    const ready = new Promise((resolve) => { resolveReady = resolve; });
    class Window {
      constructor() { this.webContents = { setWindowOpenHandler() {}, send() {} }; resolveReady(); }
      on() {}
      isDestroyed() { return false; }
      loadFile() {}
      reload() { reloads += 1; }
      static getAllWindows() { return []; }
    }
    const app = {
      isPackaged: true, requestSingleInstanceLock: () => true, whenReady: () => Promise.resolve(),
      on: (name, handler) => appEvents.set(name, handler), setName() {}, getPath: () => directory,
    };
    const electron = {
      app, BrowserWindow: Window,
      safeStorage: activationStorage,
      ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
      dialog: {
        showOpenDialog: async () => ({ canceled: false, filePaths: [directory] }),
        showMessageBox: async (_window, options) => {
          dialogs.push(options);
          if (options.type !== 'warning') return { response: 0 };
          if (deferredConfirmation) return new Promise((resolve) => { deferredConfirmation(resolve); });
          return { response };
        },
        showErrorBox: (_title, message) => { throw new Error(message); },
      },
    };
    const mainPath = path.join(__dirname, 'main.cjs');
    const mainRequire = createRequire(mainPath);
    vm.runInNewContext(fs.readFileSync(mainPath, 'utf8'), {
      require: (id) => id === 'electron' ? electron : mainRequire(id),
      __dirname, process, Buffer, console, setInterval: () => 1, clearInterval() {},
    }, { filename: mainPath });
    await ready;
    await new Promise((resolve) => setImmediate(resolve));
    await configureLogin(handlers);
    const configured = await handlers.get('database:configure-automatic-backup')(null);
    assert.equal(configured.status.directory, directory);
    const settingsPath = path.join(directory, 'automatic-backup-settings.json');
    const settingsBefore = fs.readFileSync(settingsPath, 'utf8');
    const automaticBackupPath = configured.status.lastBackupPath;
    const reset = handlers.get('database:reset');
    let finishConfirmation;
    let confirmationOpened;
    const opened = new Promise((resolve) => { confirmationOpened = resolve; });
    deferredConfirmation = (resolve) => { finishConfirmation = resolve; confirmationOpened(); };
    const pending = reset(null, 'en');
    await opened;
    assert.equal(dialogs.at(-1).defaultId, 0);
    assert.equal(dialogs.at(-1).cancelId, 0);
    await assert.rejects(handlers.get('cards:dashboard')(null), /reset is in progress/);
    await assert.rejects(handlers.get('database:restore')(null, 'en'), /reset is in progress/);
    await assert.rejects(reset(null, 'en'), /already in progress/);
    finishConfirmation({ response: 0 });
    assert.equal((await pending).canceled, true);
    assert.equal((await handlers.get('cards:dashboard')(null)).total, 1);
    assert.equal(fs.existsSync(path.join(directory, 'reset-safety-backups')), false);
    deferredConfirmation = null;
    response = 1;
    const safetyDirectory = path.join(directory, 'reset-safety-backups');
    fs.writeFileSync(safetyDirectory, 'not a directory');
    await assert.rejects(reset(null, 'en'));
    assert.equal((await handlers.get('cards:dashboard')(null)).total, 1);
    assert.equal(reloads, 0);
    fs.unlinkSync(safetyDirectory);
    assert.equal((await reset(null, 'en')).canceled, false);
    assert.equal(reloads, 1);
    const backupName = fs.readdirSync(safetyDirectory).find((name) => name.endsWith('.sqlite'));
    assert.ok(backupName);
    const safetyPath = path.join(safetyDirectory, backupName);
    assert.ok(dialogs.at(-1).detail.includes(safetyPath));
    snapshot = new Database(safetyPath, { readonly: true });
    assert.equal(snapshot.prepare('SELECT COUNT(*) AS count FROM cards').get().count, 1);
    assert.equal(snapshot.prepare('SELECT file_number FROM sales').get().file_number, sale.fileNumber);
    assert.equal(snapshot.prepare('SELECT COUNT(*) AS count FROM suppliers').get().count, 1);
    assert.equal(snapshot.pragma('integrity_check', { simple: true }), 'ok');
    assert.equal(fs.readFileSync(settingsPath, 'utf8'), settingsBefore);
    assert.ok(fs.existsSync(automaticBackupPath));
    assert.equal((await handlers.get('cards:dashboard')(null)).total, 0);
    appEvents.get('before-quit')({ preventDefault: () => { throw new Error('Unexpected shutdown block'); } });
    reopened = createDatabase(databasePath);
    assert.equal(reopened.getDashboard().total, 0);
    assert.equal(reopened.listSales().length, 0);
    assert.equal(reopened.listOrders().length, 0);
    assert.equal(reopened.listSuppliers().length, 0);
    await restoreBackup(reopened, databasePath, safetyPath, path.join(directory, 'restore-safety-backups'));
    assert.equal(reopened.getDashboard().total, 1);
    assert.equal(reopened.getSaleCards(sale.id).sale.fileNumber, sale.fileNumber);
  } finally {
    seed?.close();
    reopened?.close();
    snapshot?.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('batch exports cancel safely, validate stock atomically, and handle ZIP and TXT-folder outputs', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'card-multi-export-'));
  const database = createDatabase(path.join(directory, 'cards.sqlite'));
  try {
    database.importCards([
      { serial: '12345678901', pin: '01234567890123', category: 'EV1' },
      { serial: '12345678902', pin: '01234567890124', category: 'EV1' },
      { serial: '12345678903', pin: '01234567890125', category: 'EV1' },
      { serial: '12345678904', pin: '01234567890126', category: 'EV1' },
      { serial: '12345678905', pin: '01234567890127', category: 'EV2' },
      { serial: '12345678906', pin: '01234567890128', category: 'EV1' },
      { serial: '12345678907', pin: '01234567890129', category: 'EV2' },
      { serial: '12345678908', pin: '01234567890130', category: 'EV2' },
    ]);
    database.saveCategory({ code: 'EV1', label: 'Custom 1000', isNew: false });
    const company = database.saveCompany({ name: 'Buyer' });
    const handlers = new Map();
    const appEvents = new Map();
    let openDialog = async () => ({ canceled: true, filePaths: [] });
    let failArchive = false;
    let encryptionAvailable = true;
    let lastZipPassword;
    let lastDecryptedPin;
    let resolveReady;
    const ready = new Promise((resolve) => { resolveReady = resolve; });
    class Window {
      constructor() { this.webContents = { setWindowOpenHandler() {}, send() {} }; resolveReady(); }
      on() {}
      isDestroyed() { return false; }
      loadFile() {}
      static getAllWindows() { return []; }
    }
    const app = {
      isPackaged: true, requestSingleInstanceLock: () => true, whenReady: () => Promise.resolve(),
      on: (name, handler) => appEvents.set(name, handler), setName() {}, getPath: () => directory,
    };
    const electron = {
      app, BrowserWindow: Window, ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
      dialog: { showOpenDialog: () => openDialog() },
      safeStorage: {
        isEncryptionAvailable: () => encryptionAvailable,
        getSelectedStorageBackend: () => 'keychain',
        encryptString: (pin) => Buffer.from(`encrypted:${pin}`),
        decryptString: (value) => {
          const text = value.toString();
          if (!text.startsWith('encrypted:')) throw new Error('Cannot decrypt');
          lastDecryptedPin = text.slice('encrypted:'.length);
          return lastDecryptedPin;
        },
      },
    };
    const mainPath = path.join(__dirname, 'main.cjs');
    const mainRequire = createRequire(mainPath);
    vm.runInNewContext(fs.readFileSync(mainPath, 'utf8'), {
      require: (id) => {
        if (id === 'electron') return electron;
        if (id === './database.cjs') return { createDatabase: () => database };
        if (id === 'node:fs/promises') return {
          ...fs.promises,
          writeFile: (...args) => fs.promises.writeFile(...args),
        };
        if (id === './automatic-backup.cjs') return {
          createAutomaticBackupManager: () => ({ load: async () => {}, run: async () => {}, status: () => ({}) }),
        };
        if (id === './secure-zip.cjs') return {
          createEncryptedZip: async (...args) => {
            if (failArchive) { failArchive = false; throw new Error('Disk unavailable'); }
            lastZipPassword = args[0].password;
            return mainRequire(id).createEncryptedZip(...args);
          },
        };
        return mainRequire(id);
      },
      __dirname, process, Buffer, console, setInterval: () => 1, clearInterval() {},
      Date: class extends Date { constructor() { super(2026, 11, 8, 14, 56, 1); } },
    }, { filename: mainPath });
    await ready;
    await assert.rejects(handlers.get('companies:reveal-pin')(null, company.id), /Sign in/);
    await configureLogin(handlers);
    const exportAll = handlers.get('sales:bulk-export-zip');
    const request = {
      companyId: company.id, source: '', saleDate: '2026-12-01',
      rows: [{ category: 'EV1', quantity: 1 }, { category: 'EV1', quantity: 1 }],
    };
    const saveCompany = handlers.get('companies:save');
    await assert.rejects(exportAll(null, request), /Set a ZIP PIN/);
    await assert.rejects(saveCompany(null, { name: 'New' }), /Set a ZIP PIN/);
    await assert.rejects(saveCompany(null, { id: company.id, name: 'Buyer', pin: '12345' }), /exactly 6 digits/);
    await assert.rejects(saveCompany(null, { id: company.id, name: 'Buyer', pin: '12ab56' }), /exactly 6 digits/);
    encryptionAvailable = false;
    await assert.rejects(saveCompany(null, { id: company.id, name: 'Buyer', pin: '001234' }), /activation is unavailable/);
    encryptionAvailable = true;
    await saveCompany(null, { id: company.id, name: 'Buyer', pin: '001234' });
    assert.equal(database.listCompanies()[0].hasZipPin, true);
    assert.equal(await handlers.get('companies:reveal-pin')(null, company.id), '001234');
    assert.equal((await handlers.get('companies:list')(null))[0].pin, undefined);
    await assert.rejects(handlers.get('companies:reveal-pin')(null, 9999), /Company not found/);
    assert.notEqual(database.getCompanyZipPin(company.id), '001234');
    await saveCompany(null, { id: company.id, name: 'Renamed', pin: '' });
    assert.equal(database.listCompanies()[0].hasZipPin, true);
    const otherCompany = (await saveCompany(null, { name: 'Other buyer', pin: '098765' }))
      .find((item) => item.name === 'Other buyer');
    assert.equal((await exportAll(null, { ...request, companyId: otherCompany.id, password: '999999' })).canceled, true);
    assert.equal(lastDecryptedPin, '098765');
    assert.equal((await exportAll(null, request)).canceled, true);
    assert.equal(lastDecryptedPin, '001234');
    database.saveCompany({ id: company.id, name: 'Buyer', encryptedZipPin: Buffer.from('unreadable').toString('base64') });
    await assert.rejects(exportAll(null, request), /Cannot unlock this company ZIP PIN/);
    await assert.rejects(handlers.get('companies:reveal-pin')(null, company.id), /Cannot unlock this company ZIP PIN/);
    assert.equal(database.listSales().length, 0);
    await saveCompany(null, { id: company.id, name: 'Buyer', pin: '482916' });
    assert.equal((await exportAll(null, request)).canceled, true);
    assert.equal((await exportAll(null, { ...request, format: 'txt-folder' })).canceled, true);
    assert.equal(database.listSales().length, 0);
    assert.equal(database.listSales().length, 0);

    let finishPicker;
    openDialog = () => new Promise((resolve) => { finishPicker = resolve; });
    const pending = exportAll(null, request);
    await assert.rejects(exportAll(null, request), /already in progress/);
    let prevented = false;
    appEvents.get('before-quit')({ preventDefault: () => { prevented = true; } });
    assert.equal(prevented, true);
    finishPicker({ canceled: true, filePaths: [] });
    await pending;

    openDialog = async () => ({ canceled: false, filePaths: [directory] });
    await assert.rejects(exportAll(null, { ...request, rows: [
      { category: 'EV1', quantity: 4 }, { category: 'EV1', quantity: 2 },
    ] }), /Not enough available cards/);
    assert.equal(database.listSales().length, 0);
    assert.deepEqual(fs.readdirSync(directory).filter((name) => name.endsWith('.zip')), []);

    const archiveBaseName = 'CardFlow_Exports_2026-12-08_02-56-01_PM.zip';
    const existing = path.join(directory, archiveBaseName);
    fs.writeFileSync(existing, 'existing file');
    const result = await exportAll(null, request);
    assert.equal(lastZipPassword, '482916');
    assert.equal(result.canceled, false);
    assert.equal(result.results.length, 2);
    assert.equal(fs.readFileSync(existing, 'utf8'), 'existing file');
    assert.equal(path.basename(result.archivePath), 'CardFlow_Exports_2026-12-08_02-56-01_PM_1.zip');
    assert.equal(result.results[0].fileName, 'Buyer_Custom_1000_1_2026-12-08_02-56-01_PM.txt');
    assert.equal(result.results[1].fileName, 'Buyer_Custom_1000_1_2026-12-08_02-56-01_PM_1.txt');
    const archive = fs.readFileSync(result.archivePath);
    assert.ok(archive.includes(Buffer.from([0x01, 0x99])));
    assert.equal(archive.includes(Buffer.from('12345678901,01234567890123,')), false);
    assert.equal(result.results[1].error, undefined);
    assert.equal(database.listSales().length, 2);
    assert.deepEqual(Array.from(result.results, (item) => item.cardIds[0]), [1, 2]);

    const plainBaseName = 'Buyer_2000IQD_1_2026-12-08_02-56-01_PM.txt';
    fs.writeFileSync(path.join(directory, plainBaseName), 'keep existing');
    const plain = await exportAll(null, { ...request, format: 'txt-folder', rows: [
      { category: 'EV2', quantity: 1 },
    ] });
    assert.equal(plain.directoryPath, directory);
    assert.equal(plain.results[0].fileName, 'Buyer_2000IQD_1_2026-12-08_02-56-01_PM_1.txt');
    assert.equal(fs.readFileSync(path.join(directory, plain.results[0].fileName), 'utf8'), '12345678905,01234567890127,');
    assert.equal(fs.readFileSync(path.join(directory, plainBaseName), 'utf8'), 'keep existing');

    failArchive = true;
    await assert.rejects(exportAll(null, request), /Disk unavailable/);
    assert.equal(database.listSales().length, 5);

    const different = await exportAll(null, { ...request, rows: [
      { category: 'EV1', quantity: 1 }, { category: 'EV2', quantity: 2 },
    ] });
    assert.equal(path.basename(different.archivePath), 'CardFlow_Exports_2026-12-08_02-56-01_PM_2.zip');
    assert.equal(different.results[0].fileName, 'Buyer_Custom_1000_1_2026-12-08_02-56-01_PM.txt');
    assert.equal(different.results[1].fileName, 'Buyer_2000IQD_2_2026-12-08_02-56-01_PM.txt');

  } finally {
    database.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('PDF export and sale printing use receipt pages and reject invalid output', async () => {
  const handlers = new Map();
  const writes = [];
  let overflow = false;
  let printed = 0;
  let destroyed = 0;
  let pdfOptions;
  let printOptions;
  let printSuccess = true;
  let printReason = '';
  let printCalls = 0;
  let documentHtml = '';
  let resolveReady;
  const ready = new Promise((resolve) => { resolveReady = resolve; });
  class Window {
    constructor(options) {
      this.webContents = {
        setWindowOpenHandler() {},
        send() {},
        executeJavaScript: async () => overflow,
        printToPDF: async (options) => { printed += 1; pdfOptions = options; return Buffer.from('PDF'); },
        print: (options, callback) => { printCalls += 1; printOptions = options; callback(printSuccess, printReason); },
      };
      if (options.show === false) return;
      resolveReady();
    }
    on() {}
    isDestroyed() { return false; }
    loadFile() {}
    async loadURL(url) { documentHtml = decodeURIComponent(url.split(',').slice(1).join(',')); }
    destroy() { destroyed += 1; }
    static getAllWindows() { return []; }
  }
  const app = {
    isPackaged: true, requestSingleInstanceLock: () => true,
    whenReady: () => Promise.resolve(), on() {}, setName() {}, getPath: () => os.tmpdir(),
  };
  const electron = {
    app, BrowserWindow: Window,
    safeStorage: activationStorage,
    ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
    dialog: { showSaveDialog: async () => ({ canceled: false, filePath: '/receipt.pdf' }) },
  };
  const mainPath = path.join(__dirname, 'main.cjs');
  const mainRequire = createRequire(mainPath);
  const context = {
    require: (id) => {
      if (id === 'electron') return electron;
      if (id === './local-auth.cjs') return { createLocalAuth: () => ({ login: async () => {} }) };
      if (id === './license.cjs') return { createLicenseManager: () => ({
        activate: async () => ({ blocked: false }), status: async () => ({ blocked: false }),
      }) };
      if (id === 'node:fs/promises') return { ...fs.promises, writeFile: async (...args) => writes.push(args) };
      if (id === './database.cjs') return {
        createDatabase: () => ({
          listCategories: () => [{ code: 'EV5', label: 'Custom 5' }, { code: 'EV10', label: '10000IQD' }],
          getSaleCards: (saleId) => [7, 9].includes(saleId) ? {
            sale: { id: saleId, fileNumber: `P-20261201-0000${saleId}`, company: 'Buyer', saleDate: '2026-12-01' },
            cards: [
              { cardId: 'CARD-00000001', serial: '12345678901', pin: '01234567890123', category: 'EV5' },
              ...(saleId === 9 ? [{ cardId: 'CARD-00000002', serial: '12345678902', pin: '01234567890124', category: 'EV10' }] : []),
            ],
          } : null,
        }),
      };
      if (id === './automatic-backup.cjs') return {
        createAutomaticBackupManager: () => ({ load: async () => {}, run: async () => {}, status: () => ({}) }),
      };
      return mainRequire(id);
    },
    __dirname, process, Buffer, console, setInterval: () => 1, clearInterval() {},
  };
  vm.runInNewContext(fs.readFileSync(mainPath, 'utf8'), context, { filename: mainPath });
  await ready;
  await handlers.get('auth:login')(null, 'test password');
  const save = handlers.get('files:save-pdf');
  const input = {
    fileName: 'receipt.pdf', language: 'en',
    cards: [{ cardId: 'CARD-00000001', serial: '12345678901', pin: '01234567890123', category: 'EV5' }],
  };
  overflow = true;
  await assert.rejects(save(null, input), /too long to fit/);
  assert.equal(printed, 0);
  assert.equal(writes.length, 0);
  assert.equal(destroyed, 1);
  overflow = false;
  assert.equal((await save(null, input)).canceled, false);
  assert.ok(documentHtml.includes('Custom 5'));
  assert.match(documentHtml, /Generated: <span dir="ltr">\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2} (?:AM|PM)<\/span>/);
  assert.equal(pdfOptions.pageSize.width, 53000);
  assert.equal(pdfOptions.pageSize.height, 100000);
  assert.equal(pdfOptions.preferCSSPageSize, true);
  assert.equal(writes.length, 1);
  assert.equal(destroyed, 2);

  const printSale = handlers.get('sales:print');
  await assert.rejects(printSale(null, 0, 'en'), /Invalid sale ID/);
  await assert.rejects(printSale(null, 8, 'en'), /Print ID was not found/);
  assert.equal((await printSale(null, 7, 'en')).canceled, false);
  assert.equal(printOptions.silent, false);
  assert.equal(printOptions.pageSize.width, 53000);
  assert.equal(printOptions.pageSize.height, 100000);
  assert.ok(documentHtml.includes('P-20261201-00007'));
  assert.match(documentHtml, /Generated: <span dir="ltr">\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2} (?:AM|PM)<\/span>/);
  assert.ok(documentHtml.includes('01234567890123'));
  assert.equal(printCalls, 1);
  printSuccess = false;
  printReason = 'Print job canceled';
  assert.equal((await printSale(null, 7, 'en')).canceled, true);
  printReason = 'Printer unavailable';
  await assert.rejects(printSale(null, 7, 'en'), /Printer unavailable/);
  overflow = true;
  await assert.rejects(printSale(null, 7, 'en'), /too long to fit/);
  assert.equal(printCalls, 3);
  assert.equal(destroyed, 6);
  overflow = false;
  printSuccess = true;
  await assert.rejects(save(null, { ...input, cards: [...input.cards, { ...input.cards[0], category: 'EV10' }] }), /only one category/);
  await assert.rejects(save(null, { ...input, cards: [{ ...input.cards[0], category: '' }] }), /only one category/);
  await assert.rejects(printSale(null, 9, 'en'), /only one category/);
  await assert.rejects(printSale(null, 9, 'en', 'EV1'), /category from this sale/);
  assert.equal((await printSale(null, 9, 'en', 'EV10')).canceled, false);
  assert.ok(documentHtml.includes('CARD-00000002'));
  assert.ok(!documentHtml.includes('CARD-00000001'));
  assert.ok(documentHtml.includes('P-20261201-00009'));
});
