import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { ThemeBulkDownload } from '@/components/theme-bulk-download';
import { formatBytes } from '@/utils/format-bytes';

const mockT = jest.fn((key: string) => key);

jest.mock('@/hooks/use-translation', () => ({
  useAppTranslation: () => ({ t: mockT, language: 'es' }),
}));

const mockLocation: { coords: { latitude: number; longitude: number } | null } = {
  coords: { latitude: -32.2115, longitude: -64.7385 },
};

jest.mock('@/store/location-store', () => ({
  useLocationStore: (selector: (state: typeof mockLocation) => unknown) => selector(mockLocation),
}));

const mockConfig = {
  geofence: {
    trip: { radiusMeters: 100, defaultMode: 'formatDefaultRadius' },
    track: { radiusMeters: 300, defaultMode: 'formatDefaultRadius' },
    bypassGeofence: false,
    bypassIosBrowser: true,
  },
};

jest.mock('@/store/remote-config-store', () => ({
  useRemoteConfigStore: (selector: (state: { config: typeof mockConfig }) => unknown) =>
    selector({ config: mockConfig }),
}));

const mockIsIosBrowser = jest.fn(() => false);
jest.mock('@/utils/platform', () => ({
  isIosBrowser: () => mockIsIosBrowser(),
}));

let mockIsFocused = true;
jest.mock('expo-router', () => ({
  useIsFocused: () => mockIsFocused,
}));

jest.mock('expo-symbols', () => ({
  SymbolView: 'SymbolView',
}));

const mockCacheContentImage = jest.fn();
jest.mock('@/services/content-images', () => ({
  cacheContentImage: (...args: unknown[]) => mockCacheContentImage(...args),
}));

jest.mock('@/services/theme-downloads', () => ({
  isBulkDownloadTheme: (key?: string | null) => key === 'somos-raices' || key === 'umepay-archivos',
  isTrackStoredOnDevice: jest.fn(),
  fetchTrackSizeBytes: jest.fn(),
}));

jest.mock('@/store/download-manager-store', () => {
  const state: {
    downloads: Record<string, { status: string; progress: number }>;
    enqueue: jest.Mock;
    cancel: jest.Mock;
  } = {
    downloads: {},
    enqueue: jest.fn(),
    cancel: jest.fn(),
  };
  const hook = (selector: (s: typeof state) => unknown) => selector(state);
  (hook as unknown as { getState: () => typeof state }).getState = () => state;
  return { useDownloadManagerStore: hook, __downloadState: state };
});

const service = jest.requireMock('@/services/theme-downloads') as {
  isTrackStoredOnDevice: jest.Mock;
  fetchTrackSizeBytes: jest.Mock;
};
const storeModule = jest.requireMock('@/store/download-manager-store') as {
  __downloadState: {
    downloads: Record<string, { status: string; progress: number }>;
    enqueue: jest.Mock;
    cancel: jest.Mock;
  };
};

const tracks = [
  {
    id: 'track-1',
    title: 'Enraizar',
    audioUrl: 'https://example.com/audio-1.mp3',
    latitude: -32.2115,
    longitude: -64.7385,
    geoMode: 'formatDefaultRadius' as const,
    radiusMeters: null,
    geofenceBypassable: false,
  },
  {
    id: 'track-2',
    title: 'Escuelita',
    audioUrl: 'https://example.com/audio-2.mp3',
    latitude: -32.2116,
    longitude: -64.7386,
    geoMode: 'formatDefaultRadius' as const,
    radiusMeters: null,
    geofenceBypassable: false,
  },
];

const farCoords = { latitude: -34.6037, longitude: -58.3816 };

describe('ThemeBulkDownload', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCacheContentImage.mockResolvedValue(undefined);
    storeModule.__downloadState.downloads = {};
    service.isTrackStoredOnDevice.mockResolvedValue(false);
    service.fetchTrackSizeBytes.mockResolvedValue(1_500_000);
    mockLocation.coords = { latitude: -32.2115, longitude: -64.7385 };
    mockConfig.geofence.bypassGeofence = false;
    mockConfig.geofence.bypassIosBrowser = true;
    mockIsIosBrowser.mockReturnValue(false);
    mockIsFocused = true;
  });

  it('asks once with the count and total size while downloads are missing', async () => {
    await render(<ThemeBulkDownload themeKey="umepay-archivos" tracks={tracks} />);

    const prompt = await screen.findByTestId('theme-download-prompt');
    expect(prompt).toBeTruthy();

    await waitFor(() => {
      expect(mockT).toHaveBeenCalledWith('experiences.themeDownload.bodyMany', {
        count: 2,
        size: formatBytes(3_000_000, 'es'),
      });
    });
  });

  it('rounds the total size to whole megabytes', async () => {
    service.fetchTrackSizeBytes.mockResolvedValue(1_650_000);

    await render(<ThemeBulkDownload themeKey="umepay-archivos" tracks={tracks} />);
    await screen.findByTestId('theme-download-prompt');

    expect(mockT).toHaveBeenCalledWith('experiences.themeDownload.bodyMany', {
      count: 2,
      size: '3 MB',
    });
  });

  it('shows how many experiences are already downloaded and the remaining one', async () => {
    service.isTrackStoredOnDevice.mockImplementation(async (id: string) => id === 'track-1');
    service.fetchTrackSizeBytes.mockResolvedValue(1_400_000);

    await render(<ThemeBulkDownload themeKey="umepay-archivos" tracks={tracks} />);
    await screen.findByTestId('theme-download-prompt');

    expect(mockT).toHaveBeenCalledWith('experiences.themeDownload.someDownloadedOne', {
      done: 1,
      total: 2,
      size: '1 MB',
    });
  });

  it('waits for the total size before showing the prompt', async () => {
    const resolvers: ((size: number) => void)[] = [];
    service.fetchTrackSizeBytes.mockImplementation(
      () =>
        new Promise<number>((resolve) => {
          resolvers.push(resolve);
        }),
    );

    await render(<ThemeBulkDownload themeKey="umepay-archivos" tracks={tracks} />);
    await waitFor(() => {
      expect(service.fetchTrackSizeBytes).toHaveBeenCalledTimes(2);
    });
    expect(screen.queryByTestId('theme-download-prompt')).toBeNull();

    await act(async () => {
      for (const resolve of resolvers) resolve(1_500_000);
    });

    expect(await screen.findByTestId('theme-download-prompt')).toBeTruthy();
    expect(mockT).toHaveBeenCalledWith('experiences.themeDownload.bodyMany', {
      count: 2,
      size: formatBytes(3_000_000, 'es'),
    });
  });

  it('does not ask for a theme outside the bulk-download allowlist', async () => {
    await render(<ThemeBulkDownload themeKey="birds" tracks={tracks} />);

    expect(screen.queryByTestId('theme-download-prompt')).toBeNull();
    expect(service.isTrackStoredOnDevice).not.toHaveBeenCalled();
  });

  it('does not ask when every track is already stored', async () => {
    service.isTrackStoredOnDevice.mockResolvedValue(true);

    await render(<ThemeBulkDownload themeKey="somos-raices" tracks={tracks} />);

    await waitFor(() => {
      expect(service.isTrackStoredOnDevice).toHaveBeenCalledTimes(2);
    });
    expect(screen.queryByTestId('theme-download-prompt')).toBeNull();
    expect(screen.queryByTestId('theme-download-complete')).toBeNull();
  });

  it('enqueues every missing track when accepted', async () => {
    await render(<ThemeBulkDownload themeKey="umepay-archivos" tracks={tracks} />);
    await screen.findByTestId('theme-download-prompt');

    await act(async () => {
      fireEvent.press(screen.getByTestId('theme-download-accept'));
    });

    expect(storeModule.__downloadState.enqueue).toHaveBeenCalledTimes(2);
    expect(storeModule.__downloadState.enqueue).toHaveBeenCalledWith(
      'track-1',
      'https://example.com/audio-1.mp3',
      'Enraizar',
    );
    expect(storeModule.__downloadState.enqueue).toHaveBeenCalledWith(
      'track-2',
      'https://example.com/audio-2.mp3',
      'Escuelita',
    );
    await waitFor(() => {
      expect(screen.queryByTestId('theme-download-prompt')).toBeNull();
    });
  });

  it('passes each track cover imageUrl when enqueuing downloads', async () => {
    const withCovers = tracks.map((track, index) => ({
      ...track,
      imageUrl: `https://api.example/media/public/experiences/covers/cover-${index + 1}.jpg`,
    }));

    await render(<ThemeBulkDownload themeKey="umepay-archivos" tracks={withCovers} />);
    await screen.findByTestId('theme-download-prompt');
    await act(async () => {
      fireEvent.press(screen.getByTestId('theme-download-accept'));
    });

    expect(storeModule.__downloadState.enqueue).toHaveBeenCalledWith(
      'track-1',
      'https://example.com/audio-1.mp3',
      'Enraizar',
      'https://api.example/media/public/experiences/covers/cover-1.jpg',
    );
    expect(storeModule.__downloadState.enqueue).toHaveBeenCalledWith(
      'track-2',
      'https://example.com/audio-2.mp3',
      'Escuelita',
      'https://api.example/media/public/experiences/covers/cover-2.jpg',
    );
  });

  it('caches the theme background image when the download is accepted', async () => {
    const backgroundUrl = 'https://api.example/media/public/themes/somos-raices-background.jpg';

    await render(
      <ThemeBulkDownload
        themeKey="somos-raices"
        tracks={tracks}
        themeBackgroundUrl={backgroundUrl}
      />,
    );
    await screen.findByTestId('theme-download-prompt');
    await act(async () => {
      fireEvent.press(screen.getByTestId('theme-download-accept'));
    });

    expect(mockCacheContentImage).toHaveBeenCalledWith(backgroundUrl);
  });

  it('keeps the audio download going when caching the theme background fails', async () => {
    const backgroundUrl = 'https://api.example/media/public/themes/somos-raices-background.jpg';
    mockCacheContentImage.mockRejectedValueOnce(new Error('background download failed'));

    await render(
      <ThemeBulkDownload
        themeKey="somos-raices"
        tracks={tracks}
        themeBackgroundUrl={backgroundUrl}
      />,
    );
    await screen.findByTestId('theme-download-prompt');
    await act(async () => {
      fireEvent.press(screen.getByTestId('theme-download-accept'));
    });

    expect(storeModule.__downloadState.enqueue).toHaveBeenCalledTimes(2);
  });

  it('does not ask to download when the missing tracks are outside the geofence', async () => {
    mockLocation.coords = farCoords;
    const farTracks = tracks.map((track) => ({
      ...track,
      geoMode: 'entityRadius' as const,
      radiusMeters: 80,
      geofenceBypassable: false,
    }));

    await render(<ThemeBulkDownload themeKey="umepay-archivos" tracks={farTracks} />);
    await waitFor(() => {
      expect(service.fetchTrackSizeBytes).toHaveBeenCalledTimes(2);
    });

    expect(screen.queryByTestId('theme-download-prompt')).toBeNull();
    expect(storeModule.__downloadState.enqueue).not.toHaveBeenCalled();
  });

  it('hides the prompt when the track becomes far away while the prompt is open', async () => {
    const farTracks = tracks.map((track) => ({
      ...track,
      geoMode: 'entityRadius' as const,
      radiusMeters: 80,
      geofenceBypassable: false,
    }));

    const { rerender } = await render(
      <ThemeBulkDownload themeKey="umepay-archivos" tracks={farTracks} />,
    );
    await screen.findByTestId('theme-download-prompt');

    mockLocation.coords = farCoords;
    await rerender(<ThemeBulkDownload themeKey="umepay-archivos" tracks={farTracks} />);

    expect(screen.queryByTestId('theme-download-prompt')).toBeNull();
    expect(storeModule.__downloadState.enqueue).not.toHaveBeenCalled();
  });

  it('hides the prompt when one track is far and non-bypassable even if another is bypassable', async () => {
    mockLocation.coords = farCoords;
    const mixedTracks = [
      { ...tracks[0], geofenceBypassable: true },
      {
        ...tracks[1],
        geoMode: 'entityRadius' as const,
        radiusMeters: 80,
        geofenceBypassable: false,
      },
    ];

    await render(<ThemeBulkDownload themeKey="umepay-archivos" tracks={mixedTracks} />);
    await waitFor(() => {
      expect(service.fetchTrackSizeBytes).toHaveBeenCalledTimes(2);
    });

    expect(screen.queryByTestId('theme-download-prompt')).toBeNull();
    expect(screen.queryByTestId('confirm-button')).toBeNull();
    expect(storeModule.__downloadState.enqueue).not.toHaveBeenCalled();
  });

  it('asks once to bypass location for far bypassable tracks and enqueues on confirm', async () => {
    mockLocation.coords = farCoords;
    const bypassableTracks = tracks.map((track) => ({
      ...track,
      geofenceBypassable: true,
    }));

    await render(<ThemeBulkDownload themeKey="umepay-archivos" tracks={bypassableTracks} />);
    await screen.findByTestId('theme-download-prompt');

    await act(async () => {
      fireEvent.press(screen.getByTestId('theme-download-accept'));
    });

    expect(storeModule.__downloadState.enqueue).not.toHaveBeenCalled();
    expect(await screen.findByTestId('confirm-button')).toBeTruthy();
    expect(mockT).toHaveBeenCalledWith('experiences.warnings.locationAlertTitle');
    expect(mockT).toHaveBeenCalledWith('experiences.warnings.locationAlertMessage');
    expect(mockT).toHaveBeenCalledWith('experiences.warnings.continue');
    expect(mockT).toHaveBeenCalledWith('experiences.warnings.cancel');

    await act(async () => {
      fireEvent.press(screen.getByTestId('confirm-button'));
    });

    expect(storeModule.__downloadState.enqueue).toHaveBeenCalledTimes(2);
    await waitFor(() => {
      expect(screen.queryByTestId('theme-download-prompt')).toBeNull();
    });
  });

  it('does not enqueue when the far bypassable warning is cancelled', async () => {
    mockLocation.coords = farCoords;
    const bypassableTracks = tracks.map((track) => ({
      ...track,
      geofenceBypassable: true,
    }));

    await render(<ThemeBulkDownload themeKey="umepay-archivos" tracks={bypassableTracks} />);
    await screen.findByTestId('theme-download-prompt');

    await act(async () => {
      fireEvent.press(screen.getByTestId('theme-download-accept'));
    });
    await screen.findByTestId('confirm-cancel-button');

    await act(async () => {
      fireEvent.press(screen.getByTestId('confirm-cancel-button'));
    });

    expect(storeModule.__downloadState.enqueue).not.toHaveBeenCalled();
    expect(screen.getByTestId('theme-download-prompt')).toBeTruthy();
  });

  it('allows the batch on iOS web when the iOS browser bypass is configured', async () => {
    mockLocation.coords = farCoords;
    mockIsIosBrowser.mockReturnValue(true);
    const farTracks = tracks.map((track) => ({
      ...track,
      geoMode: 'entityRadius' as const,
      radiusMeters: 80,
      geofenceBypassable: false,
    }));

    await render(<ThemeBulkDownload themeKey="umepay-archivos" tracks={farTracks} />);
    await screen.findByTestId('theme-download-prompt');

    await act(async () => {
      fireEvent.press(screen.getByTestId('theme-download-accept'));
    });

    expect(storeModule.__downloadState.enqueue).toHaveBeenCalledTimes(2);
    expect(screen.queryByTestId('geofence-blocked-alert-ok')).toBeNull();
    expect(screen.queryByTestId('confirm-button')).toBeNull();
  });

  it('allows the batch when the remote bypass switch is enabled', async () => {
    mockLocation.coords = farCoords;
    mockConfig.geofence.bypassGeofence = true;
    const farTracks = tracks.map((track) => ({
      ...track,
      geoMode: 'entityRadius' as const,
      radiusMeters: 80,
      geofenceBypassable: false,
    }));

    await render(<ThemeBulkDownload themeKey="umepay-archivos" tracks={farTracks} />);
    await screen.findByTestId('theme-download-prompt');

    await act(async () => {
      fireEvent.press(screen.getByTestId('theme-download-accept'));
    });

    expect(storeModule.__downloadState.enqueue).toHaveBeenCalledTimes(2);
    expect(screen.queryByTestId('geofence-blocked-alert-ok')).toBeNull();
    expect(screen.queryByTestId('confirm-button')).toBeNull();
  });

  it('does not enqueue a track already stored on the device', async () => {
    service.isTrackStoredOnDevice.mockImplementation(async (id: string) => id === 'track-1');

    await render(<ThemeBulkDownload themeKey="umepay-archivos" tracks={tracks} />);
    await screen.findByTestId('theme-download-prompt');
    await act(async () => {
      fireEvent.press(screen.getByTestId('theme-download-accept'));
    });

    expect(storeModule.__downloadState.enqueue).toHaveBeenCalledTimes(1);
    expect(storeModule.__downloadState.enqueue).toHaveBeenCalledWith(
      'track-2',
      'https://example.com/audio-2.mp3',
      'Escuelita',
    );
  });

  it('shows download progress and cancels active downloads', async () => {
    storeModule.__downloadState.downloads = {
      'track-1': { status: 'downloading', progress: 20 },
    };

    await render(<ThemeBulkDownload themeKey="umepay-archivos" tracks={tracks} />);

    expect(await screen.findByTestId('theme-download-status')).toBeTruthy();
    expect(mockT).toHaveBeenCalledWith('experiences.themeDownload.progress', {
      done: 0,
      total: 2,
      active: 1,
    });
    expect(mockT).toHaveBeenCalledWith('experiences.themeDownload.progressPercent', {
      value: 10,
    });
    expect(screen.getByTestId('theme-download-progress-bar').props.accessibilityValue).toEqual({
      min: 0,
      max: 100,
      now: 10,
    });

    await act(async () => {
      fireEvent.press(screen.getByTestId('theme-download-cancel'));
    });
    expect(storeModule.__downloadState.cancel).not.toHaveBeenCalled();
    expect(await screen.findByTestId('theme-download-cancel-confirmation')).toBeTruthy();

    await act(async () => {
      fireEvent.press(screen.getByTestId('theme-download-cancel-confirm'));
    });
    expect(storeModule.__downloadState.cancel).toHaveBeenCalledWith('track-1');
  });

  it('keeps downloading when the cancel confirmation is dismissed', async () => {
    storeModule.__downloadState.downloads = {
      'track-1': { status: 'downloading', progress: 20 },
    };

    await render(<ThemeBulkDownload themeKey="umepay-archivos" tracks={tracks} />);
    await act(async () => {
      fireEvent.press(await screen.findByTestId('theme-download-cancel'));
    });
    await screen.findByTestId('theme-download-cancel-confirmation');

    await act(async () => {
      fireEvent.press(screen.getByTestId('theme-download-cancel-dismiss'));
    });

    expect(screen.queryByTestId('theme-download-cancel-confirmation')).toBeNull();
    expect(storeModule.__downloadState.cancel).not.toHaveBeenCalled();
    expect(screen.getByTestId('theme-download-status')).toBeTruthy();
  });

  it('lists every file with its state inside the download modal', async () => {
    storeModule.__downloadState.downloads = {
      'track-1': { status: 'downloading', progress: 20 },
      'track-2': { status: 'queued', progress: 0 },
    };

    await render(<ThemeBulkDownload themeKey="umepay-archivos" tracks={tracks} />);

    expect(await screen.findByTestId('theme-download-status')).toBeTruthy();
    expect(screen.getByText('Enraizar')).toBeTruthy();
    expect(screen.getByText('Escuelita')).toBeTruthy();
    expect(mockT).toHaveBeenCalledWith('experiences.themeDownload.fileDownloading', {
      progress: 20,
    });
    expect(mockT).toHaveBeenCalledWith('experiences.themeDownload.fileQueued');
  });

  it('marks completed files and failed files in the modal', async () => {
    storeModule.__downloadState.downloads = {
      'track-1': { status: 'completed', progress: 100 },
      'track-2': { status: 'error', progress: 0 },
    };

    await render(<ThemeBulkDownload themeKey="umepay-archivos" tracks={tracks} />);

    expect(await screen.findByTestId('theme-download-status')).toBeTruthy();
    expect(screen.getByText('Enraizar')).toBeTruthy();
    expect(screen.getByText('Escuelita')).toBeTruthy();
    expect(mockT).toHaveBeenCalledWith('experiences.themeDownload.fileCompleted');
    expect(mockT).toHaveBeenCalledWith('experiences.themeDownload.fileFailed');
  });

  it('retries failed downloads from the modal', async () => {
    storeModule.__downloadState.downloads = {
      'track-1': { status: 'error', progress: 0 },
    };

    await render(<ThemeBulkDownload themeKey="umepay-archivos" tracks={tracks} />);

    const retry = await screen.findByTestId('theme-download-retry');
    await act(async () => {
      fireEvent.press(retry);
    });

    expect(storeModule.__downloadState.enqueue).toHaveBeenCalledWith(
      'track-1',
      'https://example.com/audio-1.mp3',
      'Enraizar',
    );
  });

  it('blocks retrying failed downloads that are outside the geofence', async () => {
    mockLocation.coords = farCoords;
    storeModule.__downloadState.downloads = {
      'track-1': { status: 'error', progress: 0 },
    };
    const farTracks = tracks.map((track) => ({
      ...track,
      geoMode: 'entityRadius' as const,
      radiusMeters: 80,
      geofenceBypassable: false,
    }));

    await render(<ThemeBulkDownload themeKey="umepay-archivos" tracks={farTracks} />);
    const retry = await screen.findByTestId('theme-download-retry');
    await act(async () => {
      fireEvent.press(retry);
    });

    expect(storeModule.__downloadState.enqueue).not.toHaveBeenCalled();
    expect(await screen.findByTestId('geofence-blocked-alert-ok')).toBeTruthy();
    expect(mockT).toHaveBeenCalledWith('experiences.geofenceBlocked.blockedAlertTitle');
    expect(mockT).toHaveBeenCalledWith(
      'experiences.geofenceBlocked.blockedAlertMessage',
      expect.objectContaining({ radius: expect.any(String), distance: expect.any(String) }),
    );
  });

  it('asks before retrying failed bypassable tracks and enqueues only on confirm', async () => {
    mockLocation.coords = farCoords;
    storeModule.__downloadState.downloads = {
      'track-1': { status: 'error', progress: 0 },
    };
    const bypassableTracks = tracks.map((track) => ({
      ...track,
      geofenceBypassable: true,
    }));

    await render(<ThemeBulkDownload themeKey="umepay-archivos" tracks={bypassableTracks} />);
    await act(async () => {
      fireEvent.press(await screen.findByTestId('theme-download-retry'));
    });

    expect(storeModule.__downloadState.enqueue).not.toHaveBeenCalled();
    expect(await screen.findByTestId('confirm-button')).toBeTruthy();

    await act(async () => {
      fireEvent.press(screen.getByTestId('confirm-cancel-button'));
    });
    expect(storeModule.__downloadState.enqueue).not.toHaveBeenCalled();

    await act(async () => {
      fireEvent.press(screen.getByTestId('theme-download-retry'));
    });
    await act(async () => {
      fireEvent.press(await screen.findByTestId('confirm-button'));
    });
    expect(storeModule.__downloadState.enqueue).toHaveBeenCalledWith(
      'track-1',
      'https://example.com/audio-1.mp3',
      'Enraizar',
    );
  });

  it('offers the download again after returning to the theme following a dismissal', async () => {
    const { rerender } = await render(
      <ThemeBulkDownload themeKey="umepay-archivos" tracks={tracks} />,
    );
    await screen.findByTestId('theme-download-prompt');

    await act(async () => {
      fireEvent.press(screen.getByTestId('theme-download-dismiss'));
    });
    await waitFor(() => {
      expect(screen.queryByTestId('theme-download-prompt')).toBeNull();
    });

    mockIsFocused = false;
    await rerender(<ThemeBulkDownload themeKey="umepay-archivos" tracks={tracks} />);
    mockIsFocused = true;
    await rerender(<ThemeBulkDownload themeKey="umepay-archivos" tracks={tracks} />);

    expect(await screen.findByTestId('theme-download-prompt')).toBeTruthy();
  });

  it('offers the download again after accepting and returning to the theme', async () => {
    const { rerender } = await render(
      <ThemeBulkDownload themeKey="umepay-archivos" tracks={tracks} />,
    );
    await screen.findByTestId('theme-download-prompt');

    await act(async () => {
      fireEvent.press(screen.getByTestId('theme-download-accept'));
    });
    await waitFor(() => {
      expect(screen.queryByTestId('theme-download-prompt')).toBeNull();
    });

    mockIsFocused = false;
    await rerender(<ThemeBulkDownload themeKey="umepay-archivos" tracks={tracks} />);
    mockIsFocused = true;
    await rerender(<ThemeBulkDownload themeKey="umepay-archivos" tracks={tracks} />);

    expect(await screen.findByTestId('theme-download-prompt')).toBeTruthy();
  });

  it('rechecks stored audio when the theme regains focus', async () => {
    service.isTrackStoredOnDevice.mockResolvedValue(true);
    const { rerender } = await render(
      <ThemeBulkDownload themeKey="umepay-archivos" tracks={tracks} />,
    );
    await waitFor(() => {
      expect(service.isTrackStoredOnDevice).toHaveBeenCalledTimes(2);
    });
    expect(screen.queryByTestId('theme-download-prompt')).toBeNull();

    service.isTrackStoredOnDevice.mockImplementation(async (id: string) => id === 'track-2');
    mockIsFocused = false;
    await rerender(<ThemeBulkDownload themeKey="umepay-archivos" tracks={tracks} />);
    mockIsFocused = true;
    await rerender(<ThemeBulkDownload themeKey="umepay-archivos" tracks={tracks} />);

    expect(await screen.findByTestId('theme-download-prompt')).toBeTruthy();
    await waitFor(() => {
      expect(service.isTrackStoredOnDevice).toHaveBeenCalledTimes(4);
    });
  });

  it('waits for route focus before showing a prepared prompt', async () => {
    const resolvers: ((size: number) => void)[] = [];
    service.fetchTrackSizeBytes.mockImplementation(
      () =>
        new Promise<number>((resolve) => {
          resolvers.push(resolve);
        }),
    );

    const { rerender } = await render(
      <ThemeBulkDownload themeKey="umepay-archivos" tracks={tracks} />,
    );
    await waitFor(() => {
      expect(service.fetchTrackSizeBytes).toHaveBeenCalledTimes(2);
    });

    mockIsFocused = false;
    await rerender(<ThemeBulkDownload themeKey="umepay-archivos" tracks={tracks} />);
    await act(async () => {
      for (const resolve of resolvers) resolve(1_500_000);
    });
    expect(screen.queryByTestId('theme-download-prompt')).toBeNull();

    mockIsFocused = true;
    await rerender(<ThemeBulkDownload themeKey="umepay-archivos" tracks={tracks} />);
    expect(await screen.findByTestId('theme-download-prompt')).toBeTruthy();
  });

  it('hides the download status while the theme route is unfocused and shows it again on focus', async () => {
    mockIsFocused = false;
    storeModule.__downloadState.downloads = {
      'track-1': { status: 'downloading', progress: 20 },
    };

    const { rerender } = await render(
      <ThemeBulkDownload themeKey="umepay-archivos" tracks={tracks} />,
    );

    expect(screen.queryByTestId('theme-download-status')).toBeNull();

    mockIsFocused = true;
    await rerender(<ThemeBulkDownload themeKey="umepay-archivos" tracks={tracks} />);

    expect(await screen.findByTestId('theme-download-status')).toBeTruthy();
  });

  it('can be dismissed only when no download is active', async () => {
    storeModule.__downloadState.downloads = {
      'track-1': { status: 'downloading', progress: 20 },
    };

    const { rerender } = await render(
      <ThemeBulkDownload themeKey="umepay-archivos" tracks={tracks} />,
    );
    await screen.findByTestId('theme-download-status');
    expect(screen.queryByTestId('theme-download-status-close')).toBeNull();

    storeModule.__downloadState.downloads = {
      'track-1': { status: 'error', progress: 0 },
    };
    await rerender(<ThemeBulkDownload themeKey="umepay-archivos" tracks={tracks} />);

    await act(async () => {
      fireEvent.press(screen.getByTestId('theme-download-status-close'));
    });
    expect(screen.queryByTestId('theme-download-status')).toBeNull();
  });
});
