import React from 'react';
import type { League } from '@vaaluation/shared-types';
import { ChoiceMenu } from './ChoiceMenu';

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
  const current = leagues.find(({ id }) => id === selected);
  const fallback =
    leagues.length > 0 && leagues.every((league) => league.fallback === true);
  return (
    <ChoiceMenu
      name="Trade league"
      alignRight
      label={current?.text ?? selected ?? 'No league'}
      choices={leagues.map(({ id, text }) => ({ id, label: text }))}
      selected={selected}
      onChange={onChange}
      note={
        fallback
          ? 'The trade site is not listing leagues right now, so only the permanent ones are shown. A new league appears here once it is listed.'
          : null
      }
    />
  );
}
