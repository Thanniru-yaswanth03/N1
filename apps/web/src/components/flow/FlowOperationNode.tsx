'use client';

import React from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { Badge } from '../ui/Badge';
import { getFlowOperationDescriptor } from '../../lib/flow/node-catalog';
import type { FlowNodeDefinition, FlowNodeRunState } from '../../lib/flow/types';

export interface FlowVisualNodeData {
  definition: FlowNodeDefinition;
  runState?: FlowNodeRunState;
  hasValidationError?: boolean;
  [key: string]: unknown;
}

const STATUS_VARIANT: Record<string, 'muted' | 'success' | 'warning' | 'error'> = {
  idle: 'muted',
  queued: 'muted',
  running: 'warning',
  completed: 'success',
  failed: 'error',
  skipped: 'muted',
  cancelled: 'warning',
};

export function FlowOperationNode({ data, selected }: NodeProps) {
  const nodeData = data as FlowVisualNodeData;
  const def = nodeData.definition;
  const desc = getFlowOperationDescriptor(def.typeId);
  const runState = nodeData.runState;
  const status = runState?.status ?? 'idle';

  return (
    <div
      className={`min-w-[215px] max-w-[250px] rounded-xl border bg-n1-surface shadow-sm transition ${
        nodeData.hasValidationError
          ? 'border-rose-500 ring-1 ring-rose-500/40'
          : selected
            ? 'border-n1-accent ring-2 ring-n1-accent/35'
            : 'border-n1-border'
      }`}
    >
      <div className="flex items-center justify-between gap-2 border-b border-n1-border px-3 py-2 bg-n1-surface-elevated/70 rounded-t-xl">
        <div className="min-w-0">
          <div className="truncate text-xs font-semibold text-n1-text">{def.label}</div>
          <div className="truncate text-[10px] font-mono text-n1-text-muted">
            {desc?.category.toUpperCase() ?? 'OP'} · {desc?.resourceClass ?? 'lightweight'}
          </div>
        </div>
        <Badge variant={STATUS_VARIANT[status] ?? 'muted'}>{status}</Badge>
      </div>

      {/* Ports Grid */}
      <div className="px-3 py-2 space-y-1.5 text-[11px]">
        {desc?.inputs.map(port => (
          <div key={`in-${port.id}`} className="relative flex items-center justify-start pl-2">
            <Handle
              id={port.id}
              type="target"
              position={Position.Left}
              className="!h-3 !w-3 !border-2 !border-n1-surface !bg-n1-accent"
              style={{ left: -12 }}
            />
            <span className="text-n1-text-muted">
              {port.label} <span className="font-mono text-[10px]">({port.type})</span>
            </span>
          </div>
        ))}

        {desc?.outputs.map(port => (
          <div key={`out-${port.id}`} className="relative flex items-center justify-end pr-2">
            <span className="text-n1-text">
              {port.label} <span className="font-mono text-[10px] text-n1-text-muted">({port.type})</span>
            </span>
            <Handle
              id={port.id}
              type="source"
              position={Position.Right}
              className="!h-3 !w-3 !border-2 !border-n1-surface !bg-emerald-500"
              style={{ right: -12 }}
            />
          </div>
        ))}

        {runState?.status === 'running' && (
          <div className="pt-1 space-y-1">
            <div className="h-1 w-full rounded-full bg-n1-bg overflow-hidden">
              <div
                className="h-full bg-n1-accent transition-all"
                style={{ width: `${Math.max(8, Math.round(runState.progress * 100))}%` }}
              />
            </div>
            {runState.message && (
              <p className="truncate text-[10px] text-n1-text-muted">{runState.message}</p>
            )}
          </div>
        )}

        {runState?.error && (
          <p className="text-[10px] text-rose-500 line-clamp-2" title={runState.error}>
            {runState.error}
          </p>
        )}
      </div>
    </div>
  );
}
