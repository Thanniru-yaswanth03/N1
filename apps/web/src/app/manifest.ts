import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'N1 — Privacy-First Studio & Workspace',
    short_name: 'N1',
    description:
      'Anonymous, zero-cost digital workspace for ephemeral Drops, real-time Boards, client-side Studios, N1 Flow, and offline-capable tools.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    display_override: ['standalone', 'minimal-ui'],
    background_color: '#0e0f10',
    theme_color: '#101112',
    orientation: 'portrait-primary',
    icons: [
      {
        src: '/icons/n1-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/n1-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/n1-maskable-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'maskable',
      },
      {
        src: '/icons/n1-maskable-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
    categories: ['utilities', 'productivity', 'developer tools'],
  };
}
