'use client';

import dynamic from 'next/dynamic';
import React from 'react';
import { WorkspaceContainer } from '../../components/shell/WorkspacePrimitives';

const FlowWorkbench = dynamic(
  () => import('../../components/flow/FlowWorkbench').then(m => m.FlowWorkbench),
  {
    ssr: false,
    loading: () => (
      <div className="rounded-2xl border border-n1-border bg-n1-surface p-8 text-center text-sm text-n1-text-muted min-h-[480px] flex items-center justify-center">
        Loading N1 Flow Visual Workflow Canvas...
      </div>
    ),
  }
);

export function FlowRouteClient() {
  return (
    <WorkspaceContainer>
      <FlowWorkbench />
    </WorkspaceContainer>
  );
}
