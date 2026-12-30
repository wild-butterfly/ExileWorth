import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { closestListings, formatAmount, summarize } from '@vaaluation/trade-client';
import type { ComparedListing, OtherModifier } from '@vaaluation/trade-client';
import { borders, fonts, radii, semantic, spacing, text } from '@vaaluation/ui';

/** Which of the item's other modifiers one listing also has. */
export function AlsoHas({ listing, of }: { listing: ComparedListing; of: number }) {
  if (listing.also.length === 0) return null;
  return (
    <View style={styles.also}>
      <Text style={styles.names} numberOfLines={1}>
        {listing.also
          .map(({ name, value }) => `✓ ${name} ${formatAmount(value)}`)
          .join('   ')}
      </Text>
      <Text style={styles.count}>{`${listing.also.length} of ${of}`}</Text>
    </View>
  );
}

/** What the listings closest to the item ask, and a way to look at more of them. */
export function ClosestMatches({
  listings,
  others,
  checked,
  total,
  more,
  onMore,
}: {
  listings: readonly ComparedListing[];
  others: readonly OtherModifier[];
  /** How many of the found listings have been loaded. */
  checked: number;
  total: number;
  /** Null when no further listing can be loaded. */
  more: 'ready' | 'loading' | 'failed' | null;
  onMore: () => void;
}) {
  if (others.length === 0 || listings.length === 0) return null;
  const closest = closestListings(listings);
  const price = summarize(closest);
  const names = others.map(({ name }) => name).join(', ');
  return (
    <View style={styles.box}>
      <View style={styles.summary}>
        <Text style={styles.title}>
          {price
            ? `Closest matches: ${formatAmount(price.min)}${
                price.max > price.min ? `–${formatAmount(price.max)}` : ''
              } ${price.currency}`
            : 'No close matches yet'}
        </Text>
        <Text style={styles.detail}>
          {price
            ? `${closest.length} of ${checked} checked also ${
                closest.length === 1 ? 'has' : 'have'
              } ${closest[0]!.also.length} of your ${others.length} other modifiers.`
            : `None of the ${checked} checked has ${names}.`}
          {more === 'failed' ? ' Could not load more. Try again shortly.' : ''}
        </Text>
      </View>
      {more !== null ? (
        <Pressable
          style={[styles.button, more === 'loading' && styles.disabled]}
          disabled={more === 'loading'}
          onPress={onMore}
          accessibilityRole="button"
          accessibilityLabel={`Check more listings, ${checked} of ${total} checked`}
        >
          <Text style={styles.buttonText}>
            {more === 'loading' ? 'Checking…' : 'Check more'}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  also: { flexDirection: 'row', gap: spacing.sm, paddingBottom: 3 },
  names: { flex: 1, fontFamily: fonts.sans, fontSize: 10.5, color: semantic.up },
  count: { fontFamily: fonts.mono, fontSize: 10, color: text.dim },
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
  },
  summary: { flex: 1 },
  title: { fontFamily: fonts.sans, fontSize: 12, fontWeight: '600', color: text.primary },
  detail: {
    fontFamily: fonts.sans,
    fontSize: 10.5,
    lineHeight: 15,
    color: text.secondary,
  },
  button: {
    borderWidth: 1,
    borderColor: borders.glass,
    borderRadius: radii.field,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  disabled: { opacity: 0.5 },
  buttonText: { fontFamily: fonts.sans, fontSize: 11, color: text.primary },
});
