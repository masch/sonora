import { Icon } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { useThemeColors } from '@/hooks/use-theme-colors';
import { TwPressable } from '@/tw';

export interface LinkRowProps {
  label: string;
  onPress: () => void;
  testID: string;
  accessibilityLabel: string;
}

/** Design system action row: a label with a trailing chevron that owns its pressable. */
export function LinkRow({ label, onPress, testID, accessibilityLabel }: LinkRowProps) {
  const colors = useThemeColors();

  return (
    <TwPressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      testID={testID}
      className="flex-row items-center justify-between p-3 rounded-xl card-container active:opacity-70"
      onPress={onPress}
    >
      <ThemedText className="text-sm font-bold text-text">{label}</ThemedText>
      <Icon
        ios="chevron.right"
        android="chevron_right"
        web="chevron_right"
        size={16}
        tintColor={colors.textSecondary}
      />
    </TwPressable>
  );
}
