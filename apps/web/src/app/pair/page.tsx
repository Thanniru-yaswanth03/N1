'use client';

import dynamic from 'next/dynamic';

const PairWorkbench = dynamic(
  () => import('../../components/pair/PairWorkbench').then(m => m.PairWorkbench),
  {
    ssr: false,
    loading: () => (
      <div className="mx-auto max-w-4xl py-16 text-center text-sm text-n1-text-muted">
        Initializing N1 QR Device Pairing workspace...
      </div>
    ),
  }
);

export default function PairPage() {
  return <PairWorkbench />;
}
