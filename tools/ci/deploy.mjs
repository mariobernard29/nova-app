#!/usr/bin/env node
/**
 * Continuous deploy for sideloaded Android installs (run by .github/workflows/deploy.yml).
 *
 *   1. Resolve this commit's Android runtime version (fingerprint policy).
 *   2. Compare with the runtime of the APK in the latest GitHub Release (latest.json).
 *   3. Same runtime  → JS-only change: `eas update` on the channel; phones pick it up on next launch.
 *      Different    → native change: build a new APK on EAS, attach it + latest.json to a new GitHub
 *                     Release (the app offers it), then publish the update so the new binary starts current.
 *
 * Env: EXPO_TOKEN, GH_TOKEN (for `gh`), GITHUB_REPOSITORY, GITHUB_SHA. Flags: --force-build, --dry-run.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const PROFILE = 'preview';
const CHANNEL = 'preview';
const args = new Set(process.argv.slice(2));
const dry = args.has('--dry-run');
const sha = (process.env.GITHUB_SHA ?? 'local').slice(0, 7);
const repo = process.env.GITHUB_REPOSITORY ?? 'mariobernard29/nova-app';

const run = (cmd, argv, opts = {}) => {
  console.log(`$ ${cmd} ${argv.join(' ')}`);
  if (dry && opts.mutates) return '';
  return execFileSync(cmd, argv, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], shell: process.platform === 'win32' });
};
/** The JSON a command printed (EAS/expo may log text before it). */
const json = (out) => JSON.parse(out.slice(Math.min(...['{', '['].map((c) => out.indexOf(c)).filter((i) => i >= 0))));

const runtime = json(run('npx', ['expo-updates', 'runtimeversion:resolve', '--platform', 'android'])).runtimeVersion;
console.log(`runtime (this commit): ${runtime}`);

let published = null;
try {
  const res = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
    headers: { Accept: 'application/vnd.github+json' },
  });
  if (res.ok) {
    const asset = (await res.json()).assets?.find((a) => a.name === 'latest.json');
    if (asset) published = await (await fetch(asset.browser_download_url)).json();
  }
} catch (e) {
  console.warn('could not read latest release:', e.message);
}
console.log(`runtime (latest APK):  ${published?.runtimeVersion ?? 'none'}`);

const message = (run('git', ['log', '-1', '--pretty=%s']).trim() || `deploy ${sha}`).slice(0, 200);
const needsBuild = args.has('--force-build') || published?.runtimeVersion !== runtime;

if (needsBuild) {
  const version = JSON.parse(readFileSync('app.json', 'utf8')).expo.version;
  const out = run(
    'npx',
    ['eas-cli@latest', 'build', '--profile', PROFILE, '--platform', 'android', '--non-interactive', '--wait', '--json'],
    { mutates: true },
  );
  if (!dry) {
    const builds = json(out);
    const build = Array.isArray(builds) ? builds[0] : builds;
    const apkUrl = build?.artifacts?.applicationArchiveUrl ?? build?.artifacts?.buildUrl;
    if (!apkUrl) throw new Error(`EAS build finished without an artifact URL: ${JSON.stringify(build?.artifacts)}`);
    run('curl', ['-fsSL', '-o', 'nova.apk', apkUrl]);
    const tag = `v${version}-${sha}`;
    const manifest = {
      version,
      runtimeVersion: runtime,
      apkUrl: `https://github.com/${repo}/releases/download/${tag}/nova.apk`,
      notes: message,
      publishedAt: new Date().toISOString(),
    };
    writeFileSync('latest.json', JSON.stringify(manifest, null, 2));
    run(
      'gh',
      [
        'release',
        'create',
        tag,
        'nova.apk',
        'latest.json',
        '--title',
        `NŌVA ${version} (${sha})`,
        '--notes',
        message,
        '--latest',
      ],
      {
        mutates: true,
      },
    );
  }
}

run(
  'npx',
  [
    'eas-cli@latest',
    'update',
    '--channel',
    CHANNEL,
    '--environment',
    PROFILE,
    '--platform',
    'android',
    '--message',
    message,
    '--non-interactive',
  ],
  {
    mutates: true,
  },
);
console.log(needsBuild ? 'New APK released and update published.' : 'JS update published.');
