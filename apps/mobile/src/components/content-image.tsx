import { useState, type ComponentProps } from 'react';
import { ActivityIndicator } from 'react-native';

import { useContentImageSource } from '@/hooks/use-content-image-source';
import { useAppTranslation } from '@/hooks/use-translation';
import { defaultExperienceCoverUrl } from '@/services/content-images';
import { TwView } from '@/tw';
import { TwImage } from '@/tw/image';

type ContentImageProps = Omit<ComponentProps<typeof TwImage>, 'source'> & {
  imageUrl?: string | null;
};

function sourceUriOf(source: ComponentProps<typeof TwImage>['source']): string | null {
  if (source && typeof source === 'object' && 'uri' in source && typeof source.uri === 'string') {
    return source.uri;
  }
  return null;
}

/**
 * Renders a remote content image, preferring its offline-cached local copy.
 * Experiences without a cover, or whose cover fails to load, fall back to the
 * default cover (also cached offline alongside each download). While the image
 * is loading it shows a spinner, so a slow download is visible instead of blank.
 */
export function ContentImage({
  imageUrl,
  className,
  onError,
  onLoad,
  onLoadEnd,
  onLoadStart,
  ...props
}: ContentImageProps) {
  const { t } = useAppTranslation();
  const fallbackUrl = defaultExperienceCoverUrl();
  const [failedSourceUri, setFailedSourceUri] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const primaryUrl = imageUrl && imageUrl !== fallbackUrl ? imageUrl : fallbackUrl;
  const primarySource = useContentImageSource(primaryUrl);
  const fallbackSource = useContentImageSource(fallbackUrl);
  const primaryUri = sourceUriOf(primarySource);
  const showFallback =
    primaryUrl === fallbackUrl || (primaryUri !== null && failedSourceUri === primaryUri);
  const source = showFallback ? fallbackSource : primarySource;
  const renderedUri = sourceUriOf(source);

  const handleLoadStart: ContentImageProps['onLoadStart'] = () => {
    setLoading(true);
    onLoadStart?.();
  };
  const handleLoad: ContentImageProps['onLoad'] = (event) => {
    setLoading(false);
    onLoad?.(event);
  };
  const handleLoadEnd: ContentImageProps['onLoadEnd'] = () => {
    setLoading(false);
    onLoadEnd?.();
  };
  const handleError: ContentImageProps['onError'] = (event) => {
    setLoading(false);
    // Only a failure of the primary image switches to the fallback; a fallback
    // failure must not loop back into retrying the primary.
    if (primaryUrl !== fallbackUrl && !showFallback) {
      setFailedSourceUri(renderedUri ?? primaryUrl);
    }
    onError?.(event);
  };

  return (
    <TwView
      testID={props.testID ? `${props.testID}-container` : undefined}
      className={`relative overflow-hidden ${className ?? ''}`}
      // Dynamic state-dependent override: while loading, no background is painted
      // (the caller placeholder or parent surface shows through) and the image is
      // hidden until it reports load, instead of showing a dark loading box.
      style={loading ? { backgroundColor: 'transparent' } : undefined}
    >
      <TwImage
        {...props}
        className={`w-full h-full ${loading ? 'opacity-0' : ''}`}
        source={source}
        onLoadStart={handleLoadStart}
        onLoad={handleLoad}
        onLoadEnd={handleLoadEnd}
        onError={handleError}
      />
      {loading && (
        <TwView
          testID="content-image-loading"
          pointerEvents="none"
          className="absolute inset-0 items-center justify-center"
        >
          <ActivityIndicator accessibilityLabel={t('index.loading')} />
        </TwView>
      )}
    </TwView>
  );
}
