import { AppLogo } from '@/components/app-logo';
import { HomeSectionCard } from '@/components/home-section-card';
import { MapScrollScreenWrapper } from '@/components/map/map-scroll-lock';
import { ThemedText } from '@/components/themed-text';
import { HOME_SECTIONS } from '@/constants/home-sections';
import { ROUTES } from '@/constants/routes';
import { useThemeColors } from '@/hooks/use-theme-colors';
import { useAppTranslation } from '@/hooks/use-translation';
import { useRemoteConfigStore } from '@/store/remote-config-store';
import { TwView } from '@/tw';
import { getExperienceIcon } from '@/utils/icons';
import { useRouter } from 'expo-router';

import HomeWorld from '@/components/home-world';
import { InstagramLink } from '@/components/instagram-link';
import { SONORA_HOME_BG } from '@/constants/images';

export const SHOW_LOCAL_MESSAGES = false;

/**
 * Renders the application home screen with navigation options and a Sonora map.
 *
 * The section cards come from `HOME_SECTIONS`; this screen only decides their order,
 * which one is optional, and which ones the server asked to hide.
 *
 * @returns The rendered home screen.
 */
export default function HomeScreen() {
  const router = useRouter();
  const { t } = useAppTranslation();
  const colors = useThemeColors();
  const messageIcon = getExperienceIcon('general-feedback');
  // A blocklist: an empty answer, or one this build cannot parse, keeps the whole home.
  const hiddenSections = useRemoteConfigStore((state) => state.config.home.hiddenSections);
  const sections = HOME_SECTIONS.filter((section) => !hiddenSections.includes(section.id));
  const showLocalMessages = SHOW_LOCAL_MESSAGES && !hiddenSections.includes('local-messages');

  return (
    <MapScrollScreenWrapper
      disableBottomPadding
      backgroundImage={SONORA_HOME_BG}
      contentContainerClassName="grow pb-8"
    >
      {/* Top Header - Unified Mockup Header Image */}
      <TwView className="relative w-full h-[380px] border-b border-zinc-800/15">
        <AppLogo className="w-full h-full" />
        {/* Hidden text layers for accessibility and test suites */}
        <TwView className="absolute -top-9999 left-0 opacity-0">
          <ThemedText>{t('home.title')}</ThemedText>
          <ThemedText>{t('home.poetic')}</ThemedText>
        </TwView>
      </TwView>

      {/* Main Content Area */}
      <TwView className="px-3 pt-6">
        {/* Navigation List Menu */}
        <TwView className="gap-3">
          {/* The Deriva world, or the still map where this build draws with Leaflet */}
          <HomeWorld />

          {sections.map((section) => (
            <HomeSectionCard
              key={section.id}
              label={t(section.labelKey)}
              subLabel={section.subLabelKey ? t(section.subLabelKey) : undefined}
              icon={section.icon}
              backgroundColor={colors[section.backgroundColor]}
              onPress={() => router.push(section.href)}
              testID={section.testID}
            />
          ))}

          {/* Messages */}
          {showLocalMessages && (
            <HomeSectionCard
              label={t('home.localMessages')}
              subLabel={t('home.localMessagesSub')}
              icon={messageIcon}
              backgroundColor={colors.homeLocalMessagesBg}
              onPress={() => router.push(ROUTES.PATH.MESSAGES)}
              testID="local-messages-menu"
            />
          )}
        </TwView>

        {/* Official Instagram Link */}
        <InstagramLink />

        {/* Spacer to match the padding between elements */}
        <TwView className="h-3" />
      </TwView>
    </MapScrollScreenWrapper>
  );
}
