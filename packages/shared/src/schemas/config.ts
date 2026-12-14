import { z } from 'zod';
import { CURRENCIES } from '../enums';
import type { UserExperienceFormat } from '../experiences';
import { GEO_MODES } from '../geo/proximity';
import { HomeSectionIdSchema } from '../home';
import { DEFAULT_MAP_ARTIFACT_VERSION } from '../map/artifacts';
import { DEFAULT_MAP_REGION } from '../map/regions';

export const RemoteConfigAppVersionSchema = z.object({
  minimumVersion: z.string().min(1),
  blockOlderVersions: z.boolean(),
  gracePeriodStart: z.string().optional(),
  gracePeriodEnd: z.string().optional(),
});

export const RemoteConfigSocialSchema = z.object({
  instagramHandle: z.string().min(1),
});

/**
 * Answer for every format, so a new one cannot be added to `USER_EXPERIENCE_FORMATS`
 * without this schema failing to type-check and saying so.
 */
export const ContributionAmountVisibilitySchema = z.object({
  track: z.boolean().default(false),
  trip: z.boolean().default(true),
}) satisfies z.ZodType<Record<UserExperienceFormat, boolean>>;

/**
 * Voluntary contribution block for free experiences.
 *
 * A free experience asks for nothing, so this is the only place the project's bank
 * details can appear: one alias and one suggested amount. Compiled like the rest of
 * the remote config, which means a change needs an API deploy.
 */
export const ContributionConfigSchema = z.object({
  /**
   * The alias is the switch the block reads as well; `enabled` exists so the details
   * can be turned off without being erased from the config.
   */
  enabled: z.boolean().default(false),
  alias: z.string().trim().max(60).default(''),
  /** Suggested transfer amount in minor units; `formatPrice` renders it. */
  amount: z.number().int().nonnegative().default(0),
  /**
   * Which experience formats show the suggested amount.
   *
   * Per format, like `experiences`: a pause is one piece the walker plays and leaves, a
   * deriva is a whole walk, and whether a number in front of the alias helps is not the
   * same answer for both. Separate from `amount` on purpose: the number stays configured
   * while a format shows the alias alone, so turning the suggestion back on is one flag
   * and not a second edit of the amount.
   */
  // `prefault` parses the value before using it, so the inner schema answers each format
  // and this line does not restate the falses a third time.
  showAmount: ContributionAmountVisibilitySchema.prefault({}),
  currency: z.enum(CURRENCIES).default('ARS'),
});

export type ContributionConfig = z.infer<typeof ContributionConfigSchema>;

/**
 * What this deployment publishes. Only the values a person chose are written here; the
 * rest come from the schema, so a field added later does not have to be restated in every
 * constant that carries the block.
 */
export const DEFAULT_CONTRIBUTION_CONFIG: ContributionConfig = ContributionConfigSchema.parse({
  enabled: true,
  alias: 'sonoradp',
  amount: 2200000,
});

/** Map implementations a build can mount. `leaflet` is the historical one. */
export const MAP_RENDERERS = ['leaflet', 'maplibre'] as const;

export const MapRendererSchema = z.enum(MAP_RENDERERS);

export type MapRenderer = z.infer<typeof MapRendererSchema>;

/** What the app may do on a metered connection. */
export const MAP_CELLULAR_POLICIES = ['ask', 'auto', 'never'] as const;

export const MapCellularPolicySchema = z.enum(MAP_CELLULAR_POLICIES);

export type MapCellularPolicy = z.infer<typeof MapCellularPolicySchema>;

/**
 * One published region: the box it covers, its label, the archive the app draws
 * it from and how many bytes that archive is.
 *
 * The bbox is numeric here, not the `w,s,e,n` string the tooling reads, so the
 * client never parses it. Strict, because the shape broke cleanly (S3): a
 * payload that still carries a legacy field has nowhere to put it, and accepting
 * it silently would mean the client trusts a shape the server no longer serves.
 */
export const MapRegionPayloadSchema = z.strictObject({
  bbox: z.tuple([z.number(), z.number(), z.number(), z.number()]),
  label: z.string().min(1),
  archiveUrl: z.string().min(1),
  archiveBytes: z.number().int().nonnegative(),
});

export type MapRegionPayload = z.infer<typeof MapRegionPayloadSchema>;

/**
 * When and how much the app downloads without asking.
 *
 * Every value is a config value (S4): the silent ceiling, the cache budget and
 * the cellular policy are adjustable without a release.
 */
export const MapDownloadPolicySchema = z.strictObject({
  /** Regions the app prefetches at startup, named by the server, never guessed. */
  preload: z.array(z.string().min(1)),
  /** Ceiling for a silent download, WiFi included. */
  autoMaxBytes: z.number().positive(),
  /** Budget the downloaded archives may occupy on the device. */
  cacheMaxBytes: z.number().positive(),
  cellular: MapCellularPolicySchema,
});

export type MapDownloadPolicy = z.infer<typeof MapDownloadPolicySchema>;

/**
 * One group of basemap layers a client can show or hide. `id` is an open string,
 * not an enum: the server may announce a group before every published build knows
 * it, so validation must accept it and the consumer ignores what it does not
 * implement. Freezing the list here would turn a forward-compatible payload into a
 * rejected one.
 */
export const MapLayerGroupSchema = z.object({
  id: z.string().min(1),
  /** Draws it when the experience opens; the control can still switch it. */
  defaultVisible: z.boolean().default(true),
});

/**
 * Deliberately not strict. A mistyped key inside a selection is dropped and the
 * documented default applies, which errs towards hiding the control rather than
 * drawing something nobody asked for; making it strict would resurrect, one level
 * deeper, the whole-object rejection this contract exists to prevent.
 */
export const MapLayerSelectionSchema = z.object({
  /**
   * Whether the selector is offered at all. Off by default: the control does not
   * exist yet in every published build, and a payload must never change behaviour
   * the app did not ship.
   */
  showControl: z.boolean().default(false),
  /** Order is the server's: the control renders it as received. */
  groups: z.array(MapLayerGroupSchema).default([]),
});

/**
 * The catalog of published regions plus the renderer and download policy.
 *
 * `regions` is keyed by region (`calamuchita`) and holds only what the server
 * confirmed is published: an archive the bucket does not have never reaches a
 * client that would fail to download it.
 *
 * Passthrough, not strict, on purpose. The store validates every top-level field
 * of `/config` on its own and keeps the default for the ones that fail, so a
 * strict `map` meant a field this build has never heard of discarded the whole
 * object: an old build lost its renderer, its region catalog and its download
 * policy the moment the server added a nested field. An unknown key is tolerated
 * and carried instead: it travels in the parsed output — the mobile store
 * persists it into the config cache as it does every field — but nothing reads
 * it, so it costs nothing, which is what makes adding a field safe. Rejecting it
 * cost the whole object.
 *
 * `layers` is deliberately absent from the wire until the installed base carries
 * this schema, and `apps/api/src/routes/config.ts` strips it for that reason.
 */
export const MapConfigSchema = z.looseObject({
  renderer: MapRendererSchema,
  styleUrl: z.string(),
  regions: z.record(z.string(), MapRegionPayloadSchema),
  download: MapDownloadPolicySchema,
  // `.prefault` is the v4 form of what `.default` did in v3: apply the value and
  // then parse it, so an omitted `layers` still materializes its own defaults.
  layers: MapLayerSelectionSchema.prefault({}),
});

export type MapConfig = z.infer<typeof MapConfigSchema>;

/**
 * Instructions audio for one experience format: the slug doubles as the
 * download-cache track id on the client, so it must stay stable across
 * releases — changing it makes every installed device re-download the audio.
 * `audioKey` is the object key in the public audio bucket; `/config` derives
 * the absolute url from the request origin, so the same compiled value serves
 * every environment. `route` is where the global player navigates when this
 * audio is current: the instructions experience has no detail screen of its
 * own, so the destination is the format's list, chosen by configuration
 * rather than compiled into the app.
 */
export const ExperienceInstructionsConfigSchema = z.looseObject({
  slug: z.string().min(1),
  audioKey: z.string().min(1).regex(/^[^/]/, 'must be a bucket key, not an absolute path or url'),
  route: z.string().regex(/^\//, 'must be an app path starting with /'),
});
export type ExperienceInstructionsConfig = z.infer<typeof ExperienceInstructionsConfigSchema>;

/**
 * Per-format configuration the app reads from `/config`, keyed by experience
 * format (`trip`, `track`, ...). Every declared format must carry its
 * instructions node; a new node type travels without a schema change on older
 * clients, which tolerate unknown keys instead of rejecting the payload.
 */
export const ExperiencesConfigSchema = z.record(
  z.string(),
  z.looseObject({
    instructions: ExperienceInstructionsConfigSchema,
  }),
);
export type ExperiencesConfig = z.infer<typeof ExperiencesConfigSchema>;

/**
 * The compiled per-format configuration `/config` publishes: instructions
 * audio per experience format. The slug doubles as the client's download-cache
 * track id — never change a slug once released. The audio keys name objects in
 * the public bucket (`make api-upload-public-audio-*`).
 */
export const EXPERIENCES_CONFIG_DEFAULT: ExperiencesConfig = {
  trip: {
    instructions: {
      slug: 'instructions-trip',
      audioKey: 'instructions/trip.mp3',
      route: '/derivas',
    },
  },
  track: {
    instructions: {
      slug: 'instructions-track',
      audioKey: 'instructions/track.mp3',
      route: '/poetics',
    },
  },
};

export const RemoteConfigPayloadSchema = z.object({
  geofence: z.object({
    trip: z.object({
      radiusMeters: z.number().positive(),
      defaultMode: z.enum(GEO_MODES),
    }),
    track: z.object({
      radiusMeters: z.number().positive(),
      defaultMode: z.enum(GEO_MODES),
    }),
    bypassGeofence: z.boolean(),
    bypassIosBrowser: z.boolean().default(true),
  }),
  audio: z.object({
    rewindOffsetMs: z.number().positive(),
  }),
  feedback: z.object({
    syncIntervalSec: z.number().positive(),
  }),
  /**
   * Per-experience-format configuration, compiled: the instructions audio and
   * its navigation route are the same in every environment, so the defaults
   * below are the single source and `/config` publishes them unchanged.
   */
  experiences: ExperiencesConfigSchema.default(EXPERIENCES_CONFIG_DEFAULT),
  /**
   * Which home sections the server hides.
   *
   * A blocklist, so the empty default is the whole home: any payload that this build
   * cannot validate leaves `[]` and the app shows every card. An id this build does
   * not know fails the whole `home` object for the same reason — hiding nothing is
   * the safe answer, never hiding everything.
   */
  home: z
    .object({
      hiddenSections: z.array(HomeSectionIdSchema),
    })
    // A payload published before this field existed must still parse, and its answer
    // has to be the same one the compiled default gives: hide nothing.
    .default({ hiddenSections: [] }),
  appVersion: RemoteConfigAppVersionSchema,
  social: RemoteConfigSocialSchema,
  /**
   * Voluntary contribution for free experiences. Defaulted so every payload written
   * before this field existed still parses, and its answer is the compiled one: no
   * alias, no block, nobody pointed at an account the project did not configure.
   */
  contribution: ContributionConfigSchema.default(DEFAULT_CONTRIBUTION_CONFIG),
  /** Public map catalog. An empty `regions` means nothing is published yet. */
  map: MapConfigSchema,
});

export type RemoteConfigPayload = z.infer<typeof RemoteConfigPayloadSchema>;

export const DEFAULT_REMOTE_CONFIG: RemoteConfigPayload = {
  geofence: {
    trip: { radiusMeters: 100, defaultMode: 'formatDefaultRadius' },
    track: { radiusMeters: 300, defaultMode: 'formatDefaultRadius' },
    bypassGeofence: false,
    bypassIosBrowser: true,
  },
  audio: { rewindOffsetMs: 10000 },
  feedback: { syncIntervalSec: 30 },
  experiences: EXPERIENCES_CONFIG_DEFAULT,
  home: { hiddenSections: [] },
  appVersion: { minimumVersion: '0.0.0', blockOlderVersions: false },
  social: {
    instagramHandle: 'sonora.derivapoetica',
  },
  // Compiled and disabled: the alias is the project's choice, not this build's.
  contribution: DEFAULT_CONTRIBUTION_CONFIG,
  // The client floor carries no artifact url: the archive url is per region and
  // every region the server publishes is resolved at `/config` time. The
  // renderer here is only overridden by the build's own choice in the store.
  map: {
    renderer: 'leaflet',
    styleUrl: '',
    regions: {},
    download: {
      preload: [DEFAULT_MAP_REGION],
      autoMaxBytes: 8_000_000,
      cacheMaxBytes: 100_000_000,
      cellular: 'ask',
    },
    // The schema default, so an untouched config changes nothing: the layer
    // control stays hidden until the server turns it on.
    layers: { showControl: false, groups: [] },
  },
};

/**
 * Artifact version the server derives the urls from when the environment does
 * not name one. Re-exported here so the schema and the route agree.
 */
export { DEFAULT_MAP_ARTIFACT_VERSION };
