const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createLocalAuth } = require('./local-auth.cjs');

test('local password setup, login, and recovery persist without storing secrets', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'card-auth-'));
  const file = path.join(directory, 'login.json');
  try {
    let auth = createLocalAuth(file);
    assert.equal(await auth.configured(), false);
    await assert.rejects(auth.login('password'), /Set up/);
    const code = await auth.prepareSetup();
    assert.match(code, /^[0-9A-F]{8}(?:-[0-9A-F]{8}){5}$/);
    await assert.rejects(auth.setup('short', code), /at least 8/);
    await assert.rejects(auth.setup('long password', 'wrong'), /save your recovery code/);
    await auth.setup('long password', code);
    const saved = await fs.readFile(file, 'utf8');
    assert.ok(!saved.includes('long password') && !saved.includes(code));
    auth = createLocalAuth(file);
    assert.equal(await auth.configured(), true);
    await assert.rejects(auth.prepareSetup(), /already configured/);
    await assert.rejects(auth.login('wrong password'), /Incorrect/);
    await auth.login('long password');
    await assert.rejects(auth.recover('bad code', 'new password'), /Incorrect/);
    await auth.recover(code.toLowerCase(), 'new password');
    await assert.rejects(auth.login('long password'), /Incorrect/);
    await auth.login('new password');
    assert.equal((await fs.readdir(directory)).length, 1);
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test('login fails closed on a malformed settings file and limits repeated attempts', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'card-auth-error-'));
  const file = path.join(directory, 'login.json');
  try {
    await fs.writeFile(file, '{broken');
    const invalid = createLocalAuth(file);
    await assert.rejects(invalid.configured(), /invalid/);
    await assert.rejects(invalid.prepareSetup(), /invalid/);
    await fs.unlink(file);
    const auth = createLocalAuth(file);
    const code = await auth.prepareSetup();
    await auth.setup('long password', code);
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await assert.rejects(auth.recover('bad code', 'new password'), /Incorrect/);
    }
    await assert.rejects(auth.login('long password'), /Too many attempts/);
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});
