import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';

// ---------------------------------------------------------------------------
// Mock modules required by HomeAudioPlayer (now rendered in index.tsx)
// ---------------------------------------------------------------------------

jest.mock('expo-audio', () => ({
  useAudioPlayer: jest.fn(),
  useAudioPlayerStatus: jest.fn(() => ({})),
  setAudioModeAsync: jest.fn(() => Promise.resolve()),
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

jest.mock('@/data/experiences', () => ({
  getAllTracks: jest.fn(() => [
    {
      id: 'umepay-bosque',
      title: 'Umepay Bosque Antiguo',
      description: 'A meditative walk through the ancient forest.',
      durationSeconds: 2700,
      startCoordinates: { latitude: -32.212, longitude: -64.738 },
      audioRemoteUrl: 'https://example.com/audio.mp3',
    },
  ]),
  fetchExperiences: jest.fn().mockResolvedValue([]),
  isPlayableExperience: jest.fn(() => false),
  INSTRUCTIONS_SLUG: 'instructions',
  INSTRUCTIONS_FALLBACK_TRACK_ID: 'instructions',
}));

const mockPush = jest.fn();
const MockLink = ({ children, testID, ...props }: Record<string, unknown>) =>
  React.createElement(
    'TouchableOpacity',
    { testID, onPress: () => mockPush(props.href as string) },
    children as React.ReactNode,
  );
jest.mock('expo-router', () => ({
  Link: MockLink,
  useRouter: () => ({ push: mockPush }),
  useFocusEffect: jest.fn(),
}));

jest.mock('@/hooks/use-translation', () => ({
  useAppTranslation: () => ({ t: (k: string) => k }),
}));

const mockOpenInstagramProfile = jest.fn();
jest.mock('@/utils/social', () => ({
  openInstagramProfile: (...args: unknown[]) => mockOpenInstagramProfile(...args),
  sanitizeInstagramHandle: (h: string) => h.replace(/^@/, ''),
}));

let mockHiddenSections: string[] = [];

jest.mock('@/store/remote-config-store', () => {
  const { DEFAULT_REMOTE_CONFIG } = jest.requireActual('@sonora/shared');
  return {
    useRemoteConfigStore: jest.fn((selector?: (s: unknown) => unknown) => {
      const state = {
        config: {
          ...DEFAULT_REMOTE_CONFIG,
          home: { hiddenSections: mockHiddenSections },
        },
      };
      return selector ? selector(state) : state;
    }),
  };
});

jest.mock('expo-symbols', () => ({
  SymbolView: 'SymbolView',
}));

import HomeScreen, { SHOW_LOCAL_MESSAGES } from '@/app/(tabs)/index';
import { HOME_THEME_KEYS } from '@/constants/home-sections';
import { RuntimeColors, THEME_CARD_BG_COLOR_KEYS } from '@/constants/theme';

describe('Home screen (Redesigned)', () => {
  beforeEach(() => {
    mockHiddenSections = [];
  });

  it('renders home layout elements and menu items', async () => {
    const { getByText, getByTestId, queryByText, queryByTestId } = await render(<HomeScreen />);

    expect(getByText('home.title')).toBeTruthy();
    expect(getByText('home.poetic')).toBeTruthy();
    expect(getByText('experiences.types.trip')).toBeTruthy();
    expect(getByText('experiences.types.track')).toBeTruthy();

    expect(queryByTestId('home-audio-player')).toBeNull();
    expect(getByTestId('explore-routes-menu')).toBeTruthy();
    expect(getByTestId('explore-tracks-menu')).toBeTruthy();

    if (SHOW_LOCAL_MESSAGES) {
      expect(getByText('home.localMessages')).toBeTruthy();
      expect(getByTestId('local-messages-menu')).toBeTruthy();
    } else {
      expect(queryByText('home.localMessages')).toBeNull();
      expect(queryByTestId('local-messages-menu')).toBeNull();
    }
  });

  it('renders one card per home theme and navigates to its theme list', async () => {
    const { findByTestId, findByText } = await render(<HomeScreen />);

    for (const themeKey of HOME_THEME_KEYS) {
      expect(await findByText(`experiences.categories.${themeKey}`)).toBeTruthy();
      expect(await findByTestId(`explore-theme-${themeKey}-menu`)).toBeTruthy();
      expect((await findByTestId(`explore-theme-${themeKey}-menu`)).props.accessibilityRole).toBe(
        'button',
      );
    }

    mockPush.mockClear();
    await fireEvent.press(await findByTestId('explore-theme-somos-raices-menu'));
    expect(mockPush).toHaveBeenCalledWith('/theme/somos-raices');

    mockPush.mockClear();
    await fireEvent.press(await findByTestId('explore-theme-umepay-archivos-menu'));
    expect(mockPush).toHaveBeenCalledWith('/theme/umepay-archivos');
  });

  it('paints each theme card with its own palette colour', async () => {
    const { getByTestId } = await render(<HomeScreen />);

    for (const themeKey of HOME_THEME_KEYS) {
      const paletteKey = THEME_CARD_BG_COLOR_KEYS[themeKey];

      expect(getByTestId(`explore-theme-${themeKey}-menu`)).toHaveStyle({
        backgroundColor: RuntimeColors.light[paletteKey],
      });
    }
  });

  it('hides the sections the server lists, and keeps the rest', async () => {
    mockHiddenSections = ['theme-somos-raices'];

    const { queryByTestId, getByTestId } = await render(<HomeScreen />);

    expect(queryByTestId('explore-theme-somos-raices-menu')).toBeNull();
    expect(getByTestId('explore-theme-umepay-archivos-menu')).toBeTruthy();
    expect(getByTestId('explore-routes-menu')).toBeTruthy();
    expect(getByTestId('explore-tracks-menu')).toBeTruthy();
  });

  it('renders without crashing', async () => {
    const { toJSON } = await render(<HomeScreen />);

    expect(toJSON()).not.toBeNull();
  });

  it('renders centered instagram link and handles press', async () => {
    const { getByTestId } = await render(<HomeScreen />);
    const link = getByTestId('home-instagram-link');
    expect(link).toBeTruthy();

    fireEvent.press(link);
    expect(mockOpenInstagramProfile).toHaveBeenCalledWith('sonora.derivapoetica');
  });
});
