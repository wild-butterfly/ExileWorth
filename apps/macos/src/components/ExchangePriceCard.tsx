import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { formatExchangeAmount, type ExchangeQuote } from '@vaaluation/trade-client';
import { useTheme, spacing, radii, typography } from '@vaaluation/ui';

/** Exchange quotes never reuse the trade-listing headline or its labels. */
const UNIT_NAMES: Record<string, string> = { chaos: 'Chaos', exalted: 'Exalted' };

export function ExchangePriceCard({ quote }: { quote: ExchangeQuote }) {
  const theme = useTheme();
  // Chaos on PoE 1, exalted on PoE 2.
  const completed = quote.source === 'completed-exchange';
  const unit = quote.unit;
  const unitName = UNIT_NAMES[unit] ?? unit;
  // The other main currencies; one without a known rate is simply not listed.
  const others = (amount: 'perItem' | 'stack') =>
    quote.equivalents
      .map((other) => `${formatExchangeAmount(other[amount])} ${other.currency}`)
      .join(' · ');
  return (
    <View style={styles.card}>
      <View style={styles.source}>
        <Text
          style={[styles.tag, { color: theme.accentText, borderColor: theme.accent }]}
        >
          Exchange
        </Text>
        <Text style={styles.detail}>
          {completed ? 'Completed trades · ' : 'Bulk offers · '}
          {unitName}
        </Text>
      </View>
      <Text style={styles.price}>
        {quote.perItemChaos === null
          ? `No exchange offers in ${unitName}`
          : `${formatExchangeAmount(quote.perItemChaos)} ${unit} each`}
      </Text>
      {quote.perItemChaos !== null && quote.equivalents.length > 0 ? (
        <Text style={styles.equivalents}>≈ {others('perItem')} each</Text>
      ) : null}
      {quote.stackChaos !== null && quote.quantity > 1 ? (
        <Text style={styles.stack}>
          {quote.quantity} in stack ≈ {formatExchangeAmount(quote.stackChaos)} {unit}
          {quote.equivalents.length > 0 ? ` · ${others('stack')}` : ''}
        </Text>
      ) : null}
      {completed ? (
        <Text style={styles.detail}>
          {quote.tradedUnits} traded · hourly average ending{' '}
          {new Date(quote.updatedAt).toLocaleString()}
        </Text>
      ) : (
        <>
          <Text style={styles.detail}>
            {quote.item.id === unit
              ? `${unitName} is the reference currency.`
              : `${quote.rate?.sampleSize ?? 0} sampled offers · sellers may require bulk purchases.`}
          </Text>
          <Text style={styles.detail}>
            Checked{' '}
            {new Date(quote.updatedAt).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            })}{' '}
            · cached up to 5 min
          </Text>
          <Text style={styles.detail}>
            Bulk asking rates, not live in-game exchange orders.
          </Text>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: spacing.lg, gap: spacing.sm },
  source: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  tag: {
    fontSize: 11,
    fontWeight: '700',
    borderWidth: 1,
    borderRadius: radii.sm,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  price: { color: '#f1e9eb', fontSize: 22, fontWeight: '600' },
  equivalents: { color: '#f1e9eb', fontSize: typography.sizeBody, fontWeight: '600' },
  stack: { color: '#e0d0d4', fontSize: typography.sizeBody },
  detail: { color: '#a8999e', fontSize: 11 },
});
