import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { formatPrice } from '@sonora/shared';

import { ContributionSection } from '@/components/contribution-section';

jest.mock('expo-clipboard', () => ({
  setStringAsync: jest.fn(() => Promise.resolve(true)),
}));

jest.mock('expo-symbols', () => ({
  SymbolView: 'SymbolView',
}));

jest.mock('@/hooks/use-translation', () => ({
  useAppTranslation: () => ({ t: (key: string) => key }),
}));

const Clipboard = jest.requireMock<{ setStringAsync: jest.Mock }>('expo-clipboard');

/** The values a screen hands over; the config is resolved by `useContribution`. */
const props = {
  alias: 'sonora.derivapoetica',
  amount: 150000,
  showAmount: true,
  currency: 'ARS' as const,
};

describe('ContributionSection', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('draws the description, the alias and the copy button', async () => {
    await render(<ContributionSection {...props} />);

    expect(screen.getByTestId('contribution-section')).toBeTruthy();
    expect(screen.getByText('experiences.contribution.description')).toBeTruthy();
    expect(screen.getByText('sonora.derivapoetica')).toBeTruthy();
    expect(screen.getByTestId('contribution-copy-button')).toBeTruthy();
  });

  it('shows the suggested amount when the resolved flag says so', async () => {
    await render(<ContributionSection {...props} />);

    expect(screen.getByText('experiences.contribution.amountLabel')).toBeTruthy();
    expect(screen.getByText(formatPrice(150000, 'ARS'))).toBeTruthy();
  });

  it('hides the suggested amount when the resolved flag says no', async () => {
    await render(<ContributionSection {...props} showAmount={false} />);

    expect(screen.queryByText('experiences.contribution.amountLabel')).toBeNull();
    expect(screen.queryByText(formatPrice(150000, 'ARS'))).toBeNull();
    expect(screen.getByText('sonora.derivapoetica')).toBeTruthy();
  });

  it('copies the alias and confirms it', async () => {
    await render(<ContributionSection {...props} />);

    await act(async () => {
      fireEvent.press(screen.getByTestId('contribution-copy-button'));
    });

    expect(Clipboard.setStringAsync).toHaveBeenCalledWith('sonora.derivapoetica');
    expect(await screen.findByText('experiences.contribution.copied')).toBeTruthy();
  });

  it('keeps the alias selectable so the OS long-press menu can copy it', async () => {
    await render(<ContributionSection {...props} />);

    expect(screen.getByText('sonora.derivapoetica').props.selectable).toBe(true);
  });
});
