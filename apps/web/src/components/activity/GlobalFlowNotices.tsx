'use client';

import React, { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useToast } from '../../hooks/use-toast';
import { offlinePwaManager, useOfflinePwaState } from '../../lib/pwa/offline-manager';
import { sessionRecoveryManager } from '../../lib/recovery/session-recovery';
import {
  flushSessionRecoverySnapshot,
  isRecoveryPromptSnoozed,
  setRecoveryPromptSnoozed,
} from '../../lib/recovery/studio-draft-bridge';
import type { SessionRecoverySnapshot } from '../../lib/recovery/types';
import { workspaceStore } from '../../lib/workspace/workspace-store';
import { useShell } from '../shell/ShellProvider';

/**
 * Non-blocking, in-flow global notices (PWA update readiness & recoverable workspace banner).
 * Renders inside normal page flow above main content so fixed controls, Open Drop buttons,
 * bottom docks, and the Global Search dialog are never overlapped or blocked.
 */
export function GlobalFlowNotices() {
  const { toast } = useToast();
  const router = useRouter();
  const pathname = usePathname() || '/';
  const pwa = useOfflinePwaState();
  const { commandPaletteOpen } = useShell();
  const containerRef = useRef<HTMLDivElement>(null);

  const [recoveryCandidate, setRecoveryCandidate] = useState<SessionRecoverySnapshot | null>(null);
  const [recoverySnoozed, setRecoverySnoozed] = useState<boolean>(() => isRecoveryPromptSnoozed());

  useEffect(() => {
    const syncCandidate = async () => {
      if (workspaceStore.getSnapshot().tabs.length > 0 || isRecoveryPromptSnoozed()) {
        setRecoveryCandidate(null);
        return;
      }
      const loaded = await sessionRecoveryManager.loadSnapshot();
      if (loaded.status === 'ok' && loaded.snapshot.workspace.tabs.length > 0) {
        setRecoveryCandidate(loaded.snapshot);
      } else {
        setRecoveryCandidate(null);
      }
    };

    void syncCandidate();
    const unsubRecovery = sessionRecoveryManager.subscribe(() => {
      void syncCandidate();
    });
    const unsubWs = workspaceStore.subscribe(() => {
      if (workspaceStore.getSnapshot().tabs.length > 0) {
        setRecoveryCandidate(null);
      }
    });
    return () => {
      unsubRecovery();
      unsubWs();
    };
  }, [pathname]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    if (commandPaletteOpen) {
      el.setAttribute('inert', '');
    } else {
      el.removeAttribute('inert');
    }
  }, [commandPaletteOpen]);

  const showGlobalRecoveryBanner =
    recoveryCandidate !== null &&
    !recoverySnoozed &&
    !pathname.startsWith('/workspace') &&
    workspaceStore.getSnapshot().tabs.length === 0;

  if (!pwa.updateAvailable && !showGlobalRecoveryBanner) {
    return null;
  }

  const handleRestoreFromGlobal = () => {
    if (!recoveryCandidate) return;
    setRecoveryPromptSnoozed(false);
    const count = workspaceStore.restoreRecoverableSnapshot(recoveryCandidate.workspace);
    setRecoveryCandidate(null);
    if (count > 0) {
      toast({
        variant: 'success',
        title: `Restored ${count} workspace tab(s)`,
      });
      router.push('/workspace');
    }
  };

  const handleLaterFromGlobal = () => {
    setRecoveryPromptSnoozed(true);
    setRecoverySnoozed(true);
    setRecoveryCandidate(null);
  };

  const handleStartFreshFromGlobal = async () => {
    setRecoveryPromptSnoozed(false);
    setRecoveryCandidate(null);
    await sessionRecoveryManager.clearSnapshot();
    toast({ variant: 'info', title: 'Saved session discarded' });
  };

  const handleApplyPwaUpdate = async () => {
    await flushSessionRecoverySnapshot();
    const ok = await offlinePwaManager.applyUpdateSafely();
    if (ok) {
      window.location.reload();
    }
  };

  return (
    <div
      ref={containerRef}
      aria-hidden={commandPaletteOpen ? 'true' : undefined}
      className="max-w-[1160px] mx-auto px-4 sm:px-6 mb-4 space-y-2.5"
    >
      {pwa.updateAvailable && (
        <div
          role="status"
          data-testid="pwa-update-banner"
          className="rounded-xl border border-n1-accent-border bg-n1-surface-raised px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="space-y-0.5">
            <div className="text-xs font-bold text-n1-text-primary">N1 update ready</div>
            <p className="text-xs text-n1-text-secondary">
              Save current workspace state and reload cleanly when ready.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleApplyPwaUpdate()}
            className="min-h-[40px] px-3.5 rounded-lg bg-n1-accent text-n1-accent-fg text-xs font-semibold hover:bg-n1-accent-hover cursor-pointer shrink-0"
          >
            Update &amp; Reload
          </button>
        </div>
      )}

      {showGlobalRecoveryBanner && recoveryCandidate && (
        <div
          role="status"
          data-testid="global-recovery-banner"
          className="rounded-xl border border-n1-border bg-n1-surface px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="space-y-0.5 min-w-0">
            <div className="text-xs font-bold text-n1-text-primary">
              Recoverable Workspace Session
            </div>
            <p className="text-xs text-n1-text-secondary">
              {recoveryCandidate.workspace.tabs.length} saved tab(s) from{' '}
              {new Date(recoveryCandidate.savedAt).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              })}
              . This recovery snapshot excludes passwords, tokens, and clipboard items. (Recent Drops history is stored separately in your browser.)
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleRestoreFromGlobal}
              className="min-h-[40px] px-3 rounded-lg bg-n1-accent text-n1-accent-fg text-xs font-semibold hover:bg-n1-accent-hover cursor-pointer"
            >
              Restore Session
            </button>
            <button
              type="button"
              onClick={handleLaterFromGlobal}
              data-testid="global-recovery-later-btn"
              className="min-h-[40px] px-3 rounded-lg border border-n1-border bg-n1-surface-raised text-xs font-semibold text-n1-text-primary hover:bg-n1-surface-overlay cursor-pointer"
            >
              Later
            </button>
            <button
              type="button"
              onClick={() => void handleStartFreshFromGlobal()}
              className="min-h-[40px] px-3 rounded-lg border border-n1-border bg-n1-surface text-xs font-medium text-n1-text-secondary hover:text-n1-text-primary cursor-pointer"
            >
              Discard saved session
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
