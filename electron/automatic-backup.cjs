const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const Database = require('better-sqlite3');
const { createBackup } = require('./backup.cjs');

const DAY = 24 * 60 * 60 * 1000;
const FOLDER = 'CardFlow-automatic-backups';
const FILE_NAME = /^CardFlow-backup-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.sqlite$/i;

function createAutomaticBackupManager(database, settingsPath) {
  let settings = { directory: null, lastBackupAt: null, lastBackupPath: null, backups: [] };
  let loadError = null;
  let error = null;
  let running = false;
  let unavailableBackups = 0;

  const status = () => ({
    directory: settings.directory,
    lastBackupAt: settings.lastBackupAt,
    lastBackupPath: settings.lastBackupPath,
    running,
    error: loadError || error,
    unavailableBackups,
  });

  async function save(next) {
    const temporary = `${settingsPath}.${randomUUID()}.tmp`;
    await fs.writeFile(temporary, JSON.stringify(next), { flag: 'wx', mode: 0o600 });
    try {
      await fs.rename(temporary, settingsPath);
    } catch (saveError) {
      try {
        await fs.unlink(temporary);
      } catch (cleanupError) {
        throw new AggregateError([saveError, cleanupError], `Could not save backup settings or remove ${temporary}.`);
      }
      throw saveError;
    }
    settings = next;
  }

  async function load() {
    let text;
    try {
      text = await fs.readFile(settingsPath, 'utf8');
    } catch (readError) {
      if (readError.code === 'ENOENT') return;
      throw readError;
    }
    const value = JSON.parse(text);
    const validPath = (value) => typeof value === 'string' && path.isAbsolute(value);
    if (!value || (value.directory !== null && !validPath(value.directory)) ||
        (value.lastBackupAt !== null && (typeof value.lastBackupAt !== 'string' || !Number.isFinite(Date.parse(value.lastBackupAt)))) ||
        (value.lastBackupPath !== null && !validPath(value.lastBackupPath)) || !Array.isArray(value.backups) ||
        !value.backups.every((entry) => entry && validPath(entry.path) &&
          path.basename(path.dirname(entry.path)) === FOLDER && FILE_NAME.test(path.basename(entry.path)) &&
          typeof entry.dev === 'string' && /^\d+$/.test(entry.dev) &&
          typeof entry.ino === 'string' && /^\d+$/.test(entry.ino) &&
          typeof entry.size === 'string' && /^\d+$/.test(entry.size) &&
          typeof entry.mtimeNs === 'string' && /^\d+$/.test(entry.mtimeNs))) {
      throw new Error('Invalid automatic backup settings.');
    }
    settings = value;
  }

  async function configure(directory) {
    if (loadError) throw new Error(`Automatic backup settings could not be loaded: ${loadError}`);
    if (!path.isAbsolute(directory)) throw new Error('Choose an absolute backup folder.');
    const info = await fs.stat(directory);
    if (!info.isDirectory()) throw new Error('The backup destination is not a folder.');
    directory = path.resolve(directory);
    if (path.basename(directory).toLowerCase() === FOLDER.toLowerCase()) {
      directory = path.dirname(directory);
    }
    const availableDirectories = new Map();
    const backups = [];
    for (const backup of settings.backups) {
      const backupDirectory = path.dirname(backup.path);
      if (!availableDirectories.has(backupDirectory)) {
        try {
          await fs.stat(backupDirectory);
          availableDirectories.set(backupDirectory, true);
        } catch (statError) {
          if (statError.code !== 'ENOENT') throw statError;
          availableDirectories.set(backupDirectory, false);
        }
      }
      if (availableDirectories.get(backupDirectory)) backups.push(backup);
    }
    await fs.mkdir(path.join(directory, FOLDER), { recursive: true, mode: 0o700 });
    const removed = settings.backups.length - backups.length;
    const lastBackupPath = settings.lastBackupPath && !backups.some((backup) => backup.path === settings.lastBackupPath)
      ? null : settings.lastBackupPath;
    await save({ ...settings, directory, lastBackupAt: null, lastBackupPath, backups });
    unavailableBackups = removed;
    error = null;
  }

  async function prune() {
    while (settings.backups.length > 7) {
      const oldest = settings.backups[0];
      let info;
      await fs.stat(path.dirname(oldest.path));
      try {
        info = await fs.lstat(oldest.path, { bigint: true });
      } catch (statError) {
        if (statError.code !== 'ENOENT') throw statError;
      }
      if (info) {
        if (!info.isFile() || info.dev.toString() !== oldest.dev || info.ino.toString() !== oldest.ino ||
            info.size.toString() !== oldest.size || info.mtimeNs.toString() !== oldest.mtimeNs) {
          throw new Error(`An automatic backup was replaced; refusing to remove it: ${oldest.path}`);
        }
        await fs.unlink(oldest.path);
      }
      await save({ ...settings, backups: settings.backups.slice(1) });
    }
  }

  async function run(now = Date.now()) {
    if (loadError || !settings.directory || running) return;
    running = true;
    error = null;
    try {
      const last = settings.lastBackupAt === null ? 0 : Date.parse(settings.lastBackupAt);
      if (settings.lastBackupAt === null || now - last >= DAY) {
        const directory = path.join(settings.directory, FOLDER);
        const filePath = await createBackup(database, directory);
        try {
          const snapshot = new Database(filePath, { fileMustExist: true });
          try {
            if (snapshot.pragma('integrity_check', { simple: true }) !== 'ok' || snapshot.pragma('foreign_key_check').length) {
              throw new Error('Database integrity or relationship check failed.');
            }
            if (snapshot.pragma('journal_mode = DELETE', { simple: true }) !== 'delete') {
              throw new Error('Could not make the backup a standalone SQLite file.');
            }
          } finally {
            snapshot.close();
          }
        } catch (verificationError) {
          throw new Error(`Automatic backup at ${filePath} could not be verified: ${verificationError.message}`, { cause: verificationError });
        }
        const info = await fs.lstat(filePath, { bigint: true });
        const next = {
          ...settings,
          lastBackupAt: new Date(now).toISOString(),
          lastBackupPath: filePath,
          backups: [...settings.backups, {
            path: filePath, dev: info.dev.toString(), ino: info.ino.toString(),
            size: info.size.toString(), mtimeNs: info.mtimeNs.toString(),
          }],
        };
        try {
          await save(next);
        } catch (saveError) {
          throw new Error(`Automatic backup saved at ${filePath}, but its settings could not be saved: ${saveError.message}`, { cause: saveError });
        }
      }
      await prune();
    } catch (runError) {
      error = runError.message;
      throw runError;
    } finally {
      running = false;
    }
  }

  return {
    status,
    async load() {
      try {
        await load();
      } catch (loadFailure) {
        loadError = `${loadFailure.message} (${settingsPath})`;
        throw loadFailure;
      }
    },
    configure,
    run,
  };
}

module.exports = { createAutomaticBackupManager };
