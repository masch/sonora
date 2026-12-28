import { contentImageFileName } from '@/services/content-images';
import { IMAGE_CACHE_TIMEOUT_MS, useDownloadManagerStore } from '@/store/download-manager-store';

// Mock expo-file-system/legacy for the static import in the store
jest.mock('expo-file-system/legacy', () => ({
  documentDirectory: '/mock-documents/',
  createDownloadResumable: jest.fn(() => ({
    downloadAsync: jest.fn(() => Promise.resolve({ uri: '/mock/path/audio.mp3' })),
  })),
  getInfoAsync: jest.fn(() => Promise.resolve({ exists: false })),
  makeDirectoryAsync: jest.fn(() => Promise.resolve()),
  deleteAsync: jest.fn(() => Promise.resolve()),
  downloadAsync: jest.fn(() =>
    Promise.resolve({
      uri: '/mock-documents/content-images/cover.jpg',
      status: 200,
      headers: { etag: '"img-etag-1"' },
      mimeType: 'image/jpeg',
    }),
  ),
  writeAsStringAsync: jest.fn(() => Promise.resolve()),
  readAsStringAsync: jest.fn(() => Promise.resolve('{}')),
}));

const mockCreateDownloadResumable = (
  jest.requireMock('expo-file-system/legacy') as { createDownloadResumable: jest.Mock }
).createDownloadResumable;

describe('DownloadManagerStore', () => {
  beforeEach(() => {
    useDownloadManagerStore.setState({
      downloads: {},
      queue: [],
      activeCount: 0,
      cacheVersion: 0,
    });
    jest.clearAllMocks();
  });

  it('enqueue starts download immediately when no active downloads', () => {
    useDownloadManagerStore
      .getState()
      .enqueue('track-1', 'https://example.com/audio.mp3', 'Track 1');

    const state = useDownloadManagerStore.getState();
    expect(state.downloads['track-1'].status).toBe('downloading');
    expect(state.downloads['track-1'].title).toBe('Track 1');
    expect(state.activeCount).toBe(1);
  });

  it('enqueue queues when 3 are active', () => {
    useDownloadManagerStore.getState().enqueue('track-1', 'url-1', 'Track 1');
    useDownloadManagerStore.getState().enqueue('track-2', 'url-2', 'Track 2');
    useDownloadManagerStore.getState().enqueue('track-3', 'url-3', 'Track 3');

    useDownloadManagerStore.getState().enqueue('track-4', 'url-4', 'Track 4');

    const state = useDownloadManagerStore.getState();
    expect(state.activeCount).toBe(3);
    expect(state.downloads['track-4'].status).toBe('queued');
    expect(state.downloads['track-4'].title).toBe('Track 4');
    expect(state.queue).toHaveLength(1);
    expect(state.queue[0].experienceId).toBe('track-4');
  });

  it('on completion, dequeues next FIFO', () => {
    useDownloadManagerStore.getState().enqueue('track-1', 'url-1', 'Track 1');
    useDownloadManagerStore.getState().enqueue('track-2', 'url-2', 'Track 2');
    useDownloadManagerStore.getState().enqueue('track-3', 'url-3', 'Track 3');
    useDownloadManagerStore.getState().enqueue('track-4', 'url-4', 'Track 4');

    expect(useDownloadManagerStore.getState().activeCount).toBe(3);
    expect(useDownloadManagerStore.getState().queue).toHaveLength(1);

    useDownloadManagerStore.getState()._completeDownload('track-1', '/path/to/file.mp3');

    const state = useDownloadManagerStore.getState();
    expect(state.downloads['track-1'].status).toBe('completed');
    expect(state.downloads['track-1'].localUri).toBe('/path/to/file.mp3');
    expect(state.activeCount).toBe(3);
    expect(state.queue).toHaveLength(0);
    expect(state.downloads['track-4'].status).toBe('downloading');
  });

  it('dequeues after failure', () => {
    useDownloadManagerStore.getState().enqueue('track-1', 'url-1', 'Track 1');
    useDownloadManagerStore.getState().enqueue('track-2', 'url-2', 'Track 2');
    useDownloadManagerStore.getState().enqueue('track-3', 'url-3', 'Track 3');
    useDownloadManagerStore.getState().enqueue('track-4', 'url-4', 'Track 4');

    useDownloadManagerStore.getState()._failDownload('track-1', {
      key: 'errors.downloadFailed',
    });

    const state = useDownloadManagerStore.getState();
    expect(state.downloads['track-1'].status).toBe('error');
    expect(state.activeCount).toBe(3);
    expect(state.downloads['track-4'].status).toBe('downloading');
  });

  it('status progression: queued, downloading, completed', () => {
    useDownloadManagerStore.getState().enqueue('track-1', 'url-1', 'Track 1');
    useDownloadManagerStore.getState().enqueue('track-2', 'url-2', 'Track 2');
    useDownloadManagerStore.getState().enqueue('track-3', 'url-3', 'Track 3');

    useDownloadManagerStore.getState().enqueue('track-4', 'url-4', 'Track 4');
    expect(useDownloadManagerStore.getState().downloads['track-4'].status).toBe('queued');

    useDownloadManagerStore.getState()._completeDownload('track-1', '/path/to/file.mp3');
    expect(useDownloadManagerStore.getState().downloads['track-4'].status).toBe('downloading');

    useDownloadManagerStore.getState()._completeDownload('track-4', '/path/to/file2.mp3');
    expect(useDownloadManagerStore.getState().downloads['track-4'].status).toBe('completed');
    expect(useDownloadManagerStore.getState().downloads['track-4'].localUri).toBe(
      '/path/to/file2.mp3',
    );
  });

  it('getDownload returns entry for experienceId', () => {
    useDownloadManagerStore.getState().enqueue('track-1', 'url-1', 'Track 1');

    const entry = useDownloadManagerStore.getState().getDownload('track-1');
    expect(entry).toBeDefined();
    expect(entry?.status).toBe('downloading');

    expect(useDownloadManagerStore.getState().getDownload('nonexistent')).toBeUndefined();
  });

  it('cancel removes download and updates active count', () => {
    useDownloadManagerStore.getState().enqueue('track-1', 'url-1', 'Track 1');
    expect(useDownloadManagerStore.getState().activeCount).toBe(1);

    useDownloadManagerStore.getState().cancel('track-1');

    const state = useDownloadManagerStore.getState();
    expect(state.activeCount).toBe(0);
    expect(state.downloads['track-1'].status).toBe('idle');
  });

  it('cancel stops an in-flight native download from completing later', async () => {
    let resolveDownload!: (value: { uri: string }) => void;
    const cancelAsync = jest.fn(() => Promise.resolve());
    mockCreateDownloadResumable.mockImplementationOnce(() => ({
      downloadAsync: () =>
        new Promise<{ uri: string }>((resolve) => {
          resolveDownload = resolve;
        }),
      cancelAsync,
    }));

    useDownloadManagerStore.getState().enqueue('track-1', 'url-1', 'Track 1');
    await new Promise((r) => setTimeout(r, 50));
    expect(mockCreateDownloadResumable).toHaveBeenCalled();

    useDownloadManagerStore.getState().cancel('track-1');
    expect(cancelAsync).toHaveBeenCalled();

    resolveDownload({ uri: '/mock/path/audio.mp3' });
    await new Promise((r) => setTimeout(r, 0));

    const state = useDownloadManagerStore.getState();
    expect(state.downloads['track-1'].status).toBe('idle');
    expect(state.activeCount).toBe(0);
  });

  it('does not re-enqueue or start download if status is downloading or completed', () => {
    useDownloadManagerStore.getState().enqueue('track-1', 'url-1', 'Track 1');
    expect(useDownloadManagerStore.getState().downloads['track-1'].status).toBe('downloading');

    // Attempting to enqueue again should be ignored
    useDownloadManagerStore.getState().enqueue('track-1', 'url-1', 'Track 1');
    expect(useDownloadManagerStore.getState().activeCount).toBe(1);

    // Complete download
    useDownloadManagerStore.getState()._completeDownload('track-1', '/path/to/file.mp3');
    expect(useDownloadManagerStore.getState().downloads['track-1'].status).toBe('completed');

    // Attempting to enqueue a completed download should be ignored
    useDownloadManagerStore.getState().enqueue('track-1', 'url-1', 'Track 1');
    expect(useDownloadManagerStore.getState().downloads['track-1'].status).toBe('completed');
    expect(useDownloadManagerStore.getState().activeCount).toBe(0);
  });

  it('updates progress only for tracks currently downloading', () => {
    useDownloadManagerStore.getState().enqueue('track-1', 'url-1', 'Track 1');
    useDownloadManagerStore.getState().enqueue('track-2', 'url-2', 'Track 2');

    useDownloadManagerStore.getState()._updateProgress('track-1', 45);
    expect(useDownloadManagerStore.getState().downloads['track-1'].progress).toBe(45);

    // Mock queueing track-3 and track-4 so track-4 is in queue
    useDownloadManagerStore.getState().enqueue('track-3', 'url-3', 'Track 3');
    useDownloadManagerStore.getState().enqueue('track-4', 'url-4', 'Track 4');
    expect(useDownloadManagerStore.getState().downloads['track-4'].status).toBe('queued');

    // Progress update on queued track should be ignored
    useDownloadManagerStore.getState()._updateProgress('track-4', 50);
    expect(useDownloadManagerStore.getState().downloads['track-4'].progress).toBe(0);

    // Progress update on non-existent track should do nothing
    useDownloadManagerStore.getState()._updateProgress('nonexistent', 50);
    expect(useDownloadManagerStore.getState().downloads['nonexistent']).toBeUndefined();
  });

  it('cancel removes a queued download without changing active count', () => {
    useDownloadManagerStore.getState().enqueue('track-1', 'url-1', 'Track 1');
    useDownloadManagerStore.getState().enqueue('track-2', 'url-2', 'Track 2');
    useDownloadManagerStore.getState().enqueue('track-3', 'url-3', 'Track 3');
    useDownloadManagerStore.getState().enqueue('track-4', 'url-4', 'Track 4'); // queued

    expect(useDownloadManagerStore.getState().activeCount).toBe(3);
    expect(useDownloadManagerStore.getState().queue).toHaveLength(1);

    useDownloadManagerStore.getState().cancel('track-4');

    const state = useDownloadManagerStore.getState();
    expect(state.downloads['track-4'].status).toBe('idle');
    expect(state.queue).toHaveLength(0);
    expect(state.activeCount).toBe(3);
  });

  it('cancel does nothing if the track is not enqueued', () => {
    useDownloadManagerStore.getState().cancel('nonexistent');
    expect(useDownloadManagerStore.getState().downloads['nonexistent']).toBeUndefined();
  });

  it('does not start the native download when cancelled while preparing it', async () => {
    const legacy = jest.requireMock('expo-file-system/legacy') as {
      makeDirectoryAsync: jest.Mock;
      createDownloadResumable: jest.Mock;
    };
    let resolveDir!: () => void;
    legacy.makeDirectoryAsync.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveDir = resolve;
        }),
    );

    useDownloadManagerStore.getState().enqueue('track-cancel-startup', 'url-x', 'Startup Track');
    for (let i = 0; i < 20 && !resolveDir; i += 1) {
      await new Promise((r) => setTimeout(r, 0));
    }
    expect(resolveDir).toBeDefined();

    useDownloadManagerStore.getState().cancel('track-cancel-startup');
    resolveDir();
    await new Promise((r) => setTimeout(r, 10));

    expect(legacy.createDownloadResumable).not.toHaveBeenCalled();
    const state = useDownloadManagerStore.getState();
    expect(state.downloads['track-cancel-startup'].status).toBe('idle');
    expect(state.activeCount).toBe(0);
  });

  describe('content image caching', () => {
    const coverUrl =
      'https://api.example/media/public/experiences/covers/trips-deriva-centro-cover.jpg';

    it('caches the experience cover after the audio succeeds on native', async () => {
      const legacy = jest.requireMock('expo-file-system/legacy') as {
        getInfoAsync: jest.Mock;
        makeDirectoryAsync: jest.Mock;
        downloadAsync: jest.Mock;
        writeAsStringAsync: jest.Mock;
      };
      const coverFilePath = `/mock-documents/content-images/${contentImageFileName(coverUrl)}`;
      legacy.getInfoAsync.mockImplementation((path: string) => {
        if (path === '/mock-documents/experiences/track-cover/audio.mp3') {
          return Promise.resolve({ exists: false });
        }
        if (path === coverFilePath) {
          return Promise.resolve({ exists: false });
        }
        if (path === '/mock-documents/experiences/track-cover/metadata.json') {
          return Promise.resolve({ exists: false });
        }
        return Promise.resolve({ exists: false });
      });

      useDownloadManagerStore
        .getState()
        .enqueue('track-cover', 'https://example.com/audio.mp3', 'Cover Track', coverUrl);

      for (
        let i = 0;
        i < 60 &&
        useDownloadManagerStore.getState().downloads['track-cover']?.status !== 'completed';
        i += 1
      ) {
        await new Promise((r) => setTimeout(r, 0));
      }

      const state = useDownloadManagerStore.getState();
      expect(state.downloads['track-cover'].status).toBe('completed');
      expect(state.cacheVersion).toBe(1);
      expect(legacy.makeDirectoryAsync).toHaveBeenCalledWith('/mock-documents/content-images/', {
        intermediates: true,
      });
      expect(legacy.downloadAsync).toHaveBeenCalledWith(coverUrl, coverFilePath);
      const metadataCall = legacy.writeAsStringAsync.mock.calls.find(([uri]) =>
        String(uri).endsWith('/metadata.json'),
      );
      expect(metadataCall).toBeDefined();
      expect(JSON.parse(metadataCall![1] as string)).toMatchObject({
        url: 'https://example.com/audio.mp3',
        imageUrl: coverUrl,
      });
    });

    it('bounds a stalled cover cache so the audio download still completes', async () => {
      const legacy = jest.requireMock('expo-file-system/legacy') as {
        downloadAsync: jest.Mock;
      };
      legacy.downloadAsync.mockImplementationOnce(() => new Promise(() => {}));
      jest.useFakeTimers();
      try {
        useDownloadManagerStore
          .getState()
          .enqueue('track-slow-cover', 'https://example.com/audio.mp3', 'Slow Cover', coverUrl);

        await jest.advanceTimersByTimeAsync(IMAGE_CACHE_TIMEOUT_MS + 1);

        expect(useDownloadManagerStore.getState().downloads['track-slow-cover'].status).toBe(
          'completed',
        );
      } finally {
        jest.useRealTimers();
      }
    });

    it('logs an image failure without failing the audio download', async () => {
      const legacy = jest.requireMock('expo-file-system/legacy') as {
        downloadAsync: jest.Mock;
      };
      legacy.downloadAsync.mockRejectedValueOnce(new Error('cover download failed'));

      useDownloadManagerStore
        .getState()
        .enqueue('track-image-fail', 'https://example.com/audio.mp3', 'Image Fail', coverUrl);

      for (
        let i = 0;
        i < 60 &&
        useDownloadManagerStore.getState().downloads['track-image-fail']?.status !== 'completed';
        i += 1
      ) {
        await new Promise((r) => setTimeout(r, 0));
      }

      const state = useDownloadManagerStore.getState();
      expect(state.downloads['track-image-fail'].status).toBe('completed');
      expect(state.downloads['track-image-fail'].localUri).toBe('/mock/path/audio.mp3');
      expect(state.downloads['track-image-fail'].errorMsg).toBeNull();
    });
  });

  describe('performWebDownload — Cache API pre-check (offline recovery)', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Platform = require('react-native').Platform as { OS: string };
    const originalFetch = globalThis.fetch;
    const originalCaches = (globalThis as Record<string, unknown>).caches;
    const originalRevokeObjectURL = globalThis.URL.revokeObjectURL;

    beforeEach(() => {
      // Run as web platform so performWebDownload is chosen
      Platform.OS = 'web';
      // URL.createObjectURL is not available in jsdom
      globalThis.URL.createObjectURL = jest.fn().mockReturnValue('blob:mock-url');
      globalThis.URL.revokeObjectURL = jest.fn();
    });

    afterEach(() => {
      Platform.OS = 'ios';
      globalThis.fetch = originalFetch;
      (globalThis as Record<string, unknown>).caches = originalCaches;
      globalThis.URL.revokeObjectURL = originalRevokeObjectURL;
    });

    it('resolves from Cache API without fetching network when track is already cached', async () => {
      const mockBlob = new Blob(['audio'], { type: 'audio/mpeg' });
      const mockCachedResponse = {
        blob: jest.fn().mockResolvedValue(mockBlob),
        headers: { get: jest.fn().mockReturnValue(null) },
      };
      const mockCache = {
        match: jest.fn().mockResolvedValue(mockCachedResponse),
        put: jest.fn().mockResolvedValue(undefined),
      };
      (globalThis as Record<string, unknown>).caches = {
        open: jest.fn().mockResolvedValue(mockCache),
      };
      globalThis.fetch = jest.fn();

      useDownloadManagerStore
        .getState()
        .enqueue('cached-track', 'https://remote.com/audio.mp3', 'Cached Track');

      // Let the async download complete
      await new Promise((r) => setTimeout(r, 50));

      // Network should NOT have been called
      expect(globalThis.fetch).not.toHaveBeenCalled();
      // Store should be completed
      expect(useDownloadManagerStore.getState().downloads['cached-track'].status).toBe('completed');
    });

    it('falls back to network fetch when Cache API has no entry for the track', async () => {
      const mockCache = {
        match: jest.fn().mockResolvedValue(undefined), // cache miss
        put: jest.fn().mockResolvedValue(undefined),
      };
      (globalThis as Record<string, unknown>).caches = {
        open: jest.fn().mockResolvedValue(mockCache),
      };

      const mockBlob = new Blob(['audio'], { type: 'audio/mpeg' });
      globalThis.fetch = jest.fn().mockResolvedValue({
        ok: true,
        headers: { get: jest.fn().mockReturnValue(null) },
        body: null, // triggers fallback blob path
        blob: jest.fn().mockResolvedValue(mockBlob),
      } as unknown as Response);

      useDownloadManagerStore
        .getState()
        .enqueue('new-track', 'https://remote.com/audio.mp3', 'New Track');

      await new Promise((r) => setTimeout(r, 50));

      // Fetch was invoked because the cache had no entry
      const [[, options]] = (globalThis.fetch as jest.Mock).mock.calls;
      expect(options.headers.get('X-Device-Id')).toBeTruthy();
    });

    it('cancel aborts an in-flight web fetch without caching or completing', async () => {
      const mockCache = {
        match: jest.fn().mockResolvedValue(undefined),
        put: jest.fn().mockResolvedValue(undefined),
      };
      (globalThis as Record<string, unknown>).caches = {
        open: jest.fn().mockResolvedValue(mockCache),
      };

      let capturedSignal: AbortSignal | undefined;
      globalThis.fetch = jest.fn((_input: unknown, init?: RequestInit) => {
        capturedSignal = init?.signal ?? undefined;
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('Aborted')));
        });
      }) as unknown as typeof fetch;

      useDownloadManagerStore
        .getState()
        .enqueue('abort-track', 'https://remote.com/audio.mp3', 'Abort Track');
      for (let i = 0; i < 20 && !capturedSignal; i += 1) {
        await new Promise((r) => setTimeout(r, 0));
      }

      useDownloadManagerStore.getState().cancel('abort-track');
      await new Promise((r) => setTimeout(r, 0));

      expect(capturedSignal?.aborted).toBe(true);
      expect(mockCache.put).not.toHaveBeenCalled();
      const state = useDownloadManagerStore.getState();
      expect(state.downloads['abort-track'].status).toBe('idle');
      expect(state.activeCount).toBe(0);
    });

    it('revokes its blob URL when cancelled while cache.put is pending', async () => {
      let resolvePut!: () => void;
      const mockCache = {
        match: jest.fn().mockResolvedValue(undefined),
        put: jest.fn(
          () =>
            new Promise<void>((resolve) => {
              resolvePut = resolve;
            }),
        ),
      };
      (globalThis as Record<string, unknown>).caches = {
        open: jest.fn().mockResolvedValue(mockCache),
      };
      globalThis.URL.createObjectURL = jest.fn().mockReturnValue('blob:stale-url');

      const reader = {
        read: jest
          .fn()
          .mockResolvedValueOnce({ done: false, value: new Uint8Array([1, 2, 3]) })
          .mockResolvedValueOnce({ done: true, value: undefined }),
      };
      globalThis.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: { get: jest.fn(() => null) },
        body: { getReader: () => reader },
      } as unknown as Response);

      useDownloadManagerStore
        .getState()
        .enqueue('stale-track', 'https://remote.com/audio.mp3', 'Stale');
      for (let i = 0; i < 40 && mockCache.put.mock.calls.length === 0; i += 1) {
        await new Promise((r) => setTimeout(r, 0));
      }
      expect(mockCache.put).toHaveBeenCalledTimes(1);

      useDownloadManagerStore.getState().cancel('stale-track');
      resolvePut();
      await new Promise((r) => setTimeout(r, 10));

      expect(globalThis.URL.revokeObjectURL).toHaveBeenCalledWith('blob:stale-url');
      const state = useDownloadManagerStore.getState();
      expect(state.downloads['stale-track'].status).toBe('idle');
      expect(state.activeCount).toBe(0);
    });

    it('revokes its blob URL when a cancelled cache.put later rejects', async () => {
      let rejectPut!: (error: Error) => void;
      const mockCache = {
        match: jest.fn().mockResolvedValue(undefined),
        put: jest.fn(
          () =>
            new Promise<void>((_resolve, reject) => {
              rejectPut = reject;
            }),
        ),
      };
      (globalThis as Record<string, unknown>).caches = {
        open: jest.fn().mockResolvedValue(mockCache),
      };
      globalThis.URL.createObjectURL = jest.fn().mockReturnValue('blob:failed-stale-url');

      const reader = {
        read: jest
          .fn()
          .mockResolvedValueOnce({ done: false, value: new Uint8Array([1, 2, 3]) })
          .mockResolvedValueOnce({ done: true, value: undefined }),
      };
      globalThis.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: { get: jest.fn(() => null) },
        body: { getReader: () => reader },
      } as unknown as Response);

      useDownloadManagerStore
        .getState()
        .enqueue('failed-stale-track', 'https://remote.com/audio.mp3', 'Failed');
      for (let i = 0; i < 40 && mockCache.put.mock.calls.length === 0; i += 1) {
        await new Promise((r) => setTimeout(r, 0));
      }
      expect(mockCache.put).toHaveBeenCalledTimes(1);

      useDownloadManagerStore.getState().cancel('failed-stale-track');
      rejectPut(new Error('cache write failed'));
      await new Promise((r) => setTimeout(r, 10));

      expect(globalThis.URL.revokeObjectURL).toHaveBeenCalledWith('blob:failed-stale-url');
      const state = useDownloadManagerStore.getState();
      expect(state.downloads['failed-stale-track'].status).toBe('idle');
      expect(state.activeCount).toBe(0);
    });

    it('does not revoke a newer attempt blob URL when a stale attempt settles', async () => {
      const putResolvers: (() => void)[] = [];
      const mockCache = {
        match: jest.fn().mockResolvedValue(undefined),
        put: jest.fn(
          () =>
            new Promise<void>((resolve) => {
              putResolvers.push(resolve);
            }),
        ),
      };
      (globalThis as Record<string, unknown>).caches = {
        open: jest.fn().mockResolvedValue(mockCache),
      };
      const createdUrls = ['blob:first-url', 'blob:second-url'];
      globalThis.URL.createObjectURL = jest
        .fn()
        .mockImplementation(() => createdUrls.shift() as string);

      const makeReader = () => ({
        read: jest
          .fn()
          .mockResolvedValueOnce({ done: false, value: new Uint8Array([1, 2, 3]) })
          .mockResolvedValueOnce({ done: true, value: undefined }),
      });
      globalThis.fetch = jest.fn().mockImplementation(async () => ({
        ok: true,
        status: 200,
        headers: { get: jest.fn(() => null) },
        body: { getReader: () => makeReader() },
      }));

      useDownloadManagerStore
        .getState()
        .enqueue('renewed-track', 'https://remote.com/audio.mp3', 'Renewed');
      for (let i = 0; i < 40 && putResolvers.length < 1; i += 1) {
        await new Promise((r) => setTimeout(r, 0));
      }
      useDownloadManagerStore.getState().cancel('renewed-track');

      useDownloadManagerStore
        .getState()
        .enqueue('renewed-track', 'https://remote.com/audio.mp3', 'Renewed');
      for (let i = 0; i < 40 && putResolvers.length < 2; i += 1) {
        await new Promise((r) => setTimeout(r, 0));
      }
      expect(putResolvers).toHaveLength(2);

      putResolvers[0]();
      await new Promise((r) => setTimeout(r, 10));
      expect(globalThis.URL.revokeObjectURL).toHaveBeenCalledWith('blob:first-url');
      expect(globalThis.URL.revokeObjectURL).not.toHaveBeenCalledWith('blob:second-url');

      putResolvers[1]();
      await new Promise((r) => setTimeout(r, 10));
      expect(useDownloadManagerStore.getState().downloads['renewed-track'].status).toBe(
        'completed',
      );
      expect(useDownloadManagerStore.getState().downloads['renewed-track'].localUri).toBe(
        'blob:second-url',
      );
    });

    it('caches the experience cover after the audio succeeds on web', async () => {
      const coverUrl =
        'https://api.example/media/public/experiences/covers/trips-deriva-centro-cover.jpg';
      const audioCache = {
        match: jest.fn().mockResolvedValue(undefined),
        put: jest.fn().mockResolvedValue(undefined),
      };
      const imageCache = {
        match: jest.fn().mockResolvedValue(undefined),
        put: jest.fn().mockResolvedValue(undefined),
      };
      (globalThis as Record<string, unknown>).caches = {
        open: jest.fn((name: string) =>
          Promise.resolve(name === 'sonora-content-images-cache' ? imageCache : audioCache),
        ),
      };

      const audioBlob = new Blob(['audio'], { type: 'audio/mpeg' });
      const imageResponse = {
        ok: true,
        status: 200,
        headers: new Headers({ etag: '"cover-etag"' }),
      } as unknown as Response;
      globalThis.fetch = jest.fn((input: unknown) => {
        if (String(input) === coverUrl) return Promise.resolve(imageResponse);
        return Promise.resolve({
          ok: true,
          headers: { get: jest.fn().mockReturnValue(null) },
          body: null,
          blob: jest.fn().mockResolvedValue(audioBlob),
        } as unknown as Response);
      }) as unknown as typeof fetch;

      useDownloadManagerStore
        .getState()
        .enqueue('web-cover', 'https://remote.com/audio.mp3', 'Web Cover', coverUrl);

      for (
        let i = 0;
        i < 60 && useDownloadManagerStore.getState().downloads['web-cover']?.status !== 'completed';
        i += 1
      ) {
        await new Promise((r) => setTimeout(r, 0));
      }

      expect(useDownloadManagerStore.getState().downloads['web-cover'].status).toBe('completed');
      expect(imageCache.put).toHaveBeenCalledWith(coverUrl, imageResponse);
    });

    it('falls back to network when Cache API open throws', async () => {
      (globalThis as Record<string, unknown>).caches = {
        open: jest.fn().mockRejectedValue(new Error('Cache API unavailable')),
      };

      const mockBlob = new Blob(['audio'], { type: 'audio/mpeg' });
      globalThis.fetch = jest.fn().mockResolvedValue({
        ok: true,
        headers: { get: jest.fn().mockReturnValue(null) },
        body: null,
        blob: jest.fn().mockResolvedValue(mockBlob),
      } as unknown as Response);

      useDownloadManagerStore
        .getState()
        .enqueue('error-track', 'https://remote.com/audio.mp3', 'Error Track');

      await new Promise((r) => setTimeout(r, 50));

      const [[, options]] = (globalThis.fetch as jest.Mock).mock.calls;
      expect(options.headers.get('X-Device-Id')).toBeTruthy();
    });
  });
});
