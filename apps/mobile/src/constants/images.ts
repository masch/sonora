// ── App UI images ───────────────────────────────────────
// Experience covers and theme backgrounds are served by URL from the API and
// cached at runtime; only app chrome ships in the bundle.

export const SONORA_LOGO = require('@/assets/images/sonora/logo.png');
export const SONORA_LOGO_STAGING = require('@/assets/images/sonora/logo.png');
export const SONORA_BANNER_BG = require('@/assets/images/sonora/banner-fondo-logo-1.png');
export const SONORA_MAIN_BG = require('@/assets/images/sonora/fondo-recorridos-sec-1.png');
export const SONORA_HOME_BG = require('@/assets/images/sonora/home-background.jpg');
export const SONORA_TRIP_BG = require('@/assets/images/sonora/trips-background.jpg');
export const SONORA_TRACKS_BG = require('@/assets/images/sonora/tracks-background.jpg');
export const SONORA_MESSAGES_BG = require('@/assets/images/sonora/messages-background.jpg');
export const SONORA_HOME_MAP = require('@/assets/images/sonora/home-map.jpg');
export const EXPO_BADGE = require('@/assets/images/expo-badge.png');
export const EXPO_BADGE_WHITE = require('@/assets/images/expo-badge-white.png');
export const SPLASH_ICON = require('@/assets/images/sonora/logo.png');
export const INSTAGRAM_ICON = require('@/assets/images/instagram-icon.png');

export const SPLASH_ICONS = {
  production: SPLASH_ICON,
  staging: SONORA_LOGO_STAGING,
} as const;
