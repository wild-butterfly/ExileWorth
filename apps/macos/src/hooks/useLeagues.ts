import { useCallback, useEffect, useRef, useState } from 'react';
import type { Game, League } from '@vaaluation/shared-types';
import { getTradeClient } from '../services/trade';

export interface LeaguesState {
  leagues: League[];
  loading: boolean;
  error: string | null;
  reload: () => void;
}

/**
 * Loads the current trade leagues for one game. Results are cached by the
 * client for fifteen minutes, so remounting a screen does not re-request
 * them, while a league GGG starts mid-session still shows up without a
 * restart or an app update.
 */
export function useLeagues(game: Game): LeaguesState {
  const [leagues, setLeagues] = useState<League[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A slow answer for the game the user just switched away from is dropped.
  const latest = useRef(0);

  const reload = useCallback(() => {
    const request = ++latest.current;
    setLeagues([]);
    setLoading(true);
    setError(null);
    getTradeClient(game)
      .getLeagues()
      .then((result) => {
        if (request !== latest.current) return;
        setLeagues(result);
        setLoading(false);
      })
      .catch((cause: unknown) => {
        if (request !== latest.current) return;
        setError(cause instanceof Error ? cause.message : 'Could not load leagues.');
        setLoading(false);
      });
  }, [game]);

  useEffect(reload, [reload]);

  // While only the built-in permanent leagues are known (the trade site's
  // list was empty), ask again every minute so a new league shows up.
  const fallback =
    leagues.length > 0 && leagues.every((league) => league.fallback === true);
  useEffect(() => {
    if (!fallback) return;
    const timer = setInterval(() => {
      const request = ++latest.current;
      getTradeClient(game)
        .getLeagues()
        .then((result) => {
          if (request === latest.current) setLeagues(result);
        })
        .catch(() => {});
    }, 60_000);
    return () => clearInterval(timer);
  }, [fallback, game]);

  return { leagues, loading, error, reload };
}
