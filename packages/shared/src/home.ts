import { z } from 'zod';

/**
 * Identifier of every section the mobile home can render.
 *
 * The ids are a shared vocabulary on purpose: the app names its home cards with
 * them, and the server names the ones it hides. Without one list, a typo in the
 * server constant would silently hide nothing.
 *
 * A section that the app does not know is not an error for the app: it filters the
 * payload by id and ignores what it cannot render.
 */
export const HOME_SECTION_IDS = [
  'derivas',
  'pausas-sonoras',
  'theme-somos-raices',
  'theme-umepay-archivos',
  'local-messages',
] as const;

export type HomeSectionId = (typeof HOME_SECTION_IDS)[number];

export const HomeSectionIdSchema = z.enum(HOME_SECTION_IDS);
