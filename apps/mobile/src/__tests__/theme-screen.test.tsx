import ThemeScreen from '@/app/theme/[key]';
import { render, waitFor } from '@testing-library/react-native';

const mockThemes = [
  { key: 'somos-raices', labelKey: 'experiences.categories.somos-raices', order: 5 },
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
    imageKey: 'tacuarita-azul',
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
    imageKey: 'el-arroyo',
  },
];

let mockParams: Record<string, string> = { key: 'somos-raices' };

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn() }),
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

jest.mock('@/hooks/use-theme-colors', () => ({
  useThemeColors: () => ({
    text: '#2b2826',
    textSecondary: '#76706b',
    background: '#f4ede2',
    homeCardText: '#18181b',
    homeCardSubtext: '#52525b',
  }),
}));

jest.mock('expo-symbols', () => ({
  SymbolView: () => null,
}));

jest.mock('@/components/home-audio-player', () => ({
  HomeAudioPlayer: () =>
    jest
      .requireActual('react')
      .createElement('Text', { testID: 'home-audio-player' }, 'Instructions Player'),
}));

describe('Theme screen', () => {
  beforeEach(() => {
    mockParams = { key: 'somos-raices' };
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
});
