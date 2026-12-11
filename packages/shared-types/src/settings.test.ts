import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  effectiveListingStatus,
  KEY_CODE_D,
  KEY_CODE_SPACE,
  leagueChange,
  normalizeGame,
  selectedLeagueId,
} from './settings';

describe('DEFAULT_SETTINGS', () => {
  it('matches the documented default shortcuts', () => {
    const { priceCheck, priceCheckPersistent, toggleOverlay } = DEFAULT_SETTINGS.hotkeys;

    // Ctrl+D
    expect(priceCheck).toMatchObject({
      keyCode: KEY_CODE_D,
      control: true,
      option: false,
      shift: false,
      command: false,
    });

    // Ctrl+Option+D
    expect(priceCheckPersistent).toMatchObject({
      keyCode: KEY_CODE_D,
      control: true,
      option: true,
      shift: false,
      command: false,
    });

    // Shift+Space
    expect(toggleOverlay).toMatchObject({
      keyCode: KEY_CODE_SPACE,
      control: false,
      option: false,
      shift: true,
      command: false,
    });
  });

  it('never uses the Command modifier by default (conflicts with system shortcuts)', () => {
    for (const combo of Object.values(DEFAULT_SETTINGS.hotkeys)) {
      expect(combo?.command).toBe(false);
    }
  });

  it('starts with onboarding incomplete, no league, and debug logging off', () => {
    expect(DEFAULT_SETTINGS.onboardingCompleted).toBe(false);
    expect(DEFAULT_SETTINGS.leagueId).toBeNull();
    expect(DEFAULT_SETTINGS.debugLogging).toBe(false);
  });

  it('round-trips through JSON without loss', () => {
    expect(JSON.parse(JSON.stringify(DEFAULT_SETTINGS))).toEqual(DEFAULT_SETTINGS);
  });
});

describe('game setting', () => {
  it('defaults to Path of Exile 1 with no league for either game', () => {
    expect(DEFAULT_SETTINGS.game).toBe('poe1');
    expect(DEFAULT_SETTINGS.poe2LeagueId).toBeNull();
  });

  it('keeps a separate league per game', () => {
    const settings = {
      game: 'poe2' as const,
      leagueId: 'Covens',
      poe2LeagueId: 'Hardcore',
    };
    expect(selectedLeagueId(settings)).toBe('Hardcore');
    expect(selectedLeagueId({ ...settings, game: 'poe1' })).toBe('Covens');
    expect(leagueChange('poe2', 'Standard')).toEqual({ poe2LeagueId: 'Standard' });
    expect(leagueChange('poe1', 'Standard')).toEqual({ leagueId: 'Standard' });
  });

  it('reads settings saved before PoE 2 support as PoE 1', () => {
    expect(normalizeGame(undefined)).toBe('poe1');
    expect(normalizeGame('poe3')).toBe('poe1');
    expect(normalizeGame('poe2')).toBe('poe2');
  });
});

describe('listing status setting', () => {
  it('defaults to Instant Buyout on PoE 2 and both kinds on PoE 1', () => {
    expect(DEFAULT_SETTINGS.listingStatus).toBeNull();
    expect(effectiveListingStatus({ game: 'poe2', listingStatus: null })).toBe(
      'securable',
    );
    expect(effectiveListingStatus({ game: 'poe1', listingStatus: null })).toBe(
      'available',
    );
  });

  it('uses the chosen sellers for either game', () => {
    expect(effectiveListingStatus({ game: 'poe2', listingStatus: 'online' })).toBe(
      'online',
    );
    expect(effectiveListingStatus({ game: 'poe1', listingStatus: 'securable' })).toBe(
      'securable',
    );
  });
});
