'use client';

import React, { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';
import { useToast } from '../../hooks/use-toast';
import {
  OPEN_ACTIVITY_EVENT,
  subscribeActivityTransitions,
  type ActivityFilter,
} from '../../lib/activity/activity-manager';
import { OPEN_CLIPBOARD_EVENT } from '../../lib/clipboard/clipboard-store';
import { offlinePwaManager } from '../../lib/pwa/offline-manager';
import {
  flushSessionRecoverySnapshot,
  setRecoveryRoute,
  subscribeCrossWindowWorkspacePresence,
} from '../../lib/recovery/studio-draft-bridge';

const LazyClipboardDrawer = dynamic(
  () => import('../clipboard/ClipboardDrawer').then(m => m.ClipboardDrawer),
  { ssr: false }
);

const LazyActivityDrawer = dynamic(
  () => import('./ActivityDrawer').then(m => m.ActivityDrawer),
  { ssr: false }
);

/**
 * Lightweight global bridge mounting event triggers, offline lifecycle flush hooks,
 * SlideOver drawers (Clipboard / Activity), and deduplicated task notifications.
 * In-flow recovery/update notices live inside `GlobalFlowNotices` inside `MainShell`.
 */
export function GlobalServicesShell() {
  const { toast } = useToast();
  const pathname = usePathname() || '/';
  const [clipboardOpen, setClipboardOpen] = useState(false);
  const [activityOpen, setActivityOpen] = useState(false);
  const [activityFilter, setActivityFilter] = useState<ActivityFilter>('all');

  useEffect(() => {
    setRecoveryRoute(pathname);
  }, [pathname]);

  useEffect(() => {
    offlinePwaManager.init();
    const unregPreUpdate = offlinePwaManager.registerPreUpdateHook(async () => {
      await flushSessionRecoverySnapshot();
    });
    const unsubPresence = subscribeCrossWindowWorkspacePresence();

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        void flushSessionRecoverySnapshot();
      }
    };
    const onPageHide = () => {
      void flushSessionRecoverySnapshot();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);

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
      unregPreUpdate();
      unsubPresence();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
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
