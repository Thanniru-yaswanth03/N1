'use client';

import type { AppRouterInstance } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import type { AssetReference } from '../processing/types';
import {
  BOARD_TARGET,
  DROP_CREATE_TARGET,
  IMAGE_STUDIO_TARGET,
  PAIR_TARGET,
  PDF_STUDIO_TARGET,
  handoffStore,
} from './handoff-store';

export const DROP_ALLOWED_EXTS = new Set([
  'jpg',
  'jpeg',
  'png',
  'webp',
  'pdf',
  'doc',
  'docx',
  'xls',
  'xlsx',
  'ppt',
  'pptx',
  'txt',
  'zip',
]);

export function getRouteForTargetSlug(targetSlug: string): string {
  switch (targetSlug) {
    case IMAGE_STUDIO_TARGET:
      return '/studio/image';
    case PDF_STUDIO_TARGET:
      return '/studio/pdf';
    case DROP_CREATE_TARGET:
      return '/drop';
    case PAIR_TARGET:
      return '/pair';
    case BOARD_TARGET:
      return '/board';
    default:
      return '/tools';
  }
}

export async function dispatchFilesToDropStaging(params: {
  sourceOwner: string;
  files?: File[];
  assetRefs?: AssetReference[];
  title?: string;
  router: AppRouterInstance;
}): Promise<{ ok: boolean; message?: string }> {
  const files = params.files ?? [];
  const totalCount = files.length || params.assetRefs?.length || 0;
  if (totalCount === 0) {
    return { ok: false, message: 'No files selected for N1 Drop staging.' };
  }
  if (totalCount > 10) {
    return { ok: false, message: 'N1 Drop accepts up to 10 files per transfer.' };
  }

  for (const f of files) {
    const ext = f.name.split('.').pop()?.toLowerCase() ?? '';
    if (!DROP_ALLOWED_EXTS.has(ext)) {
      return {
        ok: false,
        message: `".${ext || 'file'}" cannot be uploaded directly to Drop (convert or ZIP in File Studio first).`,
      };
    }
    if (f.size > 50 * 1024 * 1024) {
      return { ok: false, message: `"${f.name}" exceeds Drop's 50 MB per-file limit.` };
    }
  }

  const res = await handoffStore.dispatchToTool({
    sourceOwner: params.sourceOwner,
    targetSlug: DROP_CREATE_TARGET,
    kind: totalCount > 1 ? 'files' : 'file',
    title: params.title,
    files: params.files,
    assetRefs: params.assetRefs,
    mode: 'standalone',
  });

  if (!res.ok) {
    return { ok: false, message: res.message || 'Unable to stage files into N1 Drop.' };
  }

  params.router.push('/drop');
  return { ok: true };
}

export async function dispatchTextToDropStaging(params: {
  sourceOwner: string;
  textPayload: string;
  title?: string;
  router: AppRouterInstance;
}): Promise<{ ok: boolean; message?: string }> {
  const res = await handoffStore.dispatchToTool({
    sourceOwner: params.sourceOwner,
    targetSlug: DROP_CREATE_TARGET,
    kind: 'text',
    title: params.title,
    textPayload: params.textPayload,
    mode: 'standalone',
  });
  if (!res.ok) return { ok: false, message: res.message };
  params.router.push('/drop');
  return { ok: true };
}

export async function dispatchToPairQueue(params: {
  sourceOwner: string;
  files?: File[];
  assetRefs?: AssetReference[];
  textPayload?: string;
  title?: string;
  router: AppRouterInstance;
}): Promise<{ ok: boolean; message?: string }> {
  const hasFiles = Boolean((params.files && params.files.length > 0) || (params.assetRefs && params.assetRefs.length > 0));
  const res = await handoffStore.dispatchToTool({
    sourceOwner: params.sourceOwner,
    targetSlug: PAIR_TARGET,
    kind: hasFiles ? ((params.files?.length ?? params.assetRefs?.length ?? 0) > 1 ? 'files' : 'file') : 'text',
    title: params.title,
    files: params.files,
    assetRefs: params.assetRefs,
    textPayload: params.textPayload,
    mode: 'standalone',
  });
  if (!res.ok) return { ok: false, message: res.message };
  params.router.push('/pair');
  return { ok: true };
}

export async function dispatchToBoardRoom(params: {
  sourceOwner: string;
  roomCode: string;
  files?: File[];
  assetRefs?: AssetReference[];
  textPayload?: string;
  title?: string;
  router: AppRouterInstance;
}): Promise<{ ok: boolean; message?: string }> {
  const cleanCode = params.roomCode.trim().toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(cleanCode)) {
    return { ok: false, message: 'Enter a valid 6-character Study Board room code.' };
  }

  const hasFiles = Boolean((params.files && params.files.length > 0) || (params.assetRefs && params.assetRefs.length > 0));
  const res = await handoffStore.dispatchToTool({
    sourceOwner: params.sourceOwner,
    targetSlug: BOARD_TARGET,
    kind: hasFiles ? 'file' : 'text',
    title: params.title,
    files: params.files,
    assetRefs: params.assetRefs,
    textPayload: params.textPayload,
    meta: { targetRoomCode: cleanCode },
    mode: 'standalone',
  });
  if (!res.ok) return { ok: false, message: res.message };
  params.router.push(`/board/${cleanCode}`);
  return { ok: true };
}
