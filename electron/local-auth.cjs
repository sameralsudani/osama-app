const fs = require('node:fs/promises');
const path = require('node:path');
const { promisify } = require('node:util');
const { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } = require('node:crypto');

const derive = promisify(scrypt);

function validatePassword(password) {
  if (typeof password !== 'string' || password.length < 8 || Buffer.byteLength(password, 'utf8') > 1024) {
    throw new Error('Password must be at least 8 characters and at most 1024 bytes.');
  }
}

function recoveryHash(code) {
  if (typeof code !== 'string' || !/^[0-9A-F]{8}(?:-[0-9A-F]{8}){5}$/.test(code)) {
    throw new Error('Invalid recovery code.');
  }
  return createHash('sha256').update(code).digest('hex');
}

function sameHash(a, b) {
  return timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
}

function createLocalAuth(filePath) {
  let pendingCode;
  let busy = false;
  let failedAttempts = 0;
  let retryAfter = 0;

  async function readAccount() {
    let text;
    try {
      text = await fs.readFile(filePath, 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') return null;
      throw error;
    }
    let account;
    try {
      account = JSON.parse(text);
    } catch (error) {
      throw new Error('The local login file is invalid. Restore it from a safe copy.', { cause: error });
    }
    if (account?.version !== 1 || !/^[0-9a-f]{32}$/.test(account.salt) ||
        !/^[0-9a-f]{128}$/.test(account.passwordHash) || !/^[0-9a-f]{64}$/.test(account.recoveryHash)) {
      throw new Error('The local login file is invalid. Restore it from a safe copy.');
    }
    return account;
  }

  async function writeAccount(account) {
    const temporary = path.join(path.dirname(filePath), `.cardflow-login-${randomUUID()}.tmp`);
    const handle = await fs.open(temporary, 'wx', 0o600);
    try {
      await handle.writeFile(JSON.stringify(account));
      await handle.sync();
      await handle.close();
      await fs.rename(temporary, filePath);
    } catch (error) {
      const failures = [error];
      try {
        await handle.close();
      } catch (closeError) {
        failures.push(closeError);
      }
      try {
        await fs.unlink(temporary);
      } catch (cleanupError) {
        failures.push(cleanupError);
      }
      if (failures.length > 1) throw new AggregateError(failures, `Could not save login settings or clean up ${temporary}.`);
      throw error;
    }
  }

  async function guarded(action) {
    if (busy) throw new Error('Another login operation is in progress.');
    busy = true;
    try {
      return await action();
    } finally {
      busy = false;
    }
  }

  function checkRetry() {
    if (Date.now() < retryAfter) throw new Error('Too many attempts. Try again in 30 seconds.');
  }

  function failed() {
    failedAttempts += 1;
    if (failedAttempts >= 5) {
      failedAttempts = 0;
      retryAfter = Date.now() + 30000;
    }
    throw new Error('Incorrect password or recovery code.');
  }

  async function makePassword(password) {
    validatePassword(password);
    const salt = randomBytes(16).toString('hex');
    const passwordHash = (await derive(password, Buffer.from(salt, 'hex'), 64)).toString('hex');
    return { salt, passwordHash };
  }

  return {
    async configured() { return Boolean(await readAccount()); },
    prepareSetup: () => guarded(async () => {
      if (await readAccount()) throw new Error('A password is already configured.');
      pendingCode = randomBytes(24).toString('hex').toUpperCase().match(/.{8}/g).join('-');
      return pendingCode;
    }),
    setup: (password, code) => guarded(async () => {
      if (await readAccount()) throw new Error('A password is already configured.');
      if (!pendingCode || code !== pendingCode) throw new Error('Prepare and save your recovery code first.');
      const passwordData = await makePassword(password);
      await writeAccount({ version: 1, ...passwordData, recoveryHash: recoveryHash(code) });
      pendingCode = undefined;
      failedAttempts = 0;
    }),
    login: (password) => guarded(async () => {
      checkRetry();
      const account = await readAccount();
      if (!account) throw new Error('Set up a password first.');
      if (typeof password !== 'string' || Buffer.byteLength(password, 'utf8') > 1024) return failed();
      const hash = (await derive(password, Buffer.from(account.salt, 'hex'), 64)).toString('hex');
      if (!sameHash(hash, account.passwordHash)) return failed();
      failedAttempts = 0;
      retryAfter = 0;
    }),
    recover: (code, password) => guarded(async () => {
      checkRetry();
      const account = await readAccount();
      if (!account) throw new Error('Set up a password first.');
      let hash;
      try {
        hash = recoveryHash(typeof code === 'string' ? code.trim().toUpperCase() : code);
      } catch {
        return failed();
      }
      if (!sameHash(hash, account.recoveryHash)) return failed();
      const passwordData = await makePassword(password);
      await writeAccount({ ...account, ...passwordData });
      failedAttempts = 0;
      retryAfter = 0;
    }),
  };
}

module.exports = { createLocalAuth };
