import { strToU8, zipSync } from 'fflate';
import { PDFDocument } from 'pdf-lib';
import { sharedAssetStore } from '../processing/asset-store';
import { createDefaultEditRecipe } from '../image-studio/edit-recipe';
import { processImageWithRecipe } from '../image-studio/render-pipeline';
import { buildStudioPdfFromImages } from '../pdf-studio/processor';
import { extractEmbeddedPdfText, renderPdfPagesToExportImages } from '../pdf-studio/renderer';
import { formatJsonText, jsonToCsv, parseJsonSafe } from '../developer-studio/data-engine';
import {
  buildIntegrityManifest,
  computeIntegrityChecksums,
  findExactDuplicates,
  normalizeArchiveEntryPath,
  planBatchRename,
} from '../file-studio/engine';
import type { StagedStudioFile } from '../file-studio/types';
import {
  exportOcrAsText,
  recognizeImageBlobWithOcr,
  recognizePdfPagesSequentially,
} from '../ocr-studio/engine';
import { DEFAULT_OCR_PREPROCESS_CONFIG } from '../ocr-studio/preprocessing';
import type { OcrLanguageCode } from '../ocr-studio/types';
import { probeMediaCapabilities } from '../media-studio/capabilities';
import { decodeAudioBufferFromBlob, encodeProcessedAudioChannels } from '../media-studio/audio-engine';
import { extractAudioFromVideoBlob, extractSelectedVideoFrame, transcodeVideoLocally } from '../media-studio/video-engine';
import type { ImageFormat, StudioOutputFormat } from '../image-studio/types';
import type { FlowArtifact, FlowNodeDefinition } from './types';

function inferPreviewKind(mimeType: string, filename: string): FlowArtifact['previewKind'] {
  const lower = filename.toLowerCase();
  if (mimeType.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp)$/i.test(lower)) return 'image';
  if (mimeType === 'application/pdf' || lower.endsWith('.pdf')) return 'pdf';
  if (mimeType.includes('json') || lower.endsWith('.json')) return 'json';
  if (mimeType.startsWith('text/') || /\.(txt|csv|md|srt|vtt|xml|yaml)$/i.test(lower)) return 'text';
  if (mimeType.startsWith('audio/') || /\.(mp3|wav|m4a|ogg)$/i.test(lower)) return 'audio';
  if (mimeType.startsWith('video/') || /\.(mp4|webm|mov)$/i.test(lower)) return 'video';
  return 'binary';
}

export async function artifactToBlob(artifact: FlowArtifact): Promise<Blob> {
  if (artifact.assetRef) {
    const cached = await sharedAssetStore.readBlob(artifact.assetRef.id);
    if (cached) return cached;
  }
  if (typeof artifact.textValue === 'string') {
    return new Blob([artifact.textValue], { type: artifact.mimeType || 'text/plain;charset=utf-8' });
  }
  throw new Error(`Artifact "${artifact.name}" binary buffer is no longer available in session RAM.`);
}

export async function artifactToFile(artifact: FlowArtifact): Promise<File> {
  const blob = await artifactToBlob(artifact);
  return new File([blob], artifact.name, { type: artifact.mimeType || blob.type || 'application/octet-stream' });
}

export async function artifactToText(artifact: FlowArtifact): Promise<string> {
  if (typeof artifact.textValue === 'string') return artifact.textValue;
  const blob = await artifactToBlob(artifact);
  return await blob.text();
}

export async function persistFlowBlobArtifact(params: {
  blob: Blob;
  filename: string;
  mimeType: string;
  ownerId: string;
  runId: string;
  createdAssetIds: string[];
  textValue?: string;
}): Promise<FlowArtifact> {
  const ref = await sharedAssetStore.acquireFromBlob({
    blob: params.blob,
    filename: params.filename,
    mimeType: params.mimeType,
    ownerId: params.ownerId,
    sessionId: params.runId,
    retention: 'temporary',
  });
  params.createdAssetIds.push(ref.id);
  return {
    id: `art_${ref.id}`,
    name: params.filename,
    mimeType: params.mimeType,
    size: params.blob.size,
    assetRef: ref,
    textValue: params.textValue,
    previewKind: inferPreviewKind(params.mimeType, params.filename),
  };
}

function inferImageFormat(name: string, mime: string): ImageFormat {
  const lower = name.toLowerCase();
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg') || mime.includes('jpeg')) return 'jpeg';
  if (lower.endsWith('.webp') || mime.includes('webp')) return 'webp';
  if (lower.endsWith('.heic') || lower.endsWith('.heif')) return 'heic';
  if (lower.endsWith('.bmp')) return 'bmp';
  return 'png';
}

function evaluateBranchPredicate(
  artifact: FlowArtifact,
  rule: string,
  value: string,
  textHint?: string
): boolean {
  const cleanVal = value.trim().toLowerCase();
  if (rule === 'extension-in') {
    const exts = cleanVal
      .split(',')
      .map(s => s.trim().replace(/^\./, ''))
      .filter(Boolean);
    const ext = artifact.name.split('.').pop()?.toLowerCase() ?? '';
    return exts.includes(ext);
  }
  if (rule === 'mime-starts-with') {
    return artifact.mimeType.toLowerCase().startsWith(cleanVal);
  }
  if (rule === 'min-size-bytes') {
    const min = Number(cleanVal);
    return Number.isFinite(min) ? artifact.size >= min : true;
  }
  if (rule === 'max-size-bytes') {
    const max = Number(cleanVal);
    return Number.isFinite(max) ? artifact.size <= max : true;
  }
  if (rule === 'text-contains') {
    return (textHint ?? artifact.textValue ?? artifact.name).toLowerCase().includes(cleanVal);
  }
  return false;
}

export interface NodeExecutionContext {
  node: FlowNodeDefinition;
  inputsByPort: Record<string, FlowArtifact[]>;
  stagedInputFiles: FlowArtifact[];
  ownerId: string;
  runId: string;
  createdAssetIds: string[];
  lowMemoryMode: boolean;
  signal: AbortSignal;
  onProgress: (ratio: number, message: string) => void;
}

export async function executeFlowNode(
  ctx: NodeExecutionContext
): Promise<Record<string, FlowArtifact[]>> {
  const { node, inputsByPort, stagedInputFiles, ownerId, runId, createdAssetIds, signal, onProgress } = ctx;
  if (signal.aborted) {
    throw new DOMException('Workflow node cancelled', 'AbortError');
  }

  const allIncoming = Object.values(inputsByPort).flat();

  switch (node.typeId) {
    case 'flow.input.files': {
      onProgress(1, `Loaded ${stagedInputFiles.length} input file(s)`);
      return { files: stagedInputFiles };
    }

    case 'flow.input.text': {
      const filename = String(node.config.filename || 'input.json').trim() || 'input.json';
      const textValue = String(node.config.textValue ?? '');
      const isJson = filename.toLowerCase().endsWith('.json');
      const mimeType = isJson ? 'application/json;charset=utf-8' : 'text/plain;charset=utf-8';
      const art = await persistFlowBlobArtifact({
        blob: new Blob([textValue], { type: mimeType }),
        filename,
        mimeType,
        ownerId,
        runId,
        createdAssetIds,
        textValue,
      });
      onProgress(1, `Prepared text input (${filename})`);
      return { text: [art] };
    }

    case 'flow.control.branch': {
      const items = inputsByPort.in ?? allIncoming;
      const rule = String(node.config.rule ?? 'extension-in');
      const value = String(node.config.value ?? '');
      const trueBranch: FlowArtifact[] = [];
      const falseBranch: FlowArtifact[] = [];

      for (const item of items) {
        let hint = item.textValue;
        if (rule === 'text-contains' && !hint && item.previewKind === 'text') {
          hint = await artifactToText(item);
        }
        if (evaluateBranchPredicate(item, rule, value, hint)) {
          trueBranch.push(item);
        } else {
          falseBranch.push(item);
        }
      }
      onProgress(1, `Matched ${trueBranch.length}, routed ${falseBranch.length} otherwise`);
      return { trueBranch, falseBranch };
    }

    case 'flow.control.merge': {
      const seen = new Set<string>();
      const collected: FlowArtifact[] = [];
      for (const art of [...(inputsByPort.a ?? []), ...(inputsByPort.b ?? [])]) {
        if (!seen.has(art.id)) {
          seen.add(art.id);
          collected.push(art);
        }
      }
      onProgress(1, `Merged ${collected.length} item(s)`);
      return { collected };
    }

    case 'flow.output.collect': {
      const items = inputsByPort.items ?? allIncoming;
      onProgress(1, `Collected ${items.length} output artifact(s)`);
      return { items };
    }

    case 'flow.image.transform':
    case 'flow.image.compress': {
      const inputs = inputsByPort.images ?? allIncoming;
      if (inputs.length === 0) return { images: [] };

      const outFmt = String(
        node.config.outputFormat ?? (node.typeId === 'flow.image.compress' ? 'webp' : 'png')
      ) as StudioOutputFormat;
      const quality = Math.max(0.1, Math.min(1, Number(node.config.quality ?? 0.9)));
      const stripMeta = node.config.stripMetadata !== false;
      const resizeEnabled = Boolean(node.config.resizeEnabled);
      const maxWidth = Number(node.config.maxWidth ?? 1200);
      const maxHeight = Number(node.config.maxHeight ?? 1200);
      const wmText = String(node.config.watermarkText ?? '').trim();

      const outputs: FlowArtifact[] = [];
      for (let i = 0; i < inputs.length; i++) {
        if (signal.aborted) throw new DOMException('Image step cancelled', 'AbortError');
        const item = inputs[i]!;
        onProgress(i / inputs.length, `Processing image ${i + 1}/${inputs.length}: ${item.name}`);

        const blob = await artifactToBlob(item);
        const recipe = createDefaultEditRecipe();
        const chosenFormat: StudioOutputFormat =
          outFmt === 'png' || outFmt === 'jpeg' || outFmt === 'webp' ? outFmt : 'png';
        recipe.compression.format = chosenFormat;
        recipe.compression.quality = Math.round(quality * 100);
        if (node.typeId === 'flow.image.compress') {
          const targetKb = Number(node.config.targetMaxKb ?? 0);
          recipe.compression.targetSizeEnabled = targetKb > 0;
          if (targetKb > 0) recipe.compression.targetSizeKb = targetKb;
        }
        if (resizeEnabled && maxWidth > 0 && maxHeight > 0) {
          recipe.resize.enabled = true;
          recipe.resize.mode = 'fit-bounds';
          recipe.resize.width = maxWidth;
          recipe.resize.height = maxHeight;
        }
        if (wmText) {
          recipe.watermark.enabled = true;
          recipe.watermark.kind = 'text';
          recipe.watermark.text = wmText;
        }
        recipe.metadataPolicy.mode = stripMeta ? 'strip-all' : 'preserve-supported';

        const result = await processImageWithRecipe({
          assetId: item.id,
          file: blob,
          originalName: item.name,
          sourceFormat: inferImageFormat(item.name, item.mimeType),
          recipe,
        });
        if (!result.outputBlob) {
          throw new Error(`Image processing returned no output for ${item.name}`);
        }

        const stem = item.name.replace(/\.[^.]+$/, '') || 'image';
        const ext = chosenFormat === 'jpeg' ? 'jpg' : chosenFormat;
        const art = await persistFlowBlobArtifact({
          blob: result.outputBlob,
          filename: `${stem}-flow.${ext}`,
          mimeType: result.outputMime,
          ownerId,
          runId,
          createdAssetIds,
        });
        outputs.push(art);
      }
      onProgress(1, `Processed ${outputs.length} image(s)`);
      return { images: outputs };
    }

    case 'flow.pdf.from-images': {
      const inputs = inputsByPort.images ?? allIncoming;
      if (inputs.length === 0) return { pdfs: [] };

      onProgress(0.25, `Building PDF from ${inputs.length} image(s)...`);
      const entries = await Promise.all(
        inputs.map(async art => {
          const f = await artifactToFile(art);
          return {
            id: art.id,
            name: art.name,
            file: f,
            width: 0,
            height: 0,
            detectedFormat: inferImageFormat(art.name, art.mimeType),
          };
        })
      );

      const res = await buildStudioPdfFromImages({
        entries,
        config: {
          pageSize: (String(node.config.pageSize ?? 'a4') as 'fit' | 'a4' | 'letter' | 'custom'),
          customWidthPt: 595,
          customHeightPt: 842,
          orientation: 'auto',
          marginPt: Number(node.config.marginPt ?? 24),
          backgroundHex: '#FFFFFF',
          fitMode: 'contain',
        },
        signal,
      });

      const filename = String(node.config.filename || 'compiled-images.pdf');
      const art = await persistFlowBlobArtifact({
        blob: new Blob([Uint8Array.from(res.bytes)], { type: 'application/pdf' }),
        filename: filename.endsWith('.pdf') ? filename : `${filename}.pdf`,
        mimeType: 'application/pdf',
        ownerId,
        runId,
        createdAssetIds,
      });
      onProgress(1, `Created PDF (${res.pageCount} page(s))`);
      return { pdfs: [art] };
    }

    case 'flow.pdf.merge': {
      const inputs = inputsByPort.pdfs ?? allIncoming;
      if (inputs.length === 0) return { pdfs: [] };

      const outDoc = await PDFDocument.create();
      for (let i = 0; i < inputs.length; i++) {
        if (signal.aborted) throw new DOMException('PDF merge cancelled', 'AbortError');
        const item = inputs[i]!;
        onProgress(i / inputs.length, `Merging ${item.name}...`);
        const bytes = new Uint8Array(await (await artifactToBlob(item)).arrayBuffer());
        const srcDoc = await PDFDocument.load(bytes);
        const copied = await outDoc.copyPages(srcDoc, srcDoc.getPageIndices());
        copied.forEach(p => outDoc.addPage(p));
      }
      const mergedBytes = await outDoc.save({ useObjectStreams: true });
      const filename = String(node.config.filename || 'merged.pdf');
      const art = await persistFlowBlobArtifact({
        blob: new Blob([Uint8Array.from(mergedBytes)], { type: 'application/pdf' }),
        filename: filename.endsWith('.pdf') ? filename : `${filename}.pdf`,
        mimeType: 'application/pdf',
        ownerId,
        runId,
        createdAssetIds,
      });
      onProgress(1, `Merged ${inputs.length} PDF(s)`);
      return { pdfs: [art] };
    }

    case 'flow.pdf.split': {
      const inputs = inputsByPort.pdfs ?? allIncoming;
      if (inputs.length === 0) return { archives: [] };

      const zipMap: Record<string, Uint8Array> = {};
      for (let i = 0; i < inputs.length; i++) {
        const item = inputs[i]!;
        const bytes = new Uint8Array(await (await artifactToBlob(item)).arrayBuffer());
        const srcDoc = await PDFDocument.load(bytes);
        const stem = item.name.replace(/\.pdf$/i, '') || `doc_${i + 1}`;
        for (let p = 0; p < srcDoc.getPageCount(); p++) {
          if (signal.aborted) throw new DOMException('PDF split cancelled', 'AbortError');
          const single = await PDFDocument.create();
          const [page] = await single.copyPages(srcDoc, [p]);
          single.addPage(page!);
          zipMap[`${stem}_page_${p + 1}.pdf`] = await single.save({ useObjectStreams: true });
        }
      }
      const zipBytes = zipSync(zipMap, { level: 6 });
      const art = await persistFlowBlobArtifact({
        blob: new Blob([Uint8Array.from(zipBytes)], { type: 'application/zip' }),
        filename: 'split-pdf-pages.zip',
        mimeType: 'application/zip',
        ownerId,
        runId,
        createdAssetIds,
      });
      onProgress(1, 'Split PDFs into ZIP');
      return { archives: [art] };
    }

    case 'flow.pdf.render-pages': {
      const inputs = inputsByPort.pdfs ?? allIncoming;
      if (inputs.length === 0) return { images: [] };

      const format = (String(node.config.format ?? 'png') as 'png' | 'jpeg' | 'webp');
      const dpi = (Number(node.config.dpi ?? 150) as 72 | 150 | 200 | 300);
      const outputs: FlowArtifact[] = [];

      for (const item of inputs) {
        const bytes = new Uint8Array(await (await artifactToBlob(item)).arrayBuffer());
        const rendered = await renderPdfPagesToExportImages({
          bytes,
          baseStem: item.name.replace(/\.pdf$/i, ''),
          zeroBasedIndices: [0, 1, 2, 3, 4],
          config: {
            format,
            dpi,
            quality: 0.9,
            scope: 'range',
            pageRangeExpr: String(node.config.pageRangeExpr ?? '1-5'),
          },
          signal,
        });
        for (const pageImg of rendered) {
          outputs.push(
            await persistFlowBlobArtifact({
              blob: pageImg.blob,
              filename: pageImg.filename,
              mimeType: pageImg.blob.type || `image/${format}`,
              ownerId,
              runId,
              createdAssetIds,
            })
          );
        }
      }
      onProgress(1, `Rendered ${outputs.length} page image(s)`);
      return { images: outputs };
    }

    case 'flow.pdf.extract-text': {
      const inputs = inputsByPort.pdfs ?? allIncoming;
      if (inputs.length === 0) return { text: [] };

      const outputs: FlowArtifact[] = [];
      for (const item of inputs) {
        const bytes = new Uint8Array(await (await artifactToBlob(item)).arrayBuffer());
        const extracted = await extractEmbeddedPdfText({
          bytes,
          documentName: item.name,
          signal,
        });
        const stem = item.name.replace(/\.pdf$/i, '') || 'pdf';
        outputs.push(
          await persistFlowBlobArtifact({
            blob: new Blob([extracted.plainText], { type: 'text/plain;charset=utf-8' }),
            filename: `${stem}-text.txt`,
            mimeType: 'text/plain;charset=utf-8',
            ownerId,
            runId,
            createdAssetIds,
            textValue: extracted.plainText,
          })
        );
      }
      onProgress(1, `Extracted text from ${outputs.length} PDF(s)`);
      return { text: outputs };
    }

    case 'flow.dev.json-format': {
      const inputs = inputsByPort.text ?? allIncoming;
      if (inputs.length === 0) return { json: [] };

      const indentCfg = node.config.indent === 'minify' ? 'minify' : Number(node.config.indent ?? 2) === 4 ? 4 : 2;
      const outputs: FlowArtifact[] = [];
      for (const item of inputs) {
        const raw = await artifactToText(item);
        const formatted = formatJsonText(raw, indentCfg);
        const stem = item.name.replace(/\.[^.]+$/, '') || 'data';
        outputs.push(
          await persistFlowBlobArtifact({
            blob: new Blob([formatted], { type: 'application/json;charset=utf-8' }),
            filename: `${stem}.json`,
            mimeType: 'application/json;charset=utf-8',
            ownerId,
            runId,
            createdAssetIds,
            textValue: formatted,
          })
        );
      }
      onProgress(1, 'Formatted JSON cleanly');
      return { json: outputs };
    }

    case 'flow.dev.json-to-csv': {
      const inputs = inputsByPort.json ?? allIncoming;
      if (inputs.length === 0) return { csv: [] };

      const delimiter = (String(node.config.delimiter ?? ',') as ',' | ';' | '\t' | '|');
      const outputs: FlowArtifact[] = [];
      for (const item of inputs) {
        const raw = await artifactToText(item);
        const parsed = parseJsonSafe(raw);
        if (!parsed.ok) {
          throw new Error(parsed.error?.message || `Invalid JSON in ${item.name}`);
        }
        const csv = jsonToCsv(parsed.value, { delimiter, protectFormulaInjection: true });
        const stem = item.name.replace(/\.[^.]+$/, '') || 'export';
        outputs.push(
          await persistFlowBlobArtifact({
            blob: new Blob([csv], { type: 'text/csv;charset=utf-8' }),
            filename: `${stem}.csv`,
            mimeType: 'text/csv;charset=utf-8',
            ownerId,
            runId,
            createdAssetIds,
            textValue: csv,
          })
        );
      }
      onProgress(1, 'Converted JSON to formula-safe CSV');
      return { csv: outputs };
    }

    case 'flow.file.rename': {
      const inputs = inputsByPort.files ?? allIncoming;
      if (inputs.length === 0) return { files: [] };

      const files = await Promise.all(inputs.map(artifactToFile));
      const staged: StagedStudioFile[] = files.map((file, idx) => ({
        id: inputs[idx]!.id,
        file,
        name: file.name,
        relativePath: file.name,
        size: file.size,
        lastModified: file.lastModified,
        mimeType: file.type,
      }));
      const rows = planBatchRename(staged, {
        prefix: String(node.config.prefix ?? ''),
        suffix: String(node.config.suffix ?? ''),
        find: String(node.config.find ?? ''),
        replace: String(node.config.replace ?? ''),
        useRegex: false,
        startNumber: 1,
        paddingDigits: 2,
        appendSequence: Boolean(node.config.appendSequence),
        nameCase: 'preserve',
        extCase: 'preserve',
        preserveFolderPaths: false,
      });

      const outputs: FlowArtifact[] = [];
      for (let i = 0; i < inputs.length; i++) {
        const renamedName = rows[i]?.newName ?? inputs[i]!.name;
        const blob = await artifactToBlob(inputs[i]!);
        outputs.push(
          await persistFlowBlobArtifact({
            blob,
            filename: renamedName,
            mimeType: inputs[i]!.mimeType,
            ownerId,
            runId,
            createdAssetIds,
            textValue: inputs[i]!.textValue,
          })
        );
      }
      onProgress(1, `Renamed ${outputs.length} copy file(s)`);
      return { files: outputs };
    }

    case 'flow.file.checksum': {
      const inputs = inputsByPort.files ?? allIncoming;
      if (inputs.length === 0) return { manifest: [] };

      const files = await Promise.all(inputs.map(artifactToFile));
      const staged: StagedStudioFile[] = files.map((file, idx) => ({
        id: inputs[idx]!.id,
        file,
        name: file.name,
        relativePath: file.name,
        size: file.size,
        lastModified: file.lastModified,
        mimeType: file.type,
      }));
      const entries = await computeIntegrityChecksums({
        files: staged,
        signal,
        onProgress: (cur, label) => onProgress(cur, label),
      });
      const manifest = buildIntegrityManifest(entries, 'sha256sum');
      const art = await persistFlowBlobArtifact({
        blob: new Blob([manifest], { type: 'text/plain;charset=utf-8' }),
        filename: 'SHA256SUMS.txt',
        mimeType: 'text/plain;charset=utf-8',
        ownerId,
        runId,
        createdAssetIds,
        textValue: manifest,
      });
      return { manifest: [art] };
    }

    case 'flow.file.duplicates': {
      const inputs = inputsByPort.files ?? allIncoming;
      if (inputs.length === 0) return { unique: [], report: [] };

      const files = await Promise.all(inputs.map(artifactToFile));
      const staged: StagedStudioFile[] = files.map((file, idx) => ({
        id: inputs[idx]!.id,
        file,
        name: file.name,
        relativePath: file.name,
        size: file.size,
        lastModified: file.lastModified,
        mimeType: file.type,
      }));
      const scan = await findExactDuplicates({ files: staged, signal });
      const redundantIds = new Set<string>();
      for (const grp of scan.groups) {
        grp.fileIds.slice(1).forEach(id => redundantIds.add(id));
      }
      const unique = inputs.filter(item => !redundantIds.has(item.id));
      const reportJson = JSON.stringify(
        {
          totalScanned: scan.totalFiles,
          duplicateGroups: scan.groups.length,
          duplicateFilesCount: scan.duplicateFilesCount,
          reclaimableBytes: scan.reclaimableBytes,
        },
        null,
        2
      );
      const reportArt = await persistFlowBlobArtifact({
        blob: new Blob([reportJson], { type: 'application/json;charset=utf-8' }),
        filename: 'duplicate-report.json',
        mimeType: 'application/json;charset=utf-8',
        ownerId,
        runId,
        createdAssetIds,
        textValue: reportJson,
      });
      onProgress(1, `Kept ${unique.length} unique file(s)`);
      return { unique, report: [reportArt] };
    }

    case 'flow.file.zip': {
      const inputs = inputsByPort.files ?? allIncoming;
      if (inputs.length === 0) return { archive: [] };

      const zipMap: Record<string, Uint8Array> = {};
      const used = new Set<string>();
      for (let i = 0; i < inputs.length; i++) {
        if (signal.aborted) throw new DOMException('ZIP creation cancelled', 'AbortError');
        const item = inputs[i]!;
        let safePath = normalizeArchiveEntryPath(item.name || `item_${i + 1}`);
        while (used.has(safePath)) {
          safePath = `${i + 1}_${safePath}`;
        }
        used.add(safePath);
        zipMap[safePath] =
          typeof item.textValue === 'string' && !item.assetRef
            ? strToU8(item.textValue)
            : new Uint8Array(await (await artifactToBlob(item)).arrayBuffer());
      }
      const archiveNameRaw = String(node.config.archiveName || 'n1-flow-output.zip');
      const archiveName = archiveNameRaw.endsWith('.zip') ? archiveNameRaw : `${archiveNameRaw}.zip`;
      const zipBytes = zipSync(zipMap, { level: 6 });
      const art = await persistFlowBlobArtifact({
        blob: new Blob([Uint8Array.from(zipBytes)], { type: 'application/zip' }),
        filename: archiveName,
        mimeType: 'application/zip',
        ownerId,
        runId,
        createdAssetIds,
      });
      onProgress(1, `Archived ${inputs.length} file(s)`);
      return { archive: [art] };
    }

    case 'flow.ocr.recognize': {
      const inputs = inputsByPort.files ?? allIncoming;
      if (inputs.length === 0) return { text: [] };

      const languages = Array.isArray(node.config.languages)
        ? (node.config.languages as OcrLanguageCode[])
        : (['eng'] as OcrLanguageCode[]);
      const ocrCfg = {
        ...DEFAULT_OCR_PREPROCESS_CONFIG,
        grayscale: node.config.grayscale !== false,
      };
      const outputs: FlowArtifact[] = [];

      for (const item of inputs) {
        const blob = await artifactToBlob(item);
        const isPdf = item.mimeType === 'application/pdf' || /\.pdf$/i.test(item.name);
        let textContent = '';
        if (isPdf) {
          const bytes = new Uint8Array(await blob.arrayBuffer());
          const pdfOut = await recognizePdfPagesSequentially({
            pdfBytes: bytes,
            sourceName: item.name,
            languages,
            config: ocrCfg,
            lowMemoryMode: ctx.lowMemoryMode,
            signal,
            onProgress: p => onProgress(p.progress, p.message),
          });
          textContent = exportOcrAsText(pdfOut.pages, item.name);
        } else {
          const imgOut = await recognizeImageBlobWithOcr({
            blob,
            sourceName: item.name,
            languages,
            config: ocrCfg,
            lowMemoryMode: ctx.lowMemoryMode,
            signal,
            onProgress: p => onProgress(p.progress, p.message),
          });
          textContent = exportOcrAsText([imgOut.page], item.name);
        }

        const stem = item.name.replace(/\.[^.]+$/, '') || 'ocr';
        outputs.push(
          await persistFlowBlobArtifact({
            blob: new Blob([textContent], { type: 'text/plain;charset=utf-8' }),
            filename: `${stem}-ocr.txt`,
            mimeType: 'text/plain;charset=utf-8',
            ownerId,
            runId,
            createdAssetIds,
            textValue: textContent,
          })
        );
      }
      onProgress(1, `Recognized text for ${outputs.length} file(s)`);
      return { text: outputs };
    }

    case 'flow.media.audio-convert': {
      const inputs = inputsByPort.audio ?? allIncoming;
      if (inputs.length === 0) return { audio: [] };

      const caps = await probeMediaCapabilities();
      const fmt = (String(node.config.outputFormat ?? 'wav') as 'wav' | 'mp3');
      const norm = Boolean(node.config.normalizePeak);
      const outputs: FlowArtifact[] = [];

      for (const item of inputs) {
        const blob = await artifactToBlob(item);
        const decoded = await decodeAudioBufferFromBlob(blob);
        const res = await encodeProcessedAudioChannels({
          sourceChannels: decoded.channels,
          sourceSampleRate: decoded.sampleRate,
          sourceFilename: item.name,
          inputBytes: blob.size,
          config: {
            trimStartSec: 0,
            trimEndSec: decoded.durationSec,
            volumeMultiplier: 1,
            normalizePeak: norm,
            fadeInSec: 0,
            fadeOutSec: 0,
            outputFormat: fmt,
            sampleRate: 44100,
            bitrateKbps: Number(node.config.bitrateKbps ?? 192) as 192,
            channels: decoded.channels.length === 1 ? 1 : 2,
          },
          capabilityReport: caps,
          signal,
        });
        outputs.push(
          await persistFlowBlobArtifact({
            blob: res.blob,
            filename: res.filename,
            mimeType: res.mimeType,
            ownerId,
            runId,
            createdAssetIds,
          })
        );
      }
      return { audio: outputs };
    }

    case 'flow.media.extract-audio': {
      const inputs = inputsByPort.video ?? allIncoming;
      if (inputs.length === 0) return { audio: [] };

      const caps = await probeMediaCapabilities();
      const fmt = (String(node.config.outputFormat ?? 'wav') as 'wav' | 'mp3');
      const outputs: FlowArtifact[] = [];
      for (const item of inputs) {
        const blob = await artifactToBlob(item);
        const res = await extractAudioFromVideoBlob({
          videoBlob: blob,
          filename: item.name,
          audioConfig: {
            trimStartSec: 0,
            trimEndSec: 0,
            volumeMultiplier: 1,
            normalizePeak: Boolean(node.config.normalizePeak),
            fadeInSec: 0,
            fadeOutSec: 0,
            outputFormat: fmt,
            sampleRate: 44100,
            bitrateKbps: 192,
            channels: 2,
          },
          capabilityReport: caps,
          signal,
        });
        outputs.push(
          await persistFlowBlobArtifact({
            blob: res.blob,
            filename: res.filename,
            mimeType: res.mimeType,
            ownerId,
            runId,
            createdAssetIds,
          })
        );
      }
      return { audio: outputs };
    }

    case 'flow.media.extract-frame': {
      const inputs = inputsByPort.video ?? allIncoming;
      if (inputs.length === 0) return { images: [] };

      const outputs: FlowArtifact[] = [];
      for (const item of inputs) {
        const blob = await artifactToBlob(item);
        const res = await extractSelectedVideoFrame({
          videoBlob: blob,
          filename: item.name,
          timeSec: Number(node.config.timeSec ?? 0.25),
          rotationDeg: 0,
          targetWidth: 'original',
          format: (String(node.config.format ?? 'png') as 'png' | 'jpeg' | 'webp'),
        });
        outputs.push(
          await persistFlowBlobArtifact({
            blob: res.blob,
            filename: res.filename,
            mimeType: res.mimeType,
            ownerId,
            runId,
            createdAssetIds,
          })
        );
      }
      return { images: outputs };
    }

    case 'flow.media.video-transcode': {
      const inputs = inputsByPort.video ?? allIncoming;
      if (inputs.length === 0) return { video: [] };

      const caps = await probeMediaCapabilities();
      const outputs: FlowArtifact[] = [];
      for (const item of inputs) {
        const blob = await artifactToBlob(item);
        const res = await transcodeVideoLocally({
          videoBlob: blob,
          filename: item.name,
          config: {
            trimStartSec: Number(node.config.trimStartSec ?? 0),
            trimEndSec: Number(node.config.trimEndSec ?? 5),
            outputFormat: (String(node.config.outputFormat ?? 'gif') as 'gif' | 'webm' | 'mp4'),
            targetWidth: (Number(node.config.targetWidth ?? 640) as 640),
            fps: (Number(node.config.fps ?? 12) as 15),
            rotationDeg: 0,
            videoBitrateKbps: 1000,
            includeAudio: true,
            frameExportFormat: 'png',
            frameExportTimeSec: 0,
          },
          capabilityReport: caps,
          signal,
        });
        outputs.push(
          await persistFlowBlobArtifact({
            blob: res.blob,
            filename: res.filename,
            mimeType: res.mimeType,
            ownerId,
            runId,
            createdAssetIds,
          })
        );
      }
      return { video: outputs };
    }

    default:
      throw new Error(`Unsupported Flow node type "${node.typeId}".`);
  }
}
