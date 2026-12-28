import { renderHook, act } from '@testing-library/react-native';
import { useTrackDownload } from '@/hooks/use-track-download';
import { useDownloadManagerStore } from '@/store/download-manager-store';
import { useAudioPlayerStore } from '@/store/audio-player-store';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

jest.mock('expo-file-system/legacy', () => ({
  documentDirectory: '/mock-documents/',
  getInfoAsync: jest.fn(() => Promise.resolve({ exists: false })),
  makeDirectoryAsync: jest.fn(() => Promise.resolve()),
  deleteAsync: jest.fn(() => Promise.resolve()),
  createDownloadResumable: jest.fn(() => ({
    downloadAsync: jest.fn(() => Promise.resolve({ uri: '/mock/path/audio.mp3' })),
  })),
}));

describe('useTrackDownload (refactored — download store integration)', () => {
  beforeEach(() => {
    useDownloadManagerStore.setState({
      downloads: {},
      queue: [],
      activeCount: 0,
      cacheVersion: 0,
    });
  });

  it('returns idle initial state when experienceId is null', async () => {
    const { result } = await renderHook(() => useTrackDownload(null, null, 'unknown'));

    expect(result.current.status).toBe('idle');
    expect(result.current.progress).toBe(0);
    expect(result.current.localAudioUri).toBeNull();
    expect(result.current.errorMsg).toBeNull();
    expect(typeof result.current.startDownload).toBe('function');
    expect(typeof result.current.deleteTrackLocal).toBe('function');
  });

  it('returns idle when experienceId is provided but no store entry exists', async () => {
    const { result } = await renderHook(() =>
      useTrackDownload('track-1', 'https://example.com/audio.mp3', 'Track 1'),
    );

    expect(result.current.status).toBe('idle');
    expect(result.current.progress).toBe(0);
  });

  it('reflects downloading state from the store entry', async () => {
    useDownloadManagerStore.setState({
      downloads: {
        'track-1': {
          status: 'downloading',
          progress: 45,
          localUri: null,
          errorMsg: null,
          title: 'Track 1',
        },
      },
    });

    const { result } = await renderHook(() =>
      useTrackDownload('track-1', 'https://example.com/audio.mp3', 'Track 1'),
    );

    expect(result.current.status).toBe('downloading');
    expect(result.current.progress).toBe(45);
  });

  it('reflects completed state from the store entry', async () => {
    useDownloadManagerStore.setState({
      downloads: {
        'track-1': {
          status: 'completed',
          progress: 100,
          localUri: '/mock/path/audio.mp3',
          errorMsg: null,
          title: 'Track 1',
        },
      },
    });

    const { result } = await renderHook(() =>
      useTrackDownload('track-1', 'https://example.com/audio.mp3', 'Track 1'),
    );

    expect(result.current.status).toBe('completed');
    expect(result.current.progress).toBe(100);
    expect(result.current.localAudioUri).toBe('/mock/path/audio.mp3');
  });

  it('reflects error state from the store entry', async () => {
    useDownloadManagerStore.setState({
      downloads: {
        'track-1': {
          status: 'error',
          progress: 0,
          localUri: null,
          errorMsg: { key: 'errors.downloadFailed' },
          title: 'Track 1',
        },
      },
    });

    const { result } = await renderHook(() =>
      useTrackDownload('track-1', 'https://example.com/audio.mp3', 'Track 1'),
    );

    expect(result.current.status).toBe('error');
    expect(result.current.errorMsg).toBe('errors.downloadFailed');
  });

  it('startDownload calls download store enqueue', async () => {
    const enqueueSpy = jest
      .spyOn(useDownloadManagerStore.getState(), 'enqueue')
      .mockImplementation(() => {});

    const { result } = await renderHook(() =>
      useTrackDownload('track-1', 'https://example.com/audio.mp3', 'Track 1'),
    );

    await act(() => {
      result.current.startDownload();
    });

    expect(enqueueSpy).toHaveBeenCalledWith('track-1', 'https://example.com/audio.mp3', 'Track 1');

    enqueueSpy.mockRestore();
  });

  it('reacts to store entry changing from idle to downloading', async () => {
    const { result } = await renderHook(() =>
      useTrackDownload('track-1', 'https://example.com/audio.mp3', 'Track 1'),
    );

    expect(result.current.status).toBe('idle');

    await act(() => {
      useDownloadManagerStore.setState({
        downloads: {
          'track-1': {
            status: 'downloading',
            progress: 10,
            localUri: null,
            errorMsg: null,
            title: 'Track 1',
          },
        },
      });
    });

    expect(result.current.status).toBe('downloading');
    expect(result.current.progress).toBe(10);
  });

  it('returns same interface shape as original TrackDownloadState', async () => {
    const { result } = await renderHook(() =>
      useTrackDownload('track-1', 'https://example.com/audio.mp3', 'Track 1'),
    );

    const keys = Object.keys(result.current).sort();
    expect(keys).toEqual(
      [
        'deleteTrackLocal',
        'errorMsg',
        'localAudioUri',
        'progress',
        'startDownload',
        'status',
      ].sort(),
    );
    expect(typeof result.current.status).toBe('string');
    expect(typeof result.current.progress).toBe('number');
    expect(typeof result.current.startDownload).toBe('function');
    expect(typeof result.current.deleteTrackLocal).toBe('function');
  });

  it('does not revoke web object url during unmount if audio is currently playing in store', async () => {
    useAudioPlayerStore.setState({ currentUri: 'blob:http://localhost/test-blob' });
    const revokeSpy = jest.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    const { unmount } = await renderHook(() =>
      useTrackDownload('track-1', 'https://remote.url/audio.mp3', 'Track Title'),
    );
    unmount();

    expect(revokeSpy).not.toHaveBeenCalledWith('blob:http://localhost/test-blob');
    revokeSpy.mockRestore();
  });
});
