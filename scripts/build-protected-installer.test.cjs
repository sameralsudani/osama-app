'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const asar = require('@electron/asar');
const test = require('node:test');
const { patchTemplate, replaceNativeModule } = require('./build-protected-installer.cjs');

test('gate precedes all original installer initialization', () => {
  const original = fs.readFileSync(require.resolve('app-builder-lib/templates/nsis/installer.nsi'), 'utf8');
  const patched = patchTemplate(original);
  assert.ok(patched.indexOf('!insertmacro GatePage') < patched.indexOf('!include "oneClick.nsh"'));
  const init = patched.match(/Function \.onInit\n([\s\S]*?)\nFunctionEnd/)[1];
  assert.equal(init.trim(), '!insertmacro GateSilentCheck');
  const deferred = patched.match(/Function PasswordPostInit\n([\s\S]*?)\nFunctionEnd/)[1];
  const previous = original.match(/Function \.onInit\n([\s\S]*?)\nFunctionEnd/)[1];
  assert.equal(deferred, previous);
});

test('unknown or already modified builder templates are rejected', () => {
  assert.throws(() => patchTemplate('Function .onInit\nFunctionEnd'), /Unsupported/);
  const original = fs.readFileSync(require.resolve('app-builder-lib/templates/nsis/installer.nsi'), 'utf8');
  assert.throws(() => patchTemplate(patchTemplate(original)), /Unsupported/);
});

test('Windows native replacement updates ASAR size and integrity without changing other files', async () => {
  const previousNoAsar = process.noAsar;
  process.noAsar = true;
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'cardflow-native-asar-'));
  const source = path.join(directory, 'source');
  const archive = path.join(directory, 'app.asar');
  const replacement = path.join(directory, 'windows.node');
  try {
    fs.mkdirSync(source);
    fs.writeFileSync(path.join(source, 'sqlite.node'), 'mac-native');
    fs.writeFileSync(path.join(source, 'main.cjs'), 'unchanged');
    fs.writeFileSync(replacement, 'windows-native-with-different-size');
    await asar.createPackageWithOptions(source, archive, { unpack: '*.node' });
    await replaceNativeModule(archive, 'sqlite.node', replacement);
    assert.equal(asar.extractFile(archive, 'main.cjs').toString(), 'unchanged');
    assert.ok(fs.readFileSync(`${archive}.unpacked/sqlite.node`).equals(fs.readFileSync(replacement)));
    const metadata = asar.statFile(archive, 'sqlite.node');
    assert.equal(metadata.size, fs.statSync(replacement).size);
    assert.equal(metadata.integrity.hash, crypto.createHash('sha256').update(fs.readFileSync(replacement)).digest('hex'));
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
    process.noAsar = previousNoAsar;
  }
});
