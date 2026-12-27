import { useEffect, useState } from 'react';
import { Platform, type ImageSourcePropType } from 'react-native';

import { useNetworkStatus } from '@/hooks/use-network-status';
import {
  getCachedContentImageBlob,
  getCachedContentImageUri,
  revalidateContentImage,
} from '@/services/content-images';
import { useDownloadManagerStore } from '@/store/download-manager-store';
import { logger } from '@/utils/logger';

/** Reads a cached web blob as a data URL, so no object-URL lifecycle is needed. */
async function blobToDataUrl(blob: Blob): Promise<string | null> {
  try {
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

/**
 * Resolves the source for a remote content image.
 *
 * When the image is cached locally (native document directory or web Cache
 * Storage) the local copy is preferred, so offline rendering keeps working.
 * Otherwise it falls back to the remote URL. `cacheVersion` from the download
 * store makes the hook re-check once a download has cached new covers, and an
 * online cached image triggers a best-effort conditional revalidation.
 */
export function useContentImageSource(imageUrl?: string | null): ImageSourcePropType | undefined {
  const { isOnline } = useNetworkStatus();
  const cacheVersion = useDownloadManagerStore((state) => state.cacheVersion);
  const [cached, setCached] = useState<{ imageUrl: string; uri: string } | null>(null);

  useEffect(() => {
    if (!imageUrl) return;

    let cancelled = false;
    const currentUrl = imageUrl;

    async function readLocalSource(url: string): Promise<string | null> {
      if (Platform.OS === 'web') {
        const blob = await getCachedContentImageBlob(url);
        return blob ? blobToDataUrl(blob) : null;
      }
      return getCachedContentImageUri(url);
    }

    async function resolveLocalUri() {
      const localUri = await readLocalSource(currentUrl);
      if (cancelled) return;

      if (!localUri) {
        setCached(null);
        return;
      }

      setCached({ imageUrl: currentUrl, uri: localUri });

      if (isOnline) {
        try {
          await revalidateContentImage(currentUrl);
          if (cancelled) return;
          const refreshed = await readLocalSource(currentUrl);
          if (!cancelled && refreshed && refreshed !== localUri) {
            setCached({ imageUrl: currentUrl, uri: refreshed });
          }
        } catch (err) {
          logger.warn('Failed to revalidate content image', currentUrl, err);
        }
      }
    }

    void resolveLocalUri();

    return () => {
      cancelled = true;
    };
  }, [imageUrl, cacheVersion, isOnline]);

  if (!imageUrl) return undefined;
  if (cached && cached.imageUrl === imageUrl) return { uri: cached.uri };
  return { uri: imageUrl };
}
