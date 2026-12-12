// Build and publish a Renovue release to the public releases repo (Dewie123/renovue-releases).
//
//   node scripts/release.mjs test [--bump patch|minor]
//                                                     Renovue Test build (release tag test-latest, replaced each time)
//   node scripts/release.mjs production [--bump patch|minor]
//                                                     Renovue release vX.Y.Z (full release, "Latest")
//   node scripts/release.mjs test --build-only        build the Test installer locally, publish nothing
//   ... --skip-checks                                 skip typecheck + tests (not recommended)
//
// Versions (the owner's rule, 2026-12-12): plain X.Y.Z on every build, Test and production alike,
// never a "-test.<date>" suffix. Numbering started at 1.0.0.
//   patch (default) X.Y.Z+1   small changes
//   minor           X.Y+1.0   large changes
//   major           X+1.0.0   ONLY when the owner decides; needs --bump major --owner-approved
// Test: package.json's version is released as-is if it was never released (no tag vX.Y.Z yet),
// otherwise it is bumped. Either way it is committed as "Release vX.Y.Z", tagged and pushed, so
// every installer matches a tagged commit.
// Production: promotes the newest tested version (package.json) as-is; if that version already
// has a production release, it is bumped and tagged first, the same way.
//
// Authentication: the GitHub credential this PC already uses for git (Git Credential Manager),
// read with `git credential fill`. It is never printed or written anywhere.
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { join, basename } from 'node:path';

const OWNER = 'Dewie123';
const REPO = 'renovue-releases';
const TEST_TAG = 'test-latest';
const API = 'https://api.github.com';

const args = process.argv.slice(2);
const channel = args[0];
if (channel !== 'test' && channel !== 'production') {
  console.error('Usage: node scripts/release.mjs <test|production> [--bump patch|minor] [--build-only] [--skip-checks]');
  process.exit(2);
}
const buildOnly = args.includes('--build-only');
const skipChecks = args.includes('--skip-checks');
const bumpArg = args.includes('--bump') ? args[args.indexOf('--bump') + 1] : 'patch';
if (!['patch', 'minor', 'major'].includes(bumpArg)) fail(`--bump must be patch, minor or major (got ${bumpArg})`);
if (bumpArg === 'major' && !args.includes('--owner-approved')) fail('A major version (X.0.0) is the owner\'s decision. Add --owner-approved once they have asked for it.');

function fail(msg) { console.error(`\n✖ ${msg}`); process.exit(1); }
function step(msg) { console.log(`\n▶ ${msg}`); }
const git = (...a) => execFileSync('git', a, { encoding: 'utf8' }).trim();
function run(cmd, cmdArgs, env = {}) {
  const r = spawnSync(cmd, cmdArgs, { stdio: 'inherit', shell: process.platform === 'win32', env: { ...process.env, ...env } });
  if (r.status !== 0) fail(`${cmd} ${cmdArgs.join(' ')} failed (exit ${r.status})`);
}

const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const bump = (v, kind) => {
  const [maj, min, pat] = v.split('-')[0].split('.').map(Number);
  if (kind === 'major') return `${maj + 1}.0.0`;
  if (kind === 'minor') return `${maj}.${min + 1}.0`;
  return `${maj}.${min}.${pat + 1}`;
};
const tagExists = (t) => { try { git('rev-parse', '-q', '--verify', `refs/tags/${t}`); return true; } catch { return false; } };

// ---- Preconditions ----------------------------------------------------------------------------
if (!buildOnly) {
  step('Checking the source repo');
  if (git('rev-parse', '--abbrev-ref', 'HEAD') !== 'main') fail('Release from the main branch.');
  if (git('status', '--porcelain')) fail('The working tree has uncommitted changes. Commit or stash them first.');
  git('fetch', '--tags', 'origin');
  const ahead = Number(git('rev-list', '--count', 'origin/main..HEAD'));
  const behind = Number(git('rev-list', '--count', 'HEAD..origin/main'));
  if (behind) fail('main is behind origin/main. Pull first.');
  if (ahead) { console.log(`  pushing ${ahead} commit(s) to origin/main`); git('push', 'origin', 'main'); }
}
if (!skipChecks) {
  step('Typecheck and tests');
  run('pnpm', ['exec', 'tsc', '--noEmit']);
  run('pnpm', ['exec', 'vitest', 'run']);
}

// ---- Token (not needed for --build-only) ----------------------------------------------------------
let token = '';
if (!buildOnly) {
  const out = spawnSync('git', ['credential', 'fill'], { input: 'protocol=https\nhost=github.com\n\n', encoding: 'utf8' });
  token = (out.stdout.match(/^password=(.*)$/m) || [])[1] || '';
  if (!token) fail('No GitHub credential found for github.com (git credential fill).');
}
async function gh(method, url, body, headers = {}, tolerate = []) {
  const res = await fetch(url.startsWith('http') ? url : API + url, {
    method,
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...headers },
    body: body === undefined ? undefined : Buffer.isBuffer(body) ? body : JSON.stringify(body),
  });
  if ((res.status === 404 && method !== 'POST') || tolerate.includes(res.status)) return null;
  if (!res.ok) fail(`${method} ${url} → ${res.status} ${await res.text()}`);
  return res.status === 204 ? {} : res.json();
}

// ---- Version (plain X.Y.Z, see the top of this file) ----------------------------------------------
const tagged = tagExists(`v${pkg.version}`);
let version;
if (channel === 'test') {
  version = tagged ? bump(pkg.version, bumpArg) : pkg.version;
} else {
  // Promote the newest tested version, unless it already has a production release.
  const live = buildOnly ? null : await gh('GET', `/repos/${OWNER}/${REPO}/releases/tags/v${pkg.version}`);
  version = live ? bump(pkg.version, bumpArg) : pkg.version;
}
if (!/^\d+\.\d+\.\d+$/.test(version)) fail(`Version must be plain X.Y.Z (got ${version}).`);
console.log(`\n  channel ${channel}, version ${version}`);

// ---- Commit the version and tag it before building ----------------------------------------------
const prevTag = (() => { try { return git('describe', '--tags', '--abbrev=0', '--match', 'v*'); } catch { return null; } })();
if (!buildOnly) {
  if (version !== pkg.version) {
    step(`Version ${pkg.version} → ${version}`);
    pkg.version = version;
    writeFileSync('package.json', JSON.stringify(pkg, null, 2) + '\n');
    git('add', 'package.json');
    git('commit', '-m', `Release v${version}`, '-m', `Sets the app version to ${version} for the ${channel === 'test' ? 'Renovue Test' : 'production'} release (scripts/release.mjs).`);
  }
  if (!tagExists(`v${version}`)) {
    git('tag', '-a', `v${version}`, '-m', `Renovue ${version}`);
    git('push', 'origin', 'main', `v${version}`);
  } else {
    git('push', 'origin', 'main');
  }
}

// ---- Build --------------------------------------------------------------------------------------
step('Building the app and installer');
run('pnpm', ['exec', 'vite', 'build']);
// Production also builds the Microsoft Store package, once build/store-identity.json holds the
// identity from Partner Center. It is not uploaded here: it is submitted by hand in Partner Center.
const storeId = JSON.parse(readFileSync('build/store-identity.json', 'utf8'));
const withStore = channel === 'production' && Boolean(storeId.identityName && storeId.publisher && storeId.publisherDisplayName);
run('pnpm', ['exec', 'electron-builder', '--config', 'electron-builder.config.cjs', '--win', 'nsis', ...(withStore ? ['appx'] : []), '--publish', 'never'],
  { RENOVUE_CHANNEL: channel, RENOVUE_VERSION: version });
const storePackage = join('release', 'Renovue_Store.appx');
if (withStore && !existsSync(storePackage)) fail(`Expected ${storePackage} after the build.`);
const outDir = channel === 'test' ? 'release/test' : 'release';
const installer = join(outDir, channel === 'test' ? 'Renovue_Test_Installer.exe' : 'Renovue_Installer.exe');
const feedFile = join(outDir, channel === 'test' ? 'test.yml' : 'latest.yml');
for (const f of [installer, feedFile]) if (!existsSync(f)) fail(`Expected ${f} after the build.`);
const feed = readFileSync(feedFile, 'utf8');
if (!feed.includes(`version: ${version}`)) fail(`${feedFile} does not describe version ${version}:\n${feed}`);
console.log(`  ${installer} (${(statSync(installer).size / 1048576).toFixed(1)} MB)`);
if (withStore) console.log(`  ${storePackage} (${(statSync(storePackage).size / 1048576).toFixed(1)} MB)`);
if (buildOnly) { console.log('\n✔ Built (not published).'); process.exit(0); }

// ---- Release notes -----------------------------------------------------------------------------
const sha = git('rev-parse', 'HEAD');
const range = prevTag ? `${prevTag}..HEAD` : null;
const log = git('log', '--no-merges', '--format=- %s', ...(range ? [range] : ['-n', '30'])).split('\n').filter((l) => l && !l.startsWith('- Release v')).join('\n');
const notes = channel === 'test'
  ? `**Renovue Test ${version}**: a test build, not for everyday use.\n\nInstall **Renovue_Test_Installer.exe**. It installs as a separate app ("Renovue Test", orange TEST badge) with its own data, next to Renovue. Installed Test apps update themselves to the newest test build.\n\nBuilt from source commit \`${sha.slice(0, 10)}\` on ${new Date().toUTCString()}.\n\n### Changes since ${prevTag ?? 'the start'}\n${log || '- (no changes)'}\n`
  : `**Renovue ${version}**\n\nDownload **Renovue_Installer.exe** below and run it. Already installed? Renovue updates itself; you'll see "Renovue ${version} is ready to install".\n\nSource commit \`${sha.slice(0, 10)}\`.\n\n### Changes${prevTag ? ` since ${prevTag}` : ''}\n${log || '- (no changes)'}\n`;

// ---- Publish -------------------------------------------------------------------------------------
const tag = channel === 'test' ? TEST_TAG : `v${version}`;
step(`Publishing ${tag} to ${OWNER}/${REPO}`);
const existing = await gh('GET', `/repos/${OWNER}/${REPO}/releases/tags/${tag}`);
if (existing) {
  if (channel === 'production') fail(`Release ${tag} already exists in ${OWNER}/${REPO}.`);
  await gh('DELETE', `/repos/${OWNER}/${REPO}/releases/${existing.id}`);
}
if (channel === 'test') await gh('DELETE', `/repos/${OWNER}/${REPO}/git/refs/tags/${TEST_TAG}`, undefined, {}, [422]); // re-point the tag (422: none yet)
const rel = await gh('POST', `/repos/${OWNER}/${REPO}/releases`, {
  tag_name: tag, target_commitish: 'main',
  name: channel === 'test' ? `Renovue Test ${version}` : `Renovue ${version}`,
  body: notes, prerelease: channel === 'test', make_latest: channel === 'test' ? 'false' : 'true',
});
const files = [installer, feedFile, `${installer}.blockmap`].filter(existsSync);
for (const f of files) {
  const name = basename(f);
  process.stdout.write(`  uploading ${name} … `);
  const url = rel.upload_url.replace(/\{.*\}$/, `?name=${encodeURIComponent(name)}`);
  await gh('POST', url, readFileSync(f), { 'Content-Type': 'application/octet-stream' });
  console.log('done');
}

// ---- Verify what an installed app will see -----------------------------------------------------
step('Verifying the update feed');
const feedUrl = channel === 'test'
  ? `https://github.com/${OWNER}/${REPO}/releases/download/${TEST_TAG}/test.yml`
  : `https://github.com/${OWNER}/${REPO}/releases/latest/download/latest.yml`;
let live = '';
for (let i = 0; i < 10; i++) {
  const r = await fetch(feedUrl, { redirect: 'follow' });
  live = r.ok ? await r.text() : '';
  if (live.includes(`version: ${version}`)) break;
  await new Promise((res) => setTimeout(res, 3000));
}
if (!live.includes(`version: ${version}`)) fail(`The feed ${feedUrl} does not show ${version} yet.`);
console.log(`  ${feedUrl} → ${version}`);
console.log(`\n✔ Published ${rel.html_url}`);
console.log(`  Download: https://github.com/${OWNER}/${REPO}/releases/download/${tag}/${basename(installer)}`);
if (withStore) console.log(`\n  Microsoft Store: upload ${storePackage} as a new submission in Partner Center (partner.microsoft.com).`);
