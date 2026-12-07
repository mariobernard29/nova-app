/**
 * Native (APK) updates for sideloaded installs. JS-only changes arrive through EAS Update; when a change
 * needs a new binary, CI publishes a GitHub Release with the APK and a `latest.json` manifest. If that
 * manifest's runtime differs from the one this binary runs, the app offers the APK (opened in the browser,
 * so Android's own installer handles it — no install permission needed).
 * Pure TS: no RN imports.
 */
export const RELEASES_API = 'https://api.github.com/repos/mariobernard29/nova-app/releases/latest';
export const MANIFEST_NAME = 'latest.json';

export interface NativeManifest {
  version: string;
  runtimeVersion: string;
  apkUrl: string;
  notes?: string;
  publishedAt?: string;
}

interface GhAsset {
  name: string;
  browser_download_url: string;
}
interface GhRelease {
  tag_name?: string;
  published_at?: string;
  assets?: GhAsset[];
}

export function parseManifest(raw: unknown): NativeManifest | null {
  if (!raw || typeof raw !== 'object') return null;
  const m = raw as Record<string, unknown>;
  if (typeof m.runtimeVersion !== 'string' || typeof m.apkUrl !== 'string' || !/^https:\/\//.test(m.apkUrl)) return null;
  return {
    version: typeof m.version === 'string' ? m.version : '',
    runtimeVersion: m.runtimeVersion,
    apkUrl: m.apkUrl,
    notes: typeof m.notes === 'string' ? m.notes : undefined,
    publishedAt: typeof m.publishedAt === 'string' ? m.publishedAt : undefined,
  };
}

/** The manifest's download URL inside a GitHub "latest release" response, or null. */
export function manifestUrlOf(release: GhRelease): string | null {
  return release.assets?.find((a) => a.name === MANIFEST_NAME)?.browser_download_url ?? null;
}

/** A newer binary exists when the published runtime differs from ours (fingerprints are not ordered). */
export function needsNewApk(current: string | null | undefined, manifest: NativeManifest | null): boolean {
  return !!current && !!manifest && manifest.runtimeVersion !== current;
}

/** Fetches the latest release manifest; null when there is none or the network fails. */
export async function fetchLatestManifest(fetchFn: typeof fetch = fetch): Promise<NativeManifest | null> {
  try {
    const res = await fetchFn(RELEASES_API, { headers: { Accept: 'application/vnd.github+json' } });
    if (!res.ok) return null;
    const url = manifestUrlOf((await res.json()) as GhRelease);
    if (!url) return null;
    const m = await fetchFn(url);
    return m.ok ? parseManifest(await m.json()) : null;
  } catch {
    return null;
  }
}
