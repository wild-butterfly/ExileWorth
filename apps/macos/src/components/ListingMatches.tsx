import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { describeMatches, matchText, missingText } from '@vaaluation/trade-client';
import type { ComparedListing, OtherModifier } from '@vaaluation/trade-client';
import { borders, fonts, radii, semantic, spacing, text } from '@vaaluation/ui';

/** Which of the item's other modifiers one listing also has, and which it lacks. */
export function AlsoHas({ listing }: { listing: ComparedListing }) {
  if (listing.also.length === 0) return null;
  const missing = missingText(listing);
  return (
    <Text style={styles.names} numberOfLines={1}>
      {matchText(listing)}
      {missing ? <Text style={styles.missing}>{` · ${missing}`}</Text> : null}
    </Text>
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
  const summary = describeMatches(listings, others, checked);
  if (summary === null) return null;
  return (
    <View style={styles.box}>
      <View style={styles.summary}>
        <Text style={styles.title}>{summary.title}</Text>
        <Text style={styles.detail}>
          {summary.detail}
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
  names: {
    paddingBottom: 3,
    fontFamily: fonts.sans,
    fontSize: 10.5,
    color: semantic.up,
  },
  missing: { color: text.secondary },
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
