'use client';

import { useEffect, useState } from 'react';
import { getRegisteredTool } from '../tools/registry';

export const FAVORITES_STORAGE_KEY = 'n1_client_tools_favs_v1';
export const LEGACY_FAVORITES_STORAGE_KEY = 'n1_favorite_tools';
export const RECENT_TOOLS_STORAGE_KEY = 'n1_client_tools_recent_v1';
export const RECENT_COMMANDS_STORAGE_KEY = 'n1_recent_commands_v1';
export const ACTIVITY_PREFS_STORAGE_KEY = 'n1_activity_prefs_v1';
export const PREFERENCES_EVENT = 'n1:preferences-updated';

const MAX_RECENT_TOOLS = 12;
const MAX_RECENT_COMMANDS = 8;

export interface ActivityPreferences {
  version: 1;
  recentHistoryEnabled: boolean;
}

export interface ActivitySnapshot {
  favorites: string[];
  recentTools: string[];
  recentCommands: string[];
  recentHistoryEnabled: boolean;
}

const DEFAULT_ACTIVITY_PREFS: ActivityPreferences = {
  version: 1,
  recentHistoryEnabled: true,
};

function safeReadJson<T>(key: string): T | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function safeWriteJson(key: string, value: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota or private-mode access failures
  }
}

function sanitizeRegisteredSlugList(raw: unknown, max: number): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const entry = getRegisteredTool(item);
    if (!entry || seen.has(entry.slug)) continue;
    seen.add(entry.slug);
    out.push(entry.slug);
    if (out.length >= max) break;
  }
  return out;
}

export function getActivityPreferences(): ActivityPreferences {
  const parsed = safeReadJson<Partial<ActivityPreferences>>(ACTIVITY_PREFS_STORAGE_KEY);
  if (
    parsed &&
    parsed.version === 1 &&
    typeof parsed.recentHistoryEnabled === 'boolean'
  ) {
    return {
      version: 1,
      recentHistoryEnabled: parsed.recentHistoryEnabled,
    };
  }
  return DEFAULT_ACTIVITY_PREFS;
}

export function getFavorites(): string[] {
  const primary = safeReadJson<unknown>(FAVORITES_STORAGE_KEY);
  if (Array.isArray(primary)) {
    return sanitizeRegisteredSlugList(primary, 32);
  }
  const legacy = safeReadJson<unknown>(LEGACY_FAVORITES_STORAGE_KEY);
  return sanitizeRegisteredSlugList(legacy, 32);
}

export function getRecentTools(): string[] {
  const prefs = getActivityPreferences();
  if (!prefs.recentHistoryEnabled) return [];
  return sanitizeRegisteredSlugList(safeReadJson<unknown>(RECENT_TOOLS_STORAGE_KEY), MAX_RECENT_TOOLS);
}

export function getRecentCommands(): string[] {
  const prefs = getActivityPreferences();
  if (!prefs.recentHistoryEnabled) return [];
  const raw = safeReadJson<unknown>(RECENT_COMMANDS_STORAGE_KEY);
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    // Only keep bounded non-sensitive command identifiers (strictly <= 80 safe chars)
    if (!trimmed || trimmed.length > 80 || !/^[a-z0-9.:_-]+$/i.test(trimmed)) continue;
    if (seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
    if (out.length >= MAX_RECENT_COMMANDS) break;
  }
  return out;
}

export function getActivitySnapshot(): ActivitySnapshot {
  return {
    favorites: getFavorites(),
    recentTools: getRecentTools(),
    recentCommands: getRecentCommands(),
    recentHistoryEnabled: getActivityPreferences().recentHistoryEnabled,
  };
}

function notifyPreferencesChanged(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(PREFERENCES_EVENT));
}

export function setFavorites(slugs: string[]): string[] {
  const clean = sanitizeRegisteredSlugList(slugs, 32);
  safeWriteJson(FAVORITES_STORAGE_KEY, clean);
  safeWriteJson(LEGACY_FAVORITES_STORAGE_KEY, clean);
  notifyPreferencesChanged();
  return clean;
}

export function toggleFavoriteTool(slug: string): string[] {
  const entry = getRegisteredTool(slug);
  if (!entry) return getFavorites();
  const current = getFavorites();
  const next = current.includes(entry.slug)
    ? current.filter(s => s !== entry.slug)
    : [entry.slug, ...current];
  return setFavorites(next);
}

export function moveFavoriteTool(slug: string, direction: 'up' | 'down'): string[] {
  const current = [...getFavorites()];
  const idx = current.indexOf(slug);
  if (idx === -1) return current;
  const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (targetIdx < 0 || targetIdx >= current.length) return current;
  const [item] = current.splice(idx, 1);
  if (!item) return current;
  current.splice(targetIdx, 0, item);
  return setFavorites(current);
}

export function recordRecentTool(slug: string): string[] {
  const prefs = getActivityPreferences();
  if (!prefs.recentHistoryEnabled) return [];
  const entry = getRegisteredTool(slug);
  if (!entry) return getRecentTools();
  const current = getRecentTools();
  const next = [entry.slug, ...current.filter(s => s !== entry.slug)].slice(0, MAX_RECENT_TOOLS);
  safeWriteJson(RECENT_TOOLS_STORAGE_KEY, next);
  notifyPreferencesChanged();
  return next;
}

export function clearRecentTools(): void {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(RECENT_TOOLS_STORAGE_KEY);
      window.localStorage.removeItem(RECENT_COMMANDS_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }
  notifyPreferencesChanged();
}

export function recordRecentCommand(commandId: string): string[] {
  const prefs = getActivityPreferences();
  if (!prefs.recentHistoryEnabled) return [];
  if (!commandId || commandId.length > 80 || !/^[a-z0-9.:_-]+$/i.test(commandId)) {
    return getRecentCommands();
  }
  // Never store dynamic 6-char drop-code queries in command history
  if (commandId.startsWith('drop-code:')) {
    return getRecentCommands();
  }
  const current = getRecentCommands();
  const next = [commandId, ...current.filter(id => id !== commandId)].slice(0, MAX_RECENT_COMMANDS);
  safeWriteJson(RECENT_COMMANDS_STORAGE_KEY, next);
  notifyPreferencesChanged();
  return next;
}

export function setRecentHistoryEnabled(enabled: boolean): ActivityPreferences {
  const next: ActivityPreferences = { version: 1, recentHistoryEnabled: enabled };
  safeWriteJson(ACTIVITY_PREFS_STORAGE_KEY, next);
  if (!enabled) {
    try {
      window.localStorage.removeItem(RECENT_TOOLS_STORAGE_KEY);
      window.localStorage.removeItem(RECENT_COMMANDS_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }
  notifyPreferencesChanged();
  return next;
}

export function subscribeActivity(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => listener();
  window.addEventListener(PREFERENCES_EVENT, handler);
  window.addEventListener('storage', handler);
  return () => {
    window.removeEventListener(PREFERENCES_EVENT, handler);
    window.removeEventListener('storage', handler);
  };
}

/**
 * Unified React hook keeping Sidebar, Portal, Tools Catalog, Command Center,
 * Workspace Launcher, and Dashboard synchronized with one canonical source of truth.
 */
export function useActivityPreferences(): ActivitySnapshot {
  const [snapshot, setSnapshot] = useState<ActivitySnapshot>(() => ({
    favorites: [],
    recentTools: [],
    recentCommands: [],
    recentHistoryEnabled: true,
  }));

  useEffect(() => {
    const sync = () => setSnapshot(getActivitySnapshot());
    sync();
    return subscribeActivity(sync);
  }, []);

  return snapshot;
}
