import {
  evaluateBatchGeofence,
  evaluateExperienceGeofence,
  resolveExperienceProximity,
  type GeofenceSubject,
} from '@/utils/experience-geofence';

const mockIsIosBrowser = jest.fn(() => false);
jest.mock('@/utils/platform', () => ({
  isIosBrowser: () => mockIsIosBrowser(),
}));

const origin = { latitude: -32.2115, longitude: -64.7385 };
// ~768 km away from the origin.
const farPoint = { latitude: -34.6037, longitude: -58.3816 };
// ~111 m north of the origin (one latitudinal degree is ~111 km).
const justOver80m = { latitude: -32.2105, longitude: -64.7385 };

const baseConfig = {
  geofence: {
    trip: { radiusMeters: 80_000, defaultMode: 'formatDefaultRadius' as const },
    track: { radiusMeters: 300, defaultMode: 'formatDefaultRadius' as const },
    bypassGeofence: false,
    bypassIosBrowser: true,
  },
};

function configWith(overrides: Partial<typeof baseConfig.geofence>) {
  return { geofence: { ...baseConfig.geofence, ...overrides } };
}

function subject(overrides: Partial<GeofenceSubject> = {}): GeofenceSubject {
  return {
    ...origin,
    geoMode: 'formatDefaultRadius',
    radiusMeters: null,
    geofenceBypassable: false,
    ...overrides,
  };
}

const trackInput = { config: baseConfig, format: 'track' as const };

describe('experience geofence', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockIsIosBrowser.mockReturnValue(false);
  });

  it('allows when the user is near the starting point', () => {
    const resolution = resolveExperienceProximity(subject(), { ...trackInput, user: origin });

    expect(resolution.canListen).toBe(true);
    expect(resolution.distanceMeters).toBeCloseTo(0, 5);
    expect(resolution.requiredRadiusMeters).toBe(300);
    expect(evaluateExperienceGeofence(subject(), { ...trackInput, user: origin })).toEqual({
      kind: 'allow',
    });
  });

  it('blocks when far and non-bypassable, carrying radius and distance', () => {
    const resolution = resolveExperienceProximity(subject(), {
      ...trackInput,
      user: farPoint,
    });

    expect(resolution.canListen).toBe(false);
    expect(resolution.requiredRadiusMeters).toBe(300);
    expect(resolution.distanceMeters).toBeGreaterThan(80_000);
    expect(evaluateExperienceGeofence(subject(), { ...trackInput, user: farPoint })).toEqual({
      kind: 'blocked',
      requiredRadiusMeters: 300,
      distanceMeters: resolution.distanceMeters,
    });
  });

  it('warns when far, bypassable and not globally bypassed', () => {
    const verdict = evaluateExperienceGeofence(subject({ geofenceBypassable: true }), {
      ...trackInput,
      user: farPoint,
    });

    expect(verdict).toEqual({ kind: 'warning' });
  });

  it('allows when the global bypass switch is enabled', () => {
    const config = configWith({ bypassGeofence: true });
    const input = { config, format: 'track' as const, user: farPoint };

    const resolution = resolveExperienceProximity(subject(), input);
    expect(resolution).toEqual({ canListen: true, distanceMeters: null, requiredRadiusMeters: 0 });
    expect(evaluateExperienceGeofence(subject(), input)).toEqual({ kind: 'allow' });
  });

  it('allows on iOS browser when the iOS bypass is configured', () => {
    mockIsIosBrowser.mockReturnValue(true);

    const input = { ...trackInput, user: farPoint };
    const resolution = resolveExperienceProximity(subject(), input);

    expect(resolution.canListen).toBe(true);
    expect(resolution.distanceMeters).toBeGreaterThan(80_000);
    expect(evaluateExperienceGeofence(subject(), input)).toEqual({ kind: 'allow' });
  });

  it('enforces the geofence on iOS browser when the iOS bypass is disabled', () => {
    mockIsIosBrowser.mockReturnValue(true);
    const config = configWith({ bypassIosBrowser: false });
    const input = { config, format: 'track' as const, user: farPoint };

    expect(resolveExperienceProximity(subject(), input).canListen).toBe(false);
    expect(evaluateExperienceGeofence(subject(), input).kind).toBe('blocked');
  });

  it('uses entity radius in entityRadius mode and format radius in formatDefaultRadius mode', () => {
    const entity = subject({ geoMode: 'entityRadius', radiusMeters: 80 });
    const format = subject({ geoMode: 'formatDefaultRadius', radiusMeters: 80 });

    const entityResolution = resolveExperienceProximity(entity, {
      ...trackInput,
      user: justOver80m,
    });
    expect(entityResolution.requiredRadiusMeters).toBe(80);
    expect(entityResolution.canListen).toBe(false);
    expect(evaluateExperienceGeofence(entity, { ...trackInput, user: justOver80m }).kind).toBe(
      'blocked',
    );

    const formatResolution = resolveExperienceProximity(format, {
      ...trackInput,
      user: justOver80m,
    });
    expect(formatResolution.requiredRadiusMeters).toBe(300);
    expect(formatResolution.canListen).toBe(true);
    expect(evaluateExperienceGeofence(format, { ...trackInput, user: justOver80m })).toEqual({
      kind: 'allow',
    });
  });

  it('blocks a gated experience without a location fix', () => {
    const input = { ...trackInput, user: null };

    const resolution = resolveExperienceProximity(subject(), input);
    expect(resolution).toEqual({
      canListen: false,
      distanceMeters: null,
      requiredRadiusMeters: 300,
    });
    expect(evaluateExperienceGeofence(subject(), input)).toEqual({
      kind: 'blocked',
      requiredRadiusMeters: 300,
      distanceMeters: null,
    });
  });

  it('prefers the online decision and then lets the iOS browser bypass force allow', () => {
    const online = { ok: true, canListen: false, distanceMeters: 900, effectiveRadiusMeters: 300 };
    const input = { ...trackInput, user: origin, online };

    expect(resolveExperienceProximity(subject(), input)).toEqual({
      canListen: false,
      distanceMeters: 900,
      requiredRadiusMeters: 300,
    });

    mockIsIosBrowser.mockReturnValue(true);
    expect(resolveExperienceProximity(subject(), input).canListen).toBe(true);
  });

  it('folds batch verdicts with blocked taking precedence over warning and allow', () => {
    const near = subject();
    const nearAtFarPoint = subject({ ...farPoint });
    const farBypassable = subject({ geofenceBypassable: true });
    const farBlocked = subject({
      geoMode: 'entityRadius',
      radiusMeters: 80,
      geofenceBypassable: false,
    });
    const farBlockedDistance = resolveExperienceProximity(farBlocked, {
      ...trackInput,
      user: farPoint,
    }).distanceMeters;

    expect(evaluateBatchGeofence([near], { ...trackInput, user: origin })).toEqual({
      kind: 'allow',
    });
    expect(
      evaluateBatchGeofence([nearAtFarPoint, farBypassable], {
        ...trackInput,
        user: farPoint,
      }),
    ).toEqual({ kind: 'warning' });
    expect(
      evaluateBatchGeofence([farBypassable, farBlocked], { ...trackInput, user: farPoint }),
    ).toEqual({
      kind: 'blocked',
      requiredRadiusMeters: 80,
      distanceMeters: farBlockedDistance,
    });
  });
});
