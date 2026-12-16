'use client';

import React from 'react';
import { LazyMotion, MotionConfig } from 'motion/react';

const loadDomAnimation = () => import('motion/react').then(mod => mod.domAnimation);

/**
 * Shared Motion root loading DOM animation primitives lazily while honoring
 * operating-system prefers-reduced-motion settings globally.
 */
export function MotionProvider({ children }: { children: React.ReactNode }) {
  return (
    <LazyMotion features={loadDomAnimation}>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </LazyMotion>
  );
}
