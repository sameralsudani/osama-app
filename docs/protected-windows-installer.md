# Protected Windows installer

After the release changes are ready, from the project root on macOS run:

```sh
node scripts/build-protected-installer.cjs
```

Enter the **existing** installer password privately in both macOS dialogs; do not put it in a command, environment variable, file, or chat. The script creates a fresh random salt and PBKDF2-SHA256 verifier (600,000 iterations, UTF-16LE password bytes), then removes its generated verifier include when it finishes. If interrupted forcibly, delete any `build/.installer-verifier-*.nsh` file before sharing the workspace. The password itself is not written there. Passwords must be nonempty, single-line and at most 1,023 UTF-16 code units.

The script requires the known-good `release/windows-0.1.14/win-unpacked` and its `builder-effective-config.yaml`. It refuses mismatched installed Electron or better-sqlite3 versions, disables dependency rebuilds, and copies the original Windows x64 better-sqlite3 binary into the packaged app, not the development `node_modules`. It rebuilds ASAR size/integrity metadata for the Windows binary and refreshes the executable's archive integrity resource. Unexpected archive symlinks are rejected rather than changed. Output goes to a new `release/protected-windows-<version>` directory; remove or rename an old output directory manually before retrying. Existing NSIS script/include or afterPack customizations require explicit integration.

The build adapts the installed electron-builder NSIS template in memory, failing if expected markers change. The normal uninstaller build remains unchanged. Installation and updates require the native masked prompt; cancel, wrong passwords and silent installs do not proceed. Automatic silent updates will therefore fail and must be replaced with a manual interactive installer flow. Uninstallation is not password-protected.

Before distributing, test the actual installer on Windows 10 x64: cancel, wrong password, correct password, `/S`, fresh install, and update over an existing installation. Confirm rejected attempts leave the app and installation directory unchanged, and open the installed app and its database after a successful install/update. This gate deters casual installation; it cannot protect an installer from a determined person who can modify the executable, and its embedded salted verifier permits offline password guessing. Use a strong password and control distribution.

## Thirty days after each installation

Starting with version 0.1.16, each successful password-protected installation starts exactly 30 × 24 hours of access from the installation time, not the first sign-in. The native installer atomically replaces `resources/installation.dat` with the current UTC Windows FILETIME after installing the application files and before launching the app. Incorrect passwords, cancellation at the password screen, and blocked silent installs never reach this step.

At expiry, normal access is blocked, while backup, JSON data export, and sign-out remain available. To start another 30 days, back up the data, close the app, and run **the exact same installer with the same password**, under the same Windows account. There is no Activation ID or renewal file. Reinstalling before expiry also starts a fresh 30 days. Ordinary sign-ins, app restarts, database reset, and database restore do not extend access.

Reinstallation replaces the application files only. Cards, sales, orders, companies, login, and backup settings stay separately in Electron's user-data directory; do not uninstall the app or reset its data. A new Windows account uses a different data directory. Backups remain important because reinstallation cannot protect against device failure or existing data corruption.

The app stores protected expiry/clock state separately from SQLite. A changed installation timestamp creates a new period; deleting only that protected state does not extend the timestamp's expiry. Missing or invalid installer timestamps block normal access but allow backup/export. Standard unprotected Windows builds do not create the required timestamp and are not suitable for this workflow. macOS/Linux and development launches retain a local first-sign-in period because they do not use this Windows installer.

Before distribution, also test expiry followed by reinstalling **the same version** on Windows 10: verify a new 30-day expiry, the existing login, and unchanged cards, sales, orders, companies, and backup settings. This remains offline, tamperable control rather than strong licensing; anyone with the installation password can legitimately restart the period by reinstalling.
