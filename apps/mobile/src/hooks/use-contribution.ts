import type { Currency, UserExperienceFormat } from '@sonora/shared';

import { useRemoteConfigStore } from '@/store/remote-config-store';

/** What a screen needs to draw the voluntary contribution block, already resolved. */
export interface ContributionView {
  /** Whether the block belongs on this screen at all. */
  visible: boolean;
  alias: string;
  /** Suggested amount in minor units; `formatPrice` renders it. */
  amount: number;
  /** Whether this format's answer shows the amount, and there is one to show. */
  showAmount: boolean;
  currency: Currency;
}

/**
 * Resolves the compiled `contribution` config for one experience format.
 *
 * The policy lives here, in one place, instead of in every screen or inside the
 * component: a screen only says which format it is rendering, and gets plain values
 * back. The component that draws them stays presentational and knows nothing about the
 * config or about the experience taxonomy.
 *
 * `showAmount` is already the conjunction of the format's flag and a configured amount,
 * because the row would have nothing to say with `amount: 0` even if the flag were on.
 */
export function useContribution(format: UserExperienceFormat): ContributionView {
  const contribution = useRemoteConfigStore((state) => state.config.contribution);

  return {
    visible: contribution.enabled && contribution.alias.trim().length > 0,
    alias: contribution.alias,
    amount: contribution.amount,
    showAmount: contribution.showAmount[format] && contribution.amount > 0,
    currency: contribution.currency,
  };
}
