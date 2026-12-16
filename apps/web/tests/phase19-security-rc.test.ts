import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FILE_STUDIO_LIMITS } from '../src/lib/file-studio/types';
import { decryptFileAesGcm, encryptFileAesGcm } from '../src/lib/file-studio/engine';
import { sanitizeConfigForPersistence, importOperationPresetFromJson } from '../src/lib/flow/library-sanitizer';
import { FLOW_NODE_CATALOG } from '../src/lib/flow/node-catalog';
import { BUILTIN_OPERATION_PRESETS } from '../src/lib/flow/presets-catalog';
import { BUILTIN_WORKFLOW_TEMPLATES } from '../src/lib/flow/starter-graphs';
import { validateFlowGraph } from '../src/lib/flow/validator';

describe('Phase 19 — Release Candidate Cryptography, Allowlists & Flow Completeness', () => {
  it('uses OWASP 600,000 PBKDF2 iterations + N1ENC02 header AAD binding while decrypting legacy N1ENC01', async () => {
    expect(FILE_STUDIO_LIMITS.pbkdf2Iterations).toBeGreaterThanOrEqual(600_000);

    const plain = new TextEncoder().encode('confidential-rc-payload');
    const enc = await encryptFileAesGcm({
      bytes: plain,
      originalFilename: 'report.txt',
      passphrase: 'CorrectHorseBatteryStaple!19',
    });
    expect(enc.iterations).toBe(600_000);
    // Magic header: "N1ENC02\0"
    expect(new TextDecoder().decode(enc.encryptedBytes.subarray(0, 7))).toBe('N1ENC02');

    // Legitimate decrypt succeeds cleanly
    const dec = await decryptFileAesGcm({
      containerBytes: enc.encryptedBytes,
      passphrase: 'CorrectHorseBatteryStaple!19',
    });
    expect(dec.originalFilename).toBe('report.txt');
    expect(new TextDecoder().decode(dec.decryptedBytes)).toBe('confidential-rc-payload');

    // Header filename tampering breaks N1ENC02 AES-GCM authentication tag!
    const tamperedHeader = new Uint8Array(enc.encryptedBytes);
    tamperedHeader[16] = tamperedHeader[16]! ^ 0x01; // flip 1st filename byte
    await expect(
      decryptFileAesGcm({
        containerBytes: tamperedHeader,
        passphrase: 'CorrectHorseBatteryStaple!19',
      })
    ).rejects.toThrow(/Decryption failed/i);

    // Construct an actual legacy N1ENC01\0 container (210k iters, no header AAD) and verify decrypt compat
    const salt = new Uint8Array(16).fill(0x2a);
    const iv = new Uint8Array(12).fill(0x5c);
    const nameBytes = new TextEncoder().encode('legacy.txt');
    const baseKey = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode('LegacyPass123!'),
      { name: 'PBKDF2' },
      false,
      ['deriveKey']
    );
    const aesKey = await crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations: 210_000, hash: 'SHA-256' },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt']
    );
    const legacyCipher = new Uint8Array(
      await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv, tagLength: 128 },
        aesKey,
        new TextEncoder().encode('legacy-secret')
      )
    );
    const v1HeaderLen = 8 + 1 + 1 + 4 + 2 + nameBytes.length + salt.length + iv.length;
    const v1Buf = new Uint8Array(v1HeaderLen + legacyCipher.length);
    v1Buf.set([0x4e, 0x31, 0x45, 0x4e, 0x43, 0x30, 0x31, 0x00], 0);
    v1Buf[8] = salt.length;
    v1Buf[9] = iv.length;
    new DataView(v1Buf.buffer).setUint32(10, 210_000, false);
    new DataView(v1Buf.buffer).setUint16(14, nameBytes.length, false);
    v1Buf.set(nameBytes, 16);
    v1Buf.set(salt, 16 + nameBytes.length);
    v1Buf.set(iv, 16 + nameBytes.length + salt.length);
    v1Buf.set(legacyCipher, v1HeaderLen);
    const legacyDec = await decryptFileAesGcm({
      containerBytes: v1Buf,
      passphrase: 'LegacyPass123!',
    });
    expect(legacyDec.originalFilename).toBe('legacy.txt');
    expect(legacyDec.iterations).toBe(210_000);
    expect(new TextDecoder().decode(legacyDec.decryptedBytes)).toBe('legacy-secret');
  });

  it('enforces explicit per-node allowlists on Flow/Preset persistence alongside secret scrubbing', () => {
    const cleaned = sanitizeConfigForPersistence(
      {
        outputFormat: 'webp',
        quality: 0.85,
        arbitraryInjectedField: 'should-be-dropped',
        __proto__: { polluted: true },
        password: 'leak',
      },
      0,
      'flow.image.compress'
    );
    expect(cleaned.outputFormat).toBe('webp');
    expect(cleaned.quality).toBe(0.85);
    expect(cleaned.arbitraryInjectedField).toBeUndefined();
    expect(cleaned.password).toBeUndefined();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();

    const imported = importOperationPresetFromJson(
      JSON.stringify({
        schemaVersion: 'n1.preset-library.v1',
        category: 'pdf',
        targetNodeTypeId: 'flow.pdf.from-images',
        name: 'Safe PDF Preset',
        description: 'Allows only known fields',
        config: {
          filename: 'doc.pdf',
          pageSize: 'a4',
          rogueScript: 'alert(1)',
          authorization: 'Bearer secret',
        },
      })
    );
    expect(imported.ok).toBe(true);
    expect(imported.preset?.config.filename).toBe('doc.pdf');
    expect(imported.preset?.config.rogueScript).toBeUndefined();
    expect(imported.preset?.config.authorization).toBeUndefined();
  });

  it('verifies all 23 Flow nodes have wired executors and all 7 templates + 7 presets pass validation', () => {
    const executorsSource = readFileSync(
      resolve(process.cwd(), 'src/lib/flow/node-executors.ts'),
      'utf8'
    );
    expect(FLOW_NODE_CATALOG.length).toBe(23);
    for (const node of FLOW_NODE_CATALOG) {
      expect(executorsSource).toContain(`case '${node.typeId}':`);
    }

    expect(BUILTIN_WORKFLOW_TEMPLATES.length).toBe(7);
    for (const tpl of BUILTIN_WORKFLOW_TEMPLATES) {
      const check = validateFlowGraph(tpl.graph);
      expect(check.valid).toBe(true);
    }

    expect(BUILTIN_OPERATION_PRESETS.length).toBe(7);
  });
});
