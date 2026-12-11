import { useCallback, useEffect, useRef, useState } from 'react';
import type { Game } from '@vaaluation/shared-types';
import type { TradeRequest } from '@vaaluation/trade-whispers';
import { clearTradeHistory, loadTradeHistory, saveTradeHistory } from '../native/VLTrade';

export interface HistoryEntry {
  readonly id: string;
  readonly request: TradeRequest;
  /** When the user marked the trade handled. */
  readonly completedAt: string;
  /** Which game it was. Entries saved before PoE 2 support have none: PoE 1. */
  readonly game?: Game;
}

const MAX_HISTORY = 300;
const NO_ENTRIES: HistoryEntry[] = [];

/**
 * Parses a saved history file. Entries that name the other game are left out,
 * so even a hand-edited file never mixes the two games.
 */
export function historyFromJSON(json: string | null, game: Game): HistoryEntry[] {
  if (json === null || json === '') return [];
  try {
    const parsed: unknown = JSON.parse(json);
    if (!Array.isArray(parsed)) return [];
    return (parsed as HistoryEntry[]).filter(
      (entry) =>
        typeof entry === 'object' && entry !== null && (entry.game ?? 'poe1') === game,
    );
  } catch {
    // A corrupt file should not break the screen; start fresh.
    return [];
  }
}

/**
 * One game's trade history, persisted locally.
 *
 * Only requests the user explicitly marked done are recorded — the app does
 * not keep a record of every whisper received, and nothing leaves the machine.
 * Each game has its own history; switching games shows the other one.
 */
export function useTradeHistory(game: Game) {
  // Entries are kept with their game, so the render right after a switch
  // never shows the other game's history.
  const [state, setState] = useState<{
    game: Game;
    entries: HistoryEntry[];
    loaded: boolean;
  }>({ game, entries: [], loaded: false });
  const dirty = useRef(false);

  const load = useCallback(() => {
    let cancelled = false;
    dirty.current = false;
    setState({ game, entries: [], loaded: false });
    loadTradeHistory(game)
      .then((json) => {
        if (!cancelled)
          setState({ game, entries: historyFromJSON(json, game), loaded: true });
      })
      .catch(() => {
        if (!cancelled) setState({ game, entries: [], loaded: true });
      });
    return () => {
      cancelled = true;
    };
  }, [game]);

  useEffect(load, [load]);

  // Persist after changes, never on the initial load, and only to the file of
  // the game the entries belong to.
  useEffect(() => {
    if (!state.loaded || !dirty.current) return;
    saveTradeHistory(state.game, JSON.stringify(state.entries)).catch(() => {});
  }, [state]);

  const record = useCallback(
    (request: TradeRequest) => {
      dirty.current = true;
      setState((current) => {
        if (current.game !== game) return current;
        const entry: HistoryEntry = {
          id: `${request.character}:${request.receivedAt}`,
          request,
          completedAt: new Date().toISOString(),
          game,
        };
        if (current.entries.some((existing) => existing.id === entry.id)) return current;
        return { ...current, entries: [entry, ...current.entries].slice(0, MAX_HISTORY) };
      });
    },
    [game],
  );

  const clear = useCallback(() => {
    dirty.current = false;
    setState({ game, entries: [], loaded: true });
    clearTradeHistory(game).catch(() => {});
  }, [game]);

  const current = state.game === game;
  const entries = current ? state.entries : NO_ENTRIES;
  const loaded = current && state.loaded;

  return { entries, loaded, record, clear, reload: load };
}
