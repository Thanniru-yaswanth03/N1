import { FLOW_SCHEMA_VERSION, type FlowGraphDefinition } from './types';

export interface BuiltinWorkflowTemplate {
  id: string;
  name: string;
  description: string;
  collection: string;
  tags: string[];
  graph: FlowGraphDefinition;
}

export const BUILTIN_WORKFLOW_TEMPLATES: readonly BuiltinWorkflowTemplate[] = [
  {
    id: 'tpl-apple-photo-optimizer',
    name: 'Apple Photo Optimizer',
    description: 'Decodes HEIC/JPG photos, resizes up to 1600px, strips EXIF/GPS metadata, and packages a safe ZIP.',
    collection: 'Photography',
    tags: ['image', 'heic', 'exif', 'zip'],
    graph: {
      schemaVersion: FLOW_SCHEMA_VERSION,
      id: 'flow-apple-photo-optimizer',
      name: 'Apple Photo Optimizer',
      failurePolicy: 'stop-on-error',
      maxConcurrency: 2,
      nodes: [
        { id: 'n_in', typeId: 'flow.input.files', label: 'Photos Input', position: { x: 40, y: 120 }, config: {} },
        {
          id: 'n_img',
          typeId: 'flow.image.transform',
          label: 'Convert JPEG & Strip EXIF',
          position: { x: 300, y: 120 },
          config: {
            outputFormat: 'jpeg',
            maxWidth: 1600,
            maxHeight: 1600,
            resizeEnabled: true,
            stripMetadata: true,
            watermarkText: '',
            quality: 0.88,
          },
        },
        {
          id: 'n_zip',
          typeId: 'flow.file.zip',
          label: 'Archive Photos',
          position: { x: 580, y: 120 },
          config: { archiveName: 'apple-photos-optimized.zip' },
        },
        { id: 'n_out', typeId: 'flow.output.collect', label: 'Optimized ZIP', position: { x: 840, y: 120 }, config: { label: 'ZIP Output' } },
      ],
      edges: [
        { id: 'e1', source: 'n_in', sourceHandle: 'files', target: 'n_img', targetHandle: 'images' },
        { id: 'e2', source: 'n_img', sourceHandle: 'images', target: 'n_zip', targetHandle: 'files' },
        { id: 'e3', source: 'n_zip', sourceHandle: 'archive', target: 'n_out', targetHandle: 'items' },
      ],
    },
  },
  {
    id: 'tpl-website-image-optimizer',
    name: 'Website Image Optimizer',
    description: 'Compresses images into lightweight WebP assets, scrubs metadata, and applies web_ copy prefixes.',
    collection: 'Web Assets',
    tags: ['webp', 'compress', 'rename', 'exif'],
    graph: {
      schemaVersion: FLOW_SCHEMA_VERSION,
      id: 'flow-website-image-optimizer',
      name: 'Website Image Optimizer',
      failurePolicy: 'stop-on-error',
      maxConcurrency: 2,
      nodes: [
        { id: 'n_in', typeId: 'flow.input.files', label: 'Raw Assets', position: { x: 40, y: 120 }, config: {} },
        {
          id: 'n_cmp',
          typeId: 'flow.image.compress',
          label: 'Compress to WebP',
          position: { x: 300, y: 120 },
          config: { outputFormat: 'webp', quality: 0.78, targetMaxKb: 0, stripMetadata: true },
        },
        {
          id: 'n_ren',
          typeId: 'flow.file.rename',
          label: 'Prefix web_',
          position: { x: 570, y: 120 },
          config: { prefix: 'web_', suffix: '', appendSequence: false },
        },
        { id: 'n_out', typeId: 'flow.output.collect', label: 'Web Deliverables', position: { x: 840, y: 120 }, config: { label: 'WebP Assets' } },
      ],
      edges: [
        { id: 'e1', source: 'n_in', sourceHandle: 'files', target: 'n_cmp', targetHandle: 'images' },
        { id: 'e2', source: 'n_cmp', sourceHandle: 'images', target: 'n_ren', targetHandle: 'files' },
        { id: 'e3', source: 'n_ren', sourceHandle: 'files', target: 'n_out', targetHandle: 'items' },
      ],
    },
  },
  {
    id: 'tpl-images-to-pdf',
    name: 'Images to PDF',
    description: 'Combines one or more PNG/JPG/WebP images locally into an A4 multi-page PDF document.',
    collection: 'Documents',
    tags: ['images', 'pdf', 'compile'],
    graph: {
      schemaVersion: FLOW_SCHEMA_VERSION,
      id: 'flow-images-to-pdf',
      name: 'Images to PDF',
      failurePolicy: 'stop-on-error',
      maxConcurrency: 2,
      nodes: [
        { id: 'n_in', typeId: 'flow.input.files', label: 'Image Pages', position: { x: 50, y: 130 }, config: {} },
        {
          id: 'n_pdf',
          typeId: 'flow.pdf.from-images',
          label: 'Build A4 PDF',
          position: { x: 330, y: 130 },
          config: { filename: 'flow-compiled.pdf', pageSize: 'a4', marginPt: 24 },
        },
        { id: 'n_out', typeId: 'flow.output.collect', label: 'PDF Deliverable', position: { x: 630, y: 130 }, config: { label: 'Compiled PDF' } },
      ],
      edges: [
        { id: 'e1', source: 'n_in', sourceHandle: 'files', target: 'n_pdf', targetHandle: 'images' },
        { id: 'e2', source: 'n_pdf', sourceHandle: 'pdfs', target: 'n_out', targetHandle: 'items' },
      ],
    },
  },
  {
    id: 'tpl-scanned-notes-ocr',
    name: 'Scanned Notes to Text',
    description: 'Preprocesses scanned photos/PDFs and runs on-device Tesseract OCR to extract editable .TXT notes.',
    collection: 'OCR & Notes',
    tags: ['ocr', 'notes', 'pdf', 'txt'],
    graph: {
      schemaVersion: FLOW_SCHEMA_VERSION,
      id: 'flow-scanned-notes-ocr',
      name: 'Scanned Notes to Text',
      failurePolicy: 'stop-on-error',
      maxConcurrency: 1,
      nodes: [
        { id: 'n_in', typeId: 'flow.input.files', label: 'Scanned Docs', position: { x: 50, y: 130 }, config: {} },
        {
          id: 'n_ocr',
          typeId: 'flow.ocr.recognize',
          label: 'Local OCR (EN)',
          position: { x: 330, y: 130 },
          config: { languages: ['eng'], grayscale: true },
        },
        { id: 'n_out', typeId: 'flow.output.collect', label: 'Extracted Text', position: { x: 630, y: 130 }, config: { label: 'TXT Output' } },
      ],
      edges: [
        { id: 'e1', source: 'n_in', sourceHandle: 'files', target: 'n_ocr', targetHandle: 'files' },
        { id: 'e2', source: 'n_ocr', sourceHandle: 'text', target: 'n_out', targetHandle: 'items' },
      ],
    },
  },
  {
    id: 'tpl-json-to-csv',
    name: 'JSON to CSV',
    description: 'Validates structured JSON rows and converts cleanly to formula-injection-protected CSV.',
    collection: 'Developer',
    tags: ['json', 'csv', 'data'],
    graph: {
      schemaVersion: FLOW_SCHEMA_VERSION,
      id: 'flow-json-to-csv',
      name: 'JSON to CSV',
      failurePolicy: 'stop-on-error',
      maxConcurrency: 2,
      nodes: [
        {
          id: 'n_text',
          typeId: 'flow.input.text',
          label: 'JSON Input',
          position: { x: 50, y: 130 },
          config: {
            filename: 'records.json',
            textValue: '[\n  { "service": "N1 Drop", "status": "local" },\n  { "service": "N1 Flow", "status": "dag" }\n]',
          },
        },
        { id: 'n_fmt', typeId: 'flow.dev.json-format', label: 'Validate JSON', position: { x: 320, y: 130 }, config: { indent: 2 } },
        { id: 'n_csv', typeId: 'flow.dev.json-to-csv', label: 'Convert to CSV', position: { x: 590, y: 130 }, config: { delimiter: ',' } },
        { id: 'n_out', typeId: 'flow.output.collect', label: 'CSV Output', position: { x: 860, y: 130 }, config: { label: 'CSV Output' } },
      ],
      edges: [
        { id: 'e1', source: 'n_text', sourceHandle: 'text', target: 'n_fmt', targetHandle: 'text' },
        { id: 'e2', source: 'n_fmt', sourceHandle: 'json', target: 'n_csv', targetHandle: 'json' },
        { id: 'e3', source: 'n_csv', sourceHandle: 'csv', target: 'n_out', targetHandle: 'items' },
      ],
    },
  },
  {
    id: 'tpl-file-rename-checksum-zip',
    name: 'File Rename, Checksum and ZIP',
    description: 'Non-destructively renames file copies, generates SHA256SUMS.txt, merges both, and packages a safe ZIP.',
    collection: 'File Ops',
    tags: ['rename', 'sha256', 'zip', 'archive'],
    graph: {
      schemaVersion: FLOW_SCHEMA_VERSION,
      id: 'flow-file-rename-checksum-zip',
      name: 'File Rename, Checksum and ZIP',
      failurePolicy: 'stop-on-error',
      maxConcurrency: 2,
      nodes: [
        { id: 'n_in', typeId: 'flow.input.files', label: 'Input Files', position: { x: 30, y: 130 }, config: {} },
        {
          id: 'n_ren',
          typeId: 'flow.file.rename',
          label: 'Batch Rename Copies',
          position: { x: 260, y: 130 },
          config: { prefix: 'rel_', suffix: '', appendSequence: true },
        },
        { id: 'n_sha', typeId: 'flow.file.checksum', label: 'SHA256 Manifest', position: { x: 520, y: 40 }, config: {} },
        { id: 'n_mrg', typeId: 'flow.control.merge', label: 'Merge Renamed + Sums', position: { x: 770, y: 130 }, config: {} },
        {
          id: 'n_zip',
          typeId: 'flow.file.zip',
          label: 'Bundle Verified ZIP',
          position: { x: 1020, y: 130 },
          config: { archiveName: 'verified-bundle.zip' },
        },
        { id: 'n_out', typeId: 'flow.output.collect', label: 'ZIP Deliverable', position: { x: 1270, y: 130 }, config: { label: 'Bundle Output' } },
      ],
      edges: [
        { id: 'e1', source: 'n_in', sourceHandle: 'files', target: 'n_ren', targetHandle: 'files' },
        { id: 'e2', source: 'n_ren', sourceHandle: 'files', target: 'n_sha', targetHandle: 'files' },
        { id: 'e3', source: 'n_ren', sourceHandle: 'files', target: 'n_mrg', targetHandle: 'a' },
        { id: 'e4', source: 'n_sha', sourceHandle: 'manifest', target: 'n_mrg', targetHandle: 'b' },
        { id: 'e5', source: 'n_mrg', sourceHandle: 'collected', target: 'n_zip', targetHandle: 'files' },
        { id: 'e6', source: 'n_zip', sourceHandle: 'archive', target: 'n_out', targetHandle: 'items' },
      ],
    },
  },
  {
    id: 'tpl-video-extract-audio',
    name: 'Video Audio Extract',
    description: 'Extracts decodable audio streams locally from video files cleanly into WAV.',
    collection: 'Media',
    tags: ['video', 'audio', 'wav', 'extract'],
    graph: {
      schemaVersion: FLOW_SCHEMA_VERSION,
      id: 'flow-video-audio-extract',
      name: 'Video Audio Extract',
      failurePolicy: 'stop-on-error',
      maxConcurrency: 1,
      nodes: [
        { id: 'n_in', typeId: 'flow.input.files', label: 'Video File', position: { x: 50, y: 130 }, config: {} },
        {
          id: 'n_ext',
          typeId: 'flow.media.extract-audio',
          label: 'Extract WAV Audio',
          position: { x: 330, y: 130 },
          config: { outputFormat: 'wav', normalizePeak: true },
        },
        { id: 'n_out', typeId: 'flow.output.collect', label: 'Audio Track', position: { x: 630, y: 130 }, config: { label: 'WAV Audio' } },
      ],
      edges: [
        { id: 'e1', source: 'n_in', sourceHandle: 'files', target: 'n_ext', targetHandle: 'video' },
        { id: 'e2', source: 'n_ext', sourceHandle: 'audio', target: 'n_out', targetHandle: 'items' },
      ],
    },
  },
];

export const STARTER_WORKFLOWS = BUILTIN_WORKFLOW_TEMPLATES.map(t => ({
  id: t.id,
  name: t.name,
  graph: t.graph,
}));
