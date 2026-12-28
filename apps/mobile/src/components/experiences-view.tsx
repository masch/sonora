import { ContentImage } from '@/components/content-image';
import { HomeAudioPlayer } from '@/components/home-audio-player';
import { ThemeBulkDownload } from '@/components/theme-bulk-download';
import { Icon } from '@/components/icon';
import LoadingView from '@/components/loading-view';
import { ScrollScreenWrapper } from '@/components/screen-wrapper';
import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { SONORA_TRACKS_BG, SONORA_TRIP_BG } from '@/constants/images';
import { HOME_THEME_KEYS } from '@/constants/home-sections';
import { ROUTES } from '@/constants/routes';
import { CARD_BG_COLOR_KEYS, THEME_CARD_BG_COLOR_KEYS } from '@/constants/theme';
import type { Experience, ExperienceFormat, Theme } from '@/data/experiences';
import { fetchExperiences, fetchThemes, USER_EXPERIENCE_FORMATS } from '@/data/experiences';
import { useContentImageSource } from '@/hooks/use-content-image-source';
import { useThemeColors } from '@/hooks/use-theme-colors';
import { useAppTranslation } from '@/hooks/use-translation';
import type { TranslationKeys } from '@/i18n/types';
import { TwPressable, TwScrollView, TwTextInput, TwView } from '@/tw';
import { logger } from '@/utils/logger';
import { useLocalSearchParams, useRouter } from 'expo-router';
import type { ImageSourcePropType } from 'react-native';
import { useEffect, useMemo, useRef, useState } from 'react';

async function fetchDynamicData() {
  const [fetchedThemes, fetchedExps] = await Promise.all([fetchThemes(), fetchExperiences()]);
  return { themes: fetchedThemes, experiences: fetchedExps };
}

export default function ExperiencesScreen({
  format,
  showChips = false,
  themeKey,
}: {
  format?: ExperienceFormat;
  showChips?: boolean;
  /**
   * Locks the list to one theme and titles the screen with its label. The theme
   * chips are hidden while it is set.
   */
  themeKey?: string;
}) {
  const params = useLocalSearchParams<{ format?: string }>();
  const lockedFormat = format || params.format;
  const isFormatLocked = format
    ? true
    : params.format
      ? (USER_EXPERIENCE_FORMATS as readonly string[]).includes(params.format)
      : false;
  const initialFormat: ExperienceFormat = isFormatLocked
    ? (lockedFormat as ExperienceFormat)
    : 'track';
  const isThemeLocked = Boolean(themeKey);

  const { t } = useAppTranslation();
  const [themesList, setThemesList] = useState<Theme[]>([]);
  const [experiences, setExperiences] = useState<Experience[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const isMountedRef = useRef(true);

  const loadData = () => {
    setLoading(true);
    setError(false);
    fetchDynamicData()
      .then((data) => {
        if (!isMountedRef.current) return;
        setThemesList(data.themes);
        setExperiences(data.experiences);
        setError(false);
        setLoading(false);
      })
      .catch((err) => {
        if (!isMountedRef.current) return;
        logger.error('Failed to load dynamic data:', err);
        setError(true);
        setLoading(false);
      });
  };

  useEffect(() => {
    isMountedRef.current = true;

    void Promise.resolve().then(() => {
      if (isMountedRef.current) {
        loadData();
      }
    });

    return () => {
      isMountedRef.current = false;
    };
  }, []);

  if (loading) {
    return (
      <ScrollScreenWrapper disableBottomPadding>
        <LoadingView message={t('experiences.loading')} />
      </ScrollScreenWrapper>
    );
  }

  if (error) {
    return (
      <ScrollScreenWrapper disableBottomPadding contentContainerClassName="grow">
        <TwView className="flex-grow items-center justify-center p-6">
          <ThemedText className="text-base font-bold text-text mb-4 text-center">
            {t('experiences.errorLoading')}
          </ThemedText>

          <Button
            onPress={() => loadData()}
            label={t('experiences.retry')}
            accessibilityLabel={t('experiences.retry')}
            testID="experiences-retry-button"
            variant="primary"
          />
        </TwView>
      </ScrollScreenWrapper>
    );
  }

  return (
    <ExperiencesContent
      key={lockedFormat}
      experiences={experiences}
      themesList={themesList}
      isFormatLocked={isFormatLocked}
      initialFormat={initialFormat}
      showChips={showChips}
      themeKey={isThemeLocked ? themeKey : undefined}
    />
  );
}

interface ThemeOption {
  key: string;
  labelKey: TranslationKeys;
  order: number;
  applicableFormat: string | null;
}

/** Themes with their own list screen stay out of the general list and chips. */
function hidesOwnedTheme(key: string, themeKey: string | undefined, format: ExperienceFormat) {
  return !themeKey && format === 'track' && (HOME_THEME_KEYS as readonly string[]).includes(key);
}

function buildThemeOptions(
  themesList: Theme[],
  selectedFormat: ExperienceFormat,
  themeKey: string | undefined,
): ThemeOption[] {
  const options: ThemeOption[] = [
    {
      key: 'all',
      labelKey: 'experiences.categories.all' as TranslationKeys,
      order: 0,
      applicableFormat: null,
    },
  ];
  for (const theme of themesList) {
    if (hidesOwnedTheme(theme.key, themeKey, selectedFormat)) continue;
    const formatFits =
      theme.applicableFormat === null ||
      theme.applicableFormat === undefined ||
      theme.applicableFormat === selectedFormat;
    if (!formatFits) continue;
    options.push({
      key: theme.key,
      labelKey: theme.labelKey as TranslationKeys,
      order: theme.order,
      applicableFormat: theme.applicableFormat as string | null,
    });
  }
  return options;
}

function filterExperiences(
  experiences: Experience[],
  selectedTheme: string,
  selectedFormat: ExperienceFormat,
  searchQuery: string,
  themeKey: string | undefined,
): Experience[] {
  const query = searchQuery.toLowerCase();
  return experiences.filter((exp) => {
    const matchesTheme = selectedTheme === 'all' || exp.themeKey === selectedTheme;
    const matchesFormat = exp.format === selectedFormat;
    const matchesOwnedThemeScope = !hidesOwnedTheme(exp.themeKey, themeKey, selectedFormat);
    const matchesSearch =
      exp.title.toLowerCase().includes(query) || exp.description.toLowerCase().includes(query);
    return matchesTheme && matchesFormat && matchesOwnedThemeScope && matchesSearch;
  });
}

function headerBackground(
  themeKey: string | undefined,
  themeBackgroundSource: ImageSourcePropType | undefined,
  selectedFormat: ExperienceFormat,
): ImageSourcePropType | null {
  if (themeKey && themeBackgroundSource) return themeBackgroundSource;
  if (selectedFormat === 'trip') return SONORA_TRIP_BG;
  if (selectedFormat === 'track') return SONORA_TRACKS_BG;
  return null;
}

function themeRowColorKey(themeKey: string | undefined) {
  if (!themeKey) return undefined;
  return themeKey in THEME_CARD_BG_COLOR_KEYS
    ? THEME_CARD_BG_COLOR_KEYS[themeKey as keyof typeof THEME_CARD_BG_COLOR_KEYS]
    : undefined;
}

function ExperiencesContent({
  experiences,
  themesList,
  isFormatLocked,
  initialFormat,
  showChips,
  themeKey,
}: {
  experiences: Experience[];
  themesList: Theme[];
  isFormatLocked: boolean;
  initialFormat: ExperienceFormat;
  showChips: boolean;
  themeKey?: string;
}) {
  const router = useRouter();
  const colors = useThemeColors();
  const { t } = useAppTranslation();
  const [selectedFormat, setSelectedFormat] = useState<ExperienceFormat>(initialFormat);
  const [selectedTheme, setSelectedTheme] = useState<string>(themeKey ?? 'all');
  const [searchQuery, setSearchQuery] = useState('');

  const themeBackgroundUrl =
    themesList.find((theme) => theme.key === themeKey)?.backgroundImageUrl ?? null;
  const themeBackgroundSource = useContentImageSource(themeBackgroundUrl);

  const themeDownloadTracks = useMemo(
    () =>
      themeKey
        ? experiences
            .filter(
              (exp) =>
                exp.themeKey === themeKey &&
                exp.format === 'track' &&
                'audioUrl' in exp &&
                Boolean(exp.audioUrl),
            )
            .map((exp) => ({
              id: exp.id,
              title: exp.title,
              audioUrl: 'audioUrl' in exp ? exp.audioUrl : null,
              latitude: exp.latitude,
              longitude: exp.longitude,
              geoMode: exp.geoMode,
              radiusMeters: exp.radiusMeters,
              geofenceBypassable: exp.geofenceBypassable === true,
              imageUrl: exp.imageUrl,
            }))
        : [],
    [experiences, themeKey],
  );

  const themeOptions = buildThemeOptions(themesList, selectedFormat, themeKey);
  const filteredExperiences = filterExperiences(
    experiences,
    selectedTheme,
    selectedFormat,
    searchQuery,
    themeKey,
  );

  // A theme that brings its own remote background keeps it whatever format the list
  // defaults to; the format background stays as the fallback.
  const backgroundImg = headerBackground(themeKey, themeBackgroundSource, selectedFormat);
  // Inside a theme list the rows wear the theme's colour, the same one its home card uses;
  // a theme without an entry falls back to its format's colour.
  const rowBgColorKey = themeRowColorKey(themeKey);

  return (
    <ScrollScreenWrapper
      disableBottomPadding
      backgroundImage={backgroundImg || undefined}
      backgroundImageTestID="experiences-background"
      contentContainerClassName="grow pb-8 pt-4"
    >
      <TwView className="px-1">
        <TwView className="items-center py-4">
          <ThemedText className="text-xl font-bold tracking-widest text-text uppercase">
            {themeKey
              ? t(`experiences.categories.${themeKey}` as TranslationKeys)
              : t(`experiences.types.${selectedFormat}` as TranslationKeys)}
          </ThemedText>
        </TwView>

        {!isFormatLocked && showChips && (
          <TwView className="flex-row gap-2 mb-4 justify-center">
            {USER_EXPERIENCE_FORMATS.map((format) => {
              const translationKey = `experiences.types.${format}` as TranslationKeys;
              return (
                <Chip
                  key={format}
                  label={t(translationKey)}
                  selected={selectedFormat === format}
                  // The format also scopes the theme row below it, so a new format
                  // starts from the unfiltered list rather than a stale theme.
                  onPress={() => {
                    setSelectedFormat(format);
                    setSelectedTheme('all');
                  }}
                  testID={`type-chip-${format}`}
                  accessibilityLabel={t(translationKey)}
                  labelClassName="capitalize"
                />
              );
            })}
          </TwView>
        )}

        <TwView className="flex-row items-center gap-2 mb-4">
          <TwView className="flex-1 flex-row items-center bg-zinc-200/50 dark:bg-zinc-800/40 border border-zinc-300/30 dark:border-zinc-700/30 rounded-xl px-3.5 py-2.5">
            <Icon
              ios="magnifyingglass"
              android="search"
              web="search"
              size={18}
              tintColor={colors.textSecondary}
            />
            <TwTextInput
              placeholder={t(`experiences.searchPlaceholder.${selectedFormat}` as TranslationKeys)}
              placeholderTextColor={colors.textSecondary}
              value={searchQuery}
              onChangeText={setSearchQuery}
              className="flex-1 text-sm font-medium text-text ml-2 pb-0"
              accessibilityLabel={t(
                `experiences.searchPlaceholder.${selectedFormat}` as TranslationKeys,
              )}
              testID="tracks-search-input"
            />
          </TwView>
        </TwView>
      </TwView>

      {showChips && !themeKey && (
        <TwView className="mb-5">
          <TwScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerClassName="px-6 gap-2.5 flex-row items-center py-1"
          >
            {themeOptions.map((theme) => {
              const isSelected = selectedTheme === theme.key;
              return (
                <Chip
                  key={theme.key}
                  onPress={() => setSelectedTheme(theme.key)}
                  label={t(theme.labelKey)}
                  selected={isSelected}
                  shape="pill"
                  accessibilityLabel={t(theme.labelKey)}
                  testID={`category-chip-${theme.key}`}
                />
              );
            })}
          </TwScrollView>
        </TwView>
      )}

      <TwView className="px-1 gap-5">
        {/* Instructions Audio Player */}
        <HomeAudioPlayer key={selectedFormat} format={selectedFormat} />

        {filteredExperiences.length === 0 ? (
          <TwView className="items-center py-12" testID="tracks-empty-state">
            <ThemedText
              className="text-textSecondary"
              accessibilityLabel={t('experiences.notFound')}
            >
              {t('experiences.notFound')}
            </ThemedText>
          </TwView>
        ) : (
          filteredExperiences.map((exp) => (
            <TwPressable
              key={exp.id}
              onPress={() => router.push(ROUTES.PATH.POETICS_DETAIL(exp.id, exp.title))}
              className="flex-row items-center gap-4 px-5 py-4 rounded-[24px] active:opacity-75"
              style={{
                backgroundColor: colors[rowBgColorKey ?? CARD_BG_COLOR_KEYS[exp.format]] + 'CC',
              }}
              testID={`track-row-${exp.slug}`}
              accessibilityLabel={t('experiences.rowAccessibilityLabel', {
                title: exp.title,
                subLabel: exp.description,
                duration: Math.round(exp.durationSeconds / 60),
                minAbbr: t('experiences.minAbbr'),
              })}
            >
              <ContentImage
                imageUrl={exp.imageUrl}
                className="size-16 rounded-xl bg-zinc-200 dark:bg-zinc-800"
                contentFit="cover"
                alt=""
              />

              <TwView className="flex-1 justify-center">
                <ThemedText
                  className="text-sm font-bold leading-tight mb-0.5"
                  style={{ color: colors.homeCardText }}
                >
                  {exp.title}
                </ThemedText>
                <ThemedText
                  className="text-xs leading-normal mb-0.5"
                  style={{ color: colors.homeCardSubtext }}
                >
                  {exp.description}
                </ThemedText>
                <ThemedText
                  className="text-xs font-semibold leading-none"
                  style={{ color: colors.homeCardSubtext }}
                >
                  {Math.round(exp.durationSeconds / 60)} {t('experiences.minAbbr')}
                </ThemedText>
              </TwView>
            </TwPressable>
          ))
        )}
      </TwView>

      <ThemeBulkDownload
        themeKey={themeKey}
        tracks={themeDownloadTracks}
        themeBackgroundUrl={themeBackgroundUrl}
      />
    </ScrollScreenWrapper>
  );
}
