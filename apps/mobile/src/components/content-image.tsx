import type { ComponentProps } from 'react';

import { useContentImageSource } from '@/hooks/use-content-image-source';
import { TwImage } from '@/tw/image';

type ContentImageProps = Omit<ComponentProps<typeof TwImage>, 'source'> & {
  imageUrl?: string | null;
};

/** Renders a remote content image, preferring its offline-cached local copy. */
export function ContentImage({ imageUrl, ...props }: ContentImageProps) {
  const source = useContentImageSource(imageUrl);
  return <TwImage {...props} source={source} />;
}
