import ExperiencesScreen from '@/components/experiences-view';
import { IconButton } from '@/components/ui/icon-button';
import { ROUTES } from '@/constants/routes';
import { useAppTranslation } from '@/hooks/use-translation';
import { detailBackAction } from '@/utils/detail-back';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';

export default function ThemeScreen() {
  const { key } = useLocalSearchParams<{ key: string }>();
  const router = useRouter();
  const { t } = useAppTranslation();

  /**
   * The way out of this screen.
   *
   * The theme list is opened from a home card and lives above the tab navigator, so
   * this route draws no tab bar. The root stack gives it a header for that reason, and
   * this is what the header carries: web has no hardware back and no gesture, and the
   * shared decision (pop what can be popped, otherwise go home) is `detailBackAction`.
   */
  const renderBackButton = () => (
    <IconButton
      onPress={() => detailBackAction(router, ROUTES.PATH.HOME)}
      variant="ghost"
      size="sm"
      className="ml-1"
      accessibilityLabel={t('common.back')}
      testID="theme-back-button"
      icon={{
        ios: 'chevron.left',
        android: 'arrow_back',
        web: 'arrow_back',
      }}
    />
  );

  return (
    <>
      {/* The list titles itself with the theme, so the header carries only the arrow. */}
      <Stack.Screen options={{ title: '', headerLeft: renderBackButton }} />
      <ExperiencesScreen themeKey={key} />
    </>
  );
}
