import { renderHook } from '@testing-library/react-native';

import { useContribution } from '@/hooks/use-contribution';

let mockContribution = {
  enabled: true,
  alias: 'sonoradp',
  amount: 2200000,
  showAmount: { track: false, trip: true },
  currency: 'ARS' as const,
};

jest.mock('@/store/remote-config-store', () => ({
  useRemoteConfigStore: jest.fn((selector?: (state: unknown) => unknown) => {
    const state = { config: { contribution: mockContribution } };
    return selector ? selector(state) : state;
  }),
}));

const DEFAULT = {
  enabled: true,
  alias: 'sonoradp',
  amount: 2200000,
  showAmount: { track: false, trip: true },
  currency: 'ARS' as const,
};

beforeEach(() => {
  mockContribution = { ...DEFAULT };
});

describe('useContribution', () => {
  it('resolves the whole block from the config and hides it without an alias', async () => {
    const { result } = await renderHook(() => useContribution('track'));

    expect(result.current).toEqual({
      visible: true,
      alias: 'sonoradp',
      amount: 2200000,
      showAmount: false,
      currency: 'ARS',
    });

    mockContribution = { ...DEFAULT, alias: '' };

    const { result: withoutAlias } = await renderHook(() => useContribution('track'));

    expect(withoutAlias.current.visible).toBe(false);
  });

  it('is not visible while the block is disabled, even with an alias', async () => {
    mockContribution = { ...DEFAULT, enabled: false };

    const { result } = await renderHook(() => useContribution('trip'));

    expect(result.current.visible).toBe(false);
  });

  it('answers the amount per format', async () => {
    mockContribution = { ...DEFAULT, showAmount: { track: true, trip: false } };

    const track = await renderHook(() => useContribution('track'));
    const trip = await renderHook(() => useContribution('trip'));

    expect(track.result.current.showAmount).toBe(true);
    expect(trip.result.current.showAmount).toBe(false);
  });

  it('keeps the amount hidden when the flag is on but there is no amount', async () => {
    mockContribution = { ...DEFAULT, amount: 0, showAmount: { track: true, trip: true } };

    const { result } = await renderHook(() => useContribution('track'));

    expect(result.current.showAmount).toBe(false);
  });
});
