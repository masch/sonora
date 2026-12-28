import {
  cacheContentImage,
  contentImageFileName,
  revalidateContentImage,
} from '@/services/content-images';
import * as FileSystem from 'expo-file-system/legacy';

jest.mock('expo-file-system/legacy', () => ({
  documentDirectory: 'file:///mock-documents/',
  getInfoAsync: jest.fn(),
  makeDirectoryAsync: jest.fn(() => Promise.resolve()),
  downloadAsync: jest.fn(),
  readAsStringAsync: jest.fn(),
  writeAsStringAsync: jest.fn(() => Promise.resolve()),
  deleteAsync: jest.fn(() => Promise.resolve()),
}));

const imageUrl =
  'https://api.example/media/public/experiences/covers/trips-deriva-centro-cover.jpg?v=2';
const cachedName = contentImageFileName(imageUrl);
const cachedPath = `file:///mock-documents/content-images/${cachedName}`;

describe('content images service (native)', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('derives a collision-free, readable filename from the full URL', () => {
    expect(cachedName).toContain('trips-deriva-centro-cover.jpg');
    expect(cachedName).not.toContain('/');
    expect(
      contentImageFileName('https://api.example/media/public/themes/cover%20one.jpg#frag'),
    ).not.toBe(cachedName);
    expect(
      contentImageFileName('https://api.example/media/public/experiences/a/cover.jpg'),
    ).not.toBe(contentImageFileName('https://api.example/media/public/experiences/b/cover.jpg'));
  });

  it('does not download an image already present in the native cache', async () => {
    (FileSystem.getInfoAsync as jest.Mock).mockResolvedValue({
      exists: true,
      uri: cachedPath,
    });

    await cacheContentImage(imageUrl);

    expect(FileSystem.makeDirectoryAsync).not.toHaveBeenCalled();
    expect(FileSystem.downloadAsync).not.toHaveBeenCalled();
  });

  it('caches a missing image and stores its ETag in the sidecar metadata', async () => {
    (FileSystem.getInfoAsync as jest.Mock).mockResolvedValue({ exists: false });
    (FileSystem.downloadAsync as jest.Mock).mockResolvedValue({
      uri: cachedPath,
      status: 200,
      headers: { ETag: '"cover-etag-1"' },
    });

    await cacheContentImage(imageUrl);

    expect(FileSystem.makeDirectoryAsync).toHaveBeenCalledWith(
      'file:///mock-documents/content-images/',
      { intermediates: true },
    );
    expect(FileSystem.downloadAsync).toHaveBeenCalledWith(imageUrl, cachedPath);
    expect(FileSystem.writeAsStringAsync).toHaveBeenCalledWith(
      `${cachedPath}.meta.json`,
      JSON.stringify({ etag: '"cover-etag-1"' }),
    );
  });

  it('deletes the error body and rejects when the download answers a non-2xx status', async () => {
    (FileSystem.getInfoAsync as jest.Mock).mockResolvedValue({ exists: false });
    (FileSystem.downloadAsync as jest.Mock).mockResolvedValue({
      uri: cachedPath,
      status: 404,
      headers: {},
    });

    await expect(cacheContentImage(imageUrl)).rejects.toThrow(/status 404/);
    expect(FileSystem.deleteAsync).toHaveBeenCalledWith(cachedPath, { idempotent: true });
    expect(FileSystem.deleteAsync).toHaveBeenCalledWith(`${cachedPath}.meta.json`, {
      idempotent: true,
    });
  });

  it('leaves the cached image untouched when revalidation answers 304', async () => {
    (FileSystem.getInfoAsync as jest.Mock).mockResolvedValue({ exists: true });
    (FileSystem.readAsStringAsync as jest.Mock).mockResolvedValue(
      JSON.stringify({ etag: '"old-etag"' }),
    );
    globalThis.fetch = jest.fn().mockResolvedValue({ status: 304, ok: false }) as typeof fetch;

    await revalidateContentImage(imageUrl);

    expect(globalThis.fetch).toHaveBeenCalledWith(imageUrl, {
      headers: { 'If-None-Match': '"old-etag"' },
    });
    expect(FileSystem.downloadAsync).not.toHaveBeenCalled();
  });

  it('replaces the cached image and updates the ETag when revalidation answers 200', async () => {
    (FileSystem.getInfoAsync as jest.Mock).mockResolvedValue({ exists: true });
    (FileSystem.readAsStringAsync as jest.Mock).mockResolvedValue(
      JSON.stringify({ etag: '"old-etag"' }),
    );
    globalThis.fetch = jest.fn().mockResolvedValue({
      status: 200,
      ok: true,
      headers: new Headers({ etag: '"new-etag"' }),
    }) as typeof fetch;
    (FileSystem.downloadAsync as jest.Mock).mockResolvedValue({
      uri: cachedPath,
      status: 200,
      headers: { ETag: '"new-etag"' },
    });

    await revalidateContentImage(imageUrl);

    expect(FileSystem.downloadAsync).toHaveBeenCalledWith(imageUrl, cachedPath);
    expect(FileSystem.writeAsStringAsync).toHaveBeenCalledWith(
      `${cachedPath}.meta.json`,
      JSON.stringify({ etag: '"new-etag"' }),
    );
  });

  it('does nothing when revalidating an image that is not cached', async () => {
    (FileSystem.getInfoAsync as jest.Mock).mockResolvedValue({ exists: false });
    globalThis.fetch = jest.fn() as typeof fetch;

    await revalidateContentImage(imageUrl);

    expect(globalThis.fetch).not.toHaveBeenCalled();
    expect(FileSystem.downloadAsync).not.toHaveBeenCalled();
  });
});
