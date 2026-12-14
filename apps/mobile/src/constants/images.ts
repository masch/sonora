import { type TrackImageKey } from '@/data/experiences';
import { type ImageSourcePropType } from 'react-native';

// ── Track-specific images ───────────────────────────────

export const TRACK_IMAGES: Record<TrackImageKey, ImageSourcePropType> = {
  'trips-deriva-centro-cover': require('@/assets/images/sonora/trips-deriva-centro-cover.jpg'),
  'tracks-texto-maga-cover': require('@/assets/images/sonora/tracks-texto-maga-cover.jpg'),
  'tracks-pajaros-chiricotes-cover': require('@/assets/images/sonora/tracks-pajaros-chiricotes-cover.jpg'),
  'tracks-sr-copla-raiz-cover': require('@/assets/images/sonora/tracks-sr-copla-raiz-cover.jpg'),
  'tracks-sr-conexion-y-charla-de-living-cover': require('@/assets/images/sonora/tracks-sr-conexion-y-charla-de-living-cover.jpg'),
  'tracks-sr-deja-que-tu-cuerpo-cover': require('@/assets/images/sonora/tracks-sr-deja-que-tu-cuerpo-cover.jpg'),
  'tracks-sr-recuerdos-de-lavanda-y-samba-para-la-sanacion-cover': require('@/assets/images/sonora/tracks-sr-recuerdos-de-lavanda-y-samba-para-la-sanacion-cover.jpg'),
  'tracks-sr-ser-un-jardin-y-guitarreada-cover': require('@/assets/images/sonora/tracks-sr-ser-un-jardin-y-guitarreada-cover.jpg'),
};

export const DEFAULT_TRACK_IMAGE: ImageSourcePropType = TRACK_IMAGES['trips-deriva-centro-cover'];

// ── App UI images ───────────────────────────────────────

export const SONORA_LOGO = require('@/assets/images/sonora/logo.png');
export const SONORA_LOGO_STAGING = require('@/assets/images/sonora/logo.png');
export const SONORA_BANNER_BG = require('@/assets/images/sonora/banner-fondo-logo-1.png');
export const SONORA_MAIN_BG = require('@/assets/images/sonora/fondo-recorridos-sec-1.png');
export const SONORA_HOME_BG = require('@/assets/images/sonora/home-background.jpg');
export const SONORA_TRIP_BG = require('@/assets/images/sonora/trips-background.jpg');
export const SONORA_TRACKS_BG = require('@/assets/images/sonora/tracks-background.jpg');
export const SONORA_MESSAGES_BG = require('@/assets/images/sonora/messages-background.jpg');
export const SONORA_SOMOS_RAICES_BG = require('@/assets/images/sonora/somos-raices-background.jpg');
export const SONORA_HOME_MAP = require('@/assets/images/sonora/home-map.jpg');
export const EXPO_BADGE = require('@/assets/images/expo-badge.png');
export const EXPO_BADGE_WHITE = require('@/assets/images/expo-badge-white.png');
export const SPLASH_ICON = require('@/assets/images/sonora/logo.png');
export const INSTAGRAM_ICON = require('@/assets/images/instagram-icon.png');

export const SPLASH_ICONS = {
  production: SPLASH_ICON,
  staging: SONORA_LOGO_STAGING,
} as const;

// ── Theme backgrounds ───────────────────────────────────

/** Background of a theme list screen; themes absent from this map keep the format one. */
export const THEME_BACKGROUNDS: Partial<Record<string, ImageSourcePropType>> = {
  'somos-raices': SONORA_SOMOS_RAICES_BG,
};
