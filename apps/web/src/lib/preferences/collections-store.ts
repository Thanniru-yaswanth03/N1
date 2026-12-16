'use client';

import { useEffect, useState } from 'react';
import { getRegisteredTool } from '../tools/registry';
import { PREFERENCES_EVENT, subscribeActivity } from './activity-store';

export const COLLECTIONS_STORAGE_KEY = 'n1_tool_collections_v1';
const MAX_COLLECTIONS = 16;
const MAX_TOOLS_PER_COLLECTION = 16;

export type CollectionColorToken = 'accent' | 'drop' | 'board' | 'duel' | 'tools';
export type CollectionIconToken = 'layers' | 'code' | 'image' | 'text' | 'calc';

export interface ToolCollection {
  id: string;
  name: string;
  color: CollectionColorToken;
  icon: CollectionIconToken;
  pinned: boolean;
  toolSlugs: string[];
  createdAt: number;
  updatedAt: number;
}

export interface CollectionsState {
  version: 1;
  collections: ToolCollection[];
  recoveredFromCorruption?: boolean;
}

export interface CollectionPresetTemplate {
  key: string;
  name: string;
  color: CollectionColorToken;
  icon: CollectionIconToken;
  toolSlugs: string[];
}

export const STARTER_COLLECTION_PRESETS: readonly CollectionPresetTemplate[] = [
  {
    key: 'dev-essentials',
    name: 'Developer Essentials',
    color: 'accent',
    icon: 'code',
    toolSlugs: ['json-formatter', 'jwt-debugger', 'regex-tester', 'cron-parser'],
  },
  {
    key: 'image-processing',
    name: 'Image Processing',
    color: 'tools',
    icon: 'image',
    toolSlugs: ['image-converter', 'jpg-to-pdf', 'image-compressor', 'image-metadata'],
  },
  {
    key: 'daily-utilities',
    name: 'Daily Utilities',
    color: 'board',
    icon: 'calc',
    toolSlugs: ['word-counter', 'markdown-formatter', 'percentage-calculator', 'qr-code-generator'],
  },
];

const VALID_COLORS = new Set<CollectionColorToken>(['accent', 'drop', 'board', 'duel', 'tools']);
const VALID_ICONS = new Set<CollectionIconToken>(['layers', 'code', 'image', 'text', 'calc']);

function sanitizeCollectionName(name: string): string {
  const cleaned = Array.from(name)
    .filter(ch => {
      const code = ch.charCodeAt(0);
      return code >= 32 && code !== 127;
    })
    .join('')
    .trim()
    .slice(0, 40);
  return cleaned || 'Untitled Collection';
}

function sanitizeToolSlugs(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const tool = getRegisteredTool(item);
    if (!tool || seen.has(tool.slug)) continue;
    seen.add(tool.slug);
    out.push(tool.slug);
    if (out.length >= MAX_TOOLS_PER_COLLECTION) break;
  }
  return out;
}

export function parseCollectionsState(raw: string | null): CollectionsState {
  if (!raw) {
    return { version: 1, collections: [] };
  }
  try {
    const parsed = JSON.parse(raw) as Partial<CollectionsState>;
    if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.collections)) {
      return { version: 1, collections: [], recoveredFromCorruption: true };
    }
    const clean: ToolCollection[] = [];
    const seenIds = new Set<string>();
    for (const entry of parsed.collections) {
      if (!entry || typeof entry !== 'object') continue;
      const candidate = entry as Partial<ToolCollection>;
      if (typeof candidate.id !== 'string' || !candidate.id.trim() || seenIds.has(candidate.id)) continue;
      seenIds.add(candidate.id);
      clean.push({
        id: candidate.id.trim().slice(0, 48),
        name: sanitizeCollectionName(typeof candidate.name === 'string' ? candidate.name : ''),
        color: VALID_COLORS.has(candidate.color as CollectionColorToken)
          ? (candidate.color as CollectionColorToken)
          : 'accent',
        icon: VALID_ICONS.has(candidate.icon as CollectionIconToken)
          ? (candidate.icon as CollectionIconToken)
          : 'layers',
        pinned: Boolean(candidate.pinned),
        toolSlugs: sanitizeToolSlugs(candidate.toolSlugs),
        createdAt: typeof candidate.createdAt === 'number' ? candidate.createdAt : Date.now(),
        updatedAt: typeof candidate.updatedAt === 'number' ? candidate.updatedAt : Date.now(),
      });
      if (clean.length >= MAX_COLLECTIONS) break;
    }
    return { version: 1, collections: clean };
  } catch {
    return { version: 1, collections: [], recoveredFromCorruption: true };
  }
}

export function getCollectionsState(): CollectionsState {
  if (typeof window === 'undefined') return { version: 1, collections: [] };
  try {
    return parseCollectionsState(window.localStorage.getItem(COLLECTIONS_STORAGE_KEY));
  } catch {
    return { version: 1, collections: [] };
  }
}

function saveCollectionsState(collections: ToolCollection[]): CollectionsState {
  const next: CollectionsState = { version: 1, collections: collections.slice(0, MAX_COLLECTIONS) };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(COLLECTIONS_STORAGE_KEY, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent(PREFERENCES_EVENT));
    } catch {
      // Ignore quota failures
    }
  }
  return next;
}

export function createCollection(params: {
  name: string;
  color?: CollectionColorToken;
  icon?: CollectionIconToken;
  toolSlugs?: string[];
  pinned?: boolean;
}): ToolCollection {
  const current = getCollectionsState().collections;
  const now = Date.now();
  const col: ToolCollection = {
    id: `col_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name: sanitizeCollectionName(params.name),
    color: params.color && VALID_COLORS.has(params.color) ? params.color : 'accent',
    icon: params.icon && VALID_ICONS.has(params.icon) ? params.icon : 'layers',
    pinned: Boolean(params.pinned),
    toolSlugs: sanitizeToolSlugs(params.toolSlugs ?? []),
    createdAt: now,
    updatedAt: now,
  };
  saveCollectionsState([col, ...current]);
  return col;
}

export function addStarterPresetCollection(presetKey: string): ToolCollection | null {
  const preset = STARTER_COLLECTION_PRESETS.find(p => p.key === presetKey);
  if (!preset) return null;
  return createCollection({
    name: preset.name,
    color: preset.color,
    icon: preset.icon,
    toolSlugs: [...preset.toolSlugs],
    pinned: false,
  });
}

export function renameCollection(id: string, nextName: string): void {
  const current = getCollectionsState().collections;
  saveCollectionsState(
    current.map(c =>
      c.id === id ? { ...c, name: sanitizeCollectionName(nextName), updatedAt: Date.now() } : c
    )
  );
}

export function deleteCollection(id: string): void {
  const current = getCollectionsState().collections;
  saveCollectionsState(current.filter(c => c.id !== id));
}

export function togglePinCollection(id: string): void {
  const current = getCollectionsState().collections;
  saveCollectionsState(
    current.map(c => (c.id === id ? { ...c, pinned: !c.pinned, updatedAt: Date.now() } : c))
  );
}

export function updateCollectionAppearance(
  id: string,
  patch: { color?: CollectionColorToken; icon?: CollectionIconToken }
): void {
  const current = getCollectionsState().collections;
  saveCollectionsState(
    current.map(c =>
      c.id === id
        ? {
            ...c,
            color:
              patch.color && VALID_COLORS.has(patch.color) ? patch.color : c.color,
            icon: patch.icon && VALID_ICONS.has(patch.icon) ? patch.icon : c.icon,
            updatedAt: Date.now(),
          }
        : c
    )
  );
}

export function addToolToCollection(collectionId: string, slug: string): void {
  const entry = getRegisteredTool(slug);
  if (!entry) return;
  const current = getCollectionsState().collections;
  saveCollectionsState(
    current.map(c => {
      if (c.id !== collectionId || c.toolSlugs.includes(entry.slug)) return c;
      return {
        ...c,
        toolSlugs: [...c.toolSlugs, entry.slug].slice(0, MAX_TOOLS_PER_COLLECTION),
        updatedAt: Date.now(),
      };
    })
  );
}

export function removeToolFromCollection(collectionId: string, slug: string): void {
  const current = getCollectionsState().collections;
  saveCollectionsState(
    current.map(c =>
      c.id === collectionId
        ? {
            ...c,
            toolSlugs: c.toolSlugs.filter(s => s !== slug),
            updatedAt: Date.now(),
          }
        : c
    )
  );
}

export function reorderCollectionTool(
  collectionId: string,
  slug: string,
  direction: 'up' | 'down'
): void {
  const current = getCollectionsState().collections;
  saveCollectionsState(
    current.map(c => {
      if (c.id !== collectionId) return c;
      const list = [...c.toolSlugs];
      const idx = list.indexOf(slug);
      if (idx === -1) return c;
      const target = direction === 'up' ? idx - 1 : idx + 1;
      if (target < 0 || target >= list.length) return c;
      const [moved] = list.splice(idx, 1);
      if (!moved) return c;
      list.splice(target, 0, moved);
      return { ...c, toolSlugs: list, updatedAt: Date.now() };
    })
  );
}

export function useCollections(): CollectionsState {
  const [state, setState] = useState<CollectionsState>({ version: 1, collections: [] });

  useEffect(() => {
    const sync = () => setState(getCollectionsState());
    sync();
    return subscribeActivity(sync);
  }, []);

  return state;
}
