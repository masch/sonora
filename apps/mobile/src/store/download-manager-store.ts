import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';
import { create } from 'zustand';

import { AnalyticsService } from '@/services/analytics';
import { ApiClient } from '@/services/api-client';
import { cacheContentImage, defaultExperienceCoverUrl } from '@/services/content-images';
import {
  nativeExperienceAudioUri,
  nativeExperienceDir,
  nativeExperienceMetadataUri,
  WEB_AUDIO_CACHE_NAME,
  webExperienceCacheKey,
} from '@/services/experience-storage';
import { getDeviceId } from '@/storage/app-storage';
import { logger } from '@/utils/logger';
import { withDeadline } from '@/utils/deadline';
import type { TranslationKeys } from '@/i18n/types';

export type DownloadStatus = 'idle' | 'queued' | 'downloading' | 'completed' | 'error';

/**
 * Download failure payload stored on the entry. Carries an i18n key (+ optional
 * interpolation params) so the UI can translate at render time — the store
 * itself has no access to the translation hook.
 */
export interface DownloadErrorPayload {
  key: TranslationKeys;
  params?: Record<string, string | number>;
}

/**
 * Typed error for known download failures. The `key`/`params` are persisted
 * to the store entry and translated by the consuming hook/component.
 */
class DownloadError extends Error {
  constructor(
    readonly key: TranslationKeys,
    readonly params?: Record<string, string | number>,
  ) {
    super(`DownloadError: ${key}`);
    this.name = 'DownloadError';
  }
}

export interface DownloadEntry {
  status: DownloadStatus;
  progress: number;
  localUri: string | null;
  errorMsg: DownloadErrorPayload | null;
  title: string;
}

export interface DownloadItem {
  experienceId: string;
  url: string;
  title: string;
  imageUrl?: string | null;
}

export interface DownloadManagerState {
  downloads: Record<string, DownloadEntry>;
  queue: DownloadItem[];
  activeCount: number;
  maxConcurrent: number;
  /** Increments whenever a download completes, so cached content images re-check. */
  cacheVersion: number;
}

export interface DownloadManagerActions {
  enqueue: (experienceId: string, url: string, title: string, imageUrl?: string | null) => void;
  cancel: (experienceId: string) => void;
  getDownload: (experienceId: string) => DownloadEntry | undefined;
  _completeDownload: (experienceId: string, localUri: string) => void;
  _failDownload: (experienceId: string, error: DownloadErrorPayload) => void;
  _updateProgress: (experienceId: string, progress: number) => void;
}

export type DownloadManagerStore = DownloadManagerState & DownloadManagerActions;

// Web playback uses blob URLs created via URL.createObjectURL as the store's
// localUri. They must stay alive as long as the download entry owns them, so
// they are registered here on creation and revoked only when the entry
// discards them (cancel of a completed download, or a failed re-download).
const webObjectUrlRegistry = new Map<string, string>();

function registerWebObjectUrl(experienceId: string, url: string): void {
  webObjectUrlRegistry.set(experienceId, url);
}

function revokeWebObjectUrl(experienceId: string): void {
  const url = webObjectUrlRegistry.get(experienceId);
  webObjectUrlRegistry.delete(experienceId);
  if (url && typeof URL.revokeObjectURL === 'function') {
    URL.revokeObjectURL(url);
  }
}

// Frees the URL a specific attempt created without touching a newer attempt's
// URL for the same track (the registry maps each track to its latest URL).
function releaseWebObjectUrl(experienceId: string, url: string): void {
  if (webObjectUrlRegistry.get(experienceId) === url) {
    webObjectUrlRegistry.delete(experienceId);
  }
  if (typeof URL.revokeObjectURL === 'function') {
    URL.revokeObjectURL(url);
  }
}

interface ActiveDownload {
  cancel: () => void;
}

// In-flight downloads by track id. A cancelled entry stays in the map until its
// promise settles, so a late completion or failure can recognise itself as stale
// and leave the cancelled entry untouched.
const activeDownloads = new Map<string, ActiveDownload>();

export const IMAGE_CACHE_TIMEOUT_MS = 5000;

// Content images are supplementary to the audio download: a cover that cannot be
// cached, or that stalls past the deadline, logs a warning and never fails or
// blocks the audio's success.
async function cacheImageWithTimeout(imageUrl: string, label: string): Promise<void> {
  try {
    await withDeadline(cacheContentImage(imageUrl), IMAGE_CACHE_TIMEOUT_MS, `${label} timed out`);
  } catch (err) {
    logger.warn('Failed to cache content image for download', imageUrl, err);
  }
}

let defaultCoverTask: Promise<void> | null = null;
let defaultCoverCached = false;

function cacheDefaultCover(): void {
  // Independent and best effort, but coalesced: a first sync of many experiences
  // issues at most one in-flight default-cover cache, bounded by the same deadline.
  if (defaultCoverCached || defaultCoverTask) return;
  const url = defaultExperienceCoverUrl();
  defaultCoverTask = cacheImageWithTimeout(url, 'default cover cache')
    .then(() => {
      defaultCoverCached = true;
    })
    .finally(() => {
      defaultCoverTask = null;
    });
}

async function cacheDownloadImage(imageUrl: string | null | undefined): Promise<void> {
  cacheDefaultCover();
  if (!imageUrl) return;
  await cacheImageWithTimeout(imageUrl, 'cover cache');
}

async function performFileDownload(
  experienceId: string,
  url: string,
  imageUrl: string | null | undefined,
  onProgress: (progress: number) => void,
  onCancelable: (cancel: () => void) => void,
  isCancelled: () => boolean,
): Promise<{ localUri: string }> {
  const parentDir = nativeExperienceDir(experienceId);
  const targetUri = nativeExperienceAudioUri(experienceId);

  // Ensure directory exists
  await FileSystem.makeDirectoryAsync(parentDir, { intermediates: true });
  if (isCancelled()) throw new Error('download cancelled');

  const deviceId = await getDeviceId();
  if (isCancelled()) throw new Error('download cancelled');

  // Perform download
  const resumable = FileSystem.createDownloadResumable(
    url,
    targetUri,
    {
      headers: deviceId ? { 'X-Device-Id': deviceId } : {},
    },
    (downloadProgress) => {
      const pct =
        (downloadProgress.totalBytesWritten / downloadProgress.totalBytesExpectedToWrite) * 100;
      onProgress(Math.floor(pct));
    },
  );
  if (isCancelled()) throw new Error('download cancelled');
  onCancelable(() => {
    void resumable.cancelAsync?.().catch(() => {});
  });
  const result = await resumable.downloadAsync();
  if (isCancelled()) throw new Error('download cancelled');

  if (!result || !result.uri) {
    throw new DownloadError('errors.downloadWriteFailed');
  }

  // Save ETag to metadata file if available
  let etag: string | undefined;
  if (result.headers) {
    const headersLower = Object.fromEntries(
      Object.entries(result.headers).map(([k, v]) => [k.toLowerCase(), v]),
    );
    etag = headersLower['x-audio-etag'] || headersLower['etag'];
  }

  if (etag || imageUrl) {
    try {
      const metadataUri = nativeExperienceMetadataUri(experienceId);
      await FileSystem.writeAsStringAsync(metadataUri, JSON.stringify({ etag, url, imageUrl }));
    } catch (err) {
      logger.error('Failed to write metadata for track', experienceId, err);
    }
  }

  if (!isCancelled()) {
    await cacheDownloadImage(imageUrl);
  }

  return { localUri: result.uri };
}

async function performWebDownload(
  experienceId: string,
  url: string,
  imageUrl: string | null | undefined,
  onProgress: (progress: number) => void,
  signal?: AbortSignal,
): Promise<{ localUri: string }> {
  // Check Cache Storage first — avoids a network round-trip for already-downloaded tracks.
  // This is the primary guard against offline failures: after a page refresh the Zustand
  // store is empty (ephemeral) even when the file was previously cached, so we must
  // re-check the Cache API before touching the network.
  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(WEB_AUDIO_CACHE_NAME);
      const cacheKey = webExperienceCacheKey(experienceId);
      const cached = await cache.match(cacheKey);
      if (cached) {
        const blob = await cached.blob();
        onProgress(100);
        const localUri = URL.createObjectURL(blob);
        registerWebObjectUrl(experienceId, localUri);
        if (!signal?.aborted) {
          await cacheDownloadImage(imageUrl);
        }
        return { localUri };
      }
    } catch {
      // Cache miss or storage error — fall through to network download
    }
  }

  const response = await ApiClient.fetchWithDeviceId(url, signal ? { signal } : undefined);
  if (!response.ok) {
    throw new DownloadError('errors.fetchFailed', { status: String(response.status) });
  }

  const etag = response.headers.get('x-audio-etag') || response.headers.get('etag');

  const reader = response.body?.getReader();
  // Fallback if Cache Storage or body reader is unavailable
  if (typeof caches === 'undefined' || !reader) {
    const blob = await response.blob();
    const localUri = URL.createObjectURL(blob);
    registerWebObjectUrl(experienceId, localUri);
    if (!signal?.aborted) {
      await cacheDownloadImage(imageUrl);
    }
    return { localUri };
  }

  const cache = await caches.open(WEB_AUDIO_CACHE_NAME);
  const contentLength = response.headers.get('content-length');
  const total = contentLength ? parseInt(contentLength, 10) : 0;

  let receivedLength = 0;
  const chunks: Uint8Array[] = [];

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    if (signal?.aborted) throw new Error('download cancelled');

    chunks.push(value);
    receivedLength += value.length;

    if (total > 0) {
      const pct = (receivedLength / total) * 100;
      onProgress(Math.min(99, Math.floor(pct))); // Hold at 99% until completed
    }
  }

  if (signal?.aborted) throw new Error('download cancelled');

  const blob = new Blob(chunks as BlobPart[], { type: 'audio/mpeg' });
  const localUri = URL.createObjectURL(blob);
  registerWebObjectUrl(experienceId, localUri);

  // Cache the response constructed from the downloaded blob using a stable cache key
  const cachedResponse = new Response(blob, {
    headers: {
      'Content-Type': 'audio/mpeg',
      'Content-Length': blob.size.toString(),
      ...(etag ? { ETag: etag } : {}),
      ...(etag ? { 'x-audio-etag': etag } : {}),
    },
  });
  const cacheKey = webExperienceCacheKey(experienceId);
  try {
    await cache.put(cacheKey, cachedResponse);
  } catch (err) {
    releaseWebObjectUrl(experienceId, localUri);
    throw err;
  }

  if (!signal?.aborted) {
    await cacheDownloadImage(imageUrl);
  }

  return { localUri };
}

async function performDownload(
  experienceId: string,
  url: string,
  title: string,
  imageUrl?: string | null,
) {
  const isWeb = Platform.OS === 'web';

  AnalyticsService.trackEvent('audio_download_started', { track_id: experienceId, url, title });

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  let cancelled = false;
  let cancelNative: (() => void) | null = null;
  const handle: ActiveDownload = {
    cancel: () => {
      cancelled = true;
      controller?.abort();
      cancelNative?.();
    },
  };
  activeDownloads.set(experienceId, handle);
  const isCurrent = () =>
    !cancelled &&
    activeDownloads.get(experienceId) === handle &&
    useDownloadManagerStore.getState().downloads[experienceId]?.status === 'downloading';
  const onProgress = (progress: number) => {
    if (isCurrent()) useDownloadManagerStore.getState()._updateProgress(experienceId, progress);
  };

  try {
    const { localUri } = isWeb
      ? await performWebDownload(experienceId, url, imageUrl, onProgress, controller?.signal)
      : await performFileDownload(
          experienceId,
          url,
          imageUrl,
          onProgress,
          (cancel) => {
            if (cancelled) return;
            cancelNative = cancel;
          },
          () => cancelled,
        );

    if (!isCurrent()) {
      if (isWeb) releaseWebObjectUrl(experienceId, localUri);
      return;
    }
    useDownloadManagerStore.getState()._completeDownload(experienceId, localUri);
  } catch (err: unknown) {
    if (!isCurrent()) return;
    const raw = err instanceof Error ? err.message : String(err);
    logger.error('Download failed for', experienceId, raw);
    useDownloadManagerStore
      .getState()
      ._failDownload(
        experienceId,
        err instanceof DownloadError
          ? { key: err.key, params: err.params }
          : { key: 'errors.downloadFailed' },
      );
  } finally {
    if (activeDownloads.get(experienceId) === handle) activeDownloads.delete(experienceId);
  }
}

function processQueue(
  get: () => DownloadManagerStore,
  set: (state: Partial<DownloadManagerStore>) => void,
) {
  let state = get();
  while (state.queue.length > 0 && state.activeCount < state.maxConcurrent) {
    const next = state.queue[0];
    const remaining = state.queue.slice(1);

    const updatedDownloads = {
      ...state.downloads,
      [next.experienceId]: {
        status: 'downloading' as DownloadStatus,
        progress: 0,
        localUri: null,
        errorMsg: null,
        title: next.title,
      },
    };

    set({
      queue: remaining,
      downloads: updatedDownloads,
      activeCount: state.activeCount + 1,
    });

    // Fire-and-forget the actual download
    performDownload(next.experienceId, next.url, next.title, next.imageUrl);

    state = get(); // Refresh state for next loop iteration
  }
}

export const useDownloadManagerStore = create<DownloadManagerStore>((set, get) => ({
  downloads: {},
  queue: [],
  activeCount: 0,
  maxConcurrent: 3,
  cacheVersion: 0,

  enqueue: (experienceId: string, url: string, title: string, imageUrl?: string | null) => {
    const existing = get().downloads[experienceId];
    if (existing && (existing.status === 'downloading' || existing.status === 'completed')) {
      return;
    }

    // Initialize entry
    set({
      downloads: {
        ...get().downloads,
        [experienceId]: {
          status: 'queued',
          progress: 0,
          localUri: null,
          errorMsg: null,
          title,
        },
      },
    });

    if (get().activeCount < get().maxConcurrent) {
      // Start immediately
      set({
        downloads: {
          ...get().downloads,
          [experienceId]: {
            status: 'downloading' as DownloadStatus,
            progress: 0,
            localUri: null,
            errorMsg: null,
            title,
          },
        },
        activeCount: get().activeCount + 1,
      });
      performDownload(experienceId, url, title, imageUrl);
    } else {
      // Add to FIFO queue
      set({
        queue: [...get().queue, { experienceId, url, title, imageUrl }],
      });
    }
  },

  cancel: (experienceId: string) => {
    const entry = get().downloads[experienceId];
    if (!entry) return;

    activeDownloads.get(experienceId)?.cancel();

    // A completed entry's blob URL is no longer the active playback source.
    if (entry.status === 'completed') {
      revokeWebObjectUrl(experienceId);
    }

    const filteredQueue = get().queue.filter((item) => item.experienceId !== experienceId);
    const isActive = entry.status === 'downloading';

    set({
      downloads: {
        ...get().downloads,
        [experienceId]: {
          status: 'idle',
          progress: 0,
          localUri: null,
          errorMsg: null,
          title: entry.title,
        },
      },
      queue: filteredQueue,
      activeCount: isActive ? get().activeCount - 1 : get().activeCount,
    });

    if (isActive) {
      processQueue(get, set);
    }
  },

  getDownload: (experienceId: string) => {
    return get().downloads[experienceId];
  },

  _completeDownload: (experienceId: string, localUri: string) => {
    const entry = get().downloads[experienceId];
    if (!entry) {
      logger.error('Attempted to complete download for non-existent track:', experienceId);
      return;
    }
    const { title } = entry;
    AnalyticsService.trackEvent('audio_download_completed', { track_id: experienceId, title });
    set({
      downloads: {
        ...get().downloads,
        [experienceId]: {
          status: 'completed',
          progress: 100,
          localUri,
          errorMsg: null,
          title,
        },
      },
      activeCount: get().activeCount - 1,
      cacheVersion: get().cacheVersion + 1,
    });

    processQueue(get, set);
  },

  _failDownload: (experienceId: string, error: DownloadErrorPayload) => {
    const entry = get().downloads[experienceId];
    if (!entry) {
      logger.error('Attempted to fail download for non-existent track:', experienceId);
      return;
    }
    // The failed download's object URL (if any) is never exposed — free it.
    revokeWebObjectUrl(experienceId);
    const { title } = entry;
    AnalyticsService.trackEvent('audio_download_failed', {
      track_id: experienceId,
      error_msg: error.key,
      title,
    });
    AnalyticsService.recordError(new Error(error.key), `Download failed for track ${experienceId}`);
    set({
      downloads: {
        ...get().downloads,
        [experienceId]: {
          status: 'error',
          progress: 0,
          localUri: null,
          errorMsg: error,
          title,
        },
      },
      activeCount: get().activeCount - 1,
    });

    processQueue(get, set);
  },

  _updateProgress: (experienceId: string, progress: number) => {
    const entry = get().downloads[experienceId];
    if (!entry || entry.status !== 'downloading') return;

    set({
      downloads: {
        ...get().downloads,
        [experienceId]: { ...entry, progress },
      },
    });
  },
}));
