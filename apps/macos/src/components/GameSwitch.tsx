import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { GAMES, gameLabel, gameShortLabel } from '@vaaluation/shared-types';
import type { Game } from '@vaaluation/shared-types';
import { colors, radii, spacing, typography } from '@vaaluation/ui';

/**
 * PoE 1 / PoE 2 switch kept beside the league on the Price Check screen, so
 * which game's trade site is asked is always in view.
 */
export function GameSwitch({
  game,
  onChange,
}: {
  game: Game;
  onChange: (game: Game) => void;
}) {
  return (
    <View style={styles.row} accessibilityRole="radiogroup">
      {GAMES.map((entry) => {
        const selected = entry === game;
        return (
          <Pressable
            key={entry}
            accessibilityRole="radio"
            accessibilityLabel={gameLabel(entry)}
            accessibilityState={{ selected }}
            style={[styles.button, selected && styles.selected]}
            onPress={() => {
              if (!selected) onChange(entry);
            }}
          >
            <Text style={styles.text}>{gameShortLabel(entry)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.xs },
  button: {
    backgroundColor: colors.obsidian,
    borderColor: colors.gold,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
  },
  selected: {
    backgroundColor: colors.vaalRed,
    borderColor: colors.vaalRedBright,
  },
  text: { color: colors.textPrimary, fontSize: typography.sizeCaption },
});
