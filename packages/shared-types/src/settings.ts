import type { Game, ListingStatus } from './game';
import { defaultListingStatus, isGame, isListingStatus } from './game';

/**
 * A keyboard shortcut, stored in a layout-independent form.
 * `keyCode` is the macOS virtual key code; `characters` is a display-only
 * rendering of the key for the current layout (e.g. "D").
 */
export interface KeyCombo {
  readonly keyCode: number;
  readonly characters: string;
  readonly control: boolean;
  readonly option: boolean;
  readonly shift: boolean;
  readonly command: boolean;
}

export type HotkeyAction = 'priceCheck' | 'priceCheckPersistent' | 'toggleOverlay';

export type HotkeyConfig = {
  readonly [K in HotkeyAction]: KeyCombo | null;
};

/**
 * Modifiers sent with C to make the game copy an item. Path of Exile copies
 * the advanced item description on Ctrl + <Highlight> + C, and Highlight
 * defaults to Alt (Option on macOS). Players who rebind Highlight need the
 * other options.
 */
export type CopyModifiers = 'control-option' | 'control' | 'control-shift' | 'command';

/** Accent themes from the design system. */
export type ThemeSetting = 'vaalRed';

export interface AppSettings {
  /** Accent theme; switching it re-tints every screen. */
  readonly theme: ThemeSetting;
  /** Which game price checks are for. Path of Exile 1 unless the user switches. */
  readonly game: Game;
  /**
   * Path of Exile 1 trade league id, e.g. "Standard". Null until the user
   * picks one; the newest league is used meanwhile.
   */
  readonly leagueId: string | null;
  /**
   * Path of Exile 2 trade league id. Kept apart from `leagueId` so switching
   * games never carries a league name into the wrong trade site.
   */
  readonly poe2LeagueId: string | null;
  /**
   * Which sellers price checks count: Instant Buyout, In Person or both.
   * Null uses the game's default (Instant Buyout on PoE 2, both on PoE 1).
   */
  readonly listingStatus: ListingStatus | null;
  readonly copyModifiers: CopyModifiers;
  /**
   * Watch the client log for trade whispers. Off by default: the log also
   * contains private conversation, so reading it is the user's choice.
   */
  readonly tradeWhispersEnabled: boolean;
  /** Raise the overlay automatically when a buy request arrives. */
  readonly showOverlayOnTradeWhisper: boolean;
  /** Canned whispers offered on a trade request. Each send is one command. */
  readonly quickReplies: readonly string[];
  /** Sent by the one-press Thanks button. */
  readonly thanksMessage: string;
  readonly hotkeys: HotkeyConfig;
  /** Whether the overlay may be dragged to a new position. */
  readonly overlayUnlocked: boolean;
  /** Verbose logging, including full item text. Off by default. */
  readonly debugLogging: boolean;
  /** Whether the user has completed onboarding. */
  readonly onboardingCompleted: boolean;
  /** Whether the one-time "open at login?" question has been answered. */
  readonly startupPromptAnswered: boolean;
  /** Settings schema version for future migrations. */
  readonly schemaVersion: 1;
}

/** macOS virtual key codes for the default shortcuts. */
export const KEY_CODE_D = 2;
export const KEY_CODE_SPACE = 49;

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'vaalRed',
  game: 'poe1',
  leagueId: null,
  poe2LeagueId: null,
  listingStatus: null,
  copyModifiers: 'control-option',
  tradeWhispersEnabled: false,
  showOverlayOnTradeWhisper: true,
  quickReplies: [
    'Hi, I am ready to trade. Sending an invite now.',
    'Hi, one moment please.',
    'Sorry, that one is already sold.',
  ],
  thanksMessage: 'Thanks, have a nice day!',
  hotkeys: {
    priceCheck: {
      keyCode: KEY_CODE_D,
      characters: 'D',
      control: true,
      option: false,
      shift: false,
      command: false,
    },
    priceCheckPersistent: {
      keyCode: KEY_CODE_D,
      characters: 'D',
      control: true,
      option: true,
      shift: false,
      command: false,
    },
    toggleOverlay: {
      keyCode: KEY_CODE_SPACE,
      characters: 'Space',
      control: false,
      option: false,
      shift: true,
      command: false,
    },
  },
  overlayUnlocked: false,
  debugLogging: false,
  onboardingCompleted: false,
  startupPromptAnswered: false,
  schemaVersion: 1,
};

/** The league the user chose for the game they are playing, if any. */
export function selectedLeagueId(
  settings: Pick<AppSettings, 'game' | 'leagueId' | 'poe2LeagueId'>,
): string | null {
  return settings.game === 'poe2' ? settings.poe2LeagueId : settings.leagueId;
}

/** The settings change that records a league choice for the current game. */
export function leagueChange(
  game: Game,
  leagueId: string | null,
): Pick<AppSettings, 'leagueId'> | Pick<AppSettings, 'poe2LeagueId'> {
  return game === 'poe2' ? { poe2LeagueId: leagueId } : { leagueId };
}

/** The listing filter in effect for the current game. */
export function effectiveListingStatus(
  settings: Pick<AppSettings, 'game' | 'listingStatus'>,
): ListingStatus {
  return isListingStatus(settings.listingStatus)
    ? settings.listingStatus
    : defaultListingStatus(settings.game);
}

/** Settings written by older versions have no game; they were PoE 1. */
export function normalizeGame(value: unknown): Game {
  return isGame(value) ? value : 'poe1';
}
