import ThemeScreen from '@/app/theme/[key]';
import { RuntimeColors } from '@/constants/theme';
import { fireEvent, render, waitFor } from '@testing-library/react-native';

const mockThemes = [
  {
    key: 'somos-raices',
    labelKey: 'experiences.categories.somos-raices',
    order: 5,
    backgroundImageUrl: 'https://api.example/media/public/themes/somos-raices-background.jpg',
  },
  { key: 'umepay-archivos', labelKey: 'experiences.categories.umepay-archivos', order: 6 },
];

const mockExperiences = [
  {
    id: '1a2b3c4d-5e6f-7a8b-9c0d-1e2f3a4b5c6d',
    slug: 'raices-del-valle',
    title: 'Raíces del valle',
    description: 'Paisaje sonoro',
    format: 'track',
    themeKey: 'somos-raices',
    audioUrl: 'https://example.com/raices.mp3',
    durationSeconds: 240,
    latitude: -32.2115,
    longitude: -64.7385,
    imageUrl: 'https://api.example/media/public/experiences/covers/tacuarita-azul.jpg',
  },
  {
    id: '2a3b4c5d-6e7f-8a9b-0c1d-2e3f4a5b6c7d',
    slug: 'archivo-umepay',
    title: 'Archivo Umepay',
    description: 'Registro de campo',
    format: 'track',
    themeKey: 'umepay-archivos',
    audioUrl: 'https://example.com/umepay.mp3',
    durationSeconds: 420,
    latitude: -32.212,
    longitude: -64.739,
    imageUrl: 'https://api.example/media/public/experiences/covers/el-arroyo.jpg',
  },
];

let mockParams: Record<string, string> = { key: 'somos-raices' };
const mockBack = jest.fn();
const mockReplace = jest.fn();
let mockCanGoBack = true;
let mockStackOptions: { headerLeft?: () => React.ReactElement } = {};

jest.mock('expo-router', () => ({
  Stack: {
    Screen: ({ options }: { options: typeof mockStackOptions }) => {
      mockStackOptions = options;
      return null;
    },
  },
  useRouter: () => ({
    push: jest.fn(),
    back: mockBack,
    replace: mockReplace,
    canGoBack: () => mockCanGoBack,
  }),
  useLocalSearchParams: () => mockParams,
  useFocusEffect: jest.fn(),
}));

jest.mock('@/data/experiences', () => ({
  EXPERIENCE_FORMATS: ['track', 'trip', 'general-feedback'] as const,
  USER_EXPERIENCE_FORMATS: ['track', 'trip'] as const,
  fetchThemes: jest.fn(() => Promise.resolve(mockThemes)),
  fetchExperiences: jest.fn(() => Promise.resolve(mockExperiences)),
}));

jest.mock('@/hooks/use-translation', () => ({
  useAppTranslation: () => ({
    t: (key: string) => {
      const translations: Record<string, string> = {
        'experiences.categories.all': 'All',
        'experiences.categories.somos-raices': 'Somos raíces',
        'experiences.categories.umepay-archivos': 'Umepay archivos',
        'experiences.searchPlaceholder.track': 'Search tracks...',
        'experiences.types.track': 'Pausa sonora',
        'experiences.types.trip': 'Derivas',
      };
      return translations[key] ?? key;
    },
  }),
}));

// The real palette, so a row painted with a theme colour is checked against the colour
// the app actually ships instead of a copy that can drift.
jest.mock('@/hooks/use-theme-colors', () => {
  const { RuntimeColors: colors } = jest.requireActual('@/constants/theme');
  return { useThemeColors: () => colors.light };
});

jest.mock('expo-symbols', () => ({
  SymbolView: () => null,
}));

jest.mock('@/components/home-audio-player', () => ({
  HomeAudioPlayer: () =>
    jest
      .requireActual('react')
      .createElement('Text', { testID: 'home-audio-player' }, 'Instructions Player'),
}));

jest.mock('@/components/theme-bulk-download', () => ({
  ThemeBulkDownload: () => null,
}));

// Every jpg resolves to the same empty mock in Jest, so the format backgrounds are
// replaced by distinguishable sentinels and the screen is checked against them.
jest.mock('@/constants/images', () => {
  const actual = jest.requireActual('@/constants/images');
  return {
    ...actual,
    SONORA_TRACKS_BG: { uri: 'tracks-background' },
    SONORA_TRIP_BG: { uri: 'trips-background' },
  };
});

describe('Theme screen', () => {
  beforeEach(() => {
    mockParams = { key: 'somos-raices' };
    mockCanGoBack = true;
    mockStackOptions = {};
    mockBack.mockClear();
    mockReplace.mockClear();
  });

  it('lists only the experiences of the theme in the route', async () => {
    const { getByText, queryByText } = await render(<ThemeScreen />);

    await waitFor(() => {
      expect(getByText('Somos raíces')).toBeTruthy();
    });

    expect(getByText('Raíces del valle')).toBeTruthy();
    expect(queryByText('Archivo Umepay')).toBeNull();
  });

  it('titles the screen with the theme label instead of the format name', async () => {
    const { getByText, queryByText } = await render(<ThemeScreen />);

    await waitFor(() => {
      expect(getByText('Somos raíces')).toBeTruthy();
    });

    expect(queryByText('Pausa sonora')).toBeNull();
  });

  it('hides the theme chips while the theme is locked', async () => {
    const { queryByTestId, getByText } = await render(<ThemeScreen />);

    await waitFor(() => {
      expect(getByText('Somos raíces')).toBeTruthy();
    });

    expect(queryByTestId('category-chip-all')).toBeNull();
    expect(queryByTestId('category-chip-somos-raices')).toBeNull();
  });

  it('carries a visible way back, since this stack draws no tab bar', async () => {
    const { getByText } = await render(<ThemeScreen />);

    await waitFor(() => {
      expect(getByText('Somos raíces')).toBeTruthy();
    });

    expect(typeof mockStackOptions.headerLeft).toBe('function');

    const header = await render(mockStackOptions.headerLeft!());
    fireEvent.press(header.getByTestId('theme-back-button'));

    expect(mockBack).toHaveBeenCalledTimes(1);
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('goes home when there is no stack to pop', async () => {
    mockCanGoBack = false;

    const { getByText } = await render(<ThemeScreen />);

    await waitFor(() => {
      expect(getByText('Somos raíces')).toBeTruthy();
    });

    const header = await render(mockStackOptions.headerLeft!());
    fireEvent.press(header.getByTestId('theme-back-button'));

    expect(mockReplace).toHaveBeenCalledWith('/');
    expect(mockBack).not.toHaveBeenCalled();
  });

  it('paints the theme screen with the Somos Raíces background', async () => {
    const { getByTestId, getByText } = await render(<ThemeScreen />);

    await waitFor(() => {
      expect(getByText('Somos raíces')).toBeTruthy();
    });

    expect(getByTestId('experiences-background').props.source).toContainEqual({
      uri: 'https://api.example/media/public/themes/somos-raices-background.jpg',
    });
  });

  it('keeps the format background for a theme without its own image', async () => {
    mockParams = { key: 'umepay-archivos' };

    const { getByTestId, getByText } = await render(<ThemeScreen />);

    await waitFor(() => {
      expect(getByText('Archivo Umepay')).toBeTruthy();
    });

    expect(getByTestId('experiences-background').props.source).toContainEqual({
      uri: 'tracks-background',
    });
  });

  it('paints the rows of Somos Raíces with the theme colour', async () => {
    const { getByTestId, getByText } = await render(<ThemeScreen />);

    await waitFor(() => {
      expect(getByText('Raíces del valle')).toBeTruthy();
    });

    expect(getByTestId('track-row-raices-del-valle')).toHaveStyle({
      backgroundColor: RuntimeColors.light.homeSomosRaicesBg + 'CC',
    });
  });

  it('paints the rows of Casa Tomada with its own theme colour', async () => {
    mockParams = { key: 'umepay-archivos' };

    const { getByTestId, getByText } = await render(<ThemeScreen />);

    await waitFor(() => {
      expect(getByText('Archivo Umepay')).toBeTruthy();
    });

    expect(getByTestId('track-row-archivo-umepay')).toHaveStyle({
      backgroundColor: RuntimeColors.light.homeUmepayArchivosBg + 'CC',
    });
  });
});
