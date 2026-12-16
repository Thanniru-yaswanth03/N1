import type { Metadata } from 'next';
import React from 'react';
import { OcrStudioRouteClient } from './OcrStudioRouteClient';

export const metadata: Metadata = {
  title: 'N1 Local OCR Studio — English, Hindi & Telugu On-Device OCR',
  description:
    'Privacy-first browser-local Tesseract.js WASM OCR studio for images, screenshots, and scanned PDFs with region cropping, preprocessing, bounding boxes, and searchable PDF export.',
};

export default function OcrStudioPage() {
  return <OcrStudioRouteClient />;
}
