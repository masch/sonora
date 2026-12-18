import type { GeoMode } from './geo/proximity';
import type { MapDocument } from './map/document';

export const USER_EXPERIENCE_FORMATS = ['track', 'trip'] as const;
export type UserExperienceFormat = (typeof USER_EXPERIENCE_FORMATS)[number];

export const EXPERIENCE_FORMATS = ['track', 'trip', 'general-feedback'] as const;
export type ExperienceFormat = (typeof EXPERIENCE_FORMATS)[number];

export const DEVICE_ID_KEY = 'device_id';

export const INSTRUCTIONS_EXPERIENCES_SLUG = 'instructions' as const;
/** Sentinel experience id for feedback that belongs to no experience at all.
 *  TODO(chore): rename the messages.tsx consumer and drop this alias. */
export const FEEDBACK_NO_EXPERIENCE_ID = '00000000-0000-0000-0000-000000000000' as const;
/** Deprecated alias kept until the messages screen chore lands. */
export const INSTRUCTIONS_EXPERIENCE_ID = FEEDBACK_NO_EXPERIENCE_ID;

export const TRACK_IMAGE_KEYS = [
  'trips-deriva-centro-cover',
  'tracks-texto-maga-cover',
  'tracks-pajaros-chiricotes-cover',
  'tracks-sr-copla-raiz-cover',
  'tracks-sr-conexion-y-charla-de-living-cover',
  'tracks-sr-deja-que-tu-cuerpo-cover',
  'tracks-sr-recuerdos-de-lavanda-y-samba-para-la-sanacion-cover',
  'tracks-sr-ser-un-jardin-y-guitarreada-cover',
  'tracks-umepay-archivos-enraizar-cover',
  'tracks-umepay-archivos-columna-invisible-cover',
  'tracks-umepay-archivos-cuerpo-carpa-si-cover',
  'tracks-umepay-archivos-escuelita-cover',
  'tracks-umepay-archivos-tierra-disponible-cover',
  'tracks-umepay-archivos-futbol-y-negocios-en-el-mundo-espiritual-cover',
  'tracks-umepay-archivos-encuentro-con-el-chaman-cover',
  'tracks-umepay-archivos-el-principio-cover',
  'tracks-umepay-archivos-rio-comedor-cover',
  'tracks-umepay-archivos-hacer-algo-de-verdad-cover',
] as const;
export type TrackImageKey = (typeof TRACK_IMAGE_KEYS)[number];

export interface Theme {
  key: string;
  labelKey: string;
  order: number;
  applicableFormat?: ExperienceFormat | null;
}

export interface Waypoint {
  id: string;
  experienceId: string;
  order: number;
  latitude: number;
  longitude: number;
  audioUrl?: string | null;
  radiusMeters: number;
}

export interface ExperienceCredit {
  role: string;
  names: string;
}

export interface BaseExperience {
  id: string;
  slug: string;
  title: string;
  description: string;
  themeKey: string;
  durationSeconds: number;
  latitude: number;
  longitude: number;
  recordedAt?: string | null;
  free: boolean;
  price?: number | null;
  currency?: string;
  imageKey: TrackImageKey;
  geofenceBypassable?: boolean;
  geoMode: GeoMode;
  radiusMeters: number | null;
  credits?: ExperienceCredit[] | null;
  /** Reference documents bound to this experience, plus the published globals. */
  mapDocuments?: MapDocument[];
}

export interface TrackExperience extends BaseExperience {
  format: 'track';
  /** Signed audio link — omitted by the API until the user has access. */
  audioUrl: string | null;
}

export interface TripExperience extends BaseExperience {
  format: 'trip';
  /** Signed audio link — omitted by the API until the user has access. */
  audioUrl: string | null;
  waypoints: Waypoint[];
}

export interface GeneralFeedbackExperience extends BaseExperience {
  format: 'general-feedback';
}

export type Experience = TrackExperience | TripExperience | GeneralFeedbackExperience;

export type PlayableExperience = TrackExperience | TripExperience;

export function isPlayableExperience(experience: Experience): experience is PlayableExperience {
  return (USER_EXPERIENCE_FORMATS as readonly string[]).includes(experience.format);
}
