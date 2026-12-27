#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { Readable } = require('node:stream');
const asar = require('@electron/asar');
const yaml = require('js-yaml');
const { build, Platform } = require('electron-builder');
const { NsisTarget } = require('app-builder-lib/out/targets/nsis/NsisTarget');
const { computeData } = require('app-builder-lib/out/asar/integrity');
const { NtExecutable, NtExecutableResource } = require('resedit');

const root = path.resolve(__dirname, '..');
const previous = path.join(root, 'release/windows-0.1.14');
const previousResources = path.join(previous, 'win-unpacked/resources');
const previousArchive = path.join(previousResources, 'app.asar');
const binaryRelative = 'node_modules/better-sqlite3/build/Release/better_sqlite3.node';
const previousBinary = path.join(previousResources, 'app.asar.unpacked', binaryRelative);
const project = require(path.join(root, 'package.json'));
const output = path.join(root, 'release', `protected-windows-${project.version}`);

function assertPrerequisites() {
  if (process.platform !== 'darwin') throw new Error('Build from macOS with the existing Windows x64 release available.');
  const previousConfig = yaml.load(fs.readFileSync(path.join(previous, 'builder-effective-config.yaml'), 'utf8'));
  const sqliteVersion = JSON.parse(asar.extractFile(previousArchive, 'node_modules/better-sqlite3/package.json')).version;
  const installedSqlite = require('better-sqlite3/package.json').version;
  const installedElectron = require('electron/package.json').version;
  if (previousConfig.electronVersion !== installedElectron || sqliteVersion !== installedSqlite) {
    throw new Error('Electron or better-sqlite3 differs from the known-good Windows release; obtain a matching Windows binary first.');
  }
  if (project.build?.afterPack || project.build?.nsis?.include || project.build?.nsis?.script) {
    throw new Error('Existing afterPack or NSIS customization must be explicitly integrated before building.');
  }
  if (fs.existsSync(output)) throw new Error(`Output already exists: ${output}`);
  const binary = fs.readFileSync(previousBinary);
  if (binary.length < 64) throw new Error('The saved better-sqlite3 binary is not a Windows x64 PE.');
  const pe = binary.readUInt32LE(0x3c);
  if (binary.toString('ascii', 0, 2) !== 'MZ' || pe + 6 > binary.length ||
      binary.toString('binary', pe, pe + 4) !== 'PE\0\0' || binary.readUInt16LE(pe + 4) !== 0x8664) {
    throw new Error('The saved better-sqlite3 binary is not a Windows x64 PE.');
  }
  return { sqliteVersion, installedElectron };
}

function askPassword(message) {
  const appleScript = `text returned of (display dialog "${message}" default answer "" with hidden answer buttons {"Cancel", "OK"} default button "OK")`;
  const result = spawnSync('/usr/bin/osascript', ['-e', appleScript], { encoding: 'buffer', maxBuffer: 16384 });
  if (result.status !== 0 || !result.stdout) throw new Error('Password entry cancelled or unavailable.');
  const text = result.stdout.toString('utf8').replace(/\r?\n$/, '');
  result.stdout.fill(0);
  if (!text || text.length >= 1024 || text.includes('\0') || /[\r\n]/.test(text)) {
    throw new Error('Password must be nonempty, single-line, and shorter than 1024 UTF-16 code units.');
  }
  return text;
}

function patchTemplate(script) {
  const pageMarker = '!ifdef ONE_CLICK\n  !include "oneClick.nsh"';
  const initMarker = 'Function .onInit\n  Call setInstallSectionSpaceRequired';
  if (script.split(pageMarker).length !== 2 || script.split(initMarker).length !== 2 ||
      script.includes('Function PasswordPostInit')) {
    throw new Error('Unsupported electron-builder NSIS template; inspect it before adapting the gate.');
  }
  return script
    .replace(pageMarker, '!insertmacro GatePage\n\n' + pageMarker)
    .replace(initMarker, 'Function .onInit\n  !insertmacro GateSilentCheck\nFunctionEnd\n\nFunction PasswordPostInit\n  Call setInstallSectionSpaceRequired');
}

function makeVerifier() {
  const first = askPassword('Enter the existing installer password.');
  const second = askPassword('Confirm the existing installer password.');
  if (first !== second) throw new Error('Passwords do not match.');
  const passwordBytes = Buffer.from(first, 'utf16le');
  const salt = crypto.randomBytes(16);
  try {
    return { salt, verifier: crypto.pbkdf2Sync(passwordBytes, salt, 600000, 32, 'sha256') };
  } finally {
    passwordBytes.fill(0);
  }
}

async function replaceNativeModule(archive, binaryPath, replacement) {
  if (!asar.statFile(archive, binaryPath).unpacked) throw new Error('The native module must be unpacked.');
  const temporary = fs.mkdtempSync(path.join(path.dirname(archive), '.native-asar-'));
  try {
    const streams = asar.listPackage(archive).map((entry) => {
      const file = entry.replace(/^\//, '');
      const metadata = asar.statFile(archive, file, false);
      if (metadata.link) throw new Error(`Unexpected ASAR symlink: ${file}. Review native packaging before proceeding.`);
      const unpacked = Boolean(metadata.unpacked);
      if (metadata.files) return { path: file, type: 'directory', unpacked };
      const source = file === binaryPath ? replacement : `${archive}.unpacked/${file}`;
      return {
        path: file, type: 'file', unpacked,
        stat: { size: file === binaryPath ? fs.statSync(replacement).size : metadata.size, mode: metadata.executable ? 0o755 : 0o644 },
        streamGenerator: () => unpacked ? fs.createReadStream(source) : Readable.from(asar.extractFile(archive, file)),
      };
    });
    const rebuilt = path.join(temporary, 'app.asar');
    await asar.createPackageFromStreams(rebuilt, streams);
    const expected = crypto.createHash('sha256').update(fs.readFileSync(replacement)).digest('hex');
    if (asar.statFile(rebuilt, binaryPath).integrity?.hash !== expected) throw new Error('Rebuilt native module integrity does not match.');
    fs.copyFileSync(path.join(`${rebuilt}.unpacked`, binaryPath), path.join(`${archive}.unpacked`, binaryPath));
    fs.renameSync(rebuilt, archive);
    asar.uncache(archive);
  } finally {
    fs.rmSync(temporary, { recursive: true, force: true });
  }
}

async function main() {
  const { sqliteVersion, installedElectron } = assertPrerequisites();
  const { salt, verifier } = makeVerifier();
  const generated = path.join(root, 'build', `.installer-verifier-${crypto.randomBytes(12).toString('hex')}.nsh`);
  const include = path.join(root, 'build/installer-password.nsh');
  const original = NsisTarget.prototype.computeScriptAndSignUninstaller;
  try {
    process.env.APP_BUILDER_TMP_DIR = path.join(root, 'build');
    process.env.TMPDIR = path.join(root, 'build');
    fs.writeFileSync(generated, `!define GATE_SALT "${salt.toString('hex')}"\n!define GATE_VERIFIER "${verifier.toString('hex')}"\n!include "${include}"\n`, { flag: 'wx', mode: 0o600 });
    verifier.fill(0);
    NsisTarget.prototype.computeScriptAndSignUninstaller = async function (...args) {
      const result = await original.apply(this, args);
      if (result.isCustomScript) throw new Error('Custom NSIS scripts are not supported by this build.');
      result.script = patchTemplate(result.script);
      return result;
    };
    const frontend = spawnSync('npm', ['run', 'build'], { cwd: root, stdio: 'inherit' });
    if (frontend.status !== 0) throw new Error('Frontend build failed.');
    await build({
      projectDir: root,
      targets: Platform.WINDOWS.createTarget('nsis', 1),
      config: {
        directories: { output },
        electronVersion: installedElectron,
        npmRebuild: false,
        nsis: { include: generated, deleteAppDataOnUninstall: false },
        afterPack: async (context) => {
          if (context.electronPlatformName !== 'win32' || context.arch !== 1) throw new Error('Expected Windows x64 packaging.');
          const resources = path.join(context.appOutDir, 'resources');
          const actualVersion = JSON.parse(asar.extractFile(path.join(resources, 'app.asar'), 'node_modules/better-sqlite3/package.json')).version;
          if (actualVersion !== sqliteVersion) throw new Error('Packaged better-sqlite3 version does not match the saved binary.');
          const destination = path.join(resources, 'app.asar.unpacked', binaryRelative);
          if (!fs.existsSync(destination)) throw new Error('Packaged better-sqlite3 binary is missing.');
          await replaceNativeModule(path.join(resources, 'app.asar'), binaryRelative, previousBinary);
          if (!fs.readFileSync(destination).equals(fs.readFileSync(previousBinary))) throw new Error('Native binary copy verification failed.');
          const integrity = await computeData({ resourcesPath: resources, resourcesRelativePath: '', resourcesDestinationPath: resources });
          const executablePath = path.join(context.appOutDir, `${project.build.productName}.exe`);
          const executable = NtExecutable.from(fs.readFileSync(executablePath));
          const resource = NtExecutableResource.from(executable);
          const entries = resource.entries.filter((entry) => entry.type === 'INTEGRITY' && entry.id === 'ELECTRONASAR');
          if (entries.length !== 1) throw new Error('Expected exactly one executable ASAR integrity resource.');
          entries[0].bin = Buffer.from(JSON.stringify(Object.entries(integrity).map(([file, { algorithm: alg, hash: value }]) => ({ file: path.win32.normalize(file), alg, value }))));
          resource.outputResource(executable);
          fs.writeFileSync(executablePath, Buffer.from(executable.generate()));
        },
      },
    });
  } finally {
    NsisTarget.prototype.computeScriptAndSignUninstaller = original;
    verifier.fill(0);
    fs.rmSync(generated, { force: true });
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`Protected installer build failed: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { patchTemplate, replaceNativeModule };
