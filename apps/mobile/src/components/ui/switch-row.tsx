import { ThemedText } from '@/components/themed-text';
import { TwPressable, TwView } from '@/tw';

export interface SwitchRowProps {
  label: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  testID: string;
  accessibilityLabel: string;
}

/** Design system toggle row: a label with a switch surface that owns its pressable. */
export function SwitchRow({
  label,
  checked,
  onCheckedChange,
  testID,
  accessibilityLabel,
}: SwitchRowProps) {
  return (
    <TwPressable
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked }}
      testID={testID}
      onPress={() => onCheckedChange(!checked)}
      className="flex-row items-center justify-between p-3 rounded-xl card-container active:opacity-70"
    >
      <ThemedText className="text-sm font-bold text-text">{label}</ThemedText>
      <TwView
        className={`w-10 h-6 rounded-full ${
          checked ? 'bg-emerald-500 items-end' : 'bg-backgroundSelected items-start'
        } justify-center px-1`}
      >
        <TwView className="size-4 rounded-full bg-background shadow-sm" />
      </TwView>
    </TwPressable>
  );
}
