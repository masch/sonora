import React, { useState } from 'react';
import { Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { TermsResponse } from '@sonora/shared';
import { ThemedText } from '@/components/themed-text';
import { ModalPrimitive } from '@/components/ui/modal-primitive';
import { Button } from '@/components/ui/button';
import { SONORA_TRACKS_BG } from '@/constants/images';
import { useThemeColors } from '@/hooks/use-theme-colors';
import { useAppTranslation } from '@/hooks/use-translation';
import type { TermsBlockingError } from '@/hooks/use-terms-check';
import { TwView, TwScrollView } from '@/tw';
import { TwImage } from '@/tw/image';

export interface TermsModalProps {
  visible: boolean;
  terms: TermsResponse | null;
  error?: string | null;
  blockingError?: TermsBlockingError | null;
  onAccept: () => Promise<boolean> | boolean;
  onRetry: () => Promise<void> | void;
}

function renderMarkdownContent(content: string) {
  const paragraphs = content.split(/\n\n+/);

  return paragraphs.map((para, pIdx) => {
    const trimmed = para.trim();
    if (!trimmed) return null;

    if (trimmed.startsWith('# ')) {
      return (
        <ThemedText key={pIdx} className="text-lg font-bold text-text mb-3 leading-snug">
          {trimmed.replace(/^#\s+/, '')}
        </ThemedText>
      );
    }

    if (trimmed.startsWith('## ')) {
      return (
        <ThemedText key={pIdx} className="text-base font-semibold text-text mb-2 leading-snug">
          {trimmed.replace(/^##\s+/, '')}
        </ThemedText>
      );
    }

    const lines = trimmed.split('\n');
    return (
      <TwView key={pIdx} className="mb-4 gap-2">
        {lines.map((line, lIdx) => {
          const lineTrimmed = line.trim();
          if (!lineTrimmed) return null;

          const parts = lineTrimmed.split(/(\*\*.*?\*\*)/g);
          return (
            <ThemedText key={lIdx} className="text-sm leading-relaxed text-text">
              {parts.map((part, partIdx) => {
                if (part.startsWith('**') && part.endsWith('**')) {
                  return (
                    <ThemedText key={partIdx} className="font-bold text-text text-sm">
                      {part.slice(2, -2)}
                    </ThemedText>
                  );
                }
                return part;
              })}
            </ThemedText>
          );
        })}
      </TwView>
    );
  });
}

export function TermsModal({
  visible,
  terms,
  error,
  blockingError,
  onAccept,
  onRetry,
}: TermsModalProps) {
  const { t } = useAppTranslation();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const [isSubmitting, setIsSubmitting] = useState(false);

  const cardBg = colors.homeExploreTracksBg + 'F2';

  const handleAccept = async () => {
    setIsSubmitting(true);
    try {
      await onAccept();
      setIsSubmitting(false);
    } catch {
      setIsSubmitting(false);
    }
  };

  if (!visible) {
    return null;
  }

  return (
    <ModalPrimitive visible transparent={false} animationType="fade" dismissable={false}>
      <TwView testID="terms-modal" className="flex-1 bg-background relative overflow-hidden">
        {/* Sonora ambient background */}
        <TwImage
          source={SONORA_TRACKS_BG}
          className="absolute inset-0 w-full h-full"
          contentFit="cover"
          alt=""
        />

        {/* Safe area and main card */}
        <TwView
          className="flex-1 w-full items-center"
          style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}
        >
          <TwView className="flex-1 w-full max-w-2xl px-4 pt-6 pb-4 z-10 self-center">
            <TwView
              style={{ backgroundColor: cardBg, borderColor: colors.border }}
              className="flex-1 w-full border px-4 py-5 rounded-[28px] shadow-lg backdrop-blur-md justify-between"
            >
              {blockingError ? (
                <TwView
                  testID="terms-offline-view"
                  className="flex-1 justify-center items-center px-4 gap-3 self-center max-w-md"
                >
                  <ThemedText
                    className="text-2xl font-bold text-center mb-1"
                    style={{ color: colors.homeCardText }}
                  >
                    {blockingError.title}
                  </ThemedText>
                  <ThemedText
                    className="text-sm text-center mb-6"
                    style={{ color: colors.homeCardSubtext }}
                  >
                    {blockingError.description}
                  </ThemedText>
                  <TwView className="w-full max-w-xs">
                    <Button
                      testID="terms-retry-button"
                      accessibilityLabel={t('terms.retry')}
                      label={t('terms.retry')}
                      variant="primary"
                      size="lg"
                      className="w-full"
                      onPress={onRetry}
                    />
                  </TwView>
                </TwView>
              ) : (
                <>
                  {/* Card Header */}
                  <TwView className="mb-2 gap-0.5">
                    <ThemedText
                      testID="terms-title"
                      className="text-2xl font-bold leading-tight"
                      style={{ color: colors.homeCardText }}
                    >
                      {terms?.title ?? t('terms.title')}
                    </ThemedText>
                    {terms?.version && (
                      <ThemedText
                        testID="terms-version"
                        className="text-xs font-bold uppercase tracking-wider"
                        style={{ color: colors.homeCardSubtext }}
                      >
                        {t('terms.version', { version: terms.version })}
                      </ThemedText>
                    )}
                  </TwView>

                  {/* Scrollable Terms Text in dark translucent card container */}
                  <TwView
                    className={`card-container flex-1 my-2 p-4 rounded-2xl overflow-hidden ${
                      Platform.OS === 'web' ? 'outline-none' : ''
                    }`}
                  >
                    <TwScrollView
                      testID="terms-content-scroll"
                      className={`flex-1 ${Platform.OS === 'web' ? 'outline-none' : ''}`}
                      showsVerticalScrollIndicator={true}
                    >
                      <TwView testID="terms-content" className="py-1">
                        {terms?.content ? renderMarkdownContent(terms.content) : null}
                      </TwView>
                    </TwScrollView>
                  </TwView>

                  {/* Error Notification */}
                  {error && (
                    <TwView className="my-1.5 p-2.5 bg-error/10 border border-error/30 rounded-xl">
                      <ThemedText
                        testID="terms-error-message"
                        className="text-error text-xs text-center font-semibold"
                      >
                        {error}
                      </ThemedText>
                    </TwView>
                  )}

                  <TwView className="w-full self-stretch mt-2">
                    <Button
                      testID="terms-accept-button"
                      accessibilityLabel={t('terms.accept')}
                      label={isSubmitting ? t('terms.accepting') : t('terms.accept')}
                      variant="primary"
                      size="lg"
                      className="w-full"
                      loading={isSubmitting}
                      disabled={isSubmitting}
                      onPress={handleAccept}
                    />
                  </TwView>
                </>
              )}
            </TwView>
          </TwView>
        </TwView>
      </TwView>
    </ModalPrimitive>
  );
}
