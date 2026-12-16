'use client';

import dynamic from 'next/dynamic';
import React from 'react';

const LazyImageStudioWorkbench = dynamic(
  () => import('../../../components/image-studio/ImageStudioWorkbench').then(m => m.ImageStudioWorkbench),
  {
    ssr: false,
    loading: () => (
      <div className="max-w-[1600px] mx-auto px-4 sm:px-6 py-8">
        <div
          role="status"
          aria-live="polite"
          className="min-h-[420px] rounded-2xl border border-n1-border bg-n1-surface p-8 flex items-center justify-center text-sm font-mono text-n1-text-muted animate-pulse"
        >
          Loading N1 Image Studio...
        </div>
      </div>
    ),
  }
);

export function ImageStudioRouteClient() {
  return <LazyImageStudioWorkbench />;
}
