import type { HomeSectionId } from '@sonora/shared';

/**
 * Home sections the server hides from the mobile home menu.
 *
 * Empty means every section is shown: the list is a blocklist, so a stale cache, an
 * unreachable server or a payload this build cannot parse can never empty the home.
 * Add an id here to hide that card, and remove it to bring the card back.
 *
 * Hiding the Somos Raíces and Umepay Archivos cards is exactly this:
 *
 * ```ts
 * export const HOME_HIDDEN_SECTIONS: readonly HomeSectionId[] = [
 *   'theme-somos-raices',
 *   'theme-umepay-archivos',
 * ];
 * ```
 *
 * and then deploy the API. No app release is needed, and nothing else changes: the
 * `/theme/somos-raices` and `/theme/umepay-archivos` screens keep working for anyone
 * who reaches them by link, and the lists still show every published experience.
 * Only the two home cards disappear, and `home.hiddenSections` in `/config` is where
 * the app reads that. To hide the experiences themselves as well, unpublish them in
 * the seed (as the Umepay Archivos tracks are): every list, map, detail and audio
 * route filters on `published`.
 *
 * The ids are the ones in `HOME_SECTION_IDS` (`packages/shared/src/home.ts`), which is
 * also what the app names its cards with, so a typo fails the build instead of hiding
 * nothing. A card hidden here still exists in `HOME_SECTIONS`
 * (`apps/mobile/src/constants/home-sections.ts`): hiding is a server answer, not a
 * deletion.
 *
 * This is deliberately not an environment variable: there is one Sonora home, and a
 * single explicit list in the API is easier to read than the same value in two
 * `wrangler` files. Changing it needs an API deploy, like every other compiled
 * configuration in `DEFAULT_REMOTE_CONFIG`.
 */
export const HOME_HIDDEN_SECTIONS: readonly HomeSectionId[] = ['theme-umepay-archivos'];
