'use client';

import React, { useMemo, useState } from 'react';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { formatBytes } from '../../lib/utils';
import { getFlowOperationDescriptor } from '../../lib/flow/node-catalog';
import { useWorkflowLibrary, workflowLibraryStore } from '../../lib/flow/library-store';
import type { OperationPresetCategory } from '../../lib/flow/presets-types';
import type {
  FlowArtifact,
  FlowNodeDefinition,
  FlowNodeRunState,
} from '../../lib/flow/types';

export interface FlowNodeInspectorProps {
  node: FlowNodeDefinition | null;
  runState?: FlowNodeRunState;
  onUpdateNode: (nodeId: string, patch: Partial<FlowNodeDefinition>) => void;
  onDuplicateNode: (nodeId: string) => void;
  onRemoveNode: (nodeId: string) => void;
  onDownloadArtifact: (artifact: FlowArtifact) => void;
}

export function FlowNodeInspector({
  node,
  runState,
  onUpdateNode,
  onDuplicateNode,
  onRemoveNode,
  onDownloadArtifact,
}: FlowNodeInspectorProps) {
  const { presets } = useWorkflowLibrary();
  const [selectedPresetId, setSelectedPresetId] = useState<string>('');
  const [newPresetName, setNewPresetName] = useState<string>('');

  const compatiblePresets = useMemo(
    () => (node ? presets.filter(p => p.targetNodeTypeId === node.typeId) : []),
    [presets, node]
  );

  if (!node) {
    return (
      <div className="rounded-2xl border border-n1-border bg-n1-surface p-4 text-xs text-n1-text-muted">
        Select a workflow node to configure parameters, inspect capability bounds, or preview node outputs.
      </div>
    );
  }

  const desc = getFlowOperationDescriptor(node.typeId);
  const cfg = node.config ?? {};
  const setCfg = (key: string, val: unknown) =>
    onUpdateNode(node.id, { config: { ...cfg, [key]: val } });

  const nodeArtifacts = Object.values(runState?.outputs ?? {}).flat();

  return (
    <section
      aria-label="Node Configuration Inspector"
      className="rounded-2xl border border-n1-border bg-n1-surface p-4 space-y-3 text-xs"
    >
      <div className="flex items-start justify-between gap-2 border-b border-n1-border pb-2.5">
        <div className="min-w-0">
          <div className="font-semibold text-n1-text truncate">{desc?.title ?? node.typeId}</div>
          <div className="text-[11px] text-n1-text-muted mt-0.5">
            {desc?.capabilityNote} · <span className="font-mono">{desc?.resourceClass}</span>
          </div>
        </div>
        {runState && <Badge variant="muted">{runState.status}</Badge>}
      </div>

      <label className="block space-y-1">
        <span className="text-n1-text-muted">Node Label</span>
        <input
          type="text"
          value={node.label}
          onChange={e => onUpdateNode(node.id, { label: e.target.value })}
          aria-label="Selected node label"
          className="w-full rounded-lg border border-n1-border bg-n1-bg px-2.5 py-1.5 text-xs text-n1-text"
        />
      </label>

      {/* Node-specific configuration controls */}
      {node.typeId === 'flow.input.text' && (
        <>
          <label className="block space-y-1">
            <span className="text-n1-text-muted">Filename</span>
            <input
              type="text"
              value={String(cfg.filename ?? 'input.json')}
              onChange={e => setCfg('filename', e.target.value)}
              className="w-full rounded-lg border border-n1-border bg-n1-bg px-2.5 py-1.5 font-mono text-n1-text"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-n1-text-muted">Text / JSON Payload</span>
            <textarea
              value={String(cfg.textValue ?? '')}
              onChange={e => setCfg('textValue', e.target.value)}
              rows={4}
              aria-label="Node text payload"
              className="w-full rounded-lg border border-n1-border bg-n1-bg p-2 font-mono text-[11px] text-n1-text"
            />
          </label>
        </>
      )}

      {node.typeId === 'flow.control.branch' && (
        <div className="space-y-2">
          <label className="block space-y-1">
            <span className="text-n1-text-muted">Predicate Rule</span>
            <select
              value={String(cfg.rule ?? 'extension-in')}
              onChange={e => setCfg('rule', e.target.value)}
              aria-label="Branch predicate rule"
              className="w-full rounded-lg border border-n1-border bg-n1-bg px-2.5 py-1.5 text-n1-text"
            >
              <option value="extension-in">Extension matches (comma list)</option>
              <option value="mime-starts-with">MIME prefix matches</option>
              <option value="min-size-bytes">Size &gt;= bytes</option>
              <option value="max-size-bytes">Size &lt;= bytes</option>
              <option value="text-contains">Text or filename contains</option>
            </select>
          </label>
          <label className="block space-y-1">
            <span className="text-n1-text-muted">Match Value</span>
            <input
              type="text"
              value={String(cfg.value ?? '')}
              onChange={e => setCfg('value', e.target.value)}
              aria-label="Branch match value"
              className="w-full rounded-lg border border-n1-border bg-n1-bg px-2.5 py-1.5 font-mono text-n1-text"
            />
          </label>
        </div>
      )}

      {(node.typeId === 'flow.image.transform' || node.typeId === 'flow.image.compress') && (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="text-n1-text-muted">Format</span>
              <select
                value={String(cfg.outputFormat ?? 'png')}
                onChange={e => setCfg('outputFormat', e.target.value)}
                className="w-full rounded-lg border border-n1-border bg-n1-bg px-2 py-1.5 text-n1-text"
              >
                <option value="png">PNG</option>
                <option value="jpeg">JPEG</option>
                <option value="webp">WebP</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-n1-text-muted">Quality</span>
              <input
                type="number"
                min={0.1}
                max={1}
                step={0.05}
                value={Number(cfg.quality ?? 0.9)}
                onChange={e => setCfg('quality', Number(e.target.value))}
                className="w-full rounded-lg border border-n1-border bg-n1-bg px-2 py-1.5 font-mono text-n1-text"
              />
            </label>
          </div>
          {node.typeId === 'flow.image.transform' && (
            <>
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-n1-text-muted">Max Width</span>
                  <input
                    type="number"
                    min={32}
                    max={4096}
                    value={Number(cfg.maxWidth ?? 1200)}
                    onChange={e => setCfg('maxWidth', Number(e.target.value))}
                    className="w-full rounded-lg border border-n1-border bg-n1-bg px-2 py-1.5 font-mono text-n1-text"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-n1-text-muted">Max Height</span>
                  <input
                    type="number"
                    min={32}
                    max={4096}
                    value={Number(cfg.maxHeight ?? 1200)}
                    onChange={e => setCfg('maxHeight', Number(e.target.value))}
                    className="w-full rounded-lg border border-n1-border bg-n1-bg px-2 py-1.5 font-mono text-n1-text"
                  />
                </label>
              </div>
              <label className="flex items-center justify-between">
                <span>Resize Enabled</span>
                <input
                  type="checkbox"
                  checked={Boolean(cfg.resizeEnabled)}
                  onChange={e => setCfg('resizeEnabled', e.target.checked)}
                />
              </label>
              <label className="block space-y-1">
                <span className="text-n1-text-muted">Watermark Text (optional)</span>
                <input
                  type="text"
                  value={String(cfg.watermarkText ?? '')}
                  onChange={e => setCfg('watermarkText', e.target.value)}
                  className="w-full rounded-lg border border-n1-border bg-n1-bg px-2 py-1.5 text-n1-text"
                />
              </label>
            </>
          )}
          <label className="flex items-center justify-between">
            <span>Strip EXIF Metadata</span>
            <input
              type="checkbox"
              checked={cfg.stripMetadata !== false}
              onChange={e => setCfg('stripMetadata', e.target.checked)}
            />
          </label>
        </div>
      )}

      {node.typeId === 'flow.file.rename' && (
        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1">
            <span className="text-n1-text-muted">Prefix</span>
            <input
              type="text"
              value={String(cfg.prefix ?? '')}
              onChange={e => setCfg('prefix', e.target.value)}
              className="w-full rounded-lg border border-n1-border bg-n1-bg px-2 py-1.5 text-n1-text"
            />
          </label>
          <label className="space-y-1">
            <span className="text-n1-text-muted">Suffix</span>
            <input
              type="text"
              value={String(cfg.suffix ?? '')}
              onChange={e => setCfg('suffix', e.target.value)}
              className="w-full rounded-lg border border-n1-border bg-n1-bg px-2 py-1.5 text-n1-text"
            />
          </label>
        </div>
      )}

      {node.typeId === 'flow.file.zip' && (
        <label className="block space-y-1">
          <span className="text-n1-text-muted">Archive Filename</span>
          <input
            type="text"
            value={String(cfg.archiveName ?? 'n1-flow-output.zip')}
            onChange={e => setCfg('archiveName', e.target.value)}
            className="w-full rounded-lg border border-n1-border bg-n1-bg px-2 py-1.5 font-mono text-n1-text"
          />
        </label>
      )}

      {(node.typeId === 'flow.pdf.from-images' || node.typeId === 'flow.pdf.merge') && (
        <label className="block space-y-1">
          <span className="text-n1-text-muted">Output PDF Filename</span>
          <input
            type="text"
            value={String(cfg.filename ?? 'output.pdf')}
            onChange={e => setCfg('filename', e.target.value)}
            className="w-full rounded-lg border border-n1-border bg-n1-bg px-2 py-1.5 font-mono text-n1-text"
          />
        </label>
      )}

      {node.typeId === 'flow.dev.json-to-csv' && (
        <label className="block space-y-1">
          <span className="text-n1-text-muted">CSV Delimiter</span>
          <select
            value={String(cfg.delimiter ?? ',')}
            onChange={e => setCfg('delimiter', e.target.value)}
            className="w-full rounded-lg border border-n1-border bg-n1-bg px-2 py-1.5 text-n1-text"
          >
            <option value=",">Comma (,)</option>
            <option value=";">Semicolon (;)</option>
            <option value={'\t'}>Tab</option>
          </select>
        </label>
      )}

      {/* Compatible Operation Presets */}
      {(desc?.category === 'image' ||
        desc?.category === 'pdf' ||
        desc?.category === 'file' ||
        desc?.category === 'ocr' ||
        desc?.category === 'media') && (
        <div className="space-y-2 rounded-xl border border-n1-border bg-n1-bg/40 p-2.5">
          <div className="font-semibold text-n1-text">Operation Presets</div>
          {compatiblePresets.length > 0 && (
            <div className="flex gap-1.5">
              <select
                value={selectedPresetId || compatiblePresets[0]!.id}
                onChange={e => setSelectedPresetId(e.target.value)}
                aria-label="Choose compatible preset"
                className="flex-1 min-w-0 rounded-lg border border-n1-border bg-n1-surface px-2 py-1 text-xs text-n1-text"
              >
                {compatiblePresets.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => {
                  const id = selectedPresetId || compatiblePresets[0]?.id;
                  if (!id) return;
                  const res = workflowLibraryStore.applyPresetToNode(id, node);
                  if (res.ok && res.config) {
                    onUpdateNode(node.id, { config: res.config });
                  }
                }}
              >
                Apply
              </Button>
            </div>
          )}
          <div className="flex gap-1.5">
            <input
              type="text"
              value={newPresetName}
              onChange={e => setNewPresetName(e.target.value)}
              placeholder="New preset name..."
              aria-label="New operation preset name"
              className="flex-1 min-w-0 rounded-lg border border-n1-border bg-n1-surface px-2 py-1 text-xs text-n1-text"
            />
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                const name = newPresetName.trim() || `${node.label} Preset`;
                workflowLibraryStore.savePreset({
                  category: desc.category as OperationPresetCategory,
                  targetNodeTypeId: node.typeId,
                  name,
                  config: node.config,
                });
                setNewPresetName('');
              }}
            >
              + Save Preset
            </Button>
          </div>
        </div>
      )}

      {/* Node Actions */}
      <div className="flex flex-wrap gap-2 pt-2 border-t border-n1-border">
        <Button type="button" size="sm" variant="secondary" onClick={() => onDuplicateNode(node.id)}>
          Duplicate Node
        </Button>
        <Button type="button" size="sm" variant="danger" onClick={() => onRemoveNode(node.id)}>
          Remove
        </Button>
      </div>

      {/* Live Node Run Outputs */}
      {nodeArtifacts.length > 0 && (
        <div className="space-y-1.5 pt-2 border-t border-n1-border">
          <div className="font-semibold text-n1-text">Node Outputs ({nodeArtifacts.length})</div>
          <ul className="space-y-1 max-h-[160px] overflow-auto">
            {nodeArtifacts.map(art => (
              <li
                key={art.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-n1-border bg-n1-bg/50 px-2 py-1.5"
              >
                <div className="min-w-0">
                  <div className="truncate font-medium text-n1-text">{art.name}</div>
                  <div className="font-mono text-[10px] text-n1-text-muted">
                    {formatBytes(art.size)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onDownloadArtifact(art)}
                  className="shrink-0 text-[11px] font-medium text-n1-accent hover:underline"
                >
                  Save
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
