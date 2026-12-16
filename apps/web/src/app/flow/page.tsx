import type { Metadata } from 'next';
import React from 'react';
import { FlowRouteClient } from './FlowRouteClient';

export const metadata: Metadata = {
  title: 'N1 Flow — Local Visual DAG Workflow Automation Engine',
  description:
    'Compose deterministic local browser workflows chaining Image, PDF, Developer, File, OCR, and Audio/Video operations with typed ports, DAG cycle validation, and zero remote execution.',
};

export default function FlowPage() {
  return <FlowRouteClient />;
}
