'use client';

import React from 'react';
import * as m from 'motion/react-m';
import { cn } from '../../lib/utils';
import { MOTION_DURATIONS, MOTION_SPRINGS } from '../../lib/motion';
import { useGraphicsQuality } from '../../hooks/useGraphicsQuality';

/**
 * Progressive reveal block respecting graphics quality and reduced-motion state.
 */
export function MotionReveal({
  children,
  delay = 0,
  className,
}: {
  children: React.ReactNode;
  delay?: number;
  className?: string;
}) {
  const { effectiveLevel } = useGraphicsQuality();
  const isStatic = effectiveLevel === 'reduced-motion' || effectiveLevel === 'low';

  if (isStatic) {
    return <div className={className}>{children}</div>;
  }

  return (
    <m.div
      initial={{ opacity: 0.92, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: MOTION_DURATIONS.fast / 1000,
        delay,
        ease: [0.22, 1, 0.36, 1],
      }}
      className={className}
    >
      {children}
    </m.div>
  );
}

/**
 * Tactile spring-responsive container for non-input interactive surfaces.
 */
export function InteractiveSurface({
  children,
  className,
  subtle = false,
}: {
  children: React.ReactNode;
  className?: string;
  subtle?: boolean;
}) {
  const { effectiveLevel } = useGraphicsQuality();
  const reduced = effectiveLevel === 'reduced-motion';

  if (reduced) {
    return <div className={className}>{children}</div>;
  }

  return (
    <m.div
      whileHover={subtle ? { y: -1 } : { y: -2, scale: 1.005 }}
      whileTap={{ scale: 0.99 }}
      transition={{
        type: 'spring',
        stiffness: MOTION_SPRINGS.tactile.stiffness,
        damping: MOTION_SPRINGS.tactile.damping,
        mass: MOTION_SPRINGS.tactile.mass,
      }}
      className={className}
    >
      {children}
    </m.div>
  );
}

/**
 * Shared-element pill indicator using Motion layoutId where full motion is enabled,
 * falling back cleanly to static border styling on reduced-motion tiers.
 */
export function AnimatedPillIndicator({
  layoutId = 'n1-active-pill',
  className,
}: {
  layoutId?: string;
  className?: string;
}) {
  const { effectiveLevel } = useGraphicsQuality();

  if (effectiveLevel === 'reduced-motion') {
    return (
      <span
        aria-hidden="true"
        className={cn(
          'absolute inset-0 rounded-lg bg-n1-accent-soft border border-n1-accent-border pointer-events-none',
          className
        )}
      />
    );
  }

  return (
    <m.span
      layoutId={layoutId}
      transition={{
        type: 'spring',
        stiffness: MOTION_SPRINGS.panel.stiffness,
        damping: MOTION_SPRINGS.panel.damping,
      }}
      aria-hidden="true"
      className={cn(
        'absolute inset-0 rounded-lg bg-n1-accent-soft border border-n1-accent-border pointer-events-none',
        className
      )}
    />
  );
}
