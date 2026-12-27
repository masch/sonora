import { fetchTrackSizeBytes } from '@/services/theme-downloads';
import { ApiClient } from '@/services/api-client';

jest.mock('@/services/api-client', () => ({
  ApiClient: { fetchWithDeviceId: jest.fn() },
}));

const fetchMock = ApiClient.fetchWithDeviceId as jest.Mock;

function response(headers: Record<string, string>, status = 206) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name: string) => headers[name.toLowerCase()] ?? null },
  };
}

describe('fetchTrackSizeBytes', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('reads the total from Content-Range on a 206 response', async () => {
    fetchMock.mockResolvedValueOnce(response({ 'content-range': 'bytes 0-0/3456789' }));

    await expect(fetchTrackSizeBytes('https://example.com/a.mp3')).resolves.toBe(3456789);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://example.com/a.mp3',
      expect.objectContaining({ headers: { Range: 'bytes=0-0' } }),
    );
  });

  it('falls back to Content-Length when the server ignores Range', async () => {
    fetchMock.mockResolvedValueOnce(response({ 'content-length': '1200000' }, 200));

    await expect(fetchTrackSizeBytes('https://example.com/b.mp3')).resolves.toBe(1200000);
  });

  it('returns null when the probe fails or misses the size', async () => {
    fetchMock.mockResolvedValueOnce(response({}, 404));

    await expect(fetchTrackSizeBytes('https://example.com/c.mp3')).resolves.toBeNull();
  });

  it('returns null when the probe request rejects', async () => {
    fetchMock.mockRejectedValueOnce(new Error('network down'));

    await expect(fetchTrackSizeBytes('https://example.com/fail.mp3')).resolves.toBeNull();
  });

  it('returns null and aborts the probe when it stalls past the timeout', async () => {
    jest.useFakeTimers();
    let signal: AbortSignal | undefined;
    fetchMock.mockImplementationOnce((_url: string, init?: { signal?: AbortSignal }) => {
      signal = init?.signal;
      return new Promise(() => {});
    });

    const pending = fetchTrackSizeBytes('https://example.com/slow.mp3');
    await Promise.resolve();
    jest.advanceTimersByTime(60_000);

    expect(signal).toBeDefined();
    expect(signal?.aborted).toBe(true);
    await expect(pending).resolves.toBeNull();
  });

  it('caches the size per url', async () => {
    fetchMock.mockResolvedValueOnce(response({ 'content-range': 'bytes 0-0/999' }));

    await expect(fetchTrackSizeBytes('https://example.com/d.mp3')).resolves.toBe(999);
    await expect(fetchTrackSizeBytes('https://example.com/d.mp3')).resolves.toBe(999);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
