import { Hono } from 'hono';
import {
  DEFAULT_REMOTE_CONFIG,
  MAP_REGIONS,
  bboxTuple,
  mapArchiveKey,
  mapArchivePath,
  mapStylePath,
  type MapRegionKey,
  type MapRegionPayload,
  type RemoteConfigPayload,
} from '@sonora/shared';
import type { Env, Variables } from '../index';
import { HOME_HIDDEN_SECTIONS } from '../config/home';
import { success } from '../middleware/problem-details';
import { configGuard } from '../middleware/config-guard';
import { envGuard } from '../middleware/env-guard';
import { resolveMapRenderer } from '../lib/map-renderer';
import { rendererCanToggleGroups } from '../lib/map-layers';

const configRouter = new Hono<{ Bindings: Env; Variables: Variables }>();

configRouter.use('*', envGuard());

/** How long one bucket lookup may hold `/config` before the region counts as unpublished. */
const HEAD_TIMEOUT_MS = 1500;

/**
 * What `/config` puts on the wire: the shared payload, with `map.layers` present
 * only when the environment's wire switch says the receiving builds parse it.
 *
 * The field is part of `RemoteConfigPayload` because the compiled default carries
 * it, but a published build that still holds the older strict `MapConfigSchema`
 * rejects the whole `map` object over that one extra key. The served type states
 * the withheld field instead of letting a cast hide it.
 */
type ServedRemoteConfigPayload = Omit<RemoteConfigPayload, 'map'> & {
  // `Pick`, not `Omit`: `MapConfig` tolerates unknown keys, so omitting one from it
  // flattens to an index signature that accepts a map missing every field. Naming
  // the four keys is what makes the served contract enforced rather than described;
  // `layers` is the fifth, and it is optional because whether it travels is a
  // decision of the environment, not of this type.
  map: Pick<RemoteConfigPayload['map'], 'renderer' | 'styleUrl' | 'regions' | 'download'> &
    Partial<Pick<RemoteConfigPayload['map'], 'layers'>>;
};

/**
 * The regions this environment publishes.
 *
 * A region reaches the payload only when the public bucket holds its archive:
 * `head` is the confirmation, and the size it reports is what the client shows
 * in the download prompt. A region that is not uploaded, or a bucket that cannot
 * answer, is omitted — the payload names downloads the app is expected to
 * finish, so an unpublished region must never travel.
 *
 * The public bucket is read from the bindings instead of `publicBucketGuard()`,
 * which answers 500 when no bucket is bound: `/config` bootstraps the whole app,
 * and an environment without artifacts still has to serve a payload.
 */
async function readPublishedRegions(
  bucket: R2Bucket | undefined,
  origin: string,
  version: string,
): Promise<Record<string, MapRegionPayload>> {
  const entries = await Promise.all(
    (Object.keys(MAP_REGIONS) as MapRegionKey[]).map(async (key) => {
      const bbox = bboxTuple(MAP_REGIONS[key].bbox);
      if (!bbox || !bucket) return null;

      /** The bound of this one lookup, disarmed as soon as it settles. */
      let bound: ReturnType<typeof setTimeout> | undefined;
      try {
        // `/config` bootstraps the whole app, so a bucket that hangs answers as
        // "not published" instead of holding the response. A timeout is not an
        // error: the region simply is not in the catalog this time.
        const head = await Promise.race([
          bucket.head(mapArchiveKey(key, version)),
          new Promise<null>((resolve) => {
            bound = setTimeout(() => resolve(null), HEAD_TIMEOUT_MS);
          }),
        ]);
        if (!head) return null;

        const region: MapRegionPayload = {
          bbox: [bbox[0], bbox[1], bbox[2], bbox[3]],
          label: MAP_REGIONS[key].label,
          archiveUrl: `${origin}${mapArchivePath(key, version)}`,
          archiveBytes: head.size,
        };
        return [key, region] as [string, MapRegionPayload];
      } catch {
        // A bucket that cannot answer publishes nothing for this region; the
        // bootstrap still answers, with a smaller catalog.
        return null;
      } finally {
        // A bucket that answers first must not leave its timer behind: an armed
        // timer keeps the runtime awake after the response has already been sent.
        if (bound !== undefined) clearTimeout(bound);
      }
    }),
  );

  return Object.fromEntries(entries.filter((entry) => entry !== null));
}

configRouter.get('/', configGuard(), async (c) => {
  const {
    minimumVersion,
    blockOlderVersions,
    gracePeriodStart,
    gracePeriodEnd,
    bypassIosBrowser,
    bypassGeofence,
    geofenceTrackRadiusMeters,
    geofenceTripRadiusMeters,
    mapArtifactVersion,
    mapPreloadRegions,
    mapRenderer,
    mapRendererPlatforms,
    mapRendererDeviceIds,
    mapRendererDeviceIdsBlocked,
    mapLayersWire,
    mapLayerShowControl,
    mapLayerGroups,
  } = c.var.configEnv;

  // Read the headers directly instead of adding the strict device-id
  // middleware: `/config` bootstraps the whole app, so a malformed header must
  // not fail it — the resolver already treats an unusable id as unknown, and an
  // unusable platform as incapable. The platform comes from `injectDeviceId()`,
  // which is mounted globally and silently drops a value outside `PLATFORMS`,
  // so an unknown platform arrives here as unset and keeps the client on Leaflet.
  const deviceId = c.req.header('X-Device-Id');
  const devicePlatform = c.var.devicePlatform;

  // The payload now depends on two request headers, because the renderer can be
  // overridden per device and is gated by platform. Any cache in front of this
  // route must key on both, and the app keeps its own copy in storage, so there
  // is nothing to gain from an HTTP cache here.
  c.header('Vary', 'X-Device-Id, X-Device-Platform');
  c.header('Cache-Control', 'no-store');

  const appVersion: RemoteConfigPayload['appVersion'] = {
    minimumVersion,
    blockOlderVersions,
  };

  if (gracePeriodStart) {
    appVersion.gracePeriodStart = gracePeriodStart;
  }
  if (gracePeriodEnd) {
    appVersion.gracePeriodEnd = gracePeriodEnd;
  }

  const origin = new URL(c.req.url).origin;
  const regions = await readPublishedRegions(c.env?.PUBLIC_BUCKET, origin, mapArtifactVersion);

  // Resolved once, before the payload is built: whether the selector may be
  // announced and which renderer the response pins this device to answer the same
  // request, so they cannot disagree. Everything else keeps the value it had.
  const renderer = resolveMapRenderer({
    platform: devicePlatform,
    capablePlatforms: mapRendererPlatforms,
    deviceId,
    allowed: mapRendererDeviceIds,
    blocked: mapRendererDeviceIdsBlocked,
    fallback: mapRenderer,
  });

  // The layer selector reaches clients only once the installed base parses it:
  // every build published before the tolerant `MapConfigSchema` carries the strict
  // one, and one extra key there rejects the whole `map` object — that build would
  // lose its renderer, its region catalog and its download policy. The wire switch
  // is what keeps that promise per environment; the compiled default keeps
  // `layers`, so the app always has the value.
  //
  // The second condition is about this device, not about the build: a renderer
  // that can toggle no basemap group receives the group list for nothing, and
  // `showControl: true` would offer the walker a choice its map cannot draw. The
  // capability answer comes from the shared table, so Leaflet is excluded by what
  // it can do rather than by its name.
  const { layers: _withheldLayers, ...servedMap } = DEFAULT_REMOTE_CONFIG.map;
  const servedLayers =
    mapLayersWire && rendererCanToggleGroups(renderer)
      ? { layers: { showControl: mapLayerShowControl, groups: [...mapLayerGroups] } }
      : {};

  return success(c, {
    ...DEFAULT_REMOTE_CONFIG,
    // The compiled per-format configuration travels unchanged; the audio urls
    // are derived from the request origin like every other public artifact.
    experiences: Object.fromEntries(
      Object.entries(DEFAULT_REMOTE_CONFIG.experiences).map(([format, formatConfig]) => [
        format,
        {
          ...formatConfig,
          instructions: {
            ...formatConfig.instructions,
            audioUrl: `${origin}/media/public/${formatConfig.instructions.audioKey}`,
          },
        },
      ]),
    ),
    geofence: {
      ...DEFAULT_REMOTE_CONFIG.geofence,
      track: {
        ...DEFAULT_REMOTE_CONFIG.geofence.track,
        radiusMeters: geofenceTrackRadiusMeters,
      },
      trip: {
        ...DEFAULT_REMOTE_CONFIG.geofence.trip,
        radiusMeters: geofenceTripRadiusMeters,
      },
      bypassGeofence,
      bypassIosBrowser,
    },
    map: {
      ...servedMap,
      ...servedLayers,
      renderer,
      // Derived, like every archive url: the environment only names the version.
      styleUrl: `${origin}${mapStylePath(mapArtifactVersion)}`,
      regions,
      download: {
        ...DEFAULT_REMOTE_CONFIG.map.download,
        // The configured set intersected with what is actually published: the
        // client is never told to preload a region it cannot download.
        preload: mapPreloadRegions.filter((key) => key in regions),
      },
    },
    appVersion,
    home: { hiddenSections: [...HOME_HIDDEN_SECTIONS] },
  } satisfies ServedRemoteConfigPayload);
});

export { configRouter };
