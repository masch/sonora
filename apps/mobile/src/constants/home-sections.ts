import type { Href } from 'expo-router';
import type { HomeSectionId } from '@sonora/shared';
import type { TranslationKeys } from '@/i18n/types';
import type { ExperienceIconConfig } from '@/utils/icons';
import { getExperienceIcon } from '@/utils/icons';
import { ROUTES } from './routes';
import type { RuntimeColors } from './theme';
import { CARD_BG_COLOR_KEYS, THEME_CARD_BG_COLOR_KEYS } from './theme';

/** Palette key a home card surface is painted with. */
export type HomeCardBackgroundKey = keyof (typeof RuntimeColors)['light'];

export interface HomeSection {
  /** Stable identifier, also used as the React key. */
  id: HomeSectionId;
  /** Card title. */
  labelKey: TranslationKeys;
  /** Optional line under the title; sections without it show the title alone. */
  subLabelKey?: TranslationKeys;
  /** Symbol at the left of the card. */
  icon: ExperienceIconConfig;
  /** Palette key of the card surface. */
  backgroundColor: HomeCardBackgroundKey;
  href: Href;
  testID: string;
}

/**
 * Theme keys the home exposes as their own list.
 *
 * A theme gets a card only when it is listed here; the list is not derived from
 * `GET /themes`, so a new theme in the database never changes the home by itself.
 */
export const HOME_THEME_KEYS = ['somos-raices', 'umepay-archivos'] as const;

export type HomeThemeKey = (typeof HOME_THEME_KEYS)[number];

const trackIcon = getExperienceIcon('track');

/**
 * Every card of the home menu, in render order.
 *
 * A card listed here is not necessarily visible: the server can hide it through
 * `HOME_HIDDEN_SECTIONS` in `apps/api/src/config/home.ts`, which reaches the app as
 * `config.home.hiddenSections`. So a card is always declared here, and hidden from
 * there — never by deleting the entry, or the route behind it would lose its owner.
 *
 * The two theme sections list `track` experiences, which is the format their
 * catalogue entries declare, so they are drawn with the track icon and fall back to
 * its surface; `THEME_CARD_BG_COLOR_KEYS` gives each of them its own colour.
 */
export const HOME_SECTIONS: readonly HomeSection[] = [
  {
    id: 'derivas',
    labelKey: 'experiences.types.trip',
    subLabelKey: 'home.exploreRoutesSub',
    icon: getExperienceIcon('trip'),
    backgroundColor: CARD_BG_COLOR_KEYS.trip,
    href: ROUTES.PATH.DERIVAS as Href,
    testID: 'explore-routes-menu',
  },
  {
    id: 'pausas-sonoras',
    labelKey: 'experiences.types.track',
    subLabelKey: 'home.exploreTracksSub',
    icon: trackIcon,
    backgroundColor: CARD_BG_COLOR_KEYS.track,
    href: ROUTES.PATH.POETICS as Href,
    testID: 'explore-tracks-menu',
  },
  ...HOME_THEME_KEYS.map<HomeSection>((themeKey) => ({
    id: `theme-${themeKey}`,
    labelKey: `experiences.categories.${themeKey}` as TranslationKeys,
    icon: trackIcon,
    backgroundColor: THEME_CARD_BG_COLOR_KEYS[themeKey] ?? CARD_BG_COLOR_KEYS.track,
    href: ROUTES.PATH.THEME(themeKey),
    testID: `explore-theme-${themeKey}-menu`,
  })),
];
