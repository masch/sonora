import { formatPrice, type Currency } from '@sonora/shared';
import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { useAppTranslation } from '@/hooks/use-translation';
import { TwView } from '@/tw';

export interface ContributionSectionProps {
  /** Transfer alias the walker copies into their bank app. */
  alias: string;
  /** Suggested amount in minor units; only read when `showAmount` is true. */
  amount: number;
  /** Whether the amount row belongs on screen for this experience format. */
  showAmount: boolean;
  currency: Currency;
  /** Lands on the root, so the caller owns the space around the block. */
  className?: string;
}

/**
 * Voluntary contribution block: the transfer alias, an optional suggested amount and the
 * copy button.
 *
 * Presentational on purpose: it receives resolved values and reads no config, so what a
 * screen shows is decided by `useContribution` in one place and this component only draws
 * it. A caller that has nothing to say simply does not mount it.
 *
 * The amount is a suggestion, not a charge: the transfer happens in the walker's bank app,
 * so the alias is both copyable through the button and selectable as plain text, because
 * the OS long-press menu is the fallback when the clipboard fails.
 */
export function ContributionSection({
  alias,
  amount,
  showAmount,
  currency,
  className = '',
}: ContributionSectionProps) {
  const { t } = useAppTranslation();
  // The alias that actually reached the clipboard, not a boolean: a config refresh can
  // hand this block a different alias, and a `true` left over from the previous one would
  // confirm a copy that never happened for what is now on screen.
  const [copiedAlias, setCopiedAlias] = useState<string | null>(null);

  const copied = copiedAlias === alias;
  const copyLabel = copied
    ? t('experiences.contribution.copied')
    : t('experiences.contribution.copy');

  async function copyAlias() {
    try {
      // `setStringAsync` reports success by return value and does not throw on failure.
      const copiedNow = await Clipboard.setStringAsync(alias);
      setCopiedAlias(copiedNow ? alias : null);
    } catch {
      // The selectable alias is the fallback: it stays on screen and copies through
      // the OS menu, so a failed clipboard call costs the confirmation, not the alias.
      setCopiedAlias(null);
    }
  }

  return (
    <TwView
      className={`w-full card-container-solid p-4 rounded-[24px] shadow-md backdrop-blur-md gap-2.5 ${className}`}
      testID="contribution-section"
    >
      <ThemedText type="small" className="text-zinc-700 dark:text-zinc-300">
        {t('experiences.contribution.description')}
      </ThemedText>

      {showAmount && (
        <TwView className="flex-row items-center justify-between">
          <ThemedText type="small" themeColor="textSecondary">
            {t('experiences.contribution.amountLabel')}
          </ThemedText>
          <TwView className="bg-backgroundSelected rounded-lg py-0.5 px-2">
            <ThemedText type="smallBold" themeColor="textSecondary">
              {formatPrice(amount, currency)}
            </ThemedText>
          </TwView>
        </TwView>
      )}

      <TwView className="flex-row flex-wrap items-center justify-between gap-2">
        <TwView className="shrink-0 max-w-full">
          <ThemedText
            type="code"
            selectable
            numberOfLines={1}
            testID="contribution-alias"
            className="text-base"
          >
            {alias}
          </ThemedText>
        </TwView>

        <Button
          label={copyLabel}
          variant="secondary"
          size="sm"
          iconName="copy"
          className="shrink-0"
          testID="contribution-copy-button"
          accessibilityLabel={copyLabel}
          onPress={() => {
            void copyAlias();
          }}
        />
      </TwView>
    </TwView>
  );
}
