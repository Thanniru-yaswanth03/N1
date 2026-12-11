'use client';

import React, { createContext, useCallback, useContext, useState } from 'react';
import { workspaceStore } from './workspace-store';

export interface WorkspaceInstanceContextValue {
  instanceId: string;
  slug: string;
  isWorkspaceManaged: boolean;
  isNarrowPane: boolean;
}

const WorkspaceInstanceContext = createContext<WorkspaceInstanceContextValue | null>(null);

export function WorkspaceInstanceProvider({
  instanceId,
  slug,
  isNarrowPane = false,
  children,
}: {
  instanceId: string;
  slug: string;
  isNarrowPane?: boolean;
  children: React.ReactNode;
}) {
  return (
    <WorkspaceInstanceContext.Provider
      value={{ instanceId, slug, isWorkspaceManaged: true, isNarrowPane }}
    >
      {children}
    </WorkspaceInstanceContext.Provider>
  );
}

export function useWorkspaceInstanceMeta(): WorkspaceInstanceContextValue | null {
  return useContext(WorkspaceInstanceContext);
}

/**
 * Session-scoped React state hook keyed by tool-instance ID when mounted inside
 * `/workspace`. On standalone `/tools/[slug]` routes, falls back cleanly to
 * isolated React.useState with zero shared side effects.
 */
export function useWorkspaceScopedState<T>(
  slotKey: string,
  initialValue: T | (() => T)
): [T, React.Dispatch<React.SetStateAction<T>>] {
  const meta = useContext(WorkspaceInstanceContext);

  const [state, setState] = useState<T>(() => {
    if (meta?.isWorkspaceManaged) {
      const existing = workspaceStore.getInstanceSlot<T>(meta.instanceId, slotKey);
      if (existing !== undefined) {
        return existing;
      }
      const resolved =
        typeof initialValue === 'function' ? (initialValue as () => T)() : initialValue;
      workspaceStore.setInstanceSlot(meta.instanceId, slotKey, resolved);
      return resolved;
    }
    return typeof initialValue === 'function' ? (initialValue as () => T)() : initialValue;
  });

  const setScopedState: React.Dispatch<React.SetStateAction<T>> = useCallback(
    updater => {
      setState(prev => {
        const next =
          typeof updater === 'function' ? (updater as (prevState: T) => T)(prev) : updater;
        if (meta?.isWorkspaceManaged) {
          workspaceStore.setInstanceSlot(meta.instanceId, slotKey, next);
          workspaceStore.markInstanceDirty(meta.instanceId, true);
        }
        return next;
      });
    },
    [meta, slotKey]
  );

  return [state, setScopedState];
}
