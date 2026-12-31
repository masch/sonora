import { describe, it, expect } from 'bun:test';
import { baseExperiences } from '../db/seed-data';
import { type GeoMode, en, es } from '@sonora/shared';

/**
 * Seed data integrity (GEOF.5).
 *
 * The API test environment has no live DATABASE_URL, so these assertions run against the
 * deterministic seed data definition rather than a seeded DB.
 *
 * NOTE on coverage: every official seed experience uses the geofence of ITS FORMAT default: the default
 * listening mode for each format is 'formatDefaultRadius' (uses geofence[format].radiusMeters). Per-entity
 * overrides (geoMode='entityRadius') remain POSSIBLE via the schema but are NOT used in the seed.
 * The full precedence matrix (bypass > entityRadius > formatDefaultRadius > unrestricted, fail-closed,
 * inclusive boundary, defaultMode fallback, no-fix) is covered in the shared proximity unit tests with
 * test-only data. This suite only asserts integrity of the REAL seed rows.
 */
const walkable = baseExperiences.filter((e) => e.format === 'trip' || e.format === 'track');

// Widen the const-literal seed rows to a comparable shape (avoids `as const` literal narrowing).
interface SeedExperience {
  slug: string;
  format: string;
  geoMode: GeoMode;
  radiusMeters: number | null;
}
const rows: SeedExperience[] = walkable.map((e) => ({
  slug: e.slug,
  format: e.format,
  geoMode: e.geoMode,
  radiusMeters: e.radiusMeters ?? null,
}));

describe('seed geo integrity (GEOF.5)', () => {
  it('every walkable (trip/track) experience uses the format default (geoMode=formatDefaultRadius)', () => {
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(
        row.geoMode,
        `trip/track seed ${row.slug} should use its format default geofence`,
      ).toBe('formatDefaultRadius');
    }
  });

  it('every walkable experience carries a null radius_meters (no entity-specific radius in seed)', () => {
    for (const row of rows) {
      expect(row.radiusMeters, `entity radius on ${row.slug}`).toBeNull();
    }
  });
});

/**
 * Credit role labels.
 *
 * `ExperienceCredit.role` is a free-form string, so nothing stops the seed from using a
 * role the mobile app cannot label. `credit-item.tsx` then falls back to the raw role and
 * the UI shows the bare token (e.g. "GUITARREADA"). The seed and the locale dictionaries
 * must agree, in every supported language.
 */
describe('seed credit roles are labelled in every locale', () => {
  const usedRoles = (): string[] =>
    [...new Set(baseExperiences.flatMap((exp) => (exp.credits ?? []).map((c) => c.role)))].sort();

  it('uses at least one role, so the check below is not vacuous', () => {
    expect(usedRoles().length).toBeGreaterThan(0);
  });

  it('labels every used role in Spanish', () => {
    const labels: Record<string, string> = es.experiences.creditRoles;
    expect(usedRoles().filter((role) => labels[role] === undefined)).toEqual([]);
  });

  it('labels every used role in English', () => {
    const labels: Record<string, string> = en.experiences.creditRoles;
    expect(usedRoles().filter((role) => labels[role] === undefined)).toEqual([]);
  });

  it('never leaves a used role with an empty label', () => {
    const esLabels: Record<string, string> = es.experiences.creditRoles;
    const enLabels: Record<string, string> = en.experiences.creditRoles;
    const blank = usedRoles().filter((role) => !esLabels[role]?.trim() || !enLabels[role]?.trim());
    expect(blank).toEqual([]);
  });
});
