const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const Database = require('better-sqlite3');
const { createDatabase } = require('./database.cjs');
const { createBackup } = require('./backup.cjs');
const { createAutomaticBackupManager } = require('./automatic-backup.cjs');

const DAY = 24 * 60 * 60 * 1000;

test('daily automatic backups persist, catch up and retain seven without deleting manual backups', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'card-auto-backup-'));
  const database = createDatabase(path.join(directory, 'cards.sqlite'));
  try {
    database.importCards([{ serial: '12345678901', pin: '01234567890123', category: 'EV5' }]);
    const settingsPath = path.join(directory, 'settings.json');
    let manager = createAutomaticBackupManager(database, settingsPath);
    await manager.load();
    assert.equal(manager.status().directory, null);
    await manager.configure(directory);
    const folder = path.join(directory, 'CardFlow-automatic-backups');
    const manual = await createBackup(database, folder);
    const initialTime = Date.UTC(2026, 0, 1);
    await manager.run(initialTime);
    const first = manager.status().lastBackupPath;
    await manager.run(initialTime + DAY - 1);
    assert.equal(manager.status().lastBackupPath, first);
    manager = createAutomaticBackupManager(database, settingsPath);
    await manager.load();
    assert.equal(manager.status().lastBackupPath, first);
    for (let day = 1; day <= 7; day += 1) await manager.run(initialTime + day * DAY);
    assert.equal(fs.existsSync(first), false);
    assert.equal(fs.existsSync(manual), true);
    const files = fs.readdirSync(folder).filter((name) => name.endsWith('.sqlite'));
    assert.equal(files.length, 8);
    const latest = new Database(manager.status().lastBackupPath, { readonly: true });
    assert.equal(latest.pragma('integrity_check', { simple: true }), 'ok');
    assert.equal(latest.prepare('SELECT COUNT(*) AS count FROM cards').get().count, 1);
    latest.close();
  } finally {
    database.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('missing destinations and replaced backups are reported without deleting other files', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'card-auto-error-'));
  const database = createDatabase(path.join(directory, 'cards.sqlite'));
  try {
    const manager = createAutomaticBackupManager(database, path.join(directory, 'settings.json'));
    await manager.configure(directory);
    const start = Date.UTC(2026, 0, 1);
    for (let day = 0; day < 7; day += 1) await manager.run(start + day * DAY);
    const folder = path.join(directory, 'CardFlow-automatic-backups');
    const first = JSON.parse(fs.readFileSync(path.join(directory, 'settings.json'), 'utf8')).backups[0].path;
    fs.renameSync(first, `${first}.original`);
    fs.writeFileSync(first, 'do not delete');
    await assert.rejects(manager.run(start + 7 * DAY), /refusing to remove/);
    assert.equal(fs.readFileSync(first, 'utf8'), 'do not delete');
    assert.match(manager.status().error, /refusing to remove/);
    assert.equal(fs.readdirSync(folder).filter((name) => name.endsWith('.sqlite')).length, 8);
    const missingDestination = path.join(directory, 'missing-drive');
    fs.mkdirSync(missingDestination);
    await manager.configure(missingDestination);
    fs.renameSync(missingDestination, `${missingDestination}-disconnected`);
    await assert.rejects(manager.run(start + 8 * DAY), /ENOENT/);
    assert.match(manager.status().error, /ENOENT/);
    assert.equal(fs.readFileSync(first, 'utf8'), 'do not delete');
  } finally {
    database.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('invalid saved settings stop automatic backups rather than overwriting tracking information', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'card-auto-invalid-'));
  const database = createDatabase(path.join(directory, 'cards.sqlite'));
  try {
    const settingsPath = path.join(directory, 'settings.json');
    fs.writeFileSync(settingsPath, '{invalid');
    const manager = createAutomaticBackupManager(database, settingsPath);
    await assert.rejects(manager.load());
    await assert.rejects(manager.configure(directory), /could not be loaded/);
    assert.equal(fs.readFileSync(settingsPath, 'utf8'), '{invalid');
    assert.ok(manager.status().error);
  } finally {
    database.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('choosing a folder stops tracking unavailable old backups without deleting them or nesting backup folders', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'card-auto-change-'));
  const database = createDatabase(path.join(directory, 'cards.sqlite'));
  try {
    const oldDestination = path.join(directory, 'old');
    const newDestination = path.join(directory, 'new');
    fs.mkdirSync(oldDestination);
    fs.mkdirSync(newDestination);
    const manager = createAutomaticBackupManager(database, path.join(directory, 'settings.json'));
    await manager.configure(oldDestination);
    const start = Date.UTC(2026, 0, 1);
    for (let day = 0; day < 7; day += 1) await manager.run(start + day * DAY);
    fs.renameSync(oldDestination, `${oldDestination}-moved`);
    const selected = path.join(newDestination, 'CardFlow-automatic-backups');
    fs.mkdirSync(selected);
    await manager.configure(selected);
    assert.equal(manager.status().directory, newDestination);
    assert.equal(manager.status().unavailableBackups, 7);
    assert.equal(manager.status().lastBackupPath, null);
    await manager.run(start + 7 * DAY);
    assert.equal(manager.status().error, null);
    assert.equal(path.dirname(manager.status().lastBackupPath), selected);
    assert.equal(fs.existsSync(path.join(selected, 'CardFlow-automatic-backups')), false);
    assert.equal(fs.readdirSync(path.join(`${oldDestination}-moved`, 'CardFlow-automatic-backups')).length, 7);
    await manager.configure(newDestination);
    assert.equal(manager.status().unavailableBackups, 0);
    assert.equal(JSON.parse(fs.readFileSync(path.join(directory, 'settings.json'), 'utf8')).backups.length, 1);
  } finally {
    database.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
