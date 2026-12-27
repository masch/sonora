import { logger, sha256 } from '@sonora/shared';
import { inArray } from 'drizzle-orm';
import type { DbClient } from './index';
import type { NewExperience, NewTermsVersion, NewTheme, NewWaypoint } from './schema';
import {
  experiences as experiencesTable,
  termsVersions as termsVersionsTable,
  themes as themesTable,
  waypoints as waypointsTable,
} from './schema';

/** Public media path of an experience cover, from its file name without extension. */
export function experienceCoverUrl(name: string): string {
  return `/media/public/experiences/covers/${name}.jpg`;
}

/** Public media path of a theme background, from its file name without extension. */
export function themeBackgroundUrl(name: string): string {
  return `/media/public/themes/${name}.jpg`;
}

/**
 * Fail-closed SEED_ENV guard. Pure and unit-testable (no DB / no process
 * side effects beyond an intentional `process.exit` on refusal).
 *
 * - `staging` entry: refuses (exit 1) unless `seedEnv === 'staging'`.
 * - `base` entry: refuses (exit 1) when `seedEnv` is present and `!== 'production'`;
 *   an absent `seedEnv` (local dev) remains permitted.
 */
export function assertSeedEnv(entry: 'base' | 'staging', seedEnv: string | undefined): void {
  if (entry === 'staging' && seedEnv !== 'staging') {
    logger.error(
      `seed-staging.ts requires SEED_ENV=staging (got ${seedEnv ?? 'unset'}). Refusing to seed.`,
    );
    process.exit(1);
  }
  if (entry === 'base' && seedEnv !== undefined && seedEnv !== 'production') {
    logger.error(`seed.ts refuses SEED_ENV=${seedEnv} (expected 'production' or unset).`);
    process.exit(1);
  }
}

/** Pure: the set of experience IDs whose waypoints will be replaced (the delete scope). */
export function collectExperienceIds(experiences: readonly { id?: string }[]): string[] {
  return experiences.map((e) => e.id).filter((id): id is string => id != null);
}

export interface SeedData {
  themes: readonly NewTheme[];
  experiences: readonly NewExperience[];
  waypoints: readonly NewWaypoint[];
}

/**
 * Single-sourced upsert used by both the base (`seed.ts`) and staging
 * (`seed-staging.ts`) entries. Upserts themes then experiences, then replaces
 * waypoints ONLY for the provided experience IDs (union scope), leaving other
 * experiences' waypoints untouched. Idempotent on re-run.
 */
export async function seedExperiences(db: DbClient, data: SeedData): Promise<void> {
  const { themes, experiences, waypoints } = data;

  // 1. Upsert Themes (update if exists, insert if not)
  logger.info('Seeding themes...');
  for (const theme of themes) {
    await db
      .insert(themesTable)
      .values(theme)
      .onConflictDoUpdate({ target: themesTable.key, set: theme });
  }

  const seededExperienceIds = collectExperienceIds(experiences);

  // 2. Upsert Experiences (update if exists, insert if not)
  logger.info('Seeding experiences...');
  for (const exp of experiences) {
    await db
      .insert(experiencesTable)
      .values(exp)
      .onConflictDoUpdate({ target: experiencesTable.id, set: exp });
  }

  // 3. Replace waypoints only for seeded experiences (leave others untouched)
  if (seededExperienceIds.length > 0) {
    logger.info('Seeding waypoints...');
    await db
      .delete(waypointsTable)
      .where(inArray(waypointsTable.experienceId, seededExperienceIds as [string, ...string[]]));
    for (const wp of waypoints) {
      await db.insert(waypointsTable).values(wp);
    }
  }
}

export const defaultThemes: readonly NewTheme[] = [
  {
    key: 'birds',
    labelKey: 'experiences.categories.birds',
    order: 1,
    applicableFormat: 'track',
  },
  {
    key: 'landscapes',
    labelKey: 'experiences.categories.landscapes',
    order: 2,
    applicableFormat: 'trip',
  },
  {
    key: 'community',
    labelKey: 'experiences.categories.community',
    order: 3,
    applicableFormat: 'track',
  },
  {
    key: 'onboarding',
    labelKey: 'experiences.categories.onboarding',
    order: 4,
    applicableFormat: 'trip',
  },
  {
    key: 'somos-raices',
    labelKey: 'experiences.categories.somos-raices',
    order: 5,
    applicableFormat: 'track',
    backgroundImageUrl: themeBackgroundUrl('somos-raices-background'),
  },
  {
    key: 'umepay-archivos',
    labelKey: 'experiences.categories.umepay-archivos',
    order: 6,
    applicableFormat: 'track',
  },
];

const trips: readonly NewExperience[] = [
  {
    id: 'a23baa7e-2c82-472f-9241-4f23e00c1732',
    slug: 'umepay-bosque',
    title: 'DERIVA DEL BOSQUE AL RÍO',
    description: 'Deriva del bosque al río, 3 secciones, 600mts',
    format: 'trip',
    themeKey: 'landscapes',
    audioUrl: 'experiences/trips-deriva-centro.mp3',
    durationSeconds: 2539,
    latitude: -32.211913,
    longitude: -64.73809012343702,
    free: false,
    price: 2200000,
    currency: 'ARS',
    imageUrl: experienceCoverUrl('trips-deriva-centro-cover'),
    geofenceBypassable: false,
    geoMode: 'formatDefaultRadius',
    radiusMeters: null,
    published: true,
    order: 1,
    credits: [
      {
        role: 'realization',
        names: 'Grupo Arquitectura del juego: Nachugo, Lucesypeces, Magali de Masi, Mara Ticach.',
      },
      { role: 'musicalEditing', names: 'Max Delanian.' },
      { role: 'treesMusic', names: 'Hila.musicadelasplantas' },
      {
        role: 'riverFeetSong',
        names: 'Mara Ticach, con colaboración de Clara Canale, Cande Czarnowska, Max Delanian.',
      },
      {
        role: 'oceanomarAudio',
        names: 'Matías Etcheguren sobre texto “Océano mar” de Alessandro Baricco.',
      },
      { role: 'voices', names: 'Chantal, Rafaela, Mara, Maga, Max, Luz, Fede.' },
      { role: 'forestObjects', names: 'Lucesypeces.' },
    ],
  },
];

const tracks: readonly NewExperience[] = [
  {
    id: '5a9463ce-daba-4756-892e-4dd4cb862309',
    slug: 'texto-maga',
    title: 'En Nogales, una vez',
    description: 'Maga',
    format: 'track',
    themeKey: 'community',
    audioUrl: 'experiences/tracks-texto-maga.mp3',
    durationSeconds: 193,
    latitude: -32.1919536637447,
    longitude: -64.75322854599476,
    free: true,
    imageUrl: experienceCoverUrl('tracks-texto-maga-cover'),
    geofenceBypassable: false,
    geoMode: 'formatDefaultRadius',
    radiusMeters: null,
    published: true,
    order: 2,
    credits: [
      { role: 'text', names: 'Magali de Masi' },
      { role: 'voiceover', names: 'Mara Ticach' },
      { role: 'editing', names: 'Max Delanian' },
    ],
  },
  {
    id: '1a2b3c4d-5e6f-7a8b-9c0d-1e2f3a4b5c6d',
    slug: 'pajaros-chiricotes',
    title: 'Pájaros chiricotes',
    description: 'Pájaros chiricotes en el dique',
    format: 'track',
    themeKey: 'birds',
    audioUrl: 'experiences/tracks-pajaros-chiricotes.mp3',
    durationSeconds: 139,
    latitude: -32.2115,
    longitude: -64.7385,
    free: true,
    imageUrl: experienceCoverUrl('tracks-pajaros-chiricotes-cover'),
    geofenceBypassable: false,
    geoMode: 'formatDefaultRadius',
    radiusMeters: null,
    published: false,
    order: 3,
  },
  {
    id: 'f6c3a8d4-0001-5c9a-b2e1-4a5b6c7d8e9f',
    slug: 'fuego',
    title: 'Fuego',
    description: 'Maga de Massi',
    format: 'track',
    themeKey: 'community',
    audioUrl: 'experiences/tracks-fuego.mp3',
    durationSeconds: 303,
    latitude: -32.1919536637447,
    longitude: -64.75322854599476,
    free: true,
    imageUrl: experienceCoverUrl('tracks-pajaros-chiricotes-cover'),
    geofenceBypassable: false,
    geoMode: 'formatDefaultRadius',
    radiusMeters: null,
    published: true,
    order: 4,
  },
  {
    id: 'f6c3a8d4-0001-5c9a-b2e1-4a5b6c7d8e8f',
    slug: 'tracks-sr-deja-que-tu-cuerpo',
    title: 'Deja que tu cuerpo',
    description: '',
    format: 'track',
    themeKey: 'somos-raices',
    audioUrl: 'experiences/tracks-sr-deja-que-tu-cuerpo.mp3',
    durationSeconds: 112,
    latitude: -32.184417,
    longitude: -64.753306,
    free: true,
    imageUrl: experienceCoverUrl('tracks-sr-deja-que-tu-cuerpo-cover'),
    geofenceBypassable: false,
    geoMode: 'formatDefaultRadius',
    radiusMeters: null,
    published: true,
    order: 5,
    credits: [{ role: 'text_and_voice', names: 'Camila Sandivares' }],
  },
  {
    id: 'f6c3a8d4-0001-5c9a-b2e1-4a5b6c7d8e7f',
    slug: 'tracks-sr-conexion-y-charla-de-living',
    title: 'Conexión y Charla de living',
    description: '',
    format: 'track',
    themeKey: 'somos-raices',
    audioUrl: 'experiences/tracks-sr-conexion-y-charla-de-living.mp3',
    durationSeconds: 1076,
    latitude: -32.184417,
    longitude: -64.753306,
    free: true,
    imageUrl: experienceCoverUrl('tracks-sr-conexion-y-charla-de-living-cover'),
    geofenceBypassable: false,
    geoMode: 'formatDefaultRadius',
    radiusMeters: null,
    published: true,
    order: 6,
    credits: [
      { role: 'song', names: 'Nicolás Cabiati - Don Cisar' },
      { role: 'conversation', names: 'Charli - Nachugo' },
    ],
  },
  {
    id: 'f6c3a8d4-0001-5c9a-b2e1-4a5b6c7d8e6f',
    slug: 'tracks-sr-ser-un-jardin-y-guitarreada',
    title: 'Ser un jardín y guitarreada',
    description: '',
    format: 'track',
    themeKey: 'somos-raices',
    audioUrl: 'experiences/tracks-sr-ser-un-jardin-y-guitarreada.mp3',
    durationSeconds: 195,
    latitude: -32.184417,
    longitude: -64.753306,
    free: true,
    imageUrl: experienceCoverUrl('tracks-sr-ser-un-jardin-y-guitarreada-cover'),
    geofenceBypassable: false,
    geoMode: 'formatDefaultRadius',
    radiusMeters: null,
    published: true,
    order: 7,
    credits: [
      { role: 'text_and_voice', names: 'Talis' },
      {
        role: 'guitarreada',
        names: 'Don Cisar, Nico Cabiati, Nati Tevelez, Celi Silvestre, Fran Silveyra',
      },
    ],
  },
  {
    id: 'f6c3a8d4-0001-5c9a-b2e1-4a5b6c7d8e5f',
    slug: 'tracks-sr-recuerdos-de-lavanda-y-samba-para-la-sanacion',
    title: 'Recuerdos de Lavanda y Samba para la sanación',
    description: '',
    format: 'track',
    themeKey: 'somos-raices',
    audioUrl: 'experiences/tracks-sr-recuerdos-de-lavanda-y-samba-para-la-sanacion.mp3',
    durationSeconds: 274,
    latitude: -32.184417,
    longitude: -64.753306,
    free: true,
    imageUrl: experienceCoverUrl('tracks-sr-recuerdos-de-lavanda-y-samba-para-la-sanacion-cover'),
    geofenceBypassable: false,
    geoMode: 'formatDefaultRadius',
    radiusMeters: null,
    published: true,
    order: 8,
    credits: [
      { role: 'text_and_voice', names: 'Mara' },
      { role: 'notebook_assembly', names: 'Maga' },
      { role: 'song', names: 'Vasqui' },
    ],
  },
  {
    id: 'f6c3a8d4-0001-5c9a-b2e1-4a5b6c7d8e1f',
    slug: 'tracks-sr-copla-raiz',
    title: 'Copla Raíz',
    description: '',
    format: 'track',
    themeKey: 'somos-raices',
    audioUrl: 'experiences/tracks-sr-copla-raiz.mp3',
    durationSeconds: 203,
    latitude: -32.184417,
    longitude: -64.753306,
    free: true,
    imageUrl: experienceCoverUrl('tracks-sr-copla-raiz-cover'),
    geofenceBypassable: false,
    geoMode: 'formatDefaultRadius',
    radiusMeters: null,
    published: true,
    order: 9,
    credits: [
      { role: 'text_and_guitar', names: 'Nati Tevelez' },
      { role: 'arrangements_and_guitar', names: 'Nico Cabiati' },
    ],
  },
  {
    id: 'f6c3a8d4-0001-5c9a-b2e1-4a5b6c7e8e10',
    slug: 'tracks-umepay-archivos-enraizar',
    title: 'Enraizar',
    description: 'Nati - Casa de arte',
    format: 'track',
    themeKey: 'umepay-archivos',
    audioUrl: 'experiences/tracks-umepay-archivos-enraizar.mp3',
    durationSeconds: 676,
    latitude: -32.21216035129374,
    longitude: -64.73923587902345,
    free: true,
    imageUrl: experienceCoverUrl('tracks-umepay-archivos-enraizar-cover'),
    geofenceBypassable: false,
    geoMode: 'formatDefaultRadius',
    radiusMeters: null,
    published: true,
    order: 10,
    credits: [
      { role: 'interview', names: 'Cele y Mara' },
      { role: 'editing', names: 'Maga' },
    ],
  },
  {
    id: 'f6c3a8d4-0001-5c9a-b2e1-4a5b6c7e8e11',
    slug: 'tracks-umepay-archivos-columna-invisible',
    title: 'Columna Invisible',
    description: 'Ger - Salón',
    format: 'track',
    themeKey: 'umepay-archivos',
    audioUrl: 'experiences/tracks-umepay-archivos-columna-invisible.mp3',
    durationSeconds: 480,
    latitude: -32.2121875836516,
    longitude: -64.73614060970829,
    free: true,
    imageUrl: experienceCoverUrl('tracks-umepay-archivos-columna-invisible-cover'),
    geofenceBypassable: false,
    geoMode: 'formatDefaultRadius',
    radiusMeters: null,
    published: true,
    order: 11,
    credits: [
      { role: 'interview', names: 'Cele y Mara' },
      { role: 'editing', names: 'Maga' },
    ],
  },
  {
    id: 'f6c3a8d4-0001-5c9a-b2e1-4a5b6c7e8e12',
    slug: 'tracks-umepay-archivos-cuerpo-carpa-si',
    title: 'CuerpoCarpa, sí',
    description: 'Lau - Bosque',
    format: 'track',
    themeKey: 'umepay-archivos',
    audioUrl: 'experiences/tracks-umepay-archivos-cuerpo-carpa-si.mp3',
    durationSeconds: 696,
    latitude: -32.21179498303719,
    longitude: -64.73794573644061,
    free: true,
    imageUrl: experienceCoverUrl('tracks-umepay-archivos-cuerpo-carpa-si-cover'),
    geofenceBypassable: false,
    geoMode: 'formatDefaultRadius',
    radiusMeters: null,
    published: true,
    order: 12,
    credits: [
      { role: 'interview', names: 'Cele y Mara' },
      { role: 'editing', names: 'Maga' },
    ],
  },
  {
    id: 'f6c3a8d4-0001-5c9a-b2e1-4a5b6c7e8e13',
    slug: 'tracks-umepay-archivos-escuelita',
    title: 'Escuelita',
    description: 'Coni - Nodriza',
    format: 'track',
    themeKey: 'umepay-archivos',
    audioUrl: 'experiences/tracks-umepay-archivos-escuelita.mp3',
    durationSeconds: 443,
    latitude: -32.21136833998543,
    longitude: -64.73881745440198,
    free: true,
    imageUrl: experienceCoverUrl('tracks-umepay-archivos-escuelita-cover'),
    geofenceBypassable: false,
    geoMode: 'formatDefaultRadius',
    radiusMeters: null,
    published: true,
    order: 13,
    credits: [
      { role: 'interview', names: 'Nacho, Cele y Mara' },
      { role: 'editing', names: 'Maga' },
    ],
  },
  {
    id: 'f6c3a8d4-0001-5c9a-b2e1-4a5b6c7e8e14',
    slug: 'tracks-umepay-archivos-tierra-disponible',
    title: 'Tierra Disponible',
    description: 'Juli - Bajada',
    format: 'track',
    themeKey: 'umepay-archivos',
    audioUrl: 'experiences/tracks-umepay-archivos-tierra-disponible.mp3',
    durationSeconds: 389,
    latitude: -32.211561237378014,
    longitude: -64.73702305653516,
    free: true,
    imageUrl: experienceCoverUrl('tracks-umepay-archivos-tierra-disponible-cover'),
    geofenceBypassable: false,
    geoMode: 'formatDefaultRadius',
    radiusMeters: null,
    published: true,
    order: 14,
    credits: [
      { role: 'interview', names: 'Nacho, Cele y Mara' },
      { role: 'editing', names: 'Maga' },
    ],
  },
  {
    id: 'f6c3a8d4-0001-5c9a-b2e1-4a5b6c7e8e15',
    slug: 'tracks-umepay-archivos-futbol-y-negocios-en-el-mundo-espiritual',
    title: 'Fútbol y Negocios en el Mundo Espiritual',
    description: 'Mati - Bosque',
    format: 'track',
    themeKey: 'umepay-archivos',
    audioUrl: 'experiences/tracks-umepay-archivos-futbol-y-negocios-en-el-mundo-espiritual.mp3',
    durationSeconds: 535,
    latitude: -32.21277988543761,
    longitude: -64.73632568216605,
    free: true,
    imageUrl: experienceCoverUrl(
      'tracks-umepay-archivos-futbol-y-negocios-en-el-mundo-espiritual-cover',
    ),
    geofenceBypassable: false,
    geoMode: 'formatDefaultRadius',
    radiusMeters: null,
    published: true,
    order: 15,
    credits: [
      { role: 'interview', names: 'Cele y Mara' },
      { role: 'editing', names: 'Maga' },
    ],
  },
  {
    id: 'f6c3a8d4-0001-5c9a-b2e1-4a5b6c7e8e16',
    slug: 'tracks-umepay-archivos-encuentro-con-el-chaman',
    title: 'Encuentro con el Chaman',
    description: 'Damo - Piedra Mortero',
    format: 'track',
    themeKey: 'umepay-archivos',
    audioUrl: 'experiences/tracks-umepay-archivos-encuentro-con-el-chaman.mp3',
    durationSeconds: 512,
    latitude: -32.21238274866447,
    longitude: -64.73792159658767,
    free: true,
    imageUrl: experienceCoverUrl('tracks-umepay-archivos-encuentro-con-el-chaman-cover'),
    geofenceBypassable: false,
    geoMode: 'formatDefaultRadius',
    radiusMeters: null,
    published: true,
    order: 16,
    credits: [
      { role: 'interview', names: 'Cele y Mara' },
      { role: 'editing', names: 'Maga' },
    ],
  },
  {
    id: 'f6c3a8d4-0001-5c9a-b2e1-4a5b6c7e8e17',
    slug: 'tracks-umepay-archivos-el-principio',
    title: 'El principio',
    description: 'Gaston - Bosque',
    format: 'track',
    themeKey: 'umepay-archivos',
    audioUrl: 'experiences/tracks-umepay-archivos-el-principio.mp3',
    durationSeconds: 548,
    latitude: -32.21277988543761,
    longitude: -64.73632568216605,
    free: true,
    imageUrl: experienceCoverUrl('tracks-umepay-archivos-el-principio-cover'),
    geofenceBypassable: false,
    geoMode: 'formatDefaultRadius',
    radiusMeters: null,
    published: true,
    order: 24,
    credits: [
      { role: 'interview', names: 'Cele y Mara' },
      { role: 'editing', names: 'Maga' },
    ],
  },
  {
    id: 'f6c3a8d4-0001-5c9a-b2e1-4a5b6c7e8e18',
    slug: 'tracks-umepay-archivos-rio-comedor',
    title: 'Un poco acá y un poco Afuera',
    description: 'Gina y Nina - Comedor',
    format: 'track',
    themeKey: 'umepay-archivos',
    audioUrl: 'experiences/tracks-umepay-archivos-rio-comedor.mp3',
    durationSeconds: 687,
    latitude: -32.21277988543761,
    longitude: -64.73632568216605,
    free: true,
    imageUrl: experienceCoverUrl('tracks-umepay-archivos-rio-comedor-cover'),
    geofenceBypassable: false,
    geoMode: 'formatDefaultRadius',
    radiusMeters: null,
    published: true,
    order: 25,
    credits: [
      { role: 'interview', names: 'Cele y Mara' },
      { role: 'editing', names: 'Maga' },
    ],
  },
  {
    id: 'f6c3a8d4-0001-5c9a-b2e1-4a5b6c7e8e19',
    slug: 'tracks-umepay-archivos-hacer-algo-de-verdad',
    title: 'Hacer algo de verdad',
    description: 'Caro - Bosque',
    format: 'track',
    themeKey: 'umepay-archivos',
    audioUrl: 'experiences/tracks-umepay-archivos-hacer-algo-de-verdad.mp3',
    durationSeconds: 588,
    latitude: -32.21277988543761,
    longitude: -64.73632568216605,
    free: true,
    imageUrl: experienceCoverUrl('tracks-umepay-archivos-hacer-algo-de-verdad-cover'),
    geofenceBypassable: false,
    geoMode: 'formatDefaultRadius',
    radiusMeters: null,
    published: true,
    order: 26,
    credits: [
      { role: 'interview', names: 'Cele y Mara' },
      { role: 'editing', names: 'Maga' },
    ],
  },
];

export const baseExperiences: readonly NewExperience[] = [...trips, ...tracks];

export const baseWaypoints: readonly NewWaypoint[] = [
  {
    experienceId: 'a23baa7e-2c82-472f-9241-4f23e00c1732',
    order: 1,
    latitude: -32.212488,
    longitude: -64.736874,
    radiusMeters: 50,
  },
  {
    experienceId: 'a23baa7e-2c82-472f-9241-4f23e00c1732',
    order: 2,
    latitude: -32.21333,
    longitude: -64.736273,
    radiusMeters: 50,
  },
];

export const termsContentV2026_09_1_ES = `Sonora. Deriva poética

Al acceder y participar en una experiencia de Sonora. Deriva poética, acepto las siguientes condiciones:

1. Naturaleza de la experiencia

Sonora. Deriva poética es un proyecto artístico que propone recorridos y piezas sonoras para ser vividas de manera individual o colectiva. Su finalidad es estética, cultural y de exploración sensible del territorio.

La experiencia no constituye una actividad deportiva, terapéutica, médica ni psicológica, ni reemplaza ningún tratamiento profesional.

2. Participación voluntaria

Participo de manera libre y voluntaria, declarando que me encuentro en condiciones físicas y emocionales adecuadas para realizar el recorrido.

En cualquier momento puedo detener, pausar o abandonar la experiencia si así lo considero necesario.

3. Responsabilidad durante el recorrido

Comprendo que soy responsable de mi seguridad y de mis decisiones durante toda la experiencia.

Me comprometo a:

* respetar las normas de tránsito y convivencia;
* prestar atención permanente al entorno;
* detener la reproducción del audio cuando la situación requiera toda mi atención;
* respetar la propiedad privada, el patrimonio cultural y el ambiente;
* no ingresar a lugares restringidos o potencialmente peligrosos.

4. Riesgos

Entiendo que toda caminata o desplazamiento en espacios públicos o naturales implica riesgos propios, como desniveles, tránsito vehicular, superficies irregulares, condiciones climáticas, presencia de animales u otras situaciones imprevistas.

Asumo dichos riesgos bajo mi exclusiva responsabilidad.

Sonora. Deriva poética no será responsable por accidentes, lesiones, pérdidas, robos, daños materiales o cualquier otro perjuicio derivado de acciones, decisiones o circunstancias ocurridas durante la experiencia, salvo en aquellos casos en que la legislación aplicable establezca expresamente lo contrario.

5. Uso de la aplicación

La aplicación y sus contenidos son para uso personal.

No está permitido:

* copiar, reproducir o distribuir los audios, textos o materiales;
* modificar el contenido;
* utilizar la plataforma con fines comerciales sin autorización;
* intentar vulnerar el funcionamiento de la aplicación.

6. Propiedad intelectual

Todos los recorridos, relatos, textos, audios, música, imágenes, diseño, identidad visual y demás contenidos pertenecen a Sonora. Deriva poética o a sus respectivos autores y se encuentran protegidos por la legislación vigente sobre propiedad intelectual.

Su utilización requiere autorización previa, salvo los usos expresamente permitidos por la ley.

7. Privacidad

La aplicación podrá recopilar únicamente los datos necesarios para su funcionamiento y mejora, de acuerdo con su Política de Privacidad.

Los datos personales serán tratados con confidencialidad y no serán compartidos con terceros, salvo obligación legal o autorización expresa del usuario.

8. Geolocalización 
El usuario autoriza este uso únicamente para el funcionamiento de la experiencia y que puede revocar ese permiso desde la configuración de su dispositivo. 

9. Modificaciones

Sonora. Deriva poética podrá actualizar estos términos cuando resulte necesario. Las modificaciones regirán desde su publicación en la aplicación.

10. Aceptación

Al iniciar una experiencia mediante la aplicación, confirmo que he leído, comprendido y aceptado estos términos y condiciones, participando bajo mi propia responsabilidad.
`;

export const termsContentV2026_09_1_EN = `Sonora. Poetic Drift

By accessing and participating in a Sonora. Poetic Drift experience, I accept the following conditions:

1. Nature of the experience

Sonora. Poetic Drift is an artistic project that proposes routes and sound pieces to be experienced individually or collectively. Its purpose is aesthetic, cultural, and of sensitive exploration of the territory.

The experience does not constitute a sports, therapeutic, medical, or psychological activity, nor does it replace any professional treatment.

2. Voluntary participation

I participate freely and voluntarily, declaring that I am in adequate physical and emotional conditions to carry out the route.

At any time, I can stop, pause, or abandon the experience if I consider it necessary.

3. Responsibility during the route

I understand that I am responsible for my safety and my decisions throughout the entire experience.

I commit to:

    respecting traffic and coexistence rules;

    paying permanent attention to the surroundings;

    stopping the audio reproduction when the situation requires my full attention;

    respecting private property, cultural heritage, and the environment;

    not entering restricted or potentially dangerous places.

4. Risks

I understand that any walk or movement in public or natural spaces implies inherent risks, such as unevenness, vehicular traffic, irregular surfaces, weather conditions, presence of animals, or other unforeseen situations.

I assume said risks under my exclusive responsibility.

Sonora. Poetic Drift shall not be responsible for accidents, injuries, losses, thefts, material damages, or any other harm derived from actions, decisions, or circumstances occurring during the experience, except in those cases where applicable legislation expressly establishes otherwise.

5. Use of the application

The application and its contents are for personal use.

It is not permitted to:

    copy, reproduce, or distribute the audios, texts, or materials;

    modify the content;

    use the platform for commercial purposes without authorization;

    attempt to breach the functioning of the application.

6. Intellectual property

All routes, stories, texts, audios, music, images, design, visual identity, and other contents belong to Sonora. Poetic Drift or to their respective authors and are protected by current legislation on intellectual property.

Their use requires prior authorization, except for uses expressly permitted by law.

7. Privacy

The application may collect solely the data necessary for its operation and improvement, in accordance with its Privacy Policy.

Personal data will be treated confidentially and will not be shared with third parties, barring legal obligation or express authorization from the user.

8. Geolocation
The user authorizes this use solely for the functioning of the experience and may revoke this permission from their device settings.

9. Modifications

Sonora. Poetic Drift may update these terms when necessary. The modifications shall govern from their publication in the application.

10. Acceptance

By initiating an experience through the application, I confirm that I have read, understood, and accepted these terms and conditions, participating under my own responsibility.
`;

export const termsContentV2026_09_1 = termsContentV2026_09_1_ES;

export const baseTerms: readonly NewTermsVersion[] = [
  {
    version: '2026.09.1',
    lang: 'es',
    title: 'Términos y condiciones de participación',
    content: termsContentV2026_09_1_ES,
    contentHash: await sha256(termsContentV2026_09_1_ES),
    publishedAt: new Date('2026-09-13T00:00:00.000Z'),
  },
  {
    version: '2026.09.1',
    lang: 'en',
    title: 'Terms and Conditions of Use',
    content: termsContentV2026_09_1_EN,
    contentHash: await sha256(termsContentV2026_09_1_EN),
    publishedAt: new Date('2026-09-13T00:00:00.000Z'),
  },
];

export async function seedTerms(db: DbClient, terms: readonly NewTermsVersion[]): Promise<void> {
  logger.info('Seeding terms versions...');
  for (const term of terms) {
    await db
      .insert(termsVersionsTable)
      .values(term)
      .onConflictDoNothing({
        target: [termsVersionsTable.version, termsVersionsTable.lang],
      });
  }
}
