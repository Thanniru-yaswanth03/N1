import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { BUILTIN_WORKFLOW_TEMPLATES } from '../src/lib/flow/starter-graphs';
import { validateFlowGraph } from '../src/lib/flow/validator';

describe('Phase 22 Portal Sample Workflow & Bundled Asset Integrity', () => {
  it('bundles a genuine local JPEG sample asset without external dependencies', () => {
    const samplePath = path.resolve(process.cwd(), 'public/samples/n1-sample-photo.jpg');
    expect(fs.existsSync(samplePath)).toBe(true);
    const bytes = fs.readFileSync(samplePath);
    expect(bytes.length).toBeGreaterThan(20_000);
    // JPEG SOI header 0xFF 0xD8 0xFF
    expect(bytes[0]).toBe(0xff);
    expect(bytes[1]).toBe(0xd8);
    expect(bytes[2]).toBe(0xff);
  });

  it('validates the Apple Photo Optimizer template graph used in the homepage demo', () => {
    const tpl = BUILTIN_WORKFLOW_TEMPLATES.find(t => t.id === 'tpl-apple-photo-optimizer');
    expect(tpl).toBeDefined();
    const validation = validateFlowGraph(tpl!.graph);
    expect(validation.valid).toBe(true);
    expect(validation.errors).toEqual([]);
  });
});
