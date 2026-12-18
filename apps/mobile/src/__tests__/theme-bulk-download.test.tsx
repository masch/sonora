import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { ThemeBulkDownload } from '@/components/theme-bulk-download';
import { formatBytes } from '@/utils/format-bytes';

const mockT = jest.fn((key: string) => key);

jest.mock('@/hooks/use-translation', () => ({
  useAppTranslation: () => ({ t: mockT, language: 'es' }),
}));

jest.mock('expo-symbols', () => ({
  SymbolView: 'SymbolView',
}));

jest.mock('@/services/theme-downloads', () => ({
  isBulkDownloadTheme: (key?: string | null) => key === 'somos-raices' || key === 'umepay-archivos',
  isTrackStoredOnDevice: jest.fn(),
  removeTrackStoredOnDevice: jest.fn(),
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
  removeTrackStoredOnDevice: jest.Mock;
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
  },
  {
    id: 'track-2',
    title: 'Escuelita',
    audioUrl: 'https://example.com/audio-2.mp3',
  },
];

describe('ThemeBulkDownload', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    storeModule.__downloadState.downloads = {};
    service.isTrackStoredOnDevice.mockResolvedValue(false);
    service.fetchTrackSizeBytes.mockResolvedValue(1_500_000);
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
    expect(await screen.findByTestId('theme-download-redownload')).toBeTruthy();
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

  it('removes stored audio, cancels old entries and enqueues all on re-download', async () => {
    service.isTrackStoredOnDevice.mockResolvedValue(true);

    await render(<ThemeBulkDownload themeKey="umepay-archivos" tracks={tracks} />);
    const button = await screen.findByTestId('theme-download-redownload');

    await act(async () => {
      fireEvent.press(button);
    });

    await waitFor(() => {
      expect(storeModule.__downloadState.enqueue).toHaveBeenCalledTimes(2);
    });
    expect(service.removeTrackStoredOnDevice).toHaveBeenCalledWith('track-1');
    expect(service.removeTrackStoredOnDevice).toHaveBeenCalledWith('track-2');
    expect(storeModule.__downloadState.cancel).toHaveBeenCalledWith('track-1');
    expect(storeModule.__downloadState.cancel).toHaveBeenCalledWith('track-2');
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
    });

    await act(async () => {
      fireEvent.press(screen.getByTestId('theme-download-cancel'));
    });
    expect(storeModule.__downloadState.cancel).toHaveBeenCalledWith('track-1');
  });
});
