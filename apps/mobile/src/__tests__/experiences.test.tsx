import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import ExperiencesScreen from '@/components/experiences-view';

const mockThemes = [
  { key: 'birds', labelKey: 'experiences.categories.birds', order: 1 },
  { key: 'stories', labelKey: 'experiences.categories.stories', order: 2 },
  { key: 'landscapes', labelKey: 'experiences.categories.landscapes', order: 3 },
  { key: 'poems', labelKey: 'experiences.categories.poems', order: 4 },
  { key: 'community', labelKey: 'experiences.categories.community', order: 5 },
  { key: 'children', labelKey: 'experiences.categories.children', order: 6 },
  { key: 'somos-raices', labelKey: 'experiences.categories.somos-raices', order: 7 },
  { key: 'umepay-archivos', labelKey: 'experiences.categories.umepay-archivos', order: 8 },
];

const mockExperiences = [
  {
    id: '1a2b3c4d-5e6f-7a8b-9c0d-1e2f3a4b5c6d',
    slug: 'tacuarita-azul',
    title: 'Tacuarita Azul',
    description: 'Paisaje sonoro',
    format: 'track',
    themeKey: 'landscapes',
    audioUrl: 'https://example.com/audio3.mp3',
    durationSeconds: 240,
    latitude: -32.2115,
    longitude: -64.7385,
    imageUrl: 'https://api.example/media/public/experiences/covers/tacuarita-azul.jpg',
  },
  {
    id: '2a3b4c5d-6e7f-8a9b-0c1d-2e3f4a5b6c7d',
    slug: 'el-arroyo',
    title: 'El arroyo',
    description: 'Historia',
    format: 'track',
    themeKey: 'stories',
    audioUrl: 'https://example.com/audio4.mp3',
    durationSeconds: 420,
    latitude: -32.212,
    longitude: -64.739,
    imageUrl: 'https://api.example/media/public/experiences/covers/el-arroyo.jpg',
  },
  {
    id: '3a4b5c6d-7e8f-9a0b-1c2d-3e4f5a6b7c8d',
    slug: 'tracks-sr-copla-raiz',
    title: 'Copla Raíz',
    description: '',
    format: 'track',
    themeKey: 'somos-raices',
    audioUrl: 'https://example.com/audio5.mp3',
    durationSeconds: 203,
    latitude: -32.184417,
    longitude: -64.753306,
    imageUrl: 'https://api.example/media/public/experiences/covers/tracks-sr-copla-raiz-cover.jpg',
  },
  {
    id: '4a5b6c7d-8e9f-0a1b-2c3d-4e5f6a7b8c9d',
    slug: 'tracks-umepay-archivos-salon',
    title: 'Salón',
    description: 'Salón',
    format: 'track',
    themeKey: 'umepay-archivos',
    audioUrl: 'https://example.com/audio6.mp3',
    durationSeconds: 303,
    latitude: -32.212187,
    longitude: -64.73614,
    imageUrl:
      'https://api.example/media/public/experiences/covers/tracks-pajaros-chiricotes-cover.jpg',
  },
];

jest.mock('expo-router', () => ({
  useRouter: () => ({
    push: jest.fn(),
  }),
  useLocalSearchParams: () => ({}),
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
        'experiences.title': 'Experiences',
        'experiences.searchPlaceholder.track': 'Search tracks...',
        'experiences.searchPlaceholder.trip': 'Search trips...',
        'experiences.categories.all': 'All',
        'experiences.categories.birds': 'Birds',
        'experiences.categories.stories': 'Stories',
        'experiences.categories.landscapes': 'Landscapes',
        'experiences.categories.poems': 'Poems',
        'experiences.categories.community': 'Community',
        'experiences.categories.children': 'Children',
        'experiences.categories.somos-raices': 'Somos raíces',
        'experiences.categories.umepay-archivos': 'Umepay archivos',
        'experiences.types.track': 'Tracks',
        'experiences.types.trip': 'Trips',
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

describe('ExperiencesScreen', () => {
  it('renders all layout elements correctly', async () => {
    const { getByText, getByPlaceholderText, getByTestId } = await render(
      <ExperiencesScreen showChips />,
    );

    await waitFor(() => {
      expect(getByTestId('type-chip-track')).toBeTruthy();
    });

    expect(getByPlaceholderText('Search tracks...')).toBeTruthy();

    expect(getByTestId('category-chip-all')).toBeTruthy();
    expect(getByText('Birds')).toBeTruthy();
    expect(getByText('Stories')).toBeTruthy();
    expect(getByText('Landscapes')).toBeTruthy();

    expect(getByText('Tacuarita Azul')).toBeTruthy();
    expect(getByText('El arroyo')).toBeTruthy();
  });

  it('excludes themed tracks that own a screen from the general track list', async () => {
    const { getByText, queryByText, queryByTestId } = await render(<ExperiencesScreen showChips />);

    await waitFor(() => {
      expect(getByText('Tacuarita Azul')).toBeTruthy();
    });

    expect(getByText('El arroyo')).toBeTruthy();
    expect(queryByText('Copla Raíz')).toBeNull();
    expect(queryByText('Salón')).toBeNull();
    expect(queryByTestId('category-chip-somos-raices')).toBeNull();
    expect(queryByTestId('category-chip-umepay-archivos')).toBeNull();
  });

  it('filters tracks by search query', async () => {
    const { getByPlaceholderText, queryByText } = await render(<ExperiencesScreen />);

    await waitFor(() => {
      expect(getByPlaceholderText('Search tracks...')).toBeTruthy();
    });

    const searchInput = getByPlaceholderText('Search tracks...');
    await fireEvent.changeText(searchInput, 'arroyo');

    expect(queryByText('El arroyo')).toBeTruthy();
    expect(queryByText('Tacuarita Azul')).toBeNull();
  });

  it('filters tracks by theme chip selection', async () => {
    const { getByText, queryByText } = await render(<ExperiencesScreen showChips />);

    await waitFor(() => {
      expect(getByText('Landscapes')).toBeTruthy();
    });

    const landscapesChip = getByText('Landscapes');
    await fireEvent.press(landscapesChip);

    expect(queryByText('Tacuarita Azul')).toBeTruthy();
    expect(queryByText('El arroyo')).toBeNull();
  });

  it('renders instructions audio player when format prop is locked to track', async () => {
    const { getByPlaceholderText, queryByTestId } = await render(
      <ExperiencesScreen format="track" />,
    );

    await waitFor(() => {
      expect(getByPlaceholderText('Search tracks...')).toBeTruthy();
    });

    expect(queryByTestId('home-audio-player')).toBeTruthy();
  });

  it('renders instructions audio player for both track and trip formats', async () => {
    const { getByTestId } = await render(<ExperiencesScreen showChips />);

    await waitFor(() => {
      expect(getByTestId('type-chip-track')).toBeTruthy();
    });

    // 1. Initial state is track -> instructions player must be present
    expect(getByTestId('home-audio-player')).toBeTruthy();

    // 2. Switch to trip -> instructions player must still be present
    const tripChip = getByTestId('type-chip-trip');
    await fireEvent.press(tripChip);
    expect(getByTestId('home-audio-player')).toBeTruthy();

    // 3. Switch back to track -> instructions player must still be present
    const trackChip = getByTestId('type-chip-track');
    await fireEvent.press(trackChip);
    expect(getByTestId('home-audio-player')).toBeTruthy();
  });
});
