// electron-builder configuration for both release channels.
//
//   RENOVUE_CHANNEL=production (default)  →  "Renovue"       Renovue_Installer.exe
//   RENOVUE_CHANNEL=test                  →  "Renovue Test"  Renovue_Test_Installer.exe
//
// The two are separate apps (different appId and productName), so both can be installed at once,
// each with its own Start-menu entry and its own data folder (%APPDATA%\Renovue vs
// %APPDATA%\Renovue Test). Only Production registers the .reno file type.
//
// RENOVUE_VERSION overrides the version baked into the build (the release script uses it for
// test builds, e.g. 0.1.1-test.202612121530). Updates are served from the public releases repo:
//   Production: https://github.com/Dewie123/renovue-releases/releases/latest/download/latest.yml
//   Test:       https://github.com/Dewie123/renovue-releases/releases/download/test-latest/test.yml
// See scripts/release.mjs and README.md ("Releasing").
const RELEASES = 'https://github.com/Dewie123/renovue-releases/releases';
const channel = process.env.RENOVUE_CHANNEL === 'test' ? 'test' : 'production';
const test = channel === 'test';
const name = test ? 'Renovue Test' : 'Renovue';

// Microsoft Store package (Production only): `electron-builder --win appx` builds
// release/Renovue_Store.appx for upload in Partner Center. The Store signs it, so no certificate
// is needed. The three identity values are copied from Partner Center → Product identity into
// build/store-identity.json (they are public: every installed package shows them); the Store
// rejects a package whose identity differs. scripts/release.mjs builds the package only once
// they are filled in. Inside the Store package the app's own updater is off (electron/main.cjs,
// process.windowsStore): the Store delivers updates.
const store = require('./build/store-identity.json');
const storeReady = Boolean(store.identityName && store.publisher && store.publisherDisplayName);

/** @type {import('electron-builder').Configuration} */
module.exports = {
  appId: test ? 'com.dewie123.renovue.test' : 'com.dewie123.renovue',
  productName: name,
  copyright: 'Copyright © 2026 Dewie123',
  directories: { output: test ? 'release/test' : 'release', buildResources: 'build' },
  files: ['dist/**/*', 'electron/**/*', 'package.json'],
  asar: true,
  // Written into the packaged package.json; electron/main.cjs reads renovueChannel.
  extraMetadata: {
    renovueChannel: channel,
    // Separate package name for Test, so its updater download cache (%LOCALAPPDATA%\<name>-updater)
    // never mixes with Production's. (The data folder follows productName, already separate.)
    ...(test ? { name: 'renovue-test' } : {}),
    ...(process.env.RENOVUE_VERSION ? { version: process.env.RENOVUE_VERSION } : {}),
  },
  win: {
    target: ['nsis'],
    icon: test ? 'build/icon-test.png' : 'build/icon.png',
  },
  nsis: {
    oneClick: false,
    allowToChangeInstallationDirectory: true,
    perMachine: false,
    createDesktopShortcut: true,
    createStartMenuShortcut: true,
    shortcutName: name,
    uninstallDisplayName: name,
    artifactName: test ? 'Renovue_Test_Installer.${ext}' : 'Renovue_Installer.${ext}',
    installerSidebar: 'build/installerSidebar.bmp',
    uninstallerSidebar: 'build/installerSidebar.bmp',
    installerHeader: test ? 'build/installerHeader-test.bmp' : 'build/installerHeader.bmp',
    runAfterFinish: true,
    deleteAppDataOnUninstall: false,
  },
  // Generates resources/app-update.yml (where the installed app looks for updates). Uploading is
  // done by scripts/release.mjs, never by electron-builder itself (--publish never).
  // channel: Test builds now have plain X.Y.Z versions, so the feed can't be told apart by a
  // '-test' suffix any more; naming the channel keeps Test on test.yml and production on latest.yml.
  publish: [{ provider: 'generic', url: test ? `${RELEASES}/download/test-latest` : `${RELEASES}/latest/download`, channel: test ? 'test' : 'latest' }],
  appx: {
    // Placeholders let a local trial package be built before the Partner Center account exists;
    // such a package cannot be uploaded.
    identityName: storeReady ? store.identityName : 'Renovue.Unregistered',
    publisher: storeReady ? store.publisher : 'CN=Unregistered',
    publisherDisplayName: storeReady ? store.publisherDisplayName : 'Unregistered',
    applicationId: 'Renovue',
    displayName: name,
    backgroundColor: '#FFFFFF',
    languages: ['en-US'],
    artifactName: 'Renovue_Store.${ext}',
  },
  fileAssociations: test ? [] : [
    { ext: 'reno', name: 'Renovue project', description: 'Renovue project', role: 'Editor' },
  ],
};
