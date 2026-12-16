'use client';

import React, { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { WorkspaceShell } from '../../components/workspace/WorkspaceShell';

function WorkspaceContent() {
  const searchParams = useSearchParams();
  const initialTool = searchParams?.get('tool');
  return <WorkspaceShell initialToolSlug={initialTool} />;
}

export default function WorkspacePage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-sm font-mono text-n1-text-muted">
          Initializing Multi-Tool Workspace...
        </div>
      }
    >
      <WorkspaceContent />
    </Suspense>
  );
}
