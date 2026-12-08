const fs = require('node:fs');
const path = require('node:path');
const archiver = require('archiver');
const encryptedZip = require('archiver-zip-encrypted');

archiver.registerFormat('zip-encrypted', encryptedZip);

function validateEncryptedZip({ outputPath, entries, password }) {
  if (typeof outputPath !== 'string' || !outputPath.trim()) throw new Error('Invalid ZIP output path.');
  if (typeof password !== 'string' || !/^[0-9]{6}$/.test(password)) {
    throw new Error('The ZIP password must be exactly 6 digits.');
  }
  if (!Array.isArray(entries) || !entries.length) throw new Error('The ZIP archive has no files.');
  const names = new Set();
  for (const entry of entries) {
    if (!entry || typeof entry.name !== 'string' || !entry.name ||
        entry.name.includes('/') || entry.name.includes('\\') ||
        path.basename(entry.name) !== entry.name || !entry.name.endsWith('.txt') ||
        typeof entry.contents !== 'string' || names.has(entry.name.normalize('NFC').toLocaleLowerCase('en-US'))) {
      throw new Error('Invalid or duplicate TXT file in the ZIP archive.');
    }
    names.add(entry.name.normalize('NFC').toLocaleLowerCase('en-US'));
  }
}

function createEncryptedZip(options) {
  validateEncryptedZip(options);
  const { outputPath, entries, password } = options;

  return fs.promises.open(outputPath, 'wx', 0o600).then((outputHandle) => new Promise((resolve, reject) => {
    const output = outputHandle.createWriteStream();
    const archive = archiver.create('zip-encrypted', {
      zlib: { level: 8 },
      encryptionMethod: 'aes256',
      password,
    });
    let settled = false;

    const fail = (error) => {
      if (settled) return;
      settled = true;
      archive.abort();
      output.destroy();
      const removePartial = () => fs.promises.unlink(outputPath).catch((cleanupError) => {
        if (cleanupError.code !== 'ENOENT') {
          throw new AggregateError([error, cleanupError], 'ZIP export failed and its incomplete file could not be removed.');
        }
      });
      output.once('close', () => {
        removePartial().then(() => reject(error), reject);
      });
    };

    output.once('error', fail);
    output.once('close', () => {
      if (settled) return;
      settled = true;
      resolve();
    });
    archive.once('error', fail);
    archive.once('warning', fail);
    archive.pipe(output);
    for (const entry of entries) archive.append(entry.contents, { name: entry.name });
    Promise.resolve(archive.finalize()).catch(fail);
  }));
}

module.exports = { createEncryptedZip };
