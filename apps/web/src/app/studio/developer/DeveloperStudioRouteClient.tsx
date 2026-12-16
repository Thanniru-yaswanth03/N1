'use client';

import dynamic from 'next/dynamic';
import React from 'react';
import { WorkspaceContainer } from '../../../components/shell/WorkspacePrimitives';

const DeveloperStudioWorkbench = dynamic(
  () =>
    import('../../../components/developer-studio/DeveloperStudioWorkbench').then(
      m => m.DeveloperStudioWorkbench
    ),
  {
    ssr: false,
    loading: () => (
      <div className="rounded-2xl border border-n1-border bg-n1-surface p-8 text-center text-sm text-n1-text-muted min-h-[460px] flex items-center justify-center">
        Loading N1 Developer Studio...
      </div>
    ),
  }
);

export function DeveloperStudioRouteClient() {
  return (
    <WorkspaceContainer>
      <DeveloperStudioWorkbench />
    </WorkspaceContainer>
  );
}
