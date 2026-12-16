import type { Metadata } from 'next';
import { ImageStudioRouteClient } from './ImageStudioRouteClient';

export const metadata: Metadata = {
  title: 'N1 Image Studio — Non-Destructive Local Editor & Batch Processor | N1',
  description:
    'Browser-local image editing, HEIC/AAE conversion, lossless/lossy target compression, permanent pixel redaction, EXIF/GPS scrubbing, duplicate analysis, palette extraction, and collage builder.',
};

export default function ImageStudioPage() {
  return <ImageStudioRouteClient />;
}
