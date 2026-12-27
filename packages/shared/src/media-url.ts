/**
 * Resolves a media path stored in the database against the origin that served the
 * request. Content images (experience covers and theme backgrounds) live in the
 * public media bucket and are stored as relative `/media/public/...` paths, so
 * staging and production share the same rows and seed data.
 */
export function absoluteMediaUrl(path: string, origin: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  return `${origin}${path.startsWith('/') ? path : `/${path}`}`;
}

/** Cover shown when an experience has no cover or its image cannot be loaded. */
export const DEFAULT_EXPERIENCE_COVER_PATH =
  '/media/public/experiences/covers/tracks-pajaros-chiricotes-cover.jpg';
