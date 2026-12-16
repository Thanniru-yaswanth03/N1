import type { Metadata } from 'next';
import React from 'react';
import { PdfStudioRouteClient } from './PdfStudioRouteClient';

export const metadata: Metadata = {
  title: 'N1 PDF Studio — Local Document Organizer, Converter, Compressor & Annotator',
  description:
    'Privacy-first browser-local PDF Studio for merging, splitting, reordering, rotating, image/PDF conversion, embedded text extraction, optimization, annotations, and metadata scrubbing.',
};

export default function PdfStudioPage() {
  return <PdfStudioRouteClient />;
}
