import { act, render, screen, waitFor } from '@testing-library/react-native';

import { ContentImage } from '@/components/content-image';
import { useDownloadManagerStore } from '@/store/download-manager-store';

const mockGetCachedContentImageUri = jest.fn();
const mockRevalidateContentImage = jest.fn();
jest.mock('@/services/content-images', () => ({
  getCachedContentImageUri: (...args: unknown[]) => mockGetCachedContentImageUri(...args),
  revalidateContentImage: (...args: unknown[]) => mockRevalidateContentImage(...args),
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

  it('does not resolve a source when no image URL is given', async () => {
    await render(<ContentImage imageUrl={null} testID="cover" />);

    expect(screen.getByTestId('cover').props.source).toBeUndefined();
    expect(mockGetCachedContentImageUri).not.toHaveBeenCalled();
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
