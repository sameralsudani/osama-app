const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createLicenseManager } = require('./license.cjs');

const DAY = 24 * 60 * 60 * 1000;
const storage = {
  isEncryptionAvailable: () => true,
  getSelectedStorageBackend: () => 'test',
  encryptString: (text) => Buffer.from(`protected:${text}`),
  decryptString: (data) => {
    const text = data.toString();
    if (!text.startsWith('protected:')) throw new Error('Cannot decrypt activation.');
    return text.slice(10);
  },
};

async function fixture(run) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'cardflow-license-'));
  let time = Date.UTC(2026, 11, 26);
  const options = { filePath: path.join(directory, 'activation.dat'), installationPath: path.join(directory, 'installation.dat'), storage, now: () => time };
  const install = (installedAt) => fs.writeFile(options.installationPath, ((BigInt(installedAt) + 11644473600000n) * 10000n).toString(16).padStart(16, '0'));
  try {
    await install(time);
    await run({ options, install, setTime: (value) => { time = value; }, start: time });
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
}

test('installation starts exactly 30 days even when first sign-in occurs later', async () => {
  await fixture(async ({ options, start, setTime }) => {
    let manager = createLicenseManager(options);
    setTime(start + DAY);
    const active = await manager.activate();
    assert.equal(active.blocked, false);
    assert.equal(Date.parse(active.expiresAt), start + 30 * DAY);
    assert.equal(Date.parse(active.installedAt), start);
    setTime(start + 30 * DAY - 1);
    assert.equal((await manager.status()).blocked, false);
    manager = createLicenseManager(options);
    assert.equal((await manager.activate()).expiresAt, active.expiresAt);
    setTime(start + 30 * DAY);
    assert.equal((await manager.status()).reason, 'expired');
    setTime(start);
    assert.equal((await manager.status()).reason, 'clock');
  });
});

test('reinstalling refreshes expiry, while deleting state or signing in again does not extend the same installation', async () => {
  await fixture(async ({ options, install, start, setTime }) => {
    const manager = createLicenseManager(options);
    const active = await manager.activate();
    setTime(start + 31 * DAY);
    assert.equal((await manager.status()).reason, 'expired');
    await fs.unlink(options.filePath);
    assert.equal((await manager.activate()).expiresAt, active.expiresAt);
    assert.equal((await manager.status()).blocked, true);
    await install(start + 31 * DAY);
    const reinstalled = await manager.status();
    assert.equal(reinstalled.blocked, false);
    assert.equal(Date.parse(reinstalled.expiresAt), start + 61 * DAY);
    const reopened = createLicenseManager(options);
    assert.equal((await reopened.activate()).expiresAt, reinstalled.expiresAt);
    setTime(start + 61 * DAY);
    assert.equal((await reopened.status()).reason, 'expired');
  });
});

test('clock rollback and corrupt or unavailable protected storage fail closed', async () => {
  await fixture(async ({ options, start, setTime }) => {
    const manager = createLicenseManager(options);
    await manager.activate();
    setTime(start + DAY);
    await manager.status();
    setTime(start);
    assert.equal((await manager.status()).reason, 'clock');
    await fs.writeFile(options.filePath, 'tampered');
    await assert.rejects(manager.status(), /decrypt/);
    await assert.rejects(manager.activate(), /decrypt/);
    const unavailable = createLicenseManager({ ...options, storage: { isEncryptionAvailable: () => false } });
    await assert.rejects(unavailable.status(), /unavailable/);
  });
});

test('missing or invalid installation records fail closed, and legacy activation migrates to the installation date', async () => {
  await fixture(async ({ options, start }) => {
    const manager = createLicenseManager(options);
    await fs.writeFile(options.installationPath, 'invalid');
    await assert.rejects(manager.activate(), /Installation settings/);
    await fs.unlink(options.installationPath);
    await assert.rejects(manager.status(), { code: 'ENOENT' });
    await fs.writeFile(options.installationPath, ((BigInt(start) + 11644473600000n) * 10000n).toString(16).padStart(16, '0'));
    await fs.writeFile(options.filePath, storage.encryptString(JSON.stringify({
      version: 1, installationId: '00000000-0000-0000-0000-000000000000',
      activatedAt: start - DAY, expiresAt: start + 29 * DAY, lastSeenAt: start,
    })));
    assert.equal(Date.parse((await manager.activate()).expiresAt), start + 30 * DAY);
  });
});
