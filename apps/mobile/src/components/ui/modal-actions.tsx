import { Button, type ButtonProps } from '@/components/ui/button';
import { TwView } from '@/tw';

type ActionProps = Omit<ButtonProps, 'variant'>;

export interface ModalActionsProps {
  /** The one action that continues the task; rendered first as the primary button. */
  primary?: ActionProps;
  /** Dismiss, abort or alternative actions; rendered after the primary as outlined buttons. */
  secondary?: ActionProps[];
}

/**
 * Footer actions for a modal, ordered and styled by role instead of per button.
 *
 * Keeping the hierarchy here means a screen never repeats `variant` values and a
 * modal cannot accidentally render two primary buttons or put the continuation
 * after the abort action.
 */
export function ModalActions({ primary, secondary = [] }: ModalActionsProps) {
  return (
    <TwView className="gap-2">
      {primary ? <Button {...primary} variant="primary" /> : null}
      {secondary.map((action) => (
        <Button key={action.testID} {...action} variant="outline" />
      ))}
    </TwView>
  );
}
