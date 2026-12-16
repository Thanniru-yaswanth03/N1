'use client';

import dynamic from 'next/dynamic';
import React from 'react';
import { WorkspaceContainer } from '../../../components/shell/WorkspacePrimitives';

const PdfStudioWorkbench = dynamic(
  () => import('../../../components/pdf-studio/PdfStudioWorkbench').then(m => m.PdfStudioWorkbench),
  {
    ssr: false,
    loading: () => (
      <div className="rounded-2xl border border-n1-border bg-n1-surface p-8 text-center text-sm text-n1-text-muted min-h-[460px] flex items-center justify-center">
        Loading N1 PDF Studio & local document engine...
      </div>
    ),
  }
);

export function PdfStudioRouteClient() {
  return (
    <WorkspaceContainer>
      <PdfStudioWorkbench />
    </WorkspaceContainer>
  );
}
