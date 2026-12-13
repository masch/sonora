import { Icon } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { useThemeColors } from '@/hooks/use-theme-colors';
import { TwPressable, TwView } from '@/tw';
import type { ExperienceIconConfig } from '@/utils/icons';

export interface HomeSectionCardProps {
  /** Visible card title. */
  label: string;
  /** Optional line under the title. Omitted cards show the title alone. */
  subLabel?: string;
  /** Symbol shown at the left of the card. */
  icon: ExperienceIconConfig;
  /** Palette key the card surface is painted with. */
  backgroundColor: string;
  onPress: () => void;
  testID: string;
}

/**
 * Renders one navigation card of the home menu.
 *
 * Every home section — the two format lists and the two theme lists — is drawn by
 * this component, so a new section is a `HOME_SECTIONS` entry and not a copy of this
 * markup.
 *
 * @returns The rendered home section card.
 */
export function HomeSectionCard({
  label,
  subLabel,
  icon,
  backgroundColor,
  onPress,
  testID,
}: HomeSectionCardProps) {
  const colors = useThemeColors();

  return (
    <TwPressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
      className="flex-row items-center justify-between px-6 py-5 rounded-[24px] active:opacity-75"
      style={{ backgroundColor }}
    >
      <TwView className="flex-row items-center gap-4 flex-1">
        <Icon
          ios={icon.ios}
          android={icon.android}
          web={icon.web}
          size={24}
          tintColor={colors.homeCardText}
        />
        <TwView className="flex-1">
          <ThemedText className="text-lg font-bold" style={{ color: colors.homeCardText }}>
            {label}
          </ThemedText>
          {subLabel ? (
            <ThemedText className="text-sm mt-0.5" style={{ color: colors.homeCardSubtext }}>
              {subLabel}
            </ThemedText>
          ) : null}
        </TwView>
      </TwView>
      <Icon
        ios="chevron.right"
        android="chevron_right"
        web="chevron_right"
        size={20}
        tintColor={colors.homeCardText}
      />
    </TwPressable>
  );
}
