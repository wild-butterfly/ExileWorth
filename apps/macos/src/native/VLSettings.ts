import { NativeModules } from 'react-native';
import type { AppSettings } from '@vaaluation/shared-types';
import { settingsFromJSON } from '../state/mergeSettings';

/** Whether macOS opens the app at login; "requiresApproval" needs System Settings. */
export type LoginItemStatus = 'enabled' | 'disabled' | 'requiresApproval';

interface VLSettingsNative {
  getSettings(): Promise<string | null>;
  setSettings(json: string): Promise<void>;
  getOpenAtLogin(): Promise<LoginItemStatus>;
  setOpenAtLogin(enabled: boolean): Promise<LoginItemStatus>;
  openLoginItemsSettings(): Promise<void>;
}

const native = NativeModules.VLSettings as VLSettingsNative;

export async function loadSettings(): Promise<AppSettings> {
  return settingsFromJSON(await native.getSettings());
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  await saveSettingsJSON(JSON.stringify(settings));
}

/** Saves an already serialized settings blob; every window then hears of it. */
export async function saveSettingsJSON(json: string): Promise<void> {
  await native.setSettings(json);
}

export function getOpenAtLogin(): Promise<LoginItemStatus> {
  return native.getOpenAtLogin();
}

export function setOpenAtLogin(enabled: boolean): Promise<LoginItemStatus> {
  return native.setOpenAtLogin(enabled);
}

export function openLoginItemsSettings(): Promise<void> {
  return native.openLoginItemsSettings();
}
