import type { Metadata } from 'next';
import React from 'react';
import { FileStudioRouteClient } from './FileStudioRouteClient';

export const metadata: Metadata = {
  title: 'N1 File Studio — Rename, Safe Archives, Duplicates, Checksums & AES-GCM',
  description:
    'Privacy-first browser-local File Studio for non-destructive batch renaming, bomb/traversal-guarded ZIP archives, folder analytics, SHA-256 duplicates, integrity manifests, encoding normalization, and AES-256-GCM encryption.',
};

export default function FileStudioPage() {
  return <FileStudioRouteClient />;
}
