import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { League } from '@vaaluation/shared-types';
import { colors, radii, spacing, typography } from '@vaaluation/ui';

/**
 * The league as a dropdown beside the PoE 1 / PoE 2 switch, so a league can
 * be changed where prices are checked instead of in Settings.
 */
export function LeaguePicker({
  leagues,
  selected,
  onChange,
}: {
  leagues: readonly League[];
  selected: string | null;
  onChange: (leagueId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const current = leagues.find(({ id }) => id === selected);
  const label = current?.text ?? selected ?? 'No league';
  const fallback =
    leagues.length > 0 && leagues.every((league) => league.fallback === true);

  return (
    <View style={styles.wrap}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Trade league: ${label}. Change`}
        accessibilityState={{ expanded: open, disabled: leagues.length === 0 }}
        disabled={leagues.length === 0}
        style={styles.button}
        onPress={() => setOpen((value) => !value)}
      >
        <Text style={styles.text}>{label} ▾</Text>
      </Pressable>
      {open ? (
        <View style={styles.menu} accessibilityRole="menu">
          {leagues.map((league) => {
            const active = league.id === selected;
            return (
              <Pressable
                key={league.id}
                accessibilityRole="menuitem"
                accessibilityState={{ selected: active }}
                style={[styles.option, active && styles.optionActive]}
                onPress={() => {
                  setOpen(false);
                  if (!active) onChange(league.id);
                }}
              >
                <Text style={styles.text}>
                  {active ? '✓ ' : '   '}
                  {league.text}
                </Text>
              </Pressable>
            );
          })}
          {fallback ? (
            <Text style={styles.note}>
              The trade site is not listing leagues right now, so only the permanent ones
              are shown. A new league appears here once it is listed.
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'relative', zIndex: 20 },
  button: {
    backgroundColor: colors.obsidian,
    borderColor: colors.gold,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
  },
  text: { color: colors.textPrimary, fontSize: typography.sizeCaption },
  menu: {
    position: 'absolute',
    top: 26,
    right: 0,
    minWidth: 200,
    maxWidth: 280,
    padding: spacing.xs,
    backgroundColor: colors.obsidian,
    borderColor: colors.gold,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radii.sm,
    shadowColor: '#000',
    shadowOpacity: 0.4,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  option: { paddingHorizontal: spacing.sm, paddingVertical: 5, borderRadius: radii.sm },
  optionActive: { backgroundColor: colors.vaalRed },
  note: {
    color: colors.textSecondary,
    fontSize: typography.sizeCaption,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
});
