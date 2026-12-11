import { NativeEventEmitter, NativeModules } from 'react-native';

/** What the native updater (Sparkle) knows; see UpdateController.swift. */
export interface UpdateStatus {
  /** False in builds without a signing key (development builds): updating is off. */
  configured: boolean;
  currentVersion: string;
  latestVersion: string | null;
  updateAvailable: boolean;
  checking: boolean;
  automatic: boolean;
  /** Epoch milliseconds of the last completed check. */
  lastChecked: number | null;
  releaseNotesUrl: string | null;
  problem: string | null;
}

interface VLUpdatesNative {
  getStatus(): Promise<unknown>;
  checkForUpdates(): void;
  installUpdate(): void;
  setAutomaticChecks(enabled: boolean): Promise<unknown>;
}

const native = NativeModules.VLUpdates as VLUpdatesNative | undefined;

const text = (value: unknown): string | null =>
  typeof value === 'string' ? value : null;

/** Validates the native payload; anything missing reads as "not configured". */
export function parseUpdateStatus(value: unknown): UpdateStatus {
  const data = (typeof value === 'object' && value !== null ? value : {}) as Record<
    string,
    unknown
  >;
  const latestVersion = text(data.latestVersion);
  return {
    configured: data.configured === true,
    currentVersion: text(data.currentVersion) ?? '',
    latestVersion,
    updateAvailable: data.updateAvailable === true && latestVersion !== null,
    checking: data.checking === true,
    automatic: data.automatic === true,
    lastChecked: typeof data.lastChecked === 'number' ? data.lastChecked : null,
    releaseNotesUrl: text(data.releaseNotesUrl),
    problem: text(data.problem),
  };
}

export async function getUpdateStatus(): Promise<UpdateStatus> {
  return parseUpdateStatus(native ? await native.getStatus() : null);
}

/**
 * Checks without any Sparkle window; the result arrives as a status event.
 * With an update already found, opens the install window instead.
 */
export function checkForUpdates(): void {
  native?.checkForUpdates();
}

/** Opens Sparkle's window for the found update: what is new, then Install. */
export function installUpdate(): void {
  native?.installUpdate();
}

export async function setAutomaticUpdateChecks(enabled: boolean): Promise<UpdateStatus> {
  return parseUpdateStatus(native ? await native.setAutomaticChecks(enabled) : null);
}

export function onUpdateStatus(handler: (status: UpdateStatus) => void): () => void {
  if (!NativeModules.VLEvents) return () => {};
  const emitter = new NativeEventEmitter(NativeModules.VLEvents);
  const subscription = emitter.addListener('vl:update-status', (payload: unknown) =>
    handler(parseUpdateStatus(payload)),
  );
  return () => subscription.remove();
}
