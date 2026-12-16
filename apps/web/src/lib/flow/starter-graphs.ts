import { FLOW_SCHEMA_VERSION, type FlowGraphDefinition } from './types';

export const STARTER_WORKFLOWS: Array<{ id: string; name: string; graph: FlowGraphDefinition }> = [
  {
    id: 'starter-image-zip',
    name: 'Image Optimize → EXIF Strip → ZIP',
    graph: {
      schemaVersion: FLOW_SCHEMA_VERSION,
      id: 'flow-image-zip',
      name: 'Image Optimize & Archive',
      failurePolicy: 'stop-on-error',
      maxConcurrency: 2,
      nodes: [
        {
          id: 'n_files',
          typeId: 'flow.input.files',
          label: 'Input Images',
          position: { x: 40, y: 120 },
          config: {},
        },
        {
          id: 'n_img',
          typeId: 'flow.image.transform',
          label: 'Resize & Strip EXIF',
          position: { x: 300, y: 120 },
          config: {
            outputFormat: 'png',
            maxWidth: 800,
            maxHeight: 800,
            resizeEnabled: true,
            stripMetadata: true,
            watermarkText: '',
            quality: 0.9,
          },
        },
        {
          id: 'n_zip',
          typeId: 'flow.file.zip',
          label: 'Package ZIP',
          position: { x: 580, y: 120 },
          config: { archiveName: 'optimized-images.zip' },
        },
        {
          id: 'n_out',
          typeId: 'flow.output.collect',
          label: 'Archive Deliverable',
          position: { x: 840, y: 120 },
          config: { label: 'ZIP Output' },
        },
      ],
      edges: [
        { id: 'e1', source: 'n_files', sourceHandle: 'files', target: 'n_img', targetHandle: 'images' },
        { id: 'e2', source: 'n_img', sourceHandle: 'images', target: 'n_zip', targetHandle: 'files' },
        { id: 'e3', source: 'n_zip', sourceHandle: 'archive', target: 'n_out', targetHandle: 'items' },
      ],
    },
  },
  {
    id: 'starter-json-csv',
    name: 'JSON Validate → CSV Export',
    graph: {
      schemaVersion: FLOW_SCHEMA_VERSION,
      id: 'flow-json-csv',
      name: 'JSON to CSV Pipeline',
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
        {
          id: 'n_fmt',
          typeId: 'flow.dev.json-format',
          label: 'Validate JSON',
          position: { x: 320, y: 130 },
          config: { indent: 2 },
        },
        {
          id: 'n_csv',
          typeId: 'flow.dev.json-to-csv',
          label: 'Convert to CSV',
          position: { x: 590, y: 130 },
          config: { delimiter: ',' },
        },
        {
          id: 'n_out',
          typeId: 'flow.output.collect',
          label: 'CSV Deliverable',
          position: { x: 860, y: 130 },
          config: { label: 'CSV Output' },
        },
      ],
      edges: [
        { id: 'e1', source: 'n_text', sourceHandle: 'text', target: 'n_fmt', targetHandle: 'text' },
        { id: 'e2', source: 'n_fmt', sourceHandle: 'json', target: 'n_csv', targetHandle: 'json' },
        { id: 'e3', source: 'n_csv', sourceHandle: 'csv', target: 'n_out', targetHandle: 'items' },
      ],
    },
  },
  {
    id: 'starter-images-pdf-text',
    name: 'Images → PDF → Text Check',
    graph: {
      schemaVersion: FLOW_SCHEMA_VERSION,
      id: 'flow-img-pdf',
      name: 'Images to PDF Pipeline',
      failurePolicy: 'stop-on-error',
      maxConcurrency: 2,
      nodes: [
        {
          id: 'n_files',
          typeId: 'flow.input.files',
          label: 'Input Images',
          position: { x: 50, y: 130 },
          config: {},
        },
        {
          id: 'n_pdf',
          typeId: 'flow.pdf.from-images',
          label: 'Compile PDF',
          position: { x: 330, y: 130 },
          config: { filename: 'flow-compiled.pdf', pageSize: 'a4', marginPt: 24 },
        },
        {
          id: 'n_out',
          typeId: 'flow.output.collect',
          label: 'PDF Deliverable',
          position: { x: 630, y: 130 },
          config: { label: 'Compiled PDF' },
        },
      ],
      edges: [
        { id: 'e1', source: 'n_files', sourceHandle: 'files', target: 'n_pdf', targetHandle: 'images' },
        { id: 'e2', source: 'n_pdf', sourceHandle: 'pdfs', target: 'n_out', targetHandle: 'items' },
      ],
    },
  },
];
