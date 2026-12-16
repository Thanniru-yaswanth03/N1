'use client';

import React, { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { usePathname, useRouter } from 'next/navigation';
import { useToast } from '../../hooks/use-toast';
import {
  OPEN_ACTIVITY_EVENT,
  subscribeActivityTransitions,
  type ActivityFilter,
} from '../../lib/activity/activity-manager';
import { OPEN_CLIPBOARD_EVENT } from '../../lib/clipboard/clipboard-store';
import { offlinePwaManager, useOfflinePwaState } from '../../lib/pwa/offline-manager';
import { sessionRecoveryManager } from '../../lib/recovery/session-recovery';
import {
  flushSessionRecoverySnapshot,
  setRecoveryRoute,
} from '../../lib/recovery/studio-draft-bridge';
import type { SessionRecoverySnapshot } from '../../lib/recovery/types';
import { workspaceStore } from '../../lib/workspace/workspace-store';

const LazyClipboardDrawer = dynamic(
  () => import('../clipboard/ClipboardDrawer').then(m => m.ClipboardDrawer),
  { ssr: false }
);

const LazyActivityDrawer = dynamic(
  () => import('./ActivityDrawer').then(m => m.ActivityDrawer),
  { ssr: false }
);

/**
 * Lightweight global bridge mounting event triggers, offline PWA update control,
 * session recovery prompts, and deduplicated job transition notifications.
 */
export function GlobalServicesShell() {
  const { toast } = useToast();
  const router = useRouter();
  const pathname = usePathname() || '/';
  const pwa = useOfflinePwaState();
  const [clipboardOpen, setClipboardOpen] = useState(false);
  const [activityOpen, setActivityOpen] = useState(false);
  const [activityFilter, setActivityFilter] = useState<ActivityFilter>('all');
  const [recoveryCandidate, setRecoveryCandidate] = useState<SessionRecoverySnapshot | null>(null);
  const [recoveryPromptDismissed, setRecoveryPromptDismissed] = useState(false);

  useEffect(() => {
    setRecoveryRoute(pathname);
  }, [pathname]);

  useEffect(() => {
    offlinePwaManager.init();
    const unregPreUpdate = offlinePwaManager.registerPreUpdateHook(async () => {
      await flushSessionRecoverySnapshot();
    });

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

    // Check once on fresh boot if an eligible workspace snapshot exists and current session is clean
    void (async () => {
      if (workspaceStore.getSnapshot().tabs.length > 0) return;
      const loaded = await sessionRecoveryManager.loadSnapshot();
      if (loaded.status === 'ok' && loaded.snapshot.workspace.tabs.length > 0) {
        setRecoveryCandidate(loaded.snapshot);
      }
    })();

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
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener(OPEN_CLIPBOARD_EVENT, onOpenClipboard);
      window.removeEventListener(OPEN_ACTIVITY_EVENT, onOpenActivity);
      unsubTransitions();
    };
  }, [toast]);

  const showGlobalRecoveryBanner =
    recoveryCandidate !== null &&
    !recoveryPromptDismissed &&
    !pathname.startsWith('/workspace') &&
    workspaceStore.getSnapshot().tabs.length === 0;

  const handleRestoreFromGlobal = () => {
    if (!recoveryCandidate) return;
    const count = workspaceStore.restoreRecoverableSnapshot(recoveryCandidate.workspace);
    setRecoveryPromptDismissed(true);
    setRecoveryCandidate(null);
    if (count > 0) {
      toast({
        variant: 'success',
        title: `Restored ${count} workspace tab(s)`,
      });
      router.push('/workspace');
    }
  };

  const handleStartFreshFromGlobal = async () => {
    setRecoveryPromptDismissed(true);
    setRecoveryCandidate(null);
    await sessionRecoveryManager.clearSnapshot();
    toast({ variant: 'info', title: 'Previous recovery snapshot cleared' });
  };

  const handleApplyPwaUpdate = async () => {
    await flushSessionRecoverySnapshot();
    const ok = await offlinePwaManager.applyUpdateSafely();
    if (ok) {
      window.location.reload();
    }
  };

  return (
    <>
      {clipboardOpen && <LazyClipboardDrawer onClose={() => setClipboardOpen(false)} />}
      {activityOpen && (
        <LazyActivityDrawer
          initialFilter={activityFilter}
          onClose={() => setActivityOpen(false)}
        />
      )}

      {(pwa.updateAvailable || showGlobalRecoveryBanner) && (
        <div className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] md:bottom-4 [@media(max-height:460px)]:bottom-3 right-4 left-4 sm:left-auto sm:max-w-sm z-modal space-y-2 pointer-events-none">
          {pwa.updateAvailable && (
            <div
              role="status"
              data-testid="pwa-update-banner"
              className="pointer-events-auto rounded-xl border border-n1-accent-border bg-n1-surface-raised p-3.5 shadow-lg space-y-2"
            >
              <div className="text-xs font-bold text-n1-text-primary">
                N1 update ready
              </div>
              <p className="text-[11px] text-n1-text-secondary">
                Save current workspace state and reload cleanly when ready.
              </p>
              <button
                type="button"
                onClick={() => void handleApplyPwaUpdate()}
                className="min-h-[34px] px-3 rounded-lg bg-n1-accent text-n1-accent-fg text-xs font-semibold hover:bg-n1-accent-hover cursor-pointer"
              >
                Update &amp; Reload
              </button>
            </div>
          )}

          {showGlobalRecoveryBanner && recoveryCandidate && (
            <div
              role="status"
              data-testid="global-recovery-banner"
              className="pointer-events-auto rounded-xl border border-n1-border bg-n1-surface-raised p-3.5 shadow-lg space-y-2"
            >
              <div className="text-xs font-bold text-n1-text-primary">
                Recoverable Workspace Session
              </div>
              <p className="text-[11px] text-n1-text-secondary">
                {recoveryCandidate.workspace.tabs.length} saved tab(s) from{' '}
                {new Date(recoveryCandidate.savedAt).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
                . Passwords and tokens are never stored.
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleRestoreFromGlobal}
                  className="min-h-[34px] px-3 rounded-lg bg-n1-accent text-n1-accent-fg text-xs font-semibold hover:bg-n1-accent-hover cursor-pointer"
                >
                  Restore Session
                </button>
                <button
                  type="button"
                  onClick={() => void handleStartFreshFromGlobal()}
                  className="min-h-[34px] px-3 rounded-lg border border-n1-border bg-n1-surface text-xs font-semibold text-n1-text-secondary hover:text-n1-text-primary cursor-pointer"
                >
                  Start Fresh
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
}
