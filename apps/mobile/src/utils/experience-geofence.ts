import { isIosBrowser } from '@/utils/platform';
import {
  resolveProximity,
  type GeoMode,
  type GeoPoint,
  type RemoteConfigPayload,
  type UserExperienceFormat,
} from '@sonora/shared';

/** Coordinates plus the geofence fields an experience carries. */
export interface GeofenceSubject extends GeoPoint {
  geoMode: GeoMode;
  radiusMeters?: number | null;
  geofenceBypassable?: boolean;
}

/** Result shape of an authoritative online proximity check. */
export interface ExperienceGeofenceOnlineResult {
  ok: boolean;
  canListen?: boolean;
  distanceMeters?: number | null;
  effectiveRadiusMeters?: number | null;
}

export interface ExperienceProximityInput {
  user: GeoPoint | null;
  config: Pick<RemoteConfigPayload, 'geofence'>;
  format: UserExperienceFormat;
  online?: ExperienceGeofenceOnlineResult | null;
}

export interface ExperienceProximity {
  canListen: boolean;
  distanceMeters: number | null;
  requiredRadiusMeters: number;
}

export type GeofenceVerdict =
  | { kind: 'allow' }
  | { kind: 'warning' }
  | { kind: 'blocked'; requiredRadiusMeters: number; distanceMeters: number | null };

export interface GeofenceVerdictInput {
  canListen: boolean;
  isBypassable: boolean;
  bypassGeofence: boolean;
  requiredRadiusMeters: number;
  distanceMeters: number | null;
}

/**
 * Single pure proximity source for mobile geofence checks.
 *
 * Precedence: local resolution (global bypass, mode, entity/format radius),
 * then an authoritative online result when present, then the iOS browser
 * bypass which always forces allow.
 */
export function resolveExperienceProximity(
  subject: GeofenceSubject | null,
  { user, config, format, online }: ExperienceProximityInput,
): ExperienceProximity {
  let canListen: boolean;
  let distanceMeters: number | null;
  let requiredRadiusMeters: number;

  if (!subject) {
    canListen = false;
    distanceMeters = null;
    requiredRadiusMeters = config.geofence[format].radiusMeters;
  } else {
    const resolution = resolveProximity({
      user,
      origin: { latitude: subject.latitude, longitude: subject.longitude },
      format,
      geoMode: subject.geoMode,
      radiusMeters: subject.radiusMeters ?? null,
      bypassGeofence: config.geofence.bypassGeofence,
      geofence: config.geofence,
    });
    canListen = resolution.canListen;
    distanceMeters = resolution.distanceMeters;
    requiredRadiusMeters = resolution.effectiveRadiusMeters ?? 0;
  }

  if (online && online.ok) {
    canListen = online.canListen ?? false;
    distanceMeters = online.distanceMeters ?? null;
    requiredRadiusMeters = online.effectiveRadiusMeters ?? 0;
  }

  if (isIosBrowser() && config.geofence.bypassIosBrowser) {
    canListen = true;
  }

  return { canListen, distanceMeters, requiredRadiusMeters };
}

/** Single verdict rule shared by detail playback guard and bulk download. */
export function geofenceVerdict(input: GeofenceVerdictInput): GeofenceVerdict {
  if (input.canListen || input.bypassGeofence) return { kind: 'allow' };
  if (input.isBypassable) return { kind: 'warning' };
  return {
    kind: 'blocked',
    requiredRadiusMeters: input.requiredRadiusMeters,
    distanceMeters: input.distanceMeters,
  };
}

/** Applies the shared proximity + bypass semantics to one experience. */
export function evaluateExperienceGeofence(
  subject: GeofenceSubject,
  input: ExperienceProximityInput,
): GeofenceVerdict {
  const proximity = resolveExperienceProximity(subject, input);
  return geofenceVerdict({
    canListen: proximity.canListen,
    isBypassable: subject.geofenceBypassable === true,
    bypassGeofence: input.config.geofence.bypassGeofence,
    requiredRadiusMeters: proximity.requiredRadiusMeters,
    distanceMeters: proximity.distanceMeters,
  });
}

/**
 * Applies the per-experience verdict rules to a whole batch: any blocked
 * experience blocks the batch, otherwise any warning yields a warning.
 */
export function evaluateBatchGeofence(
  subjects: readonly GeofenceSubject[],
  input: ExperienceProximityInput,
): GeofenceVerdict {
  let hasWarning = false;
  for (const subject of subjects) {
    const verdict = evaluateExperienceGeofence(subject, input);
    if (verdict.kind === 'blocked') return verdict;
    if (verdict.kind === 'warning') hasWarning = true;
  }
  return hasWarning ? { kind: 'warning' } : { kind: 'allow' };
}
