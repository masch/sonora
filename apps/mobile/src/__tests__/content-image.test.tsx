import { act, render, screen, waitFor } from '@testing-library/react-native';

import { ContentImage } from '@/components/content-image';
import { useDownloadManagerStore } from '@/store/download-manager-store';

const mockGetCachedContentImageUri = jest.fn();
const mockGetCachedContentImageBlob = jest.fn();
const mockRevalidateContentImage = jest.fn();
const defaultCoverUrl =
  'https://api.example/media/public/experiences/covers/tracks-pajaros-chiricotes-cover.jpg';
jest.mock('@/services/content-images', () => ({
  getCachedContentImageUri: (...args: unknown[]) => mockGetCachedContentImageUri(...args),
  getCachedContentImageBlob: (...args: unknown[]) => mockGetCachedContentImageBlob(...args),
  revalidateContentImage: (...args: unknown[]) => mockRevalidateContentImage(...args),
  defaultExperienceCoverUrl: () => defaultCoverUrl,
}));

let mockIsOnline = true;
jest.mock('@/hooks/use-network-status', () => ({
  useNetworkStatus: () => ({ isOnline: mockIsOnline }),
}));

jest.mock('@/tw/image', () => {
  const React = jest.requireActual('react');
  return {
    TwImage: (props: Record<string, unknown>) =>
      React.createElement('TwImage', { ...props, testID: props.testID ?? 'content-image' }),
  };
});

const remoteUrl =
  'https://api.example/media/public/experiences/covers/trips-deriva-centro-cover.jpg';

describe('ContentImage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockIsOnline = true;
    mockGetCachedContentImageUri.mockResolvedValue(null);
    mockRevalidateContentImage.mockResolvedValue(undefined);
    useDownloadManagerStore.setState({ cacheVersion: 0 });
  });

  it('falls back to the remote URL when the image is not cached', async () => {
    await render(<ContentImage imageUrl={remoteUrl} testID="cover" />);

    await waitFor(() => {
      expect(mockGetCachedContentImageUri).toHaveBeenCalledWith(remoteUrl);
    });
    expect(screen.getByTestId('cover').props.source).toEqual({ uri: remoteUrl });
    expect(mockRevalidateContentImage).not.toHaveBeenCalled();
  });

  it('prefers the cached local URI when present and revalidates online', async () => {
    mockGetCachedContentImageUri.mockResolvedValue(
      'file:///mock-documents/content-images/trips-deriva-centro-cover.jpg',
    );

    await render(<ContentImage imageUrl={remoteUrl} testID="cover" />);

    await waitFor(() => {
      expect(screen.getByTestId('cover').props.source).toEqual({
        uri: 'file:///mock-documents/content-images/trips-deriva-centro-cover.jpg',
      });
    });
    expect(mockRevalidateContentImage).toHaveBeenCalledWith(remoteUrl);
  });

  it('uses the default cover when no image URL is given', async () => {
    await render(<ContentImage imageUrl={null} testID="cover" />);

    await waitFor(() => {
      expect(screen.getByTestId('cover').props.source).toEqual({ uri: defaultCoverUrl });
    });
    expect(mockGetCachedContentImageUri).toHaveBeenCalledWith(defaultCoverUrl);
  });

  it('shows a loading indicator until the image finishes loading', async () => {
    await render(<ContentImage imageUrl={remoteUrl} testID="cover" />);
    expect(screen.getByTestId('content-image-loading')).toBeTruthy();

    await act(async () => {
      screen.getByTestId('cover').props.onLoad?.({ source: { uri: remoteUrl } });
    });

    expect(screen.queryByTestId('content-image-loading')).toBeNull();
  });

  it('keeps the container transparent and the image hidden while loading', async () => {
    await render(<ContentImage imageUrl={remoteUrl} testID="cover" />);
    expect(screen.getByTestId('cover-container').props.style).toEqual(
      expect.objectContaining({ backgroundColor: 'transparent' }),
    );
    expect(screen.getByTestId('cover').props.className).toContain('opacity-0');

    await act(async () => {
      screen.getByTestId('cover').props.onLoad?.({ source: { uri: remoteUrl } });
    });

    expect(screen.getByTestId('cover-container').props.style).not.toEqual(
      expect.objectContaining({ backgroundColor: 'transparent' }),
    );
    expect(screen.getByTestId('cover').props.className).not.toContain('opacity-0');
  });

  it('recovers to a newly cached local cover after the remote image failed', async () => {
    await render(<ContentImage imageUrl={remoteUrl} testID="cover" />);
    await waitFor(() => {
      expect(screen.getByTestId('cover').props.source).toEqual({ uri: remoteUrl });
    });

    await act(async () => {
      screen.getByTestId('cover').props.onError?.({ error: '404' });
    });
    await waitFor(() => {
      expect(screen.getByTestId('cover').props.source).toEqual({ uri: defaultCoverUrl });
    });

    mockGetCachedContentImageUri.mockResolvedValue(
      'file:///mock-documents/content-images/local-cover.jpg',
    );
    await act(async () => {
      useDownloadManagerStore.setState({ cacheVersion: 1 });
    });

    await waitFor(() => {
      expect(screen.getByTestId('cover').props.source).toEqual({
        uri: 'file:///mock-documents/content-images/local-cover.jpg',
      });
    });
  });

  it('hides the loading indicator when the image fails and falls back', async () => {
    await render(<ContentImage imageUrl={remoteUrl} testID="cover" />);
    expect(screen.getByTestId('content-image-loading')).toBeTruthy();

    await act(async () => {
      screen.getByTestId('cover').props.onError?.({ error: '404' });
    });

    expect(screen.queryByTestId('content-image-loading')).toBeNull();
  });

  it('falls back to the default cover when the remote image fails to load', async () => {
    await render(<ContentImage imageUrl={remoteUrl} testID="cover" />);
    await waitFor(() => {
      expect(screen.getByTestId('cover').props.source).toEqual({ uri: remoteUrl });
    });

    await act(async () => {
      screen.getByTestId('cover').props.onError?.({ error: '404' });
    });

    await waitFor(() => {
      expect(screen.getByTestId('cover').props.source).toEqual({ uri: defaultCoverUrl });
    });
  });

  it('passes the new validator as cacheKey when revalidation refreshes the same path', async () => {
    const localUri = 'file:///mock-documents/content-images/local-cover.jpg';
    mockGetCachedContentImageUri.mockResolvedValue(localUri);
    mockRevalidateContentImage.mockResolvedValue('"new-etag"');

    await render(<ContentImage imageUrl={remoteUrl} testID="cover" />);

    await waitFor(() => {
      expect(screen.getByTestId('cover').props.source).toEqual({
        uri: localUri,
        cacheKey: '"new-etag"',
      });
    });
  });

  it('re-checks the cache when the download store cacheVersion changes', async () => {
    mockGetCachedContentImageUri.mockResolvedValueOnce(null);

    await render(<ContentImage imageUrl={remoteUrl} testID="cover" />);
    await waitFor(() => {
      expect(screen.getByTestId('cover').props.source).toEqual({ uri: remoteUrl });
    });

    mockGetCachedContentImageUri.mockResolvedValueOnce(
      'file:///mock-documents/content-images/trips-deriva-centro-cover.jpg',
    );
    await act(async () => {
      useDownloadManagerStore.setState({ cacheVersion: 1 });
    });

    await waitFor(() => {
      expect(screen.getByTestId('cover').props.source).toEqual({
        uri: 'file:///mock-documents/content-images/trips-deriva-centro-cover.jpg',
      });
    });
  });

  it('does not revalidate while offline and keeps rendering the cached copy', async () => {
    mockIsOnline = false;
    mockGetCachedContentImageUri.mockResolvedValue(
      'file:///mock-documents/content-images/trips-deriva-centro-cover.jpg',
    );

    await render(<ContentImage imageUrl={remoteUrl} testID="cover" />);

    await waitFor(() => {
      expect(screen.getByTestId('cover').props.source).toEqual({
        uri: 'file:///mock-documents/content-images/trips-deriva-centro-cover.jpg',
      });
    });
    expect(mockRevalidateContentImage).not.toHaveBeenCalled();
  });
});
