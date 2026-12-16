import type { Metadata } from 'next';
import React from 'react';
import { DeveloperStudioRouteClient } from './DeveloperStudioRouteClient';

export const metadata: Metadata = {
  title: 'N1 Developer Studio — Data, Isolated Sandbox, SQLite WASM & Dev Utilities',
  description:
    'Privacy-first browser Developer Studio with JSON/YAML/TOML/XML/CSV transforms, opaque-origin HTML/CSS/JS sandbox, browser API client, isolated SQLite WASM, diff, JWT, logs & diagrams.',
};

export default function DeveloperStudioPage() {
  return <DeveloperStudioRouteClient />;
}
