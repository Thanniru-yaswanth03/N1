'use client';

import React from 'react';

interface SceneErrorBoundaryProps {
  onError?: (error: Error) => void;
  fallback: React.ReactNode;
  children: React.ReactNode;
}

interface SceneErrorBoundaryState {
  hasError: boolean;
}

/**
 * Isolates WebGL / Three.js scene initialization or runtime failures so broken GPUs
 * or blocked browser contexts automatically degrade cleanly to the SVG fallback.
 */
export class SceneErrorBoundary extends React.Component<
  SceneErrorBoundaryProps,
  SceneErrorBoundaryState
> {
  constructor(props: SceneErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): SceneErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error) {
    this.props.onError?.(error);
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}
