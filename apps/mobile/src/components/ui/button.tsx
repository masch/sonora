import React from 'react';
import { ActivityIndicator, type Insets } from 'react-native';
import { TwPressable } from '@/tw';
import { ThemedText } from '@/components/themed-text';
import { Icon, type GenericIconName } from '@/components/icon';
import { useThemeColors } from '@/hooks/use-theme-colors';
import type { SFSymbol, AndroidSymbol } from 'expo-symbols';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'warning';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps {
  onPress: () => void;
  label: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  iconName?: GenericIconName;
  icon?: {
    ios?: SFSymbol;
    android?: AndroidSymbol;
    web?: AndroidSymbol;
  };
  iconPosition?: 'left' | 'right';
  /** Appended to the label's classes, after the variant's, so callers can express typography the variant cannot (e.g. a card title). */
  textClassName?: string;
  /** Overrides the variant's label color; use for surfaces with their own palette. */
  textColor?: string;
  loading?: boolean;
  disabled?: boolean;
  className?: string;
  testID: string;
  accessibilityLabel: string;
  hitSlop?: Insets | number;
  numberOfLines?: number;
}

/**
 * Reusable project button component conforming to Sonora design conventions.
 * Supports primary, secondary, outline, and ghost variants, loading states, and icon integration.
 */
export function Button({
  onPress,
  label,
  variant = 'primary',
  size = 'md',
  iconName,
  icon,
  iconPosition = 'left',
  textClassName,
  textColor,
  loading = false,
  disabled = false,
  className = '',
  testID,
  accessibilityLabel,
  hitSlop,
  numberOfLines,
}: ButtonProps) {
  const colors = useThemeColors();

  const isDisabled = disabled || loading;

  const sizeStyles = {
    sm: {
      button: 'py-2 px-3 gap-1.5',
      text: 'text-xs',
      iconSize: 14,
    },
    md: {
      button: 'py-3 px-4 gap-2',
      text: 'text-sm',
      iconSize: 18,
    },
    lg: {
      button: 'py-3.5 px-5 gap-2.5',
      text: 'text-base',
      iconSize: 20,
    },
  }[size];

  const variantStyles = {
    primary: {
      button: 'bg-emerald-500 active:bg-emerald-600 shadow-sm border border-transparent',
      text: 'text-white font-extrabold',
      iconColor: colors.buttonPrimaryIcon,
      spinnerColor: colors.buttonPrimaryIcon,
    },
    secondary: {
      button:
        'border border-emerald-500/40 dark:border-emerald-400/40 bg-zinc-900/85 dark:bg-zinc-900/85 active:opacity-70 shadow-sm',
      text: 'text-white dark:text-zinc-100 font-semibold',
      iconColor: colors.buttonSecondaryIcon,
      spinnerColor: colors.buttonSecondaryIcon,
    },
    outline: {
      button: 'border border-border bg-backgroundElement/40 active:opacity-60',
      text: 'text-text font-semibold',
      iconColor: colors.text,
      spinnerColor: colors.text,
    },
    ghost: {
      button: 'bg-transparent active:opacity-60',
      text: 'text-textSecondary font-semibold',
      iconColor: colors.textSecondary,
      spinnerColor: colors.textSecondary,
    },
    warning: {
      button: 'bg-amber-600 active:bg-amber-700 shadow-sm border border-transparent',
      text: 'text-white font-extrabold',
      iconColor: colors.buttonPrimaryIcon,
      spinnerColor: colors.buttonPrimaryIcon,
    },
  }[variant];

  const renderIcon = () => {
    if (loading) return null;
    if (iconName) {
      return (
        <Icon name={iconName} size={sizeStyles.iconSize} tintColor={variantStyles.iconColor} />
      );
    }
    if (icon) {
      return (
        <Icon
          ios={icon.ios}
          android={icon.android}
          web={icon.web}
          size={sizeStyles.iconSize}
          tintColor={variantStyles.iconColor}
        />
      );
    }
    return null;
  };

  return (
    <TwPressable
      testID={testID}
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      onPress={onPress}
      hitSlop={hitSlop}
      className={`flex-row items-center justify-center rounded-xl overflow-hidden ${
        sizeStyles.button
      } ${variantStyles.button} ${isDisabled ? 'opacity-50' : ''} ${className}`}
    >
      {loading ? (
        <ActivityIndicator
          size="small"
          color={variantStyles.spinnerColor}
          testID={`${testID}-spinner`}
        />
      ) : (
        <>
          {iconPosition === 'left' && renderIcon()}
          <ThemedText
            numberOfLines={numberOfLines}
            className={`${sizeStyles.text} ${variantStyles.text} ${textClassName ?? ''}`}
            style={textColor ? { color: textColor } : undefined}
          >
            {label}
          </ThemedText>
          {iconPosition === 'right' && renderIcon()}
        </>
      )}
    </TwPressable>
  );
}

// Semantic presets: application screens choose the role of a button, not its
// visual variant. The raw Button stays for internal composition and edge cases.
export type PresetButtonProps = Omit<ButtonProps, 'variant'>;

export function PrimaryButton(props: PresetButtonProps) {
  return <Button {...props} variant="primary" />;
}

export function SecondaryButton(props: PresetButtonProps) {
  return <Button {...props} variant="secondary" />;
}

export function OutlineButton(props: PresetButtonProps) {
  return <Button {...props} variant="outline" />;
}

export function GhostButton(props: PresetButtonProps) {
  return <Button {...props} variant="ghost" />;
}

export function WarningButton(props: PresetButtonProps) {
  return <Button {...props} variant="warning" />;
}

export default Button;
export {
  IconButton,
  PrimaryIconButton,
  SecondaryIconButton,
  OutlineIconButton,
  GhostIconButton,
  WarningIconButton,
  type IconButtonProps,
  type PresetIconButtonProps,
} from './icon-button';
