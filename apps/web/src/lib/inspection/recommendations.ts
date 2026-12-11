import { getCachedCapabilities } from '../processing/capability-detector';
import { getRegisteredTool } from '../tools/registry';
import type { FormatDetectionResult, ToolRecommendation } from './types';

function makeRec(
  slug: string,
  reason: string,
  compatible = true,
  unavailableReason?: string,
  requiresMultiSelect = false
): ToolRecommendation | null {
  const entry = getRegisteredTool(slug);
  if (!entry) return null;
  return {
    slug: entry.slug,
    title: entry.title,
    reason,
    compatible,
    unavailableReason,
    requiresMultiSelect,
  };
}

/**
 * Derives applicable tool recommendations directly from TOOL_REGISTRY and live
 * browser capability state. Never suggests unimplemented Phase 08–13 studios.
 */
export function buildRegistryToolRecommendations(params: {
  detection: FormatDetectionResult;
  size: number;
  selectedImageCount?: number;
}): ToolRecommendation[] {
  const { detection, size, selectedImageCount = 1 } = params;
  const caps = getCachedCapabilities();
  const out: ToolRecommendation[] = [];

  const push = (rec: ToolRecommendation | null) => {
    if (rec && !out.some(r => r.slug === rec.slug)) out.push(rec);
  };

  if (detection.formatId === 'heic' || detection.formatId === 'avif' || detection.formatId === 'tiff' || detection.formatId === 'aae') {
    const canConvert = caps ? caps.webWorker && caps.canvasEncoders.jpg : true;
    push(
      makeRec(
        'image-converter',
        detection.formatId === 'aae'
          ? 'Pair with matching original photo inside Universal Image Converter'
          : `Convert ${detection.formatLabel} locally to JPG, PNG, WebP, BMP, or ZIP`,
        canConvert,
        canConvert ? undefined : 'Requires Web Worker & Canvas support in browser.'
      )
    );
  }

  if (detection.category === 'image') {
    push(makeRec('image-converter', 'Batch convert, strip EXIF/GPS, or re-encode format locally'));
    push(makeRec('image-metadata', 'Inspect raw EXIF camera and GPS flags'));

    if (['jpeg', 'png', 'webp'].includes(detection.formatId)) {
      push(
        makeRec(
          'jpg-to-pdf',
          selectedImageCount > 1
            ? `Assemble ${selectedImageCount} selected images into a multi-page PDF`
            : 'Turn this image into a downloadable PDF page',
          true,
          undefined,
          selectedImageCount > 1
        )
      );
      push(makeRec('image-compressor', 'Reduce file size locally via quality compression'));
      push(makeRec('image-resizer', 'Resize pixel dimensions cleanly in browser'));
      push(makeRec('webp-converter', 'Optimize to WebP / PNG / JPG format'));
    }
    if (detection.formatId === 'jpeg') {
      push(makeRec('jpg-to-png', 'Convert JPEG to lossless PNG'));
    }
  }

  if (detection.formatId === 'json') {
    push(
      makeRec(
        'json-formatter',
        'Prettify, validate syntax, inspect nesting, or minify JSON',
        size <= 10 * 1024 * 1024,
        size > 10 * 1024 * 1024 ? 'File exceeds comfortable 10 MB interactive text editor threshold.' : undefined
      )
    );
  }

  if (detection.formatId === 'markdown') {
    push(makeRec('markdown-formatter', 'Preview sanitized Markdown & HTML output'));
  }

  if (detection.category === 'text' || detection.category === 'data') {
    const withinTextCap = size <= 10 * 1024 * 1024;
    push(
      makeRec(
        'word-counter',
        'Count words, sentences, and reading time',
        withinTextCap,
        withinTextCap ? undefined : 'File exceeds 10 MB interactive text threshold.'
      )
    );
    if (detection.formatId === 'text' || detection.formatId === 'html') {
      push(makeRec('text-cleaner', 'Strip tags, normalize spaces, or flatten line breaks'));
    }
    if (detection.formatId === 'xml' || detection.formatId === 'csv') {
      push(makeRec('base64', 'Encode text payload to Base64 or URL-safe Base64'));
    }
  }

  return out;
}
