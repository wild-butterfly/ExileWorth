import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { formatExchangeAmount, type ExchangeQuote } from '@vaaluation/trade-client';
import { colors, fonts, spacing, surfaces, radii, typography } from '@vaaluation/ui';
import { ChoiceMenu } from './ChoiceMenu';

const UNIT_NAMES: Record<string, string> = {
  chaos: 'Chaos',
  exalted: 'Exalted',
  divine: 'Divine',
};
const nameOf = (currency: string) => UNIT_NAMES[currency] ?? currency;
const timeOf = (at: number) =>
  new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

/**
 * One exchange price in the currency the player chose. Exchange quotes never
 * reuse the trade-listing headline or its labels.
 */
export function ExchangePriceCard({
  quote,
  currency = null,
  onCurrencyChange,
}: {
  quote: ExchangeQuote;
  /** The remembered choice. Null, or one without a rate, shows the game's base. */
  currency?: string | null;
  onCurrencyChange?: (currency: string) => void;
}) {
  const [choosing, setChoosing] = useState(false);
  const completed = quote.source === 'completed-exchange';
  const { unit, perItemChaos, stackChaos } = quote;
  if (perItemChaos === null)
    return (
      <View style={styles.card}>
        <Text style={styles.none}>No exchange offers in {nameOf(unit)}</Text>
        <Text style={styles.detail}>
          Exchange · bulk offers · checked {timeOf(quote.updatedAt)}
        </Text>
      </View>
    );

  const prices = [
    { currency: unit, perItem: perItemChaos, stack: stackChaos },
    ...quote.equivalents,
  ];
  const shown = prices.find((price) => price.currency === currency) ?? prices[0]!;
  // The in-game panel is only as tall as its content and would cut the list off.
  const room = choosing ? { minHeight: 76 + prices.length * 25 } : null;
  return (
    <View style={[styles.card, room]}>
      <View style={styles.headline}>
        <Text style={styles.price} numberOfLines={1} adjustsFontSizeToFit>
          {formatExchangeAmount(shown.perItem)}
          <Text style={styles.unit}>{` ${shown.currency} each`}</Text>
        </Text>
        {prices.length > 1 && onCurrencyChange ? (
          <ChoiceMenu
            name="Price in"
            label={nameOf(shown.currency)}
            choices={prices.map((price) => ({
              id: price.currency,
              label: `${nameOf(price.currency)} · ${formatExchangeAmount(price.perItem)}`,
            }))}
            selected={shown.currency}
            onChange={onCurrencyChange}
            onToggle={setChoosing}
            size="page"
            alignRight
            menuMinWidth={170}
          />
        ) : null}
      </View>
      {shown.stack !== null && quote.quantity > 1 ? (
        <View style={styles.stack}>
          <Text style={styles.stackLabel}>{`Your stack of ${quote.quantity}`}</Text>
          <Text style={styles.stackPrice}>
            {`${formatExchangeAmount(shown.stack)} ${shown.currency}`}
          </Text>
        </View>
      ) : null}
      {completed ? (
        <Text style={styles.detail}>
          {`Exchange · completed trades · ${quote.tradedUnits?.toLocaleString() ?? 0} traded in the hour to ${timeOf(quote.updatedAt)}`}
        </Text>
      ) : (
        <Text style={styles.detail}>
          {quote.item.id === unit
            ? `Exchange · ${nameOf(unit)} is the reference currency.`
            : `Exchange · bulk offers · ${quote.rate?.sampleSize ?? 0} sampled at ${timeOf(quote.updatedAt)}. Asking rates, not live in-game exchange orders; sellers may require bulk purchases.`}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  // Above what follows, so the open currency list is never covered by it.
  card: { padding: spacing.md, gap: spacing.md, zIndex: 20 },
  headline: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    zIndex: 20,
  },
  price: {
    flexShrink: 1,
    color: colors.textPrimary,
    fontFamily: fonts.sans,
    fontSize: 32,
    fontWeight: '700',
  },
  unit: {
    color: colors.textSecondary,
    fontSize: typography.sizeTitle,
    fontWeight: '400',
  },
  stack: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: surfaces.chip,
    borderColor: surfaces.chipBorder,
    borderWidth: 1,
    borderRadius: radii.input,
  },
  stackLabel: { color: colors.textSecondary, fontSize: typography.sizeBody },
  stackPrice: {
    color: colors.textPrimary,
    fontSize: typography.sizeTitle,
    fontWeight: '600',
  },
  none: { color: colors.textPrimary, fontSize: typography.sizeTitle, fontWeight: '600' },
  detail: { color: colors.textSecondary, fontSize: typography.sizeCaption },
});
