import { useIsFocused } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';

import { GeofenceBlockedModal } from '@/components/geofence-blocked-modal';
import { ThemedText } from '@/components/themed-text';
import { BottomModal } from '@/components/ui/bottom-modal';
import { ModalActions } from '@/components/ui/modal-actions';
import { useConfirm } from '@/hooks/use-confirm';
import { useAppTranslation } from '@/hooks/use-translation';
import { cacheContentImage } from '@/services/content-images';
import {
  fetchTrackSizeBytes,
  isBulkDownloadTheme,
  isTrackStoredOnDevice,
} from '@/services/theme-downloads';
import { useDownloadManagerStore } from '@/store/download-manager-store';
import { useLocationStore } from '@/store/location-store';
import { useRemoteConfigStore } from '@/store/remote-config-store';
import { TwView } from '@/tw';
import { evaluateBatchGeofence, type GeofenceVerdict } from '@/utils/experience-geofence';
import { formatBytes } from '@/utils/format-bytes';
import { logger } from '@/utils/logger';
import type { GeoMode } from '@sonora/shared';

export interface ThemeDownloadTrack {
  id: string;
  title: string;
  audioUrl: string | null;
  latitude: number;
  longitude: number;
  geoMode: GeoMode;
  radiusMeters: number | null;
  geofenceBypassable?: boolean;
  imageUrl?: string | null;
}

export interface ThemeBulkDownloadProps {
  themeKey?: string;
  tracks: ThemeDownloadTrack[];
  themeBackgroundUrl?: string | null;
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
    if (!track.audioUrl) continue;
    if (track.imageUrl) {
      manager.enqueue(track.id, track.audioUrl, track.title, track.imageUrl);
    } else {
      manager.enqueue(track.id, track.audioUrl, track.title);
    }
  }
}

async function cacheThemeBackground(imageUrl: string | null | undefined): Promise<void> {
  if (!imageUrl) return;
  try {
    await cacheContentImage(imageUrl);
  } catch (err) {
    logger.warn('Failed to cache theme background image', imageUrl, err);
  }
}

function sumKnownSizes(missing: ThemeDownloadTrack[], sizes: Record<string, number | null>) {
  if (missing.length === 0) return null;
  if (!missing.every((track) => sizes[track.id] != null)) return null;
  return missing.reduce((sum, track) => sum + (sizes[track.id] ?? 0), 0);
}

/** Branches that decide which download modal is on screen. */
function deriveModalVisibility(input: {
  isFocused: boolean;
  checked: boolean;
  sizesReady: boolean;
  dismissed: boolean;
  started: boolean;
  missingCount: number;
  blocked: boolean;
  downloading: boolean;
  failedCount: number;
  allDownloaded: boolean;
  failedDismissed: boolean;
  confirmingCancel: boolean;
}) {
  const promptVisible =
    input.isFocused &&
    input.checked &&
    input.sizesReady &&
    !input.dismissed &&
    !input.started &&
    input.missingCount > 0 &&
    !input.blocked;
  const showFailed =
    input.failedCount > 0 && !input.downloading && !input.allDownloaded && !input.failedDismissed;
  const showStatus = input.downloading || showFailed;
  const cancelConfirmVisible = input.confirmingCancel && input.downloading && showStatus;
  return { promptVisible, showFailed, showStatus, cancelConfirmVisible };
}

/** Cancels queued entries first so processQueue has nothing left to promote. */
function cancelInProgressTracks(inProgress: ThemeDownloadTrack[], downloads: DownloadMap): void {
  const manager = useDownloadManagerStore.getState();
  const queued = inProgress.filter((track) => downloads[track.id]?.status !== 'downloading');
  const active = inProgress.filter((track) => downloads[track.id]?.status === 'downloading');
  for (const track of queued) manager.cancel(track.id);
  for (const track of active) manager.cancel(track.id);
}

/**
 * Offers to download every track of a theme for offline listening.
 *
 * Only the themes in `BULK_DOWNLOAD_THEME_KEYS` use it; everywhere else it draws
 * nothing and runs no hooks. It plugs into the same download manager as the
 * per-track button, so a track downloaded by hand is never downloaded again.
 */
export function ThemeBulkDownload({
  themeKey,
  tracks,
  themeBackgroundUrl,
}: ThemeBulkDownloadProps) {
  const enabled = isBulkDownloadTheme(themeKey);
  const eligible = useMemo(() => tracks.filter((track) => Boolean(track.audioUrl)), [tracks]);

  if (!enabled || eligible.length === 0) return null;

  return <ThemeBulkDownloadContent tracks={eligible} themeBackgroundUrl={themeBackgroundUrl} />;
}

function ThemeBulkDownloadContent({
  tracks,
  themeBackgroundUrl,
}: {
  tracks: ThemeDownloadTrack[];
  themeBackgroundUrl?: string | null;
}) {
  const { t, language } = useAppTranslation();
  const isFocused = useIsFocused();
  const downloads = useDownloadManagerStore((state) => state.downloads);
  const coords = useLocationStore((state) => state.coords);
  const config = useRemoteConfigStore((state) => state.config);
  const { confirm, component: confirmComponent } = useConfirm();
  const [storedIds, setStoredIds] = useState<Set<string>>(() => new Set());
  const [checked, setChecked] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [started, setStarted] = useState(false);
  const [failedDismissed, setFailedDismissed] = useState(false);
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [blockedGeofence, setBlockedGeofence] = useState<{
    requiredRadiusMeters: number;
    distanceMeters: number | null;
  } | null>(null);
  const [sizes, setSizes] = useState<Record<string, number | null>>({});
  const [probedIds, setProbedIds] = useState<string | null>(null);
  const wasFocusedRef = useRef(isFocused);

  // A visit's suppressions end when the walker returns to the theme, so missing
  // tracks are offered again after a detail screen or a cancelled download.
  useEffect(() => {
    if (isFocused && !wasFocusedRef.current) {
      setDismissed(false);
      setStarted(false);
      setFailedDismissed(false);
    }
    wasFocusedRef.current = isFocused;
  }, [isFocused]);

  // Read what is already stored on the device whenever the theme is focused.
  // The manager store is ephemeral, and a detail screen can delete a stale
  // cached audio after its ETag check, so the file system or Cache Storage is
  // the only reliable answer to "do I still have this audio?".
  useEffect(() => {
    if (!isFocused) return;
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
  }, [tracks, isFocused]);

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
      setProbedIds(missingIds);
    });
    return () => {
      cancelled = true;
    };
    // `missingIds` captures the set the probe was started for.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checked, dismissed, started, missingIds]);

  const totalSize = sumKnownSizes(groups.missing, sizes);
  const sizesReady = probedIds === missingIds;
  const geofenceInput = { user: coords, config, format: 'track' as const };
  const geofenceVerdict = evaluateBatchGeofence(groups.missing, geofenceInput);
  const downloading = groups.inProgress.length > 0;
  const { promptVisible, showFailed, showStatus, cancelConfirmVisible } = deriveModalVisibility({
    isFocused,
    checked,
    sizesReady,
    dismissed,
    started,
    missingCount: groups.missing.length,
    blocked: geofenceVerdict.kind === 'blocked',
    downloading,
    failedCount: groups.failed.length,
    allDownloaded: groups.allDownloaded,
    failedDismissed,
    confirmingCancel,
  });

  const completeAccept = () => {
    enqueueTracks(groups.missing);
    void cacheThemeBackground(themeBackgroundUrl);
    setStarted(true);
    setDismissed(true);
    setFailedDismissed(false);
  };

  const completeRetry = () => {
    enqueueTracks(groups.failed);
    setStarted(true);
    setFailedDismissed(false);
  };

  const confirmBypass = () =>
    confirm({
      title: t('experiences.warnings.locationAlertTitle'),
      message: t('experiences.warnings.locationAlertMessage'),
      confirmLabel: t('experiences.warnings.continue'),
      cancelLabel: t('experiences.warnings.cancel'),
    });

  const runWithGeofence = (verdict: GeofenceVerdict, run: () => void) => {
    if (verdict.kind === 'blocked') {
      setBlockedGeofence({
        requiredRadiusMeters: verdict.requiredRadiusMeters,
        distanceMeters: verdict.distanceMeters,
      });
      return;
    }
    if (verdict.kind === 'warning') {
      void confirmBypass().then((ok) => {
        if (ok) run();
      });
      return;
    }
    run();
  };

  const accept = () => runWithGeofence(geofenceVerdict, completeAccept);

  const dismiss = () => setDismissed(true);

  const cancelAll = () => {
    setConfirmingCancel(false);
    cancelInProgressTracks(groups.inProgress, downloads);
  };

  const retryFailed = () =>
    runWithGeofence(evaluateBatchGeofence(groups.failed, geofenceInput), completeRetry);

  return (
    <>
      {promptVisible && (
        <ThemeDownloadPromptModal
          body={promptBody(
            t,
            groups.missing.length,
            tracks.length,
            groups.completedCount,
            totalSize,
            language,
          )}
          onAccept={accept}
          onDismiss={dismiss}
        />
      )}

      {showStatus && isFocused && !cancelConfirmVisible && (
        <ThemeDownloadStatus
          tracks={tracks}
          downloads={downloads}
          storedIds={storedIds}
          completedCount={groups.completedCount}
          total={tracks.length}
          inProgressCount={groups.inProgress.length}
          failedCount={groups.failed.length}
          downloading={downloading}
          showFailed={showFailed}
          onCancel={() => setConfirmingCancel(true)}
          onRetry={retryFailed}
          onDismiss={() => {
            if (!downloading) setFailedDismissed(true);
          }}
        />
      )}

      {cancelConfirmVisible && isFocused && (
        <ThemeDownloadCancelConfirmation
          onConfirm={cancelAll}
          onDismiss={() => setConfirmingCancel(false)}
        />
      )}

      {blockedGeofence && (
        <GeofenceBlockedModal
          visible
          onDismiss={() => setBlockedGeofence(null)}
          requiredRadiusMeters={blockedGeofence.requiredRadiusMeters}
          distanceMeters={blockedGeofence.distanceMeters}
        />
      )}

      {confirmComponent}
    </>
  );
}

function promptBody(
  t: ReturnType<typeof useAppTranslation>['t'],
  count: number,
  total: number,
  done: number,
  totalSize: number | null,
  language: ReturnType<typeof useAppTranslation>['language'],
): string {
  const size = totalSize !== null ? formatPromptSize(totalSize, language) : null;
  if (done > 0) {
    if (size && count === 1) {
      return t('experiences.themeDownload.someDownloadedOne', { done, total, size });
    }
    if (size) {
      return t('experiences.themeDownload.someDownloadedMany', { count, done, total, size });
    }
    if (count === 1) return t('experiences.themeDownload.someDownloadedOneNoSize', { done, total });
    return t('experiences.themeDownload.someDownloadedManyNoSize', { count, done, total });
  }
  if (size && count === 1) return t('experiences.themeDownload.bodyOne', { size });
  if (size) return t('experiences.themeDownload.bodyMany', { count, size });
  if (count === 1) return t('experiences.themeDownload.bodyOneNoSize');
  return t('experiences.themeDownload.bodyManyNoSize', { count });
}

/** Whole megabytes for the prompt, so a total reads as `65 MB` instead of `65.2 MB`. */
function formatPromptSize(
  totalSize: number,
  language: ReturnType<typeof useAppTranslation>['language'],
): string {
  if (totalSize >= 1_000_000) return `${Math.round(totalSize / 1_000_000)} MB`;
  return formatBytes(totalSize, language);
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
        <ModalActions
          primary={{
            onPress: onAccept,
            label: t('experiences.themeDownload.accept'),
            accessibilityLabel: t('experiences.themeDownload.accept'),
            testID: 'theme-download-accept',
          }}
          secondary={[
            {
              onPress: onDismiss,
              label: t('experiences.themeDownload.dismiss'),
              accessibilityLabel: t('experiences.themeDownload.dismiss'),
              testID: 'theme-download-dismiss',
            },
          ]}
        />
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

type FileRowState =
  | { kind: 'downloading'; progress: number }
  | { kind: 'queued' }
  | { kind: 'completed' }
  | { kind: 'failed' };

function fileState(
  track: ThemeDownloadTrack,
  downloads: DownloadMap,
  storedIds: Set<string>,
): FileRowState | null {
  const entry = downloads[track.id];
  if (entry?.status === 'downloading') return { kind: 'downloading', progress: entry.progress };
  if (entry?.status === 'queued') return { kind: 'queued' };
  if (entry?.status === 'error') return { kind: 'failed' };
  if (entry?.status === 'completed' || storedIds.has(track.id)) return { kind: 'completed' };
  return null;
}

function ThemeDownloadCancelConfirmation({
  onConfirm,
  onDismiss,
}: {
  onConfirm: () => void;
  onDismiss: () => void;
}) {
  const { t } = useAppTranslation();
  return (
    <BottomModal
      visible
      onDismiss={onDismiss}
      title={t('experiences.themeDownload.cancelConfirmTitle')}
      closeButtonTestID="theme-download-cancel-confirmation-close"
      accessibilityLabel={t('experiences.themeDownload.cancelConfirmTitle')}
      footer={
        <ModalActions
          primary={{
            onPress: onDismiss,
            label: t('experiences.themeDownload.keepDownloading'),
            accessibilityLabel: t('experiences.themeDownload.keepDownloading'),
            testID: 'theme-download-cancel-dismiss',
          }}
          secondary={[
            {
              onPress: onConfirm,
              label: t('experiences.themeDownload.cancel'),
              accessibilityLabel: t('experiences.themeDownload.cancel'),
              testID: 'theme-download-cancel-confirm',
            },
          ]}
        />
      }
    >
      <TwView testID="theme-download-cancel-confirmation">
        <ThemedText type="small" themeColor="textSecondary">
          {t('experiences.themeDownload.cancelConfirmBody')}
        </ThemedText>
      </TwView>
    </BottomModal>
  );
}

function ThemeDownloadStatus({
  tracks,
  downloads,
  storedIds,
  completedCount,
  total,
  inProgressCount,
  failedCount,
  downloading,
  showFailed,
  onCancel,
  onRetry,
  onDismiss,
}: {
  tracks: ThemeDownloadTrack[];
  downloads: DownloadMap;
  storedIds: Set<string>;
  completedCount: number;
  total: number;
  inProgressCount: number;
  failedCount: number;
  downloading: boolean;
  showFailed: boolean;
  onCancel: () => void;
  onRetry: () => void;
  onDismiss: () => void;
}) {
  const { t } = useAppTranslation();
  const rows = tracks
    .map((track) => ({ track, state: fileState(track, downloads, storedIds) }))
    .filter((row): row is { track: ThemeDownloadTrack; state: FileRowState } => row.state !== null);
  const overallProgress =
    total > 0
      ? Math.min(
          100,
          Math.round(
            rows.reduce((sum, { state }) => {
              if (state.kind === 'completed') return sum + 100;
              if (state.kind === 'downloading') return sum + state.progress;
              return sum;
            }, 0) / total,
          ),
        )
      : 0;

  return (
    <BottomModal
      visible
      onDismiss={onDismiss}
      title={
        downloading
          ? t('experiences.themeDownload.statusTitleDownloading')
          : t('experiences.themeDownload.statusTitle')
      }
      showCloseButton={!downloading}
      closeButtonTestID="theme-download-status-close"
      accessibilityLabel={t('experiences.themeDownload.statusTitle')}
      footer={
        <ModalActions
          primary={
            showFailed
              ? {
                  onPress: onRetry,
                  label: t('experiences.themeDownload.retry'),
                  accessibilityLabel: t('experiences.themeDownload.retry'),
                  testID: 'theme-download-retry',
                }
              : undefined
          }
          secondary={
            downloading
              ? [
                  {
                    onPress: onCancel,
                    label: t('experiences.themeDownload.cancel'),
                    accessibilityLabel: t('experiences.themeDownload.cancel'),
                    testID: 'theme-download-cancel',
                  },
                ]
              : []
          }
        />
      }
    >
      <TwView className="gap-3" testID="theme-download-status">
        {inProgressCount > 0 && (
          <TwView className="gap-2">
            <TwView className="flex-row items-baseline justify-between gap-3">
              <ThemedText type="small" themeColor="textSecondary">
                {t('experiences.themeDownload.progress', {
                  done: completedCount,
                  total,
                })}
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {t('experiences.themeDownload.progressPercent', { value: overallProgress })}
              </ThemedText>
            </TwView>
            <TwView
              testID="theme-download-progress-bar"
              accessibilityRole="progressbar"
              accessibilityLabel={t('experiences.themeDownload.statusTitleDownloading')}
              accessibilityValue={{ min: 0, max: 100, now: overallProgress }}
              className="h-2 rounded-full overflow-hidden bg-backgroundSelected"
            >
              <TwView
                testID="theme-download-progress-bar-fill"
                className="h-full rounded-full bg-emerald-500"
                style={{ width: `${overallProgress}%` }}
              />
            </TwView>
          </TwView>
        )}
        {showFailed && (
          <ThemedText type="small" themeColor="textSecondary">
            {t('experiences.themeDownload.failed', { count: failedCount })}
          </ThemedText>
        )}
        <TwView className="gap-2">
          {rows.map(({ track, state }) => (
            <TwView
              key={track.id}
              className="flex-row items-center justify-between gap-3"
              testID={`theme-download-file-${track.id}`}
            >
              <ThemedText className="flex-1 text-sm text-text" numberOfLines={1}>
                {track.title}
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {state.kind === 'downloading' &&
                  t('experiences.themeDownload.fileDownloading', { progress: state.progress })}
                {state.kind === 'queued' && t('experiences.themeDownload.fileQueued')}
                {state.kind === 'completed' && t('experiences.themeDownload.fileCompleted')}
                {state.kind === 'failed' && t('experiences.themeDownload.fileFailed')}
              </ThemedText>
            </TwView>
          ))}
        </TwView>
      </TwView>
    </BottomModal>
  );
}
