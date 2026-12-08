const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createEncryptedZip } = require('./secure-zip.cjs');

test('creates an AES-encrypted ZIP with visible TXT names and protected contents', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'card-export-zip-'));
  const outputPath = path.join(directory, 'sales.zip');
  const contents = 'synthetic-serial,synthetic-pin,';
  try {
    await createEncryptedZip({
      outputPath,
      password: '482916',
      entries: [{ name: 'Buyer_EV1_1.txt', contents }],
    });
    const archive = await fs.readFile(outputPath);
    assert.ok(archive.includes(Buffer.from([0x01, 0x99])));
    assert.ok(archive.includes(Buffer.from('Buyer_EV1_1.txt')));
    assert.equal(archive.includes(Buffer.from(contents)), false);
    await assert.rejects(createEncryptedZip({
      outputPath,
      password: '482916',
      entries: [{ name: 'replacement.txt', contents }],
    }), { code: 'EEXIST' });
    assert.deepEqual(await fs.readFile(outputPath), archive);
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test('requires a six-digit PIN and rejects unsafe or duplicate ZIP entry names', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'card-export-zip-'));
  const outputPath = path.join(directory, 'sales.zip');
  try {
    assert.throws(() => createEncryptedZip({
      outputPath, password: '12345',
      entries: [{ name: 'sale.txt', contents: 'synthetic' }],
    }), /exactly 6 digits/);
    assert.throws(() => createEncryptedZip({
      outputPath, password: '12ab56',
      entries: [{ name: 'sale.txt', contents: 'synthetic' }],
    }), /exactly 6 digits/);
    assert.throws(() => createEncryptedZip({
      outputPath, password: '1234567',
      entries: [{ name: 'sale.txt', contents: 'synthetic' }],
    }), /exactly 6 digits/);
    assert.throws(() => createEncryptedZip({
      outputPath, password: '482916',
      entries: [{ name: '../sale.txt', contents: 'synthetic' }],
    }), /Invalid or duplicate/);
    assert.throws(() => createEncryptedZip({
      outputPath, password: '482916',
      entries: [{ name: '..\\sale.txt', contents: 'synthetic' }],
    }), /Invalid or duplicate/);
    assert.throws(() => createEncryptedZip({
      outputPath, password: '482916',
      entries: [
        { name: 'sale.txt', contents: 'synthetic' },
        { name: 'SALE.txt', contents: 'synthetic' },
      ],
    }), /Invalid or duplicate/);
    await assert.rejects(fs.access(outputPath));
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});
