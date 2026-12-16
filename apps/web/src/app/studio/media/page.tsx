import type { Metadata } from 'next';
import React from 'react';
import { MediaStudioRouteClient } from './MediaStudioRouteClient';

export const metadata: Metadata = {
  title: 'N1 Audio & Video Studio — Local Transcode, Trim, Normalize, GIF & Subtitles',
  description:
    'Privacy-first browser-local audio and video studio supporting trimming, volume normalization, fades, MP3/WAV/WebM/MP4/GIF encoding, frame extraction, recording, and SRT/VTT subtitles.',
};

export default function MediaStudioPage() {
  return <MediaStudioRouteClient />;
}
