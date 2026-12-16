'use client';

import dynamic from 'next/dynamic';
import React from 'react';
import { WorkspaceContainer } from '../../../components/shell/WorkspacePrimitives';

const FileStudioWorkbench = dynamic(
  () =>
    import('../../../components/file-studio/FileStudioWorkbench').then(
      m => m.FileStudioWorkbench
    ),
  {
    ssr: false,
    loading: () => (
      <div className="rounded-2xl border border-n1-border bg-n1-surface p-8 text-center text-sm text-n1-text-muted min-h-[460px] flex items-center justify-center">
        Loading N1 File Studio...
      </div>
    ),
  }
);

export function FileStudioRouteClient() {
  return (
    <WorkspaceContainer>
      <FileStudioWorkbench />
    </WorkspaceContainer>
  );
}
