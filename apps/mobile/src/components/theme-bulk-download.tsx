import { useEffect, useMemo, useState } from 'react';

import { ThemedText } from '@/components/themed-text';
import { BottomModal } from '@/components/ui/bottom-modal';
import { Button } from '@/components/ui/button';
import { useAppTranslation } from '@/hooks/use-translation';
import {
  fetchTrackSizeBytes,
  isBulkDownloadTheme,
  isTrackStoredOnDevice,
  removeTrackStoredOnDevice,
} from '@/services/theme-downloads';
import { useDownloadManagerStore } from '@/store/download-manager-store';
import { TwView } from '@/tw';
import { formatBytes } from '@/utils/format-bytes';

export interface ThemeDownloadTrack {
  id: string;
  title: string;
  audioUrl: string | null;
}

export interface ThemeBulkDownloadProps {
  themeKey?: string;
  tracks: ThemeDownloadTrack[];
}

interface TrackGroups {
  missing: ThemeDownloadTrack[];
  inProgress: ThemeDownloadTrack[];
  failed: ThemeDownloadTrack[];
  completedCount: number;
  allDownloaded: boolean;
}

type DownloadMap = ReturnType<typeof useDownloadManagerStore.getState>['downloads'];

function classifyTracks(
  tracks: ThemeDownloadTrack[],
  downloads: DownloadMap,
  storedIds: Set<string>,
  checked: boolean,
): TrackGroups {
  const statusOf = (track: ThemeDownloadTrack) => downloads[track.id]?.status;
  const isStored = (track: ThemeDownloadTrack) =>
    storedIds.has(track.id) || statusOf(track) === 'completed';
  const isInProgress = (track: ThemeDownloadTrack) => {
    const status = statusOf(track);
    return status === 'queued' || status === 'downloading';
  };
  const isError = (track: ThemeDownloadTrack) => statusOf(track) === 'error';

  return {
    missing: tracks.filter((track) => !isStored(track) && !isInProgress(track) && !isError(track)),
    inProgress: tracks.filter(isInProgress),
    failed: tracks.filter(isError),
    completedCount: tracks.filter(isStored).length,
    allDownloaded: checked && tracks.length > 0 && tracks.every(isStored),
  };
}

function enqueueTracks(list: ThemeDownloadTrack[]): void {
  const manager = useDownloadManagerStore.getState();
  for (const track of list) {
    if (track.audioUrl) manager.enqueue(track.id, track.audioUrl, track.title);
  }
}

function sumKnownSizes(missing: ThemeDownloadTrack[], sizes: Record<string, number | null>) {
  if (missing.length === 0) return null;
  if (!missing.every((track) => sizes[track.id] != null)) return null;
  return missing.reduce((sum, track) => sum + (sizes[track.id] ?? 0), 0);
}

/**
 * Offers to download every track of a theme for offline listening.
 *
 * Only the themes in `BULK_DOWNLOAD_THEME_KEYS` use it; everywhere else it draws
 * nothing and runs no hooks. It plugs into the same download manager as the
 * per-track button, so a track downloaded by hand is never downloaded again.
 */
export function ThemeBulkDownload({ themeKey, tracks }: ThemeBulkDownloadProps) {
  const enabled = isBulkDownloadTheme(themeKey);
  const eligible = useMemo(() => tracks.filter((track) => Boolean(track.audioUrl)), [tracks]);

  if (!enabled || eligible.length === 0) return null;

  return <ThemeBulkDownloadContent tracks={eligible} />;
}

function ThemeBulkDownloadContent({ tracks }: { tracks: ThemeDownloadTrack[] }) {
  const { t, language } = useAppTranslation();
  const downloads = useDownloadManagerStore((state) => state.downloads);
  const [storedIds, setStoredIds] = useState<Set<string>>(() => new Set());
  const [checked, setChecked] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [started, setStarted] = useState(false);
  const [sizes, setSizes] = useState<Record<string, number | null>>({});

  // On mount, read what is already stored on the device. The manager store is
  // ephemeral, so after a refresh the file system or Cache Storage is the only
  // reliable answer to "do I still have this audio?".
  useEffect(() => {
    let cancelled = false;
    Promise.all(
      tracks.map(async (track) => [track.id, await isTrackStoredOnDevice(track.id)] as const),
    ).then((entries) => {
      if (cancelled) return;
      setStoredIds(new Set(entries.filter(([, stored]) => stored).map(([id]) => id)));
      setChecked(true);
    });
    return () => {
      cancelled = true;
    };
  }, [tracks]);

  const groups = classifyTracks(tracks, downloads, storedIds, checked);
  const missingIds = groups.missing.map((track) => track.id).join(',');

  // Total size for the prompt, one Range probe per missing audio. Only shown
  // when every probe answered, so a partial sum never misleads the walker.
  useEffect(() => {
    if (!checked || dismissed || started || groups.missing.length === 0) return;
    let cancelled = false;
    Promise.all(
      groups.missing.map(async (track) => {
        const url = track.audioUrl;
        if (!url) return [track.id, null] as const;
        return [track.id, await fetchTrackSizeBytes(url)] as const;
      }),
    ).then((entries) => {
      if (cancelled) return;
      setSizes((previous) => {
        const next = { ...previous };
        for (const [id, size] of entries) {
          if (size !== null) next[id] = size;
        }
        return next;
      });
    });
    return () => {
      cancelled = true;
    };
    // `missingIds` captures the set the probe was started for.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checked, dismissed, started, missingIds]);

  const totalSize = sumKnownSizes(groups.missing, sizes);
  const promptVisible = checked && !dismissed && !started && groups.missing.length > 0;
  const showStatus =
    started || groups.inProgress.length > 0 || (groups.failed.length > 0 && !groups.allDownloaded);

  const accept = () => {
    enqueueTracks(groups.missing);
    setStarted(true);
    setDismissed(true);
  };

  const dismiss = () => setDismissed(true);

  const cancelAll = () => {
    const manager = useDownloadManagerStore.getState();
    for (const track of groups.inProgress) manager.cancel(track.id);
  };

  const retryFailed = () => {
    enqueueTracks(groups.failed);
    setStarted(true);
  };

  const redownloadAll = async () => {
    const manager = useDownloadManagerStore.getState();
    await Promise.all(
      tracks.map(async (track) => {
        await removeTrackStoredOnDevice(track.id);
        manager.cancel(track.id);
      }),
    );
    setStoredIds(new Set());
    setSizes({});
    setStarted(true);
    enqueueTracks(tracks);
  };

  return (
    <>
      {promptVisible && (
        <ThemeDownloadPromptModal
          body={promptBody(t, groups.missing.length, totalSize, language)}
          onAccept={accept}
          onDismiss={dismiss}
        />
      )}

      {showStatus && (
        <ThemeDownloadStatus
          completedCount={groups.completedCount}
          total={tracks.length}
          inProgressCount={groups.inProgress.length}
          failedCount={groups.failed.length}
          onCancel={cancelAll}
          onRetry={retryFailed}
        />
      )}

      {groups.allDownloaded && !showStatus && (
        <ThemeDownloadComplete
          onRedownload={() => {
            void redownloadAll();
          }}
        />
      )}
    </>
  );
}

function promptBody(
  t: ReturnType<typeof useAppTranslation>['t'],
  count: number,
  totalSize: number | null,
  language: ReturnType<typeof useAppTranslation>['language'],
): string {
  const size = totalSize !== null ? formatBytes(totalSize, language) : null;
  if (size && count === 1) return t('experiences.themeDownload.bodyOne', { count, size });
  if (size) return t('experiences.themeDownload.bodyMany', { count, size });
  if (count === 1) return t('experiences.themeDownload.bodyOneNoSize');
  return t('experiences.themeDownload.bodyManyNoSize', { count });
}

function ThemeDownloadPromptModal({
  body,
  onAccept,
  onDismiss,
}: {
  body: string;
  onAccept: () => void;
  onDismiss: () => void;
}) {
  const { t } = useAppTranslation();
  return (
    <BottomModal
      visible
      onDismiss={onDismiss}
      title={t('experiences.themeDownload.title')}
      closeButtonTestID="theme-download-prompt-close"
      accessibilityLabel={t('experiences.themeDownload.title')}
      footer={
        <TwView className="gap-2">
          <Button
            onPress={onAccept}
            label={t('experiences.themeDownload.accept')}
            accessibilityLabel={t('experiences.themeDownload.accept')}
            testID="theme-download-accept"
          />
          <Button
            onPress={onDismiss}
            label={t('experiences.themeDownload.dismiss')}
            accessibilityLabel={t('experiences.themeDownload.dismiss')}
            testID="theme-download-dismiss"
            variant="ghost"
          />
        </TwView>
      }
    >
      <TwView className="gap-3" testID="theme-download-prompt">
        <ThemedText type="small" themeColor="textSecondary">
          {body}
        </ThemedText>
      </TwView>
    </BottomModal>
  );
}

function ThemeDownloadStatus({
  completedCount,
  total,
  inProgressCount,
  failedCount,
  onCancel,
  onRetry,
}: {
  completedCount: number;
  total: number;
  inProgressCount: number;
  failedCount: number;
  onCancel: () => void;
  onRetry: () => void;
}) {
  const { t } = useAppTranslation();
  const downloading = inProgressCount > 0;
  const showFailed = failedCount > 0 && !downloading;
  return (
    <TwView className="px-1 gap-2" testID="theme-download-status">
      {downloading && (
        <ThemedText type="small" themeColor="textSecondary">
          {t('experiences.themeDownload.progress', { done: completedCount, total })}
        </ThemedText>
      )}
      {showFailed && (
        <ThemedText type="small" themeColor="textSecondary">
          {t('experiences.themeDownload.failed', { count: failedCount })}
        </ThemedText>
      )}
      <TwView className="flex-row gap-2">
        {downloading && (
          <Button
            onPress={onCancel}
            label={t('experiences.themeDownload.cancel')}
            accessibilityLabel={t('experiences.themeDownload.cancel')}
            testID="theme-download-cancel"
            variant="ghost"
            size="sm"
          />
        )}
        {showFailed && (
          <Button
            onPress={onRetry}
            label={t('experiences.themeDownload.retry')}
            accessibilityLabel={t('experiences.themeDownload.retry')}
            testID="theme-download-retry"
            variant="secondary"
            size="sm"
          />
        )}
      </TwView>
    </TwView>
  );
}

function ThemeDownloadComplete({ onRedownload }: { onRedownload: () => void }) {
  const { t } = useAppTranslation();
  return (
    <TwView className="px-1" testID="theme-download-complete">
      <Button
        onPress={onRedownload}
        label={t('experiences.themeDownload.redownload')}
        accessibilityLabel={t('experiences.themeDownload.redownload')}
        testID="theme-download-redownload"
        variant="ghost"
        size="sm"
      />
    </TwView>
  );
}
