'use client';

import React, { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { useToast } from '../../hooks/use-toast';
import {
  OPEN_ACTIVITY_EVENT,
  subscribeActivityTransitions,
  type ActivityFilter,
} from '../../lib/activity/activity-manager';
import { OPEN_CLIPBOARD_EVENT } from '../../lib/clipboard/clipboard-store';

const LazyClipboardDrawer = dynamic(
  () => import('../clipboard/ClipboardDrawer').then(m => m.ClipboardDrawer),
  { ssr: false }
);

const LazyActivityDrawer = dynamic(
  () => import('./ActivityDrawer').then(m => m.ActivityDrawer),
  { ssr: false }
);

/**
 * Lightweight global bridge mounting event triggers and deduplicated job
 * transition notifications while keeping drawer bundles completely lazy-loaded.
 */
export function GlobalServicesShell() {
  const { toast } = useToast();
  const [clipboardOpen, setClipboardOpen] = useState(false);
  const [activityOpen, setActivityOpen] = useState(false);
  const [activityFilter, setActivityFilter] = useState<ActivityFilter>('all');

  useEffect(() => {
    const onOpenClipboard = () => {
      setActivityOpen(false);
      setClipboardOpen(true);
    };
    const onOpenActivity = (e: Event) => {
      const detail = (e as CustomEvent<{ filter?: ActivityFilter }>).detail;
      setActivityFilter(detail?.filter ?? 'all');
      setClipboardOpen(false);
      setActivityOpen(true);
    };

    window.addEventListener(OPEN_CLIPBOARD_EVENT, onOpenClipboard);
    window.addEventListener(OPEN_ACTIVITY_EVENT, onOpenActivity);

    const unsubTransitions = subscribeActivityTransitions(ev => {
      toast({
        variant: ev.variant,
        title: ev.title,
        description: ev.message,
        duration: 4500,
      });
    });

    return () => {
      window.removeEventListener(OPEN_CLIPBOARD_EVENT, onOpenClipboard);
      window.removeEventListener(OPEN_ACTIVITY_EVENT, onOpenActivity);
      unsubTransitions();
    };
  }, [toast]);

  return (
    <>
      {clipboardOpen && <LazyClipboardDrawer onClose={() => setClipboardOpen(false)} />}
      {activityOpen && (
        <LazyActivityDrawer
          initialFilter={activityFilter}
          onClose={() => setActivityOpen(false)}
        />
      )}
    </>
  );
}
