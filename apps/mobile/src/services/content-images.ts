import { DEFAULT_EXPERIENCE_COVER_PATH } from '@sonora/shared';
import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';

import { APP_CONFIG } from '@/config/app-config';

/** Cache Storage bucket where web content images live, keyed by absolute image URL. */
export const WEB_CONTENT_IMAGES_CACHE_NAME = 'sonora-content-images-cache';

const CONTENT_IMAGES_DIRECTORY = 'content-images';

/** Absolute URL of the default experience cover, resolved against the API origin. */
export function defaultExperienceCoverUrl(): string {
  return `${APP_CONFIG.apiBaseUrl}${DEFAULT_EXPERIENCE_COVER_PATH}`;
}

function urlHash(value: string): string {
  let hash = 5381;
  for (let i = 0; i < value.length; i += 1) {
    hash = ((hash << 5) + hash + value.charCodeAt(i)) >>> 0;
  }
  return hash.toString(36);
}

/**
 * Local filename for a remote content image: a hash of the full URL plus its
 * readable basename. Two paths that share `cover.jpg` still get distinct cache
 * entries, and the descriptive name stays legible on disk.
 */
export function contentImageFileName(imageUrl: string): string {
  const withoutQuery = imageUrl.split(/[?#]/, 1)[0] ?? '';
  const lastSlash = withoutQuery.lastIndexOf('/');
  const basename = lastSlash >= 0 ? withoutQuery.slice(lastSlash + 1) : withoutQuery;
  let decoded = basename;
  try {
    decoded = decodeURIComponent(basename);
  } catch {
    // Keep the raw segment when it is not valid percent-encoding.
  }
  const sanitized = decoded.replace(/[^a-zA-Z0-9._-]/g, '_');
  const readable = !sanitized || sanitized === '.' || sanitized === '..' ? 'image' : sanitized;
  return `${urlHash(imageUrl)}-${readable}`;
}

function nativeContentImagesDir(): string | null {
  const base = FileSystem.documentDirectory;
  if (!base) return null;
  return `${base}${CONTENT_IMAGES_DIRECTORY}/`;
}

function nativeContentImageUri(imageUrl: string): string | null {
  const dir = nativeContentImagesDir();
  if (!dir) return null;
  return `${dir}${contentImageFileName(imageUrl)}`;
}

function nativeContentImageMetadataUri(imageUrl: string): string | null {
  const targetUri = nativeContentImageUri(imageUrl);
  if (!targetUri) return null;
  return `${targetUri}.meta.json`;
}

function headerValue(
  headers: Record<string, string> | Headers | undefined | null,
  name: string,
): string | null {
  if (!headers) return null;
  const lower = name.toLowerCase();
  if (typeof (headers as Headers).get === 'function') {
    return (headers as Headers).get(name) ?? null;
  }
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === lower) return value ?? null;
  }
  return null;
}

async function openWebContentImageCache(): Promise<Cache | null> {
  if (typeof caches === 'undefined') return null;
  try {
    return await caches.open(WEB_CONTENT_IMAGES_CACHE_NAME);
  } catch {
    return null;
  }
}

async function readNativeEtag(imageUrl: string): Promise<string | null> {
  try {
    const metadataUri = nativeContentImageMetadataUri(imageUrl);
    if (!metadataUri) return null;
    const info = await FileSystem.getInfoAsync(metadataUri);
    if (!info.exists) return null;
    const content = await FileSystem.readAsStringAsync(metadataUri);
    const parsed = JSON.parse(content) as { etag?: unknown };
    return typeof parsed.etag === 'string' && parsed.etag ? parsed.etag : null;
  } catch {
    return null;
  }
}

async function writeNativeEtag(imageUrl: string, etag: string | null): Promise<void> {
  if (!etag) return;
  try {
    const metadataUri = nativeContentImageMetadataUri(imageUrl);
    if (!metadataUri) return;
    await FileSystem.writeAsStringAsync(metadataUri, JSON.stringify({ etag }));
  } catch {
    // Metadata is an optimisation for conditional revalidation, never required.
  }
}

/**
 * Returns the local `file://` URI for a cached content image on native, or null
 * when absent. Web reads the cached blob through `getCachedContentImageBlob` so
 * the caller that renders it owns and revokes the object URL.
 */
export async function getCachedContentImageUri(imageUrl: string): Promise<string | null> {
  if (!imageUrl || Platform.OS === 'web') return null;
  try {
    const targetUri = nativeContentImageUri(imageUrl);
    if (!targetUri) return null;
    const info = await FileSystem.getInfoAsync(targetUri);
    return info.exists ? (info.uri ?? targetUri) : null;
  } catch {
    return null;
  }
}

/** Returns the cached image blob on web, or null when absent. */
export async function getCachedContentImageBlob(imageUrl: string): Promise<Blob | null> {
  if (!imageUrl) return null;
  try {
    const cache = await openWebContentImageCache();
    if (!cache) return null;
    const cached = await cache.match(imageUrl);
    if (!cached) return null;
    return await cached.blob();
  } catch {
    return null;
  }
}

/**
 * Downloads a content image into the local cache when it is not already there.
 *
 * Throws when the transfer cannot complete; callers that do not want an image
 * problem to fail an audio download catch and log it.
 */
export async function cacheContentImage(imageUrl: string): Promise<void> {
  if (!imageUrl) return;

  if (Platform.OS === 'web') {
    const cache = await openWebContentImageCache();
    if (!cache) throw new Error('Content image cache unavailable');
    const existing = await cache.match(imageUrl);
    if (existing) return;
    const response = await fetch(imageUrl);
    if (!response.ok) {
      throw new Error(`Content image fetch failed with status ${response.status}`);
    }
    await cache.put(imageUrl, response);
    return;
  }

  const dir = nativeContentImagesDir();
  const targetUri = nativeContentImageUri(imageUrl);
  if (!dir || !targetUri) throw new Error('Content image storage unavailable');

  const existing = await FileSystem.getInfoAsync(targetUri);
  if (existing.exists) return;

  await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  const result = await FileSystem.downloadAsync(imageUrl, targetUri);
  if (
    result &&
    typeof result.status === 'number' &&
    (result.status < 200 || result.status >= 300)
  ) {
    // downloadAsync writes the body before the status check; never keep an error
    // body as if it were a cached image.
    try {
      await FileSystem.deleteAsync(targetUri, { idempotent: true });
    } catch {
      // Best effort cleanup; the failure below is the contract.
    }
    throw new Error(`Content image download failed with status ${result.status}`);
  }
  const etag = headerValue(result?.headers, 'etag');
  await writeNativeEtag(imageUrl, etag);
}

/**
 * Refreshes a cached content image with a conditional GET.
 *
 * Only cached images are revalidated. A 304 leaves the stored file/cache entry
 * untouched; a 200 replaces it and stores the new ETag (sidecar file on native,
 * cached Response headers on web). Best effort: errors never escape.
 */
export async function revalidateContentImage(imageUrl: string): Promise<void> {
  if (!imageUrl) return;
  try {
    if (Platform.OS === 'web') {
      const cache = await openWebContentImageCache();
      if (!cache) return;
      const cached = await cache.match(imageUrl);
      if (!cached) return;
      const etag = cached.headers.get('etag');
      const headers: Record<string, string> = {};
      if (etag) headers['If-None-Match'] = etag;
      const response = await fetch(imageUrl, { headers });
      if (response.status === 304 || !response.ok) return;
      await cache.put(imageUrl, response);
      return;
    }

    const targetUri = nativeContentImageUri(imageUrl);
    if (!targetUri) return;
    const info = await FileSystem.getInfoAsync(targetUri);
    if (!info.exists) return;
    const etag = await readNativeEtag(imageUrl);
    const headers: Record<string, string> = {};
    if (etag) headers['If-None-Match'] = etag;
    const response = await fetch(imageUrl, { headers });
    if (response.status === 304 || !response.ok) return;

    const dir = nativeContentImagesDir();
    if (!dir) return;
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
    const result = await FileSystem.downloadAsync(imageUrl, targetUri);
    if (
      result &&
      typeof result.status === 'number' &&
      (result.status < 200 || result.status >= 300)
    ) {
      return;
    }
    const newEtag = headerValue(result?.headers, 'etag') ?? headerValue(response.headers, 'etag');
    await writeNativeEtag(imageUrl, newEtag);
  } catch {
    // Revalidation is best effort: the caller keeps rendering the cached copy.
  }
}
