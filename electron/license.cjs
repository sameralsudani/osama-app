const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const TRIAL_MS = 30 * 24 * 60 * 60 * 1000;
const CLOCK_TOLERANCE_MS = 5 * 60 * 1000;
const FILETIME_EPOCH = 11644473600000n;

function createLicenseManager({ filePath, installationPath = null, storage, now = Date.now }) {
  let queue = Promise.resolve();
  const serial = (action) => {
    const result = queue.then(action);
    queue = result.catch(() => {});
    return result;
  };
  function requireStorage() {
    if (!storage?.isEncryptionAvailable() ||
        (process.platform === 'linux' && storage.getSelectedStorageBackend() === 'basic_text')) {
      throw new Error('Secure activation storage is unavailable on this computer.');
    }
  }
  async function read() {
    requireStorage();
    let data;
    try {
      data = await fs.readFile(filePath);
    } catch (error) {
      if (error.code === 'ENOENT') return null;
      throw error;
    }
    const state = JSON.parse(storage.decryptString(data));
    if (state?.version === 1) {
      console.info('Replacing legacy activation settings with installation-based expiry.');
      return null;
    }
    if (state?.version !== 2 ||
        (state.installationStamp !== null && !/^[0-9a-f]{16}$/.test(state.installationStamp)) ||
        !Number.isSafeInteger(state.installedAt) || !Number.isSafeInteger(state.expiresAt) ||
        !Number.isSafeInteger(state.lastSeenAt) || state.installedAt < 0 ||
        state.expiresAt !== state.installedAt + TRIAL_MS || state.lastSeenAt < state.installedAt) {
      throw new Error('Activation settings are invalid. Contact the app owner.');
    }
    return state;
  }
  async function save(state) {
    requireStorage();
    const temporary = path.join(path.dirname(filePath), `.cardflow-license-${randomUUID()}.tmp`);
    const data = storage.encryptString(JSON.stringify(state));
    await fs.writeFile(temporary, data, { flag: 'wx', mode: 0o600 });
    try {
      await fs.rename(temporary, filePath);
    } catch (error) {
      try {
        await fs.unlink(temporary);
      } catch (cleanupError) {
        throw new AggregateError([error, cleanupError], 'Could not save activation settings or clean up the temporary file.');
      }
      throw error;
    }
  }
  async function synchronize(activate) {
    let installation = null;
    if (installationPath) {
      const stamp = (await fs.readFile(installationPath, 'utf8')).trim().toLowerCase();
      if (!/^[0-9a-f]{16}$/.test(stamp)) throw new Error('Installation settings are invalid. Reinstall the app.');
      // Windows FILETIME counts 100-nanosecond intervals since 1601 UTC.
      const installedAt = Number(BigInt(`0x${stamp}`) / 10000n - FILETIME_EPOCH);
      if (!Number.isSafeInteger(installedAt) || installedAt < 0 || installedAt + TRIAL_MS > 8640000000000000) {
        throw new Error('Installation date is invalid. Reinstall the app.');
      }
      installation = { stamp, installedAt };
    }
    let state = await read();
    if ((installation && (!state || state.installationStamp !== installation.stamp)) || (!state && activate)) {
      const time = now();
      const installedAt = installation?.installedAt ?? time;
      state = {
        version: 2, installationStamp: installation?.stamp ?? null,
        installedAt, expiresAt: installedAt + TRIAL_MS, lastSeenAt: installedAt,
      };
      await save(state);
    }
    return state;
  }
  async function status(state = null) {
    if (!state) return { activated: false, blocked: true, reason: 'notActivated', expiresAt: null };
    const time = now();
    const rollback = time + CLOCK_TOLERANCE_MS < state.lastSeenAt;
    const expired = Math.max(time, state.lastSeenAt) >= state.expiresAt;
    if (!rollback && time > state.lastSeenAt) {
      state = { ...state, lastSeenAt: time };
      await save(state);
    }
    return {
      activated: true, blocked: rollback || expired,
      reason: rollback ? 'clock' : expired ? 'expired' : null,
      installedAt: new Date(state.installedAt).toISOString(),
      expiresAt: new Date(state.expiresAt).toISOString(),
    };
  }
  return {
    status: () => serial(async () => status(await synchronize(false))),
    activate: () => serial(async () => status(await synchronize(true))),
  };
}

module.exports = { createLicenseManager };
