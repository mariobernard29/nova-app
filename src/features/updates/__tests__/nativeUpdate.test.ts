import { describe, expect, it } from 'vitest';

import { fetchLatestManifest, manifestUrlOf, needsNewApk, parseManifest } from '../nativeUpdate';

const manifest = { version: '0.2.0', runtimeVersion: 'abc', apkUrl: 'https://github.com/x/y/releases/download/v1/nova.apk' };

describe('native updates', () => {
  it('parses a valid manifest and rejects bad ones', () => {
    expect(parseManifest(manifest)?.runtimeVersion).toBe('abc');
    expect(parseManifest({ ...manifest, apkUrl: 'http://insecure' })).toBeNull();
    expect(parseManifest({ version: '1' })).toBeNull();
    expect(parseManifest(null)).toBeNull();
  });

  it('finds latest.json among release assets', () => {
    expect(
      manifestUrlOf({
        assets: [
          { name: 'nova.apk', browser_download_url: 'a' },
          { name: 'latest.json', browser_download_url: 'b' },
        ],
      }),
    ).toBe('b');
    expect(manifestUrlOf({})).toBeNull();
  });

  it('asks for a new APK only when the runtime differs', () => {
    const m = parseManifest(manifest);
    expect(needsNewApk('abc', m)).toBe(false);
    expect(needsNewApk('old', m)).toBe(true);
    expect(needsNewApk(null, m)).toBe(false);
    expect(needsNewApk('old', null)).toBe(false);
  });

  it('fetches release then manifest; tolerates failures', async () => {
    const fake = (async (url: string) => {
      if (url.includes('api.github.com'))
        return { ok: true, json: async () => ({ assets: [{ name: 'latest.json', browser_download_url: 'https://m' }] }) };
      return { ok: true, json: async () => manifest };
    }) as unknown as typeof fetch;
    expect((await fetchLatestManifest(fake))?.version).toBe('0.2.0');
    const failing = (async () => {
      throw new Error('offline');
    }) as unknown as typeof fetch;
    expect(await fetchLatestManifest(failing)).toBeNull();
  });
});
