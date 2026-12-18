import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';

import { ApiClient } from '@/services/api-client';

/**
 * Themes that offer the "download all" prompt when their list opens.
 */
export const BULK_DOWNLOAD_THEME_KEYS = ['somos-raices', 'umepay-archivos'] as const;

export function isBulkDownloadTheme(themeKey?: string | null): boolean {
  return (
    typeof themeKey === 'string' &&
    (BULK_DOWNLOAD_THEME_KEYS as readonly string[]).includes(themeKey)
  );
}

const WEB_CACHE_NAME = 'sonora-audio-cache';

function webCacheKey(trackId: string): string {
  return `https://sonora.local/tracks/${trackId}`;
}

function nativeTrackDir(trackId: string): string {
  return `${FileSystem.documentDirectory}tracks/${trackId}/`;
}

async function openWebCache(): Promise<Cache | null> {
  if (typeof caches === 'undefined') return null;
  try {
    return await caches.open(WEB_CACHE_NAME);
  } catch {
    return null;
  }
}

/** Whether the mobile app already holds the audio for this track. */
export async function isTrackStoredOnDevice(trackId: string): Promise<boolean> {
  if (!trackId) return false;

  if (Platform.OS === 'web') {
    const cache = await openWebCache();
    if (!cache) return false;
    try {
      return Boolean(await cache.match(webCacheKey(trackId)));
    } catch {
      return false;
    }
  }

  try {
    const info = await FileSystem.getInfoAsync(`${nativeTrackDir(trackId)}audio.mp3`);
    return info.exists;
  } catch {
    return false;
  }
}

/** Remove the stored audio for one track, so the next enqueue downloads it again. */
export async function removeTrackStoredOnDevice(trackId: string): Promise<void> {
  if (!trackId) return;

  if (Platform.OS === 'web') {
    const cache = await openWebCache();
    if (!cache) return;
    try {
      await cache.delete(webCacheKey(trackId));
    } catch {
      // A missing cache entry is already the desired state.
    }
    return;
  }

  try {
    const audioUri = `${nativeTrackDir(trackId)}audio.mp3`;
    const info = await FileSystem.getInfoAsync(audioUri);
    if (info.exists) {
      await FileSystem.deleteAsync(audioUri);
    }
    const metadataUri = `${nativeTrackDir(trackId)}metadata.json`;
    const metaInfo = await FileSystem.getInfoAsync(metadataUri);
    if (metaInfo.exists) {
      await FileSystem.deleteAsync(metadataUri);
    }
  } catch {
    // Nothing stored means nothing to remove.
  }
}

const sizeCache = new Map<string, number>();

/**
 * Total size of an audio URL, read with a one-byte Range request.
 *
 * `Content-Range: bytes 0-0/<total>` carries the full object size; a server that
 * ignores Range answers 200 with the total in `Content-Length`. A failed probe
 * returns null instead of guessing from duration or bitrate.
 */
export async function fetchTrackSizeBytes(url: string): Promise<number | null> {
  if (!url) return null;
  const cached = sizeCache.get(url);
  if (cached !== undefined) return cached;

  try {
    const response = await ApiClient.fetchWithDeviceId(url, {
      method: 'GET',
      headers: { Range: 'bytes=0-0' },
    });

    if (!response.ok && response.status !== 206) return null;

    const contentRange = response.headers.get('content-range');
    const rangeMatch = contentRange?.match(/\/(\d+)\s*$/);
    let total = rangeMatch ? Number(rangeMatch[1]) : NaN;

    if (!Number.isFinite(total)) {
      const contentLength = Number(response.headers.get('content-length'));
      if (response.status === 200 && Number.isFinite(contentLength) && contentLength > 0) {
        total = contentLength;
      }
    }

    if (!Number.isFinite(total) || total <= 0) return null;
    sizeCache.set(url, total);
    return total;
  } catch {
    return null;
  }
}
