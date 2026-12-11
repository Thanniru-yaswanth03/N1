'use client';

import { useEffect, useState } from 'react';
import { PREFERENCES_EVENT, subscribeActivity } from './activity-store';

export const DASHBOARD_CONFIG_STORAGE_KEY = 'n1_dashboard_config_v1';

export type DashboardWidgetId =
  | 'quick-launch'
  | 'open-workspace'
  | 'favorites'
  | 'collections'
  | 'recent-activity'
  | 'session-processing'
  | 'preferences';

export type DashboardDensity = 'comfortable' | 'compact';
export type DashboardWidgetSize = 'standard' | 'wide';

export interface DashboardWidgetConfig {
  id: DashboardWidgetId;
  title: string;
  description: string;
  visible: boolean;
  pinned: boolean;
  size: DashboardWidgetSize;
}

export interface DashboardPreferences {
  version: 1;
  density: DashboardDensity;
  widgets: DashboardWidgetConfig[];
  recoveredFromCorruption?: boolean;
}

export const DEFAULT_DASHBOARD_WIDGETS: readonly DashboardWidgetConfig[] = [
  {
    id: 'quick-launch',
    title: 'Quick Launch & Studios',
    description: 'Open new Multi-Tool tabs, Split Screen, Drop, Board, or Duel.',
    visible: true,
    pinned: true,
    size: 'wide',
  },
  {
    id: 'open-workspace',
    title: 'Open Workspace Tabs',
    description: 'Active session tabs, split panes, and running job progress.',
    visible: true,
    pinned: false,
    size: 'standard',
  },
  {
    id: 'favorites',
    title: 'Favorite Tools',
    description: 'Your pinned client utilities synced across Sidebar and Command Center.',
    visible: true,
    pinned: true,
    size: 'standard',
  },
  {
    id: 'collections',
    title: 'Personal Tool Collections',
    description: 'Organize workflows into custom tool groups and open them as workspace tabs.',
    visible: true,
    pinned: false,
    size: 'wide',
  },
  {
    id: 'recent-activity',
    title: 'Recent Tools & History Control',
    description: 'Local-only recent tool history with instant clear and opt-out controls.',
    visible: true,
    pinned: false,
    size: 'standard',
  },
  {
    id: 'session-processing',
    title: 'Session Processing Summary',
    description: 'Real-time local worker, asset, and job telemetry from N1ProcessingEngine.',
    visible: true,
    pinned: false,
    size: 'standard',
  },
  {
    id: 'preferences',
    title: 'Appearance & Resource Controls',
    description: 'Theme mode, adaptive 3D quality tier, and Low-Memory Mode.',
    visible: true,
    pinned: false,
    size: 'wide',
  },
];

export function createDefaultDashboardPreferences(): DashboardPreferences {
  return {
    version: 1,
    density: 'comfortable',
    widgets: DEFAULT_DASHBOARD_WIDGETS.map(w => ({ ...w })),
  };
}

const VALID_IDS = new Set<DashboardWidgetId>(DEFAULT_DASHBOARD_WIDGETS.map(w => w.id));

export function parseDashboardPreferences(raw: string | null): DashboardPreferences {
  if (!raw) return createDefaultDashboardPreferences();
  try {
    const parsed = JSON.parse(raw) as Partial<DashboardPreferences>;
    if (
      !parsed ||
      parsed.version !== 1 ||
      (parsed.density !== 'comfortable' && parsed.density !== 'compact') ||
      !Array.isArray(parsed.widgets)
    ) {
      return {
        ...createDefaultDashboardPreferences(),
        recoveredFromCorruption: true,
      };
    }

    const baseById = new Map(DEFAULT_DASHBOARD_WIDGETS.map(w => [w.id, w]));
    const cleanWidgets: DashboardWidgetConfig[] = [];
    const seen = new Set<DashboardWidgetId>();

    for (const item of parsed.widgets) {
      if (!item || typeof item !== 'object') continue;
      const candidate = item as Partial<DashboardWidgetConfig>;
      if (!candidate.id || !VALID_IDS.has(candidate.id) || seen.has(candidate.id)) continue;
      const base = baseById.get(candidate.id)!;
      seen.add(candidate.id);
      cleanWidgets.push({
        id: base.id,
        title: base.title,
        description: base.description,
        visible: typeof candidate.visible === 'boolean' ? candidate.visible : base.visible,
        pinned: typeof candidate.pinned === 'boolean' ? candidate.pinned : base.pinned,
        size: candidate.size === 'wide' || candidate.size === 'standard' ? candidate.size : base.size,
      });
    }

    // Append any new default modules cleanly if missing from older v1 payload
    for (const def of DEFAULT_DASHBOARD_WIDGETS) {
      if (!seen.has(def.id)) {
        cleanWidgets.push({ ...def });
      }
    }

    return {
      version: 1,
      density: parsed.density,
      widgets: cleanWidgets,
    };
  } catch {
    return {
      ...createDefaultDashboardPreferences(),
      recoveredFromCorruption: true,
    };
  }
}

export function getDashboardPreferences(): DashboardPreferences {
  if (typeof window === 'undefined') return createDefaultDashboardPreferences();
  try {
    return parseDashboardPreferences(window.localStorage.getItem(DASHBOARD_CONFIG_STORAGE_KEY));
  } catch {
    return createDefaultDashboardPreferences();
  }
}

function saveDashboardPreferences(next: DashboardPreferences): DashboardPreferences {
  const clean: DashboardPreferences = {
    version: 1,
    density: next.density,
    widgets: next.widgets,
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(DASHBOARD_CONFIG_STORAGE_KEY, JSON.stringify(clean));
      window.dispatchEvent(new CustomEvent(PREFERENCES_EVENT));
    } catch {
      // Ignore storage quota failures
    }
  }
  return clean;
}

export function setDashboardDensity(density: DashboardDensity): DashboardPreferences {
  const current = getDashboardPreferences();
  return saveDashboardPreferences({ ...current, density });
}

export function toggleDashboardWidgetVisibility(id: DashboardWidgetId): DashboardPreferences {
  const current = getDashboardPreferences();
  return saveDashboardPreferences({
    ...current,
    widgets: current.widgets.map(w => (w.id === id ? { ...w, visible: !w.visible } : w)),
  });
}

export function toggleDashboardWidgetPin(id: DashboardWidgetId): DashboardPreferences {
  const current = getDashboardPreferences();
  return saveDashboardPreferences({
    ...current,
    widgets: current.widgets.map(w => (w.id === id ? { ...w, pinned: !w.pinned } : w)),
  });
}

export function setDashboardWidgetSize(
  id: DashboardWidgetId,
  size: DashboardWidgetSize
): DashboardPreferences {
  const current = getDashboardPreferences();
  return saveDashboardPreferences({
    ...current,
    widgets: current.widgets.map(w => (w.id === id ? { ...w, size } : w)),
  });
}

export function moveDashboardWidget(
  id: DashboardWidgetId,
  direction: 'up' | 'down'
): DashboardPreferences {
  const current = getDashboardPreferences();
  const widgets = [...current.widgets];
  const idx = widgets.findIndex(w => w.id === id);
  if (idx === -1) return current;
  const target = direction === 'up' ? idx - 1 : idx + 1;
  if (target < 0 || target >= widgets.length) return current;
  const [moved] = widgets.splice(idx, 1);
  if (!moved) return current;
  widgets.splice(target, 0, moved);
  return saveDashboardPreferences({ ...current, widgets });
}

export function reorderDashboardWidgetTo(
  sourceId: DashboardWidgetId,
  targetId: DashboardWidgetId
): DashboardPreferences {
  if (sourceId === targetId) return getDashboardPreferences();
  const current = getDashboardPreferences();
  const widgets = [...current.widgets];
  const fromIdx = widgets.findIndex(w => w.id === sourceId);
  const toIdx = widgets.findIndex(w => w.id === targetId);
  if (fromIdx === -1 || toIdx === -1) return current;
  const [moved] = widgets.splice(fromIdx, 1);
  if (!moved) return current;
  widgets.splice(toIdx, 0, moved);
  return saveDashboardPreferences({ ...current, widgets });
}

export function resetDashboardPreferences(): DashboardPreferences {
  return saveDashboardPreferences(createDefaultDashboardPreferences());
}

export function useDashboardPreferences(): DashboardPreferences {
  const [prefs, setPrefs] = useState<DashboardPreferences>(createDefaultDashboardPreferences);

  useEffect(() => {
    const sync = () => setPrefs(getDashboardPreferences());
    sync();
    return subscribeActivity(sync);
  }, []);

  return prefs;
}
