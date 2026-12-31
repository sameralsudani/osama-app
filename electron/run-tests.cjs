const { spawnSync } = require('node:child_process');
const electronBinary = require('electron');

const result = spawnSync(
  electronBinary,
  ['--test', 'src/utils.test.mjs', 'src/i18n.test.mjs', 'src/import-queue.test.mjs', 'electron/database.test.cjs', 'electron/main.test.cjs', 'electron/local-auth.test.cjs', 'electron/license.test.cjs', 'scripts/build-protected-installer.test.cjs', 'electron/card-pdf.test.cjs', 'electron/automatic-backup.test.cjs', 'electron/sales-history-export.test.cjs', 'electron/secure-zip.test.cjs'],
  {
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
    stdio: 'inherit',
  }
);

if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
