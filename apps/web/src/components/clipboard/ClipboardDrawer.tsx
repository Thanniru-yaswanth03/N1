'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '../ui/Button';
import { useToast } from '../../hooks/use-toast';
import { clipboardStore, useClipboardItems } from '../../lib/clipboard/clipboard-store';
import { maskSensitivePreview } from '../../lib/clipboard/sensitivity';
import type { ClipboardItem, ClipboardItemType } from '../../lib/clipboard/types';
import {
  DEV_STUDIO_TARGET,
  FILE_STUDIO_TARGET,
  FLOW_TARGET,
  handoffStore,
  IMAGE_STUDIO_TARGET,
  LENS_INSPECTOR_TARGET,
  MEDIA_STUDIO_TARGET,
  OCR_STUDIO_TARGET,
  PDF_STUDIO_TARGET,
} from '../../lib/handoff/handoff-store';
import {
  dispatchFilesToDropStaging,
  dispatchTextToDropStaging,
  dispatchToBoardRoom,
  dispatchToPairQueue,
} from '../../lib/handoff/cross-pillar';
import { sharedAssetStore } from '../../lib/processing/asset-store';
import { workspaceStore } from '../../lib/workspace/workspace-store';
import { cn, formatBytes } from '../../lib/utils';

type TypeFilter = 'all' | 'text' | 'json' | 'url' | 'media' | 'checksum';

function getCompatibleToolsForClipboard(item: ClipboardItem): Array<{ slug: string; label: string }> {
  if (item.assetRef) {
    if (item.type === 'image') {
      return [
        { slug: 'image-converter', label: 'Image Converter' },
        { slug: 'image-metadata', label: 'Image Metadata' },
        { slug: 'image-compressor', label: 'Image Compressor' },
        { slug: 'image-resizer', label: 'Image Resizer' },
        { slug: 'jpg-to-pdf', label: 'JPG to PDF' },
      ];
    }
    return [{ slug: 'image-converter', label: 'Image Converter' }];
  }

  const out = [
    { slug: 'json-formatter', label: 'JSON Formatter' },
    { slug: 'regex-tester', label: 'Regex Tester' },
    { slug: 'markdown-formatter', label: 'Markdown Preview' },
    { slug: 'word-counter', label: 'Word Counter' },
    { slug: 'base64', label: 'Base64 Codec' },
    { slug: 'hash-generator', label: 'Hash Generator' },
    { slug: 'text-cleaner', label: 'Text Cleaner' },
  ];

  if (item.type === 'url') {
    out.unshift({ slug: 'url-encoder', label: 'URL Encoder' }, { slug: 'qr-code-generator', label: 'QR Studio' });
  }
  return out;
}

export function ClipboardDrawer({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const { toast } = useToast();
  const { items, stats } = useClipboardItems();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<TypeFilter>('all');
  const [manualText, setManualText] = useState('');
  const [manualPasteOpen, setManualPasteOpen] = useState(false);
  const [clipboardNotice, setClipboardNotice] = useState<string | null>(null);
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [confirmDirtyReplace, setConfirmDirtyReplace] = useState<{
    itemId: string;
    slug: string;
    tabTitle: string;
  } | null>(null);
  const [targetToolMap, setTargetToolMap] = useState<Record<string, string>>({});
  const [boardTargetItemId, setBoardTargetItemId] = useState<string | null>(null);
  const [boardRoomDraft, setBoardRoomDraft] = useState('');

  useEffect(() => {
    const prevFocus = document.activeElement as HTMLElement | null;
    closeBtnRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      prevFocus?.focus?.();
    };
  }, [onClose]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter(it => {
      const matchesType =
        filter === 'all'
          ? true
          : filter === 'media'
            ? it.type === 'image' || it.type === 'file'
            : filter === 'text'
              ? it.type === 'text' || it.type === 'code'
              : filter === 'checksum'
                ? it.type === 'checksum' || it.type === 'metadata'
                : it.type === filter;
      if (!matchesType) return false;
      if (!q) return true;
      const titleHit = it.title.toLowerCase().includes(q);
      const sourceHit = (it.sourceLabel || '').toLowerCase().includes(q);
      const contentHit =
        !it.sensitivity.isSensitive &&
        Boolean(it.textContent && it.textContent.toLowerCase().includes(q));
      return titleHit || sourceHit || contentHit;
    });
  }, [items, filter, query]);

  const handleExplicitSystemPaste = async () => {
    setClipboardNotice(null);
    const res = await clipboardStore.importFromSystemClipboard();
    if (!res.ok) {
      setClipboardNotice(res.message);
      if (res.requiresManualPaste) {
        setManualPasteOpen(true);
      }
      return;
    }
    toast({
      variant: 'success',
      title: `Imported ${res.addedCount} item(s) into N1 Clipboard`,
    });
  };

  const handleManualAdd = () => {
    const res = clipboardStore.addTextItem({
      text: manualText,
      source: 'manual-paste',
      sourceLabel: 'Manual Paste',
    });
    if (!res.ok) {
      toast({ variant: 'warning', title: 'Clipboard notice', description: res.message });
      return;
    }
    setManualText('');
    setManualPasteOpen(false);
    setClipboardNotice(null);
  };

  const handleFileAdd = async (files: FileList | null) => {
    if (!files) return;
    for (const f of Array.from(files)) {
      const res = await clipboardStore.addAssetItem({
        blob: f,
        filename: f.name,
        mimeType: f.type || 'application/octet-stream',
        source: 'file-upload',
        sourceLabel: 'Local File',
      });
      if (!res.ok) {
        toast({ variant: 'warning', title: 'Shelf capacity', description: res.message });
        break;
      }
    }
  };

  const handleSendToTool = async (
    itemId: string,
    targetSlug: string,
    mode: 'workspace-new-tab' | 'workspace-current-tab' = 'workspace-new-tab'
  ) => {
    if (mode === 'workspace-current-tab') {
      const activeTab = workspaceStore.getActiveTab();
      if (activeTab && activeTab.dirty) {
        setConfirmDirtyReplace({ itemId, slug: targetSlug, tabTitle: activeTab.title });
        return;
      }
    }
    const res = await clipboardStore.sendItemToTool(itemId, targetSlug, mode);
    if (!res.ok) {
      toast({ variant: 'warning', title: 'Handoff notice', description: res.message });
      return;
    }
    onClose();
    router.push('/workspace');
  };

  const handleInspectInLens = async (item: ClipboardItem) => {
    if (!item.assetRef) return;
    const res = await handoffStore.dispatchToTool({
      sourceOwner: item.ownerId,
      targetSlug: LENS_INSPECTOR_TARGET,
      kind: 'file',
      title: item.title,
      assetRefs: [item.assetRef],
      mode: 'standalone',
    });
    if (!res.ok) {
      toast({ variant: 'warning', title: 'Inspection notice', description: res.message });
      return;
    }
    onClose();
    router.push('/inspect');
  };

  const handleOpenInImageStudio = async (item: ClipboardItem) => {
    if (!item.assetRef) return;
    const res = await handoffStore.dispatchToTool({
      sourceOwner: item.ownerId,
      targetSlug: IMAGE_STUDIO_TARGET,
      kind: 'file',
      title: item.title,
      assetRefs: [item.assetRef],
      mode: 'standalone',
    });
    if (!res.ok) {
      toast({ variant: 'warning', title: 'Studio notice', description: res.message });
      return;
    }
    onClose();
    router.push('/studio/image');
  };

  const handleOpenInPdfStudio = async (item: ClipboardItem) => {
    if (!item.assetRef) return;
    const res = await handoffStore.dispatchToTool({
      sourceOwner: item.ownerId,
      targetSlug: PDF_STUDIO_TARGET,
      kind: 'file',
      title: item.title,
      assetRefs: [item.assetRef],
      mode: 'standalone',
    });
    if (!res.ok) {
      toast({ variant: 'warning', title: 'PDF Studio notice', description: res.message });
      return;
    }
    onClose();
    router.push('/studio/pdf');
  };

  const handleOpenInOcrStudio = async (item: ClipboardItem) => {
    if (!item.assetRef) return;
    const res = await handoffStore.dispatchToTool({
      sourceOwner: item.ownerId,
      targetSlug: OCR_STUDIO_TARGET,
      kind: 'file',
      title: item.title,
      assetRefs: [item.assetRef],
      mode: 'standalone',
    });
    if (!res.ok) {
      toast({ variant: 'warning', title: 'OCR Studio notice', description: res.message });
      return;
    }
    onClose();
    router.push('/studio/ocr');
  };

  const handleOpenInMediaStudio = async (item: ClipboardItem) => {
    if (!item.assetRef) return;
    const res = await handoffStore.dispatchToTool({
      sourceOwner: item.ownerId,
      targetSlug: MEDIA_STUDIO_TARGET,
      kind: 'file',
      title: item.title,
      assetRefs: [item.assetRef],
      mode: 'standalone',
    });
    if (!res.ok) {
      toast({ variant: 'warning', title: 'Media Studio notice', description: res.message });
      return;
    }
    onClose();
    router.push('/studio/media');
  };

  const handleOpenInFlow = async (item: ClipboardItem) => {
    if (!item.assetRef) return;
    const res = await handoffStore.dispatchToTool({
      sourceOwner: item.ownerId,
      targetSlug: FLOW_TARGET,
      kind: 'file',
      title: item.title,
      assetRefs: [item.assetRef],
      mode: 'standalone',
    });
    if (!res.ok) {
      toast({ variant: 'warning', title: 'Flow notice', description: res.message });
      return;
    }
    onClose();
    router.push('/flow');
  };

  const handleOpenInDevStudio = async (item: ClipboardItem) => {
    const res = item.assetRef
      ? await handoffStore.dispatchToTool({
          sourceOwner: item.ownerId,
          targetSlug: DEV_STUDIO_TARGET,
          kind: 'file',
          title: item.title,
          assetRefs: [item.assetRef],
          mode: 'standalone',
        })
      : await handoffStore.dispatchToTool({
          sourceOwner: item.ownerId,
          targetSlug: DEV_STUDIO_TARGET,
          kind: 'text',
          title: item.title,
          textPayload: item.textContent || '',
          mode: 'standalone',
        });
    if (!res.ok) {
      toast({ variant: 'warning', title: 'Developer Studio notice', description: res.message });
      return;
    }
    onClose();
    router.push('/studio/developer');
  };

  const handleOpenInFileStudio = async (item: ClipboardItem) => {
    if (!item.assetRef) return;
    const res = await handoffStore.dispatchToTool({
      sourceOwner: item.ownerId,
      targetSlug: FILE_STUDIO_TARGET,
      kind: 'file',
      title: item.title,
      assetRefs: [item.assetRef],
      mode: 'standalone',
    });
    if (!res.ok) {
      toast({ variant: 'warning', title: 'File Studio notice', description: res.message });
      return;
    }
    onClose();
    router.push('/studio/file');
  };

  const handleDownloadAsset = async (item: ClipboardItem) => {
    if (!item.assetRef) return;
    const blob = await sharedAssetStore.readBlob(item.assetRef.id);
    if (!blob) {
      toast({ variant: 'warning', title: 'Asset expired or released' });
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = item.assetRef.filename || item.title;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const typeBadgeLabel = (t: ClipboardItemType) => t.toUpperCase();

  return (
    <div
      className="fixed inset-0 z-modal flex justify-end sm:items-stretch items-end bg-black/55 backdrop-blur-[2px]"
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="N1 Smart Clipboard Shelf"
        data-testid="n1-clipboard-drawer"
        className="w-full sm:max-w-md max-h-[90dvh] sm:max-h-none sm:h-full bg-n1-surface border-t sm:border-t-0 sm:border-l border-n1-border rounded-t-2xl sm:rounded-none shadow-2xl flex flex-col overflow-hidden pb-[env(safe-area-inset-bottom,0px)]"
      >
        {/* Header */}
        <div className="px-4 py-3.5 border-b border-n1-border bg-n1-surface-raised flex items-center justify-between gap-2 shrink-0">
          <div>
            <h2 className="text-sm font-bold text-n1-text-primary flex items-center gap-2">
              <span>N1 Clipboard Shelf</span>
              <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-n1-accent-soft text-n1-accent-text border border-n1-accent-border">
                {stats.count}/{stats.maxItems}
              </span>
            </h2>
            <p className="text-[11px] text-n1-text-muted">
              Current session only • Never polled or saved to localStorage
            </p>
          </div>

          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close N1 Clipboard"
            className="min-w-[40px] min-h-[40px] rounded-lg border border-n1-border bg-n1-surface text-n1-text-secondary hover:text-n1-text-primary inline-flex items-center justify-center cursor-pointer focus-ring"
          >
            ✕
          </button>
        </div>

        {/* Explicit Import Actions */}
        <div className="p-3.5 border-b border-n1-border-subtle space-y-2.5 shrink-0">
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" size="sm" onClick={() => void handleExplicitSystemPaste()}>
              Paste System Clipboard
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setManualPasteOpen(v => !v)}
            >
              {manualPasteOpen ? 'Hide Manual Box' : '+ Manual Paste'}
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={e => {
                void handleFileAdd(e.target.files);
                e.target.value = '';
              }}
            />
            <Button
              variant="secondary"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
            >
              + File
            </Button>
          </div>

          {clipboardNotice && (
            <div role="status" className="p-2.5 rounded-lg border border-n1-warning-border bg-n1-warning-soft text-xs text-n1-warning-text">
              {clipboardNotice}
            </div>
          )}

          {manualPasteOpen && (
            <div className="space-y-2 p-2.5 rounded-xl border border-n1-border bg-n1-surface-recessed">
              <textarea
                value={manualText}
                onChange={e => setManualText(e.target.value)}
                placeholder="Paste text, JSON, regex, or URL here..."
                rows={3}
                aria-label="Manual clipboard paste input"
                className="w-full p-2.5 rounded-lg border border-n1-border bg-n1-surface text-xs font-mono text-n1-text-primary focus:outline-none focus:border-n1-accent"
              />
              <div className="flex justify-end gap-2">
                <Button variant="secondary" size="sm" onClick={() => setManualPasteOpen(false)}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  disabled={!manualText.trim()}
                  onClick={handleManualAdd}
                >
                  Save to Shelf
                </Button>
              </div>
            </div>
          )}

          {/* Search & Filters */}
          <div className="space-y-2">
            <input
              type="search"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Search labels or non-sensitive content..."
              aria-label="Search N1 Clipboard items"
              className="w-full px-3 py-2 rounded-lg border border-n1-border bg-n1-surface-raised text-xs text-n1-text-primary focus:outline-none focus:border-n1-accent"
            />
            <div className="flex flex-wrap gap-1.5 text-[11px]">
              {(
                [
                  ['all', 'All'],
                  ['text', 'Text/Code'],
                  ['json', 'JSON'],
                  ['url', 'URLs'],
                  ['media', 'Files/Images'],
                  ['checksum', 'Hashes/Meta'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setFilter(id)}
                  className={cn(
                    'px-2.5 py-1 rounded-md border font-medium cursor-pointer',
                    filter === id
                      ? 'border-n1-accent bg-n1-accent-soft text-n1-accent-text'
                      : 'border-n1-border-subtle text-n1-text-secondary hover:bg-n1-surface-raised'
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Confirm Dirty Replacement Banner */}
        {confirmDirtyReplace && (
          <div role="alert" className="mx-3.5 mt-3 p-3 rounded-xl border border-n1-warning-border bg-n1-warning-soft space-y-2 text-xs">
            <p className="font-semibold text-n1-warning-text">
              Active tab &ldquo;{confirmDirtyReplace.tabTitle}&rdquo; has unsaved modifications.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="primary"
                size="sm"
                onClick={async () => {
                  const target = confirmDirtyReplace;
                  setConfirmDirtyReplace(null);
                  const res = await clipboardStore.sendItemToTool(target.itemId, target.slug, 'workspace-new-tab');
                  if (res.ok) {
                    onClose();
                    router.push('/workspace');
                  }
                }}
              >
                Open New Tab Instead
              </Button>
              <Button
                variant="danger"
                size="sm"
                onClick={async () => {
                  const target = confirmDirtyReplace;
                  setConfirmDirtyReplace(null);
                  const res = await clipboardStore.sendItemToTool(target.itemId, target.slug, 'workspace-current-tab');
                  if (res.ok) {
                    onClose();
                    router.push('/workspace');
                  }
                }}
              >
                Overwrite Tab
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setConfirmDirtyReplace(null)}>
                Cancel
              </Button>
            </div>
          </div>
        )}

        {/* Item List */}
        <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
          {filteredItems.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <p className="text-sm font-semibold text-n1-text-primary">
                {items.length === 0 ? 'Your N1 Clipboard Shelf is empty' : 'No matching items'}
              </p>
              <p className="text-xs text-n1-text-muted max-w-xs mx-auto">
                Explicitly paste text/images, add outputs from N1 tools, or send files from N1 Lens to move data across tools privately.
              </p>
            </div>
          ) : (
            filteredItems.map(item => {
              const revealed = Boolean(revealedIds[item.id]);
              const isSensitive = item.sensitivity.isSensitive;
              const compatTools = getCompatibleToolsForClipboard(item);
              const chosenSlug = targetToolMap[item.id] ?? compatTools[0]?.slug ?? 'json-formatter';

              return (
                <div
                  key={item.id}
                  className="p-3 rounded-xl border border-n1-border bg-n1-surface-recessed space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(item.id)}
                        onChange={() =>
                          setSelectedIds(prev =>
                            prev.includes(item.id) ? prev.filter(x => x !== item.id) : [...prev, item.id]
                          )
                        }
                        aria-label={`Select ${item.title}`}
                        className="mt-1 rounded border-n1-border shrink-0"
                      />
                      <div className="min-w-0">
                        {renamingId === item.id ? (
                          <div className="flex items-center gap-1">
                            <input
                              type="text"
                              value={renameDraft}
                              onChange={e => setRenameDraft(e.target.value)}
                              className="px-2 py-0.5 rounded border border-n1-border bg-n1-surface text-xs text-n1-text-primary"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                clipboardStore.renameItem(item.id, renameDraft);
                                setRenamingId(null);
                              }}
                              className="text-xs text-n1-accent-text font-semibold cursor-pointer"
                            >
                              Save
                            </button>
                          </div>
                        ) : (
                          <div className="text-xs font-semibold text-n1-text-primary truncate">
                            {item.title}
                          </div>
                        )}
                        <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono text-n1-text-muted mt-0.5">
                          <span className="px-1.5 py-0.2 rounded bg-n1-surface border border-n1-border-subtle">
                            {typeBadgeLabel(item.type)}
                          </span>
                          <span>{formatBytes(item.sizeBytes)}</span>
                          {item.retention === 'session-pinned' && (
                            <span className="text-n1-accent-text">Pinned</span>
                          )}
                          {isSensitive && (
                            <span className="text-n1-warning-text">Sensitive Flag</span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0 text-[11px]">
                      <button
                        type="button"
                        onClick={() => clipboardStore.togglePin(item.id)}
                        title={item.retention === 'session-pinned' ? 'Unpin' : 'Pin for session'}
                        className="px-1.5 py-1 rounded border border-n1-border-subtle bg-n1-surface text-n1-text-secondary hover:text-n1-text-primary cursor-pointer"
                      >
                        {item.retention === 'session-pinned' ? 'Unpin' : 'Pin'}
                      </button>
                      <button
                        type="button"
                        onClick={() => clipboardStore.deleteItem(item.id)}
                        aria-label={`Delete ${item.title}`}
                        className="px-1.5 py-1 rounded border border-n1-border-subtle bg-n1-surface text-n1-error-text cursor-pointer"
                      >
                        ✕
                      </button>
                    </div>
                  </div>

                  {/* Preview */}
                  {item.textContent !== undefined && (
                    <div className="p-2 rounded-lg bg-n1-surface border border-n1-border-subtle text-xs font-mono text-n1-text-secondary break-all max-h-24 overflow-auto">
                      {isSensitive && !revealed
                        ? maskSensitivePreview(item.textContent)
                        : item.textContent.slice(0, 400)}
                    </div>
                  )}

                  {isSensitive && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-n1-warning-text">
                      <span>
                        {item.sensitivity.reasons[0] || 'Flagged as sensitive (heuristic only, non-exhaustive).'}
                      </span>
                      {item.textContent !== undefined && (
                        <button
                          type="button"
                          onClick={() =>
                            setRevealedIds(prev => ({ ...prev, [item.id]: !prev[item.id] }))
                          }
                          className="underline font-semibold cursor-pointer"
                        >
                          {revealed ? 'Mask' : 'Reveal'}
                        </button>
                      )}
                    </div>
                  )}

                  {/* Actions */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px]">
                    <button
                      type="button"
                      onClick={() => {
                        void clipboardStore.copyToSystemClipboard(item.id).then(r => {
                          toast({
                            variant: r.ok ? 'success' : 'warning',
                            title: r.message,
                          });
                        });
                      }}
                      className="px-2 py-1 rounded border border-n1-border bg-n1-surface hover:bg-n1-surface-raised text-n1-text-primary cursor-pointer"
                    >
                      Copy
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRenamingId(item.id);
                        setRenameDraft(item.title);
                      }}
                      className="px-2 py-1 rounded border border-n1-border bg-n1-surface text-n1-text-secondary cursor-pointer"
                    >
                      Rename
                    </button>
                    <button
                      type="button"
                      onClick={() => clipboardStore.toggleSensitive(item.id)}
                      className="px-2 py-1 rounded border border-n1-border bg-n1-surface text-n1-text-secondary cursor-pointer"
                    >
                      {isSensitive ? 'Unmark Sensitive' : 'Mark Sensitive'}
                    </button>
                    {item.assetRef && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleDownloadAsset(item)}
                          className="px-2 py-1 rounded border border-n1-border bg-n1-surface text-n1-text-primary cursor-pointer"
                        >
                          Download
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleInspectInLens(item)}
                          className="px-2 py-1 rounded border border-n1-accent-border bg-n1-accent-soft text-n1-accent-text cursor-pointer"
                        >
                          Inspect
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleOpenInFileStudio(item)}
                          className="px-2 py-1 rounded border border-n1-border bg-n1-surface text-n1-text-primary cursor-pointer"
                        >
                          File Studio
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleOpenInFlow(item)}
                          className="px-2 py-1 rounded border border-n1-accent-border bg-n1-accent-soft text-n1-accent-text cursor-pointer"
                        >
                          N1 Flow
                        </button>
                        {item.type === 'image' && (
                          <button
                            type="button"
                            onClick={() => void handleOpenInImageStudio(item)}
                            className="px-2 py-1 rounded border border-n1-tools-border bg-n1-tools-soft text-n1-tools cursor-pointer"
                          >
                            Image Studio
                          </button>
                        )}
                        {(item.assetRef?.mimeType.startsWith('audio/') ||
                          item.assetRef?.mimeType.startsWith('video/')) && (
                          <button
                            type="button"
                            onClick={() => void handleOpenInMediaStudio(item)}
                            className="px-2 py-1 rounded border border-n1-accent-border bg-n1-accent-soft text-n1-accent-text cursor-pointer"
                          >
                            Media Studio
                          </button>
                        )}
                        {(item.type === 'image' || item.assetRef?.mimeType === 'application/pdf') && (
                          <>
                            <button
                              type="button"
                              onClick={() => void handleOpenInPdfStudio(item)}
                              className="px-2 py-1 rounded border border-n1-accent-border bg-n1-accent-soft text-n1-accent-text cursor-pointer"
                            >
                              PDF Studio
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleOpenInOcrStudio(item)}
                              className="px-2 py-1 rounded border border-n1-accent-border bg-n1-accent-soft text-n1-accent-text cursor-pointer"
                            >
                              OCR Studio
                            </button>
                          </>
                        )}
                      </>
                    )}
                    {(!item.assetRef ||
                      item.assetRef.mimeType.startsWith('text/') ||
                      item.assetRef.mimeType.includes('json') ||
                      item.assetRef.filename.endsWith('.sqlite') ||
                      item.assetRef.filename.endsWith('.db')) && (
                      <button
                        type="button"
                        onClick={() => void handleOpenInDevStudio(item)}
                        className="px-2 py-1 rounded border border-n1-accent-border bg-n1-accent-soft text-n1-accent-text cursor-pointer"
                      >
                        Dev Studio
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={async () => {
                        if (item.assetRef) {
                          const blob = await sharedAssetStore.readBlob(item.assetRef.id);
                          if (!blob) return;
                          const f = new File([blob], item.assetRef.filename, {
                            type: item.assetRef.mimeType,
                          });
                          const res = await dispatchFilesToDropStaging({
                            sourceOwner: item.ownerId,
                            files: [f],
                            title: item.title,
                            router,
                          });
                          if (res.ok) onClose();
                          else toast({ variant: 'warning', title: res.message || 'Drop notice' });
                        } else if (item.textContent) {
                          const res = await dispatchTextToDropStaging({
                            sourceOwner: item.ownerId,
                            textPayload: item.textContent,
                            title: item.title,
                            router,
                          });
                          if (res.ok) onClose();
                          else toast({ variant: 'warning', title: res.message || 'Drop notice' });
                        }
                      }}
                      className="px-2 py-1 rounded border border-n1-drop-border bg-n1-drop-soft text-n1-drop cursor-pointer"
                    >
                      → Drop
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        if (item.assetRef) {
                          const blob = await sharedAssetStore.readBlob(item.assetRef.id);
                          if (!blob) return;
                          const f = new File([blob], item.assetRef.filename, {
                            type: item.assetRef.mimeType,
                          });
                          const res = await dispatchToPairQueue({
                            sourceOwner: item.ownerId,
                            files: [f],
                            title: item.title,
                            router,
                          });
                          if (res.ok) onClose();
                          else toast({ variant: 'warning', title: res.message || 'Pair notice' });
                        } else if (item.textContent) {
                          const res = await dispatchToPairQueue({
                            sourceOwner: item.ownerId,
                            textPayload: item.textContent,
                            title: item.title,
                            router,
                          });
                          if (res.ok) onClose();
                          else toast({ variant: 'warning', title: res.message || 'Pair notice' });
                        }
                      }}
                      className="px-2 py-1 rounded border border-n1-border bg-n1-surface-raised text-n1-text-primary cursor-pointer"
                    >
                      → Pair
                    </button>
                    {(item.type === 'image' || !item.assetRef) && (
                      <button
                        type="button"
                        onClick={() =>
                          setBoardTargetItemId(prev => (prev === item.id ? null : item.id))
                        }
                        className="px-2 py-1 rounded border border-n1-board-border bg-n1-board-soft text-n1-board cursor-pointer"
                      >
                        → Board
                      </button>
                    )}
                  </div>

                  {boardTargetItemId === item.id && (
                    <div className="flex items-center gap-1.5 pt-1">
                      <input
                        type="text"
                        value={boardRoomDraft}
                        onChange={e => setBoardRoomDraft(e.target.value.toUpperCase().slice(0, 6))}
                        placeholder="6-char Board code"
                        aria-label={`Study Board room code for ${item.title}`}
                        className="flex-1 min-w-0 px-2 py-1 rounded border border-n1-border bg-n1-surface text-xs font-mono uppercase text-n1-text-primary"
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={async () => {
                          let fileList: File[] | undefined;
                          if (item.assetRef) {
                            const blob = await sharedAssetStore.readBlob(item.assetRef.id);
                            if (blob) {
                              fileList = [
                                new File([blob], item.assetRef.filename, { type: item.assetRef.mimeType }),
                              ];
                            }
                          }
                          const res = await dispatchToBoardRoom({
                            sourceOwner: item.ownerId,
                            roomCode: boardRoomDraft,
                            files: fileList,
                            textPayload: item.assetRef ? undefined : item.textContent,
                            title: item.title,
                            router,
                          });
                          if (res.ok) {
                            setBoardTargetItemId(null);
                            onClose();
                          } else {
                            toast({ variant: 'warning', title: res.message || 'Invalid room code' });
                          }
                        }}
                      >
                        Send
                      </Button>
                    </div>
                  )}

                  {/* Send to Compatible Tool */}
                  <div className="flex items-center gap-1.5 pt-1">
                    <select
                      aria-label={`Select tool for ${item.title}`}
                      value={chosenSlug}
                      onChange={e =>
                        setTargetToolMap(prev => ({ ...prev, [item.id]: e.target.value }))
                      }
                      className="flex-1 min-w-0 px-2 py-1.5 rounded-lg border border-n1-border bg-n1-surface text-xs text-n1-text-primary"
                    >
                      {compatTools.map(t => (
                        <option key={t.slug} value={t.slug}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => void handleSendToTool(item.id, chosenSlug, 'workspace-new-tab')}
                    >
                      Open Tab →
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer Management */}
        <div className="px-4 py-3 border-t border-n1-border bg-n1-surface-raised flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
          <div className="text-[11px] font-mono text-n1-text-muted">
            Assets: {formatBytes(stats.totalAssetBytes)} / {formatBytes(stats.maxAssetBytes)}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {selectedIds.length > 1 && (
              <Button
                variant="secondary"
                size="sm"
                onClick={async () => {
                  const res = await clipboardStore.sendBatchToTool(selectedIds, 'jpg-to-pdf');
                  if (res.ok) {
                    onClose();
                    router.push('/workspace');
                  } else {
                    toast({ variant: 'warning', title: res.message || 'Batch handoff failed' });
                  }
                }}
              >
                Selected → PDF ({selectedIds.length})
              </Button>
            )}
            <Button
              variant="secondary"
              size="sm"
              disabled={items.length === 0}
              onClick={() => clipboardStore.clearUnpinned()}
            >
              Clear Unpinned
            </Button>
            {!confirmClearAll ? (
              <Button
                variant="danger"
                size="sm"
                disabled={items.length === 0}
                onClick={() => setConfirmClearAll(true)}
              >
                Clear All
              </Button>
            ) : (
              <Button
                variant="danger"
                size="sm"
                onClick={() => {
                  clipboardStore.clearAll();
                  setConfirmClearAll(false);
                }}
              >
                Confirm Clear All?
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
