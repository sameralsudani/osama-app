const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const { createDatabase } = require('./database.cjs');
const { createBackup } = require('./backup.cjs');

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
    let resolveReady;
    const ready = new Promise((resolve) => { resolveReady = resolve; });
    class Window {
      constructor() {
        this.webContents = { setWindowOpenHandler() {}, send() {} };
        resolveReady();
      }
      on() {}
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
      getPath: () => directory,
      relaunch: () => { relaunches += 1; },
      exit: () => { exits += 1; },
    };
    const electron = {
      app,
      BrowserWindow: Window,
      ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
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
    const pendingOrder = await handlers.get('orders:create')(null, {
      company: 'Supplier', category: 'EV10', quantity: 1, orderDate: '2026-12-01',
    });

    const orderList = await handlers.get('orders:list')(null);
    assert.equal(orderList.find((order) => order.id === pendingOrder.id).linkedCardCount, 0);
    const deleted = await handlers.get('orders:delete')(null, pendingOrder.id, 0);
    assert.equal(deleted.deletedCards, 0);
    const restore = handlers.get('database:restore');
    const configure = handlers.get('database:configure-automatic-backup');
    let cancelConfiguration;
    openDialog = () => new Promise((resolve) => { cancelConfiguration = resolve; });
    const configuring = configure(null);
    await assert.rejects(restore(null, 'en'), /current database backup/);
    cancelConfiguration({ canceled: true, filePaths: [] });
    assert.equal((await configuring).canceled, true);
    assert.equal((await handlers.get('database:automatic-backup-status')(null)).directory, null);
    openDialog = async () => ({ canceled: false, filePaths: [directory] });
    const configured = await configure(null);
    assert.equal(configured.canceled, false);
    assert.ok(fs.existsSync(configured.status.lastBackupPath));
    assert.equal(configured.status.directory, directory);
    let cancelPicker;
    openDialog = () => new Promise((resolve) => { cancelPicker = resolve; });
    const pending = restore(null, 'en');
    await assert.rejects(handlers.get('cards:dashboard')(null), /restore is in progress/);
    await assert.rejects(restore(null, 'en'), /already in progress/);
    cancelPicker({ canceled: true, filePaths: [] });
    assert.equal((await pending).canceled, true);
    assert.equal((await handlers.get('cards:dashboard')(null)).total, 2);

    openDialog = async () => ({ canceled: false, filePaths: [backupPath] });
    assert.equal((await restore(null, 'en')).canceled, true);
    assert.equal((await handlers.get('cards:dashboard')(null)).total, 2);
    assert.equal(relaunches, 0);

    confirmation = 1;
    assert.equal((await restore(null, 'en')).canceled, false);
    assert.equal(relaunches, 1);
    assert.equal(exits, 1);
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

test('PDF export uses receipt-sized pages and rejects overflowing card details', async () => {
  const handlers = new Map();
  const writes = [];
  let overflow = false;
  let printed = 0;
  let destroyed = 0;
  let pdfOptions;
  let resolveReady;
  const ready = new Promise((resolve) => { resolveReady = resolve; });
  class Window {
    constructor(options) {
      this.webContents = {
        setWindowOpenHandler() {},
        send() {},
        executeJavaScript: async () => overflow,
        printToPDF: async (options) => { printed += 1; pdfOptions = options; return Buffer.from('PDF'); },
      };
      if (options.show === false) return;
      resolveReady();
    }
    on() {}
    isDestroyed() { return false; }
    loadFile() {}
    async loadURL() {}
    destroy() { destroyed += 1; }
    static getAllWindows() { return []; }
  }
  const app = {
    isPackaged: true, requestSingleInstanceLock: () => true,
    whenReady: () => Promise.resolve(), on() {}, setName() {}, getPath: () => os.tmpdir(),
  };
  const electron = {
    app, BrowserWindow: Window,
    ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
    dialog: { showSaveDialog: async () => ({ canceled: false, filePath: '/receipt.pdf' }) },
  };
  const mainPath = path.join(__dirname, 'main.cjs');
  const mainRequire = createRequire(mainPath);
  const context = {
    require: (id) => {
      if (id === 'electron') return electron;
      if (id === 'node:fs/promises') return { writeFile: async (...args) => writes.push(args) };
      if (id === './database.cjs') return { createDatabase: () => ({}) };
      if (id === './automatic-backup.cjs') return {
        createAutomaticBackupManager: () => ({ load: async () => {}, run: async () => {}, status: () => ({}) }),
      };
      return mainRequire(id);
    },
    __dirname, process, Buffer, console, setInterval: () => 1, clearInterval() {},
  };
  vm.runInNewContext(fs.readFileSync(mainPath, 'utf8'), context, { filename: mainPath });
  await ready;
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
  assert.equal(pdfOptions.pageSize.width, 53000);
  assert.equal(pdfOptions.pageSize.height, 100000);
  assert.equal(pdfOptions.preferCSSPageSize, true);
  assert.equal(writes.length, 1);
  assert.equal(destroyed, 2);
});
