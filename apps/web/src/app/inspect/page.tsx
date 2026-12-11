import type { Metadata } from 'next';
import { InspectionWorkbench } from '../../components/inspection/InspectionWorkbench';

export const metadata: Metadata = {
  title: 'N1 Lens — Universal Local File Inspector | N1',
  description:
    'Inspect binary magic signatures, image EXIF, PDF attributes, archives, Apple AAE sidecars, and streaming SHA-256/SHA-512 checksums locally in your browser.',
};

export default function InspectPage() {
  return <InspectionWorkbench />;
}
