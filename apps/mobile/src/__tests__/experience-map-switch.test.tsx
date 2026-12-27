import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { act, fireEvent, render, type RenderResult } from '@testing-library/react-native';
import type { ReactElement } from 'react';

import type { MapDocument, MapLayerSelection } from '@sonora/shared';

import type { MapReferencePress } from '@/components/map/map-view.types';
import ExperienceMapSwitch from '@/components/map/experience-map-switch';
import { useMapLayerOverridesStore } from '@/components/map/map-layer-overrides-store';
import TripDetailView from '@/components/trip-detail-view';
import type { TrackExperience, TripExperience } from '@/data/experiences';

// Recorders for the two renderers the switch can mount. The names start with
// `mock` because the jest.mock factories are hoisted above the declarations.
const mockExperienceMapProps: Record<string, unknown>[] = [];
/**
 * Whether the renderer double draws the caller's slots.
 *
 * The real renderer draws them only once the card has pixels, so a test that takes that
 * away is a test of a card that is not drawing: whatever the switch handed over must not
 * reach the screen.
 */
let mockRendersToolbar = true;
jest.mock('@/components/map/experience-map', () => ({
  __esModule: true,
  default: (props: Record<string, unknown>) => {
    mockExperienceMapProps.push(props);
    return mockRendersToolbar ? ((props.toolbar as ReactElement | null) ?? null) : null;
  },
}));

const mockTrackDetailMapProps: Record<string, unknown>[] = [];
jest.mock('@/components/track-detail-map', () => ({
  __esModule: true,
  default: (props: Record<string, unknown>) => {
    mockTrackDetailMapProps.push(props);
    return null;
  },
}));

// ---------------------------------------------------------------------------
// TripDetailView dependencies (mirrors the geofence-gate suite).
// ---------------------------------------------------------------------------
let mockPurchaseState = {
  status: 'purchased',
  free: false,
  price: 15000,
  purchaseId: 'p-1',
  error: null as string | null,
  paying: false,
  restoring: false,
  polling: false,
};
jest.mock('@/hooks/use-purchase', () => ({
  usePurchase: () => [
    mockPurchaseState,
    { pay: jest.fn(), restore: jest.fn(), refresh: jest.fn(), checkStatus: jest.fn() },
  ],
}));

const mockGeofenceState = {
  isNearStart: false,
  gpsAccuracy: 12,
  gpsStatus: 'ready',
  distanceMeters: 250,
  requiredRadiusMeters: 50,
  userCoordinates: { latitude: -34.61, longitude: -58.39 } as {
    latitude: number;
    longitude: number;
  } | null,
  errorMsg: null as string | null,
};
jest.mock('@/hooks/use-offline-geofence', () => ({
  useOfflineGeofence: () => mockGeofenceState,
}));

jest.mock('@/hooks/use-track-download', () => ({
  useTrackDownload: () => ({
    status: 'idle',
    progress: 0,
    localAudioUri: null,
    errorMsg: null,
    startDownload: jest.fn(),
    deleteTrackLocal: jest.fn(),
  }),
}));

jest.mock('@/hooks/use-immersion-player', () => ({
  useImmersionPlayer: () => ({
    status: 'idle',
    positionMs: 0,
    durationMs: 0,
    errorMsg: null,
    play: jest.fn(),
    pause: jest.fn(),
    stop: jest.fn(),
    seekTo: jest.fn(),
  }),
}));

jest.mock('@/hooks/use-audio-rewind', () => ({ useAudioRewind: () => jest.fn() }));
jest.mock('@/hooks/use-confirm', () => ({
  useConfirm: () => ({ confirm: jest.fn().mockResolvedValue(true), component: null }),
}));
jest.mock('@/hooks/use-feedback-submit', () => ({
  useFeedbackSubmit: () => ({
    submitFeedback: jest.fn(),
    dismissFeedback: jest.fn(),
    feedbackError: null,
    feedbackStatus: undefined,
  }),
}));
jest.mock('@/hooks/use-feedback-trigger', () => ({
  useFeedbackTrigger: () => ({ showFeedback: false, dismiss: jest.fn() }),
}));
jest.mock('@/hooks/use-theme-colors', () => ({
  useThemeColors: () => ({
    homeExploreRoutesBg: '#ffffff',
    border: '#d4d4d8',
    homeCardText: '#18181b',
    homeCardSubtext: '#71717a',
    background: '#ffffff',
    text: '#000000',
  }),
}));
jest.mock('@/store/remote-config-store', () => {
  const { DEFAULT_REMOTE_CONFIG } = jest.requireActual('@sonora/shared');
  // A faithful double: every consumer of the store sees a whole payload, so a block added
  // to the config later reads its compiled default instead of `undefined`.
  return {
    useRemoteConfigStore: (selector: (state: unknown) => unknown) =>
      selector({
        config: {
          ...DEFAULT_REMOTE_CONFIG,
          geofence: { ...DEFAULT_REMOTE_CONFIG.geofence, bypassGeofence: false },
          map: undefined,
        },
      }),
  };
});
jest.mock('@/services/payment-client', () => ({ PaymentClient: { logAccess: jest.fn() } }));
jest.mock('@/storage/app-storage', () => ({ getUserEmail: jest.fn().mockResolvedValue(null) }));
jest.mock('@/components/feedback-form', () => ({ __esModule: true, default: () => null }));

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------
const source = { archiveUrl: 'https://api.example/media/public/tiles/x/v1.pmtiles' };
const userCoordinates = { latitude: -34.61, longitude: -58.39 };

const track: TrackExperience = {
  id: 'track-1',
  slug: 'sendero-uno',
  title: 'Sendero',
  description: '',
  themeKey: 'birds',
  durationSeconds: 900,
  latitude: -32.211913,
  longitude: -64.73809,
  free: true,
  price: null,
  imageUrl:
    'https://api.example/media/public/experiences/covers/tracks-pajaros-chiricotes-cover.jpg',
  format: 'track',
  audioUrl: null,
  geoMode: 'unrestricted',
  radiusMeters: null,
};

const trip: TripExperience = {
  id: 'trip-1',
  slug: 'la-deriva',
  title: 'La Deriva',
  description: 'Una deriva por la ciudad',
  themeKey: 'urban',
  durationSeconds: 900,
  latitude: -34.6037,
  longitude: -58.3816,
  free: false,
  price: 15000,
  currency: 'ARS',
  imageUrl: 'https://api.example/media/public/experiences/covers/trips-deriva-centro-cover.jpg',
  format: 'trip',
  audioUrl: null,
  geoMode: 'formatDefaultRadius',
  radiusMeters: null,
  waypoints: [
    {
      id: 'w1',
      experienceId: 'trip-1',
      order: 1,
      latitude: -34.6038,
      longitude: -58.3817,
      radiusMeters: 50,
    },
    {
      id: 'w2',
      experienceId: 'trip-1',
      order: 2,
      latitude: -34.6039,
      longitude: -58.3818,
      radiusMeters: 50,
    },
  ],
  mapDocuments: [
    {
      key: 'referencias',
      scope: 'experience',
      collection: { type: 'FeatureCollection', features: [] },
    },
  ],
};

// A drawn card is the default: one test removes the renderer's slots, and every test
// after it must be handed them back.
beforeEach(() => {
  mockRendersToolbar = true;
});

describe('ExperienceMapSwitch', () => {
  beforeEach(() => {
    mockExperienceMapProps.length = 0;
    mockTrackDetailMapProps.length = 0;
    // The layer choices live in module state for the whole app run, so one test's
    // toggles would otherwise be the next test's starting point.
    useMapLayerOverridesStore.getState().reset();
  });

  it('draws the itinerary plus the experience documents with the maplibre renderer', async () => {
    await render(
      <ExperienceMapSwitch
        renderer="maplibre"
        source={source}
        experience={trip}
        userCoordinates={userCoordinates}
      />,
    );

    expect(mockTrackDetailMapProps).toHaveLength(0);
    expect(mockExperienceMapProps).toHaveLength(1);
    const props = mockExperienceMapProps[0];
    const overlays = props.overlays as MapDocument[];

    expect(overlays.map((overlay) => overlay.key)).toEqual(['itinerary', 'referencias']);
    expect(props.source).toBe(source);
    // The labels are the switch's own state, so a fresh map draws them.
    expect(props.showLabels).toBe(true);
    expect(props.userCoordinates).toEqual(userCoordinates);

    const features = overlays[0].collection.features;
    // origin + two waypoints. The walker is not a stop of the walk: the renderer draws it
    // from `userCoordinates`, and encoding it here as well drew the same person twice.
    expect(features.filter((feature) => feature.geometry.type === 'Point')).toHaveLength(3);
    expect(features.some((feature) => feature.properties.labelKey === 'map.userLocation')).toBe(
      false,
    );
    const line = features.find((feature) => feature.geometry.type === 'LineString');
    expect(line?.geometry.coordinates).toEqual([
      [-58.3816, -34.6037],
      [-58.3817, -34.6038],
      [-58.3818, -34.6039],
    ]);
  });

  it('hands the walker position over for a track as well as for a trip', async () => {
    // Both formats draw through this switch, so the position is forwarded once, here, and
    // drawn once, by the renderer: no type is left without it.
    await render(
      <ExperienceMapSwitch
        renderer="maplibre"
        source={source}
        experience={track}
        userCoordinates={userCoordinates}
      />,
    );

    expect(mockExperienceMapProps).toHaveLength(1);
    expect(mockExperienceMapProps[0].userCoordinates).toEqual(userCoordinates);
    expect(
      (mockExperienceMapProps[0].overlays as MapDocument[])[0].collection.features.some(
        (feature) => feature.properties.labelKey === 'map.userLocation',
      ),
    ).toBe(false);
  });

  it('forwards the experience geo data to the leaflet renderer', async () => {
    await render(
      <ExperienceMapSwitch
        renderer="leaflet"
        source={source}
        experience={trip}
        userCoordinates={userCoordinates}
      />,
    );

    expect(mockExperienceMapProps).toHaveLength(0);
    expect(mockTrackDetailMapProps).toHaveLength(1);
    expect(mockTrackDetailMapProps[0]).toMatchObject({
      latitude: -34.6037,
      longitude: -58.3816,
      userLatitude: -34.61,
      userLongitude: -58.39,
      showLabels: true,
    });
    expect(mockTrackDetailMapProps[0].waypoints).toHaveLength(2);
  });

  it('draws only the origin for a track with no waypoints', async () => {
    await render(<ExperienceMapSwitch renderer="maplibre" source={source} experience={track} />);

    const overlays = mockExperienceMapProps[0].overlays as MapDocument[];
    const features = overlays[0].collection.features;

    expect(features.filter((feature) => feature.geometry.type === 'Point')).toHaveLength(1);
    expect(features.some((feature) => feature.geometry.type === 'LineString')).toBe(false);
  });

  // The labels control is the switch's, not the screen's, and there is one
  // presentation: the map a trip mounts and the map a track mounts are the same
  // component with the same control, so neither can drift from the other.
  it('renders exactly one labels control', async () => {
    const view = await render(
      <ExperienceMapSwitch renderer="leaflet" source={source} experience={trip} />,
    );

    expect(view.getAllByTestId('toggle-map-labels')).toHaveLength(1);
  });

  it('flips the labels handed to the renderer', async () => {
    const view = await render(
      <ExperienceMapSwitch renderer="leaflet" source={source} experience={trip} />,
    );

    expect(mockTrackDetailMapProps[0].showLabels).toBe(true);

    await fireEvent.press(view.getByTestId('toggle-map-labels'));
    expect(mockTrackDetailMapProps[mockTrackDetailMapProps.length - 1].showLabels).toBe(false);

    await fireEvent.press(view.getByTestId('toggle-map-labels'));
    expect(mockTrackDetailMapProps[mockTrackDetailMapProps.length - 1].showLabels).toBe(true);
  });

  it('flips the labels handed to the maplibre renderer too', async () => {
    const view = await render(
      <ExperienceMapSwitch renderer="maplibre" source={source} experience={trip} />,
    );

    expect(mockExperienceMapProps[0].showLabels).toBe(true);

    await fireEvent.press(view.getByTestId('toggle-map-labels'));
    expect(mockExperienceMapProps[mockExperienceMapProps.length - 1].showLabels).toBe(false);

    await fireEvent.press(view.getByTestId('toggle-map-labels'));
    expect(mockExperienceMapProps[mockExperienceMapProps.length - 1].showLabels).toBe(true);
  });

  // The layer control is the payload's to offer and the switch's to own: the switch
  // resolves the selection the renderer applies, so the toggle lives here.
  it('offers the layer control only when the payload asks for it', async () => {
    const layers = [{ id: 'water', defaultVisible: false }];

    const withoutControl = await render(
      <ExperienceMapSwitch renderer="maplibre" source={{ ...source, layers }} experience={trip} />,
    );
    expect(withoutControl.queryByTestId('map-layers-control')).toBeNull();

    const withControl = await render(
      <ExperienceMapSwitch
        renderer="maplibre"
        source={{ ...source, layers, showLayersControl: true }}
        experience={trip}
      />,
    );
    expect(withControl.queryByTestId('map-layers-control')).toBeTruthy();
  });

  // The sheet names the map it is describing, so it rides in the slot the renderer draws
  // only once the card has pixels. Both cases below are about that placement: the control
  // travels with the drawn map, and a card that draws nothing leaves no control behind.
  it('draws the layer sheet through the renderer slot, over a drawn card', async () => {
    const view = await render(
      <ExperienceMapSwitch
        renderer="maplibre"
        source={{
          ...source,
          layers: [{ id: 'water', defaultVisible: false }],
          showLayersControl: true,
          archiveVersion: 'v7',
          archiveBytes: 908_000,
        }}
        experience={trip}
      />,
    );

    // The control is the toolbar the renderer was handed, not a sibling of the map.
    expect(mockExperienceMapProps[0].toolbar).toBeTruthy();

    // It opens from there, and the line names the archive this map draws.
    await fireEvent.press(view.getByTestId('map-layers-control'));
    expect(view.getByTestId('map-layer-row-water')).toBeTruthy();
    expect(view.getByTestId('map-layers-loaded-map')).toHaveTextContent(/^map\.layers\.loadedMap$/);
  });

  it('draws no layer control when the renderer draws no toolbar', async () => {
    // The renderer withholds its slots while there is no card to draw them over, and the
    // sheet follows them: nothing names an archive during a download or after an error.
    mockRendersToolbar = false;

    const view = await render(
      <ExperienceMapSwitch
        renderer="maplibre"
        source={{
          ...source,
          layers: [{ id: 'water', defaultVisible: false }],
          showLayersControl: true,
          archiveVersion: 'v7',
          archiveBytes: 908_000,
        }}
        experience={trip}
      />,
    );

    expect(view.queryByTestId('map-layers-control')).toBeNull();
    expect(view.queryByTestId('map-layers-loaded-map')).toBeNull();
  });

  it('draws no layer control on the frozen leaflet renderer, which can toggle no group', async () => {
    const view = await render(
      <ExperienceMapSwitch
        renderer="leaflet"
        source={{
          ...source,
          layers: [{ id: 'water', defaultVisible: false }],
          showLayersControl: true,
        }}
        experience={trip}
      />,
    );

    expect(view.queryByTestId('map-layers-control')).toBeNull();
  });

  it('seeds the selection from the payload and toggles one row into it', async () => {
    const view = await render(
      <ExperienceMapSwitch
        renderer="maplibre"
        source={{
          ...source,
          layers: [{ id: 'water', defaultVisible: false }],
          showLayersControl: true,
        }}
        experience={trip}
      />,
    );
    const handed = () =>
      mockExperienceMapProps[mockExperienceMapProps.length - 1]
        .layerSelection as MapLayerSelection[];

    // The payload names water once; every other group is silent and draws.
    expect(handed()).toEqual(
      expect.arrayContaining([
        { id: 'water', visible: false, declared: true },
        { id: 'roads', visible: true, declared: false },
      ]),
    );

    await fireEvent.press(view.getByTestId('map-layers-control'));
    await fireEvent.press(view.getByTestId('map-layer-row-water'));

    // Only the toggled entry flips, and the walker naming it is what declares it.
    expect(handed().find((entry) => entry.id === 'water')).toEqual({
      id: 'water',
      visible: true,
      declared: true,
    });

    await fireEvent.press(view.getByTestId('map-layer-row-roads'));
    expect(handed().find((entry) => entry.id === 'roads')).toEqual({
      id: 'roads',
      visible: false,
      declared: true,
    });
  });

  it('carries the testID it was given on the surface wrapper', async () => {
    const view = await render(
      <ExperienceMapSwitch
        renderer="leaflet"
        source={source}
        experience={trip}
        testID="track-detail-map"
      />,
    );

    expect(view.getByTestId('track-detail-map')).toBeTruthy();
  });

  it('bleeds to the card edge by cancelling exactly the card gutter', () => {
    // The map has no strip of card around it, which means the surface nulls the card's
    // horizontal padding — the number one file cannot drift from the number in the
    // other. The rendered View does not expose className, so the rule is read from the
    // source, the way the module-state guard reads it.
    const source_ = readFileSync(
      join(__dirname, '../components/map/experience-map-switch.tsx'),
      'utf8',
    );
    // The whole number, not one digit: a gutter of px-10 has to cancel as -mx-10.
    const gutter = /MAP_CARD_GUTTER_CLASS = 'px-(\d+)'/.exec(source_)?.[1];
    const bleed = /MAP_SURFACE_BLEED_CLASS = '-mx-(\d+)'/.exec(source_)?.[1];
    const surface = /const SURFACE_CLASS = `([^`]+)`/.exec(source_)?.[1] ?? '';

    const bleedClass = /MAP_SURFACE_BLEED_CLASS = '([^']+)'/.exec(source_)?.[1];

    expect(gutter).toBeDefined();
    expect(bleed).toBe(gutter);
    // The surface carries the same class as a static literal, because NativeWind only
    // generates a utility it can read; this is what keeps that literal honest.
    expect(bleedClass).toBe(`-mx-${gutter}`);
    expect(surface).toContain(String(bleedClass));
    // And it owns its height, so two screens cannot give the map two boxes.
    expect(surface).toContain('h-80');
    // A width of 100% does not stretch under a negative margin: it shifts the box and
    // leaves a strip of card on the right, which web showed and native did not.
    expect(surface).not.toContain('w-full');
    // No vertical negative margin: the card's vertical padding is not cancelled.
    expect(surface).not.toContain('-my-');
  });

  it('has both detail cards read the same gutter the map cancels', () => {
    for (const view of ['trip-detail-view.tsx', 'track-detail-view.tsx']) {
      const source_ = readFileSync(join(__dirname, `../components/${view}`), 'utf8');
      expect(source_).toContain('${MAP_CARD_GUTTER_CLASS}');
      // A literal padding next to the constant is how the two drifted apart before.
      expect(source_).not.toMatch(/rounded-\[24px\][^`]*\bpx-\d/);
    }
  });

  it('gives the map the whole box it just defined', async () => {
    await render(<ExperienceMapSwitch renderer="maplibre" source={source} experience={trip} />);

    expect(mockExperienceMapProps[0].className).toBe('h-full w-full');
  });
});

/**
 * `T7`: the walker's layer choice outlives the map, and dies with the app run.
 *
 * Every assertion here is made through the switch and its control — a row's state
 * and the selection the renderer is handed, which is what the style is drawn from
 * — and never by reading the store's own object, because the store is a means and
 * the choice the walker sees is the contract.
 */
describe('ExperienceMapSwitch layer choice across mounts', () => {
  const LAYERS = [{ id: 'water', defaultVisible: true }];

  const layersSource = (layers: { id: string; defaultVisible: boolean }[]) => ({
    ...source,
    layers,
    showLayersControl: true,
  });

  /** The selection the map is drawn from, as the last render handed it over. */
  const handedSelection = () =>
    mockExperienceMapProps[mockExperienceMapProps.length - 1].layerSelection as MapLayerSelection[];

  const handed = (id: string) => handedSelection().find((entry) => entry.id === id);

  /**
   * Leaving the screen: the whole tree, and every bit of React state in it, goes away.
   *
   * The unmount is wrapped in `act` because the sheet is a `react-native` `Modal`: an
   * unmount outside an act scope leaves the harness's act queue open, and the next
   * mount's sheet would never open. That is a test-harness detail, not something the
   * app can see — the device unmounts the screen for real.
   */
  const leaveScreen = async (view: RenderResult) => {
    await act(async () => {
      view.unmount();
    });
  };

  beforeEach(() => {
    mockExperienceMapProps.length = 0;
    mockTrackDetailMapProps.length = 0;
    // What a new app run starts from: the store is module memory, so a fresh run
    // (and this suite's next test) finds it empty.
    useMapLayerOverridesStore.getState().reset();
  });

  it("keeps the walker's choice when the map is unmounted and mounted again", async () => {
    const first = await render(
      <ExperienceMapSwitch renderer="maplibre" source={layersSource(LAYERS)} experience={trip} />,
    );
    await fireEvent.press(first.getByTestId('map-layers-control'));
    await fireEvent.press(first.getByTestId('map-layer-row-water'));
    expect(handed('water')).toEqual({ id: 'water', visible: false, declared: true });

    // Leaving the screen: the switch, and every bit of React state in it, goes away.
    await leaveScreen(first);

    // Coming back, with the same payload: hiding water was a decision about the map
    // the walker is looking at, not about this mount of it.
    const second = await render(
      <ExperienceMapSwitch renderer="maplibre" source={layersSource(LAYERS)} experience={trip} />,
    );
    await fireEvent.press(second.getByTestId('map-layers-control'));

    expect(second.getByTestId('map-layer-row-water')).not.toBeChecked();
    // The style is drawn from this selection, so the row and the map agree.
    expect(handed('water')).toEqual({ id: 'water', visible: false, declared: true });
  });

  it('forgets the choice when the app starts again, and the payload decides', async () => {
    const first = await render(
      <ExperienceMapSwitch renderer="maplibre" source={layersSource(LAYERS)} experience={trip} />,
    );
    await fireEvent.press(first.getByTestId('map-layers-control'));
    await fireEvent.press(first.getByTestId('map-layer-row-water'));
    expect(handed('water')).toEqual({ id: 'water', visible: false, declared: true });
    await leaveScreen(first);

    // A new app run: the module is evaluated again, so nothing the walker chose in
    // the previous run survives — the payload loaded at launch is the whole truth.
    useMapLayerOverridesStore.getState().reset();

    const second = await render(
      <ExperienceMapSwitch renderer="maplibre" source={layersSource(LAYERS)} experience={trip} />,
    );
    await fireEvent.press(second.getByTestId('map-layers-control'));

    // The same payload that said "water is visible" is obeyed again.
    expect(second.getByTestId('map-layer-row-water')).toBeChecked();
    expect(handed('water')).toEqual({ id: 'water', visible: true, declared: true });
  });

  it('leaves every untouched group to the payload, even after a remount', async () => {
    const first = await render(
      <ExperienceMapSwitch
        renderer="maplibre"
        source={layersSource([
          { id: 'water', defaultVisible: false },
          { id: 'roads', defaultVisible: true },
        ])}
        experience={trip}
      />,
    );
    await fireEvent.press(first.getByTestId('map-layers-control'));
    await fireEvent.press(first.getByTestId('map-layer-row-roads'));
    expect(handed('roads')).toEqual({ id: 'roads', visible: false, declared: true });
    await leaveScreen(first);

    // The payload changed while the walker was away: water is asked for now. The
    // walker never spoke about water, so the payload's word is the one that counts.
    const second = await render(
      <ExperienceMapSwitch
        renderer="maplibre"
        source={layersSource([
          { id: 'water', defaultVisible: true },
          { id: 'roads', defaultVisible: true },
        ])}
        experience={trip}
      />,
    );
    await fireEvent.press(second.getByTestId('map-layers-control'));

    expect(second.getByTestId('map-layer-row-water')).toBeChecked();
    expect(handed('water')).toEqual({ id: 'water', visible: true, declared: true });

    // And the one group the walker did name still rides on top of the fresh payload.
    expect(second.getByTestId('map-layer-row-roads')).not.toBeChecked();
    expect(handed('roads')).toEqual({ id: 'roads', visible: false, declared: true });
  });
});

describe('TripDetailView map', () => {
  beforeEach(() => {
    mockExperienceMapProps.length = 0;
    mockTrackDetailMapProps.length = 0;
    mockGeofenceState.userCoordinates = { latitude: -34.61, longitude: -58.39 };
    useMapLayerOverridesStore.getState().reset();
  });

  it('mounts the switch with the trip waypoints and keeps the labels toggle', async () => {
    const view = await render(<TripDetailView track={trip} showGPSDetails={false} />);

    expect(mockTrackDetailMapProps).toHaveLength(1);
    expect(mockTrackDetailMapProps[0].waypoints).toHaveLength(2);
    expect(mockTrackDetailMapProps[0].showLabels).toBe(true);
    // The Leaflet map gets the walker position so it can draw and fit it.
    expect(mockTrackDetailMapProps[0].userLatitude).toBe(-34.61);

    const toggle = view.getByTestId('toggle-map-labels');
    await fireEvent.press(toggle);

    const last = mockTrackDetailMapProps[mockTrackDetailMapProps.length - 1];
    expect(last.showLabels).toBe(false);
  });

  it('opens the reference card when the map reports a tap on a reference', async () => {
    const view = await render(
      <ExperienceMapSwitch renderer="maplibre" source={source} experience={trip} />,
    );

    expect(view.queryByTestId('reference-card')).toBeNull();

    const onFeaturePress = mockExperienceMapProps[0].onFeaturePress as (
      reference: MapReferencePress,
    ) => void;
    await act(async () => {
      onFeaturePress({
        documentKey: 'referencias',
        labelText: 'Centro Umepay',
        // Cards need content, not just a label (D8): a label-only feature is
        // drawing, so this fixture carries the description a real one has.
        descriptionKey: 'map.centroUmepay.description',
      });
    });

    expect(view.getByTestId('reference-card')).toBeTruthy();
    expect(view.getByText('Centro Umepay')).toBeTruthy();
  });

  it('closes the card when it is dismissed and reopens it with the next tapped reference', async () => {
    const view = await render(
      <ExperienceMapSwitch renderer="maplibre" source={source} experience={trip} />,
    );

    const onFeaturePress = mockExperienceMapProps[0].onFeaturePress as (
      reference: MapReferencePress,
    ) => void;
    await act(async () => {
      onFeaturePress({
        documentKey: 'referencias',
        labelText: 'Centro Umepay',
        descriptionKey: 'map.centroUmepay.description',
      });
    });

    expect(view.getByTestId('reference-card')).toBeTruthy();
    expect(view.getByText('Centro Umepay')).toBeTruthy();

    await fireEvent.press(view.getByTestId('bottom-modal-dismiss-button'));

    // Dismissing must clear the switch's state, not just hide the shell.
    expect(view.queryByTestId('reference-card')).toBeNull();
    expect(view.queryByText('Centro Umepay')).toBeNull();

    await act(async () => {
      onFeaturePress({
        documentKey: 'referencias',
        labelText: 'Taller',
        descriptionKey: 'map.taller.description',
      });
    });

    // A later tap opens the card again, showing the new reference and only it.
    expect(view.getByTestId('reference-card')).toBeTruthy();
    expect(view.getByText('Taller')).toBeTruthy();
    expect(view.queryByText('Centro Umepay')).toBeNull();
  });

  it('ignores a tap on the itinerary, which is drawing and not a reference', async () => {
    const view = await render(
      <ExperienceMapSwitch renderer="maplibre" source={source} experience={trip} />,
    );

    const onFeaturePress = mockExperienceMapProps[0].onFeaturePress as (
      reference: MapReferencePress,
    ) => void;
    await act(async () => {
      // The itinerary document carries a label and nothing else, so this press
      // also carries real card content: with a description in place the card's
      // own content rule would open it, and only the switch guard keeps it shut.
      onFeaturePress({
        documentKey: 'itinerary',
        labelText: 'Pt 1',
        labelKey: 'map.point',
        descriptionKey: 'map.centroUmepay.description',
      });
    });

    expect(view.queryByTestId('reference-card')).toBeNull();
  });
});
