import { useState, type ComponentProps } from 'react';

import { useContentImageSource } from '@/hooks/use-content-image-source';
import { defaultExperienceCoverUrl } from '@/services/content-images';
import { TwImage } from '@/tw/image';

type ContentImageProps = Omit<ComponentProps<typeof TwImage>, 'source'> & {
  imageUrl?: string | null;
};

/**
 * Renders a remote content image, preferring its offline-cached local copy.
 * Experiences without a cover, or whose cover fails to load, fall back to the
 * default cover (also cached offline alongside each download).
 */
export function ContentImage({ imageUrl, onError, ...props }: ContentImageProps) {
  const fallbackUrl = defaultExperienceCoverUrl();
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const primaryUrl = imageUrl && imageUrl !== fallbackUrl ? imageUrl : fallbackUrl;
  const primarySource = useContentImageSource(primaryUrl);
  const fallbackSource = useContentImageSource(fallbackUrl);
  const showFallback = primaryUrl === fallbackUrl || failedUrl === primaryUrl;
  const source = showFallback ? fallbackSource : primarySource;

  const handleError: ContentImageProps['onError'] = (event) => {
    if (primaryUrl !== fallbackUrl) setFailedUrl(primaryUrl);
    onError?.(event);
  };

  return <TwImage {...props} source={source} onError={handleError} />;
}
