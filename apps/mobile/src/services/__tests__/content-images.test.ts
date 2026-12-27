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
}));

const imageUrl =
  'https://api.example/media/public/experiences/covers/trips-deriva-centro-cover.jpg?v=2';

describe('content images service (native)', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('derives a sanitized filename from the URL path without query or traversal', () => {
    expect(contentImageFileName(imageUrl)).toBe('trips-deriva-centro-cover.jpg');
    expect(
      contentImageFileName('https://api.example/media/public/themes/cover%20one.jpg#frag'),
    ).toBe('cover_one.jpg');
    expect(contentImageFileName('https://api.example/media/public/themes/..')).toBe('image');
  });

  it('does not download an image already present in the native cache', async () => {
    (FileSystem.getInfoAsync as jest.Mock).mockResolvedValue({
      exists: true,
      uri: 'file:///mock-documents/content-images/trips-deriva-centro-cover.jpg',
    });

    await cacheContentImage(imageUrl);

    expect(FileSystem.makeDirectoryAsync).not.toHaveBeenCalled();
    expect(FileSystem.downloadAsync).not.toHaveBeenCalled();
  });

  it('caches a missing image and stores its ETag in the sidecar metadata', async () => {
    (FileSystem.getInfoAsync as jest.Mock).mockResolvedValue({ exists: false });
    (FileSystem.downloadAsync as jest.Mock).mockResolvedValue({
      uri: 'file:///mock-documents/content-images/trips-deriva-centro-cover.jpg',
      status: 200,
      headers: { ETag: '"cover-etag-1"' },
    });

    await cacheContentImage(imageUrl);

    expect(FileSystem.makeDirectoryAsync).toHaveBeenCalledWith(
      'file:///mock-documents/content-images/',
      { intermediates: true },
    );
    expect(FileSystem.downloadAsync).toHaveBeenCalledWith(
      imageUrl,
      'file:///mock-documents/content-images/trips-deriva-centro-cover.jpg',
    );
    expect(FileSystem.writeAsStringAsync).toHaveBeenCalledWith(
      'file:///mock-documents/content-images/trips-deriva-centro-cover.jpg.meta.json',
      JSON.stringify({ etag: '"cover-etag-1"' }),
    );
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
      uri: 'file:///mock-documents/content-images/trips-deriva-centro-cover.jpg',
      status: 200,
      headers: { ETag: '"new-etag"' },
    });

    await revalidateContentImage(imageUrl);

    expect(FileSystem.downloadAsync).toHaveBeenCalledWith(
      imageUrl,
      'file:///mock-documents/content-images/trips-deriva-centro-cover.jpg',
    );
    expect(FileSystem.writeAsStringAsync).toHaveBeenCalledWith(
      'file:///mock-documents/content-images/trips-deriva-centro-cover.jpg.meta.json',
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
