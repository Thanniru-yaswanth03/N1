import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import {
  analyzeFolderStructure,
  buildIntegrityManifest,
  buildRenameMappingManifest,
  compareTwoFilesBinary,
  computeIntegrityChecksums,
  decryptFileAesGcm,
  encryptFileAesGcm,
  exportMappedCopiesZip,
  extractSafeZipEntries,
  findExactDuplicates,
  inspectZipBufferSafe,
  isUnsafeArchiveEntryPath,
  planBatchRename,
  planFileOrganization,
  transformTextEncodingBytes,
  verifyExpectedChecksumMatch,
} from '../src/lib/file-studio/engine';
import type { StagedStudioFile } from '../src/lib/file-studio/types';

function makeStaged(name: string, content: string | Uint8Array, relPath?: string, lastModified = 1700000000000): StagedStudioFile {
  const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : content;
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const file = new File([copy], name, { type: 'application/octet-stream', lastModified });
  return {
    id: `id_${Math.random().toString(36).slice(2, 8)}`,
    file,
    name,
    relativePath: relPath ?? name,
    size: file.size,
    lastModified,
    mimeType: file.type,
  };
}

describe('Phase 11 — Local File Studio Engines, Security & Batch Verification', () => {
  it('plans non-destructive batch renames, resolves collisions cleanly, and sanitizes CSV mappings', async () => {
    const files = [
      makeStaged('photo.JPG', 'a', 'trip/photo.JPG'),
      makeStaged('photo.jpg', '=SUM(1,2)', 'trip/dup/photo.jpg'),
    ];
    const rows = planBatchRename(files, {
      prefix: 'n1_',
      suffix: '_edit',
      find: '',
      replace: '',
      useRegex: false,
      startNumber: 1,
      paddingDigits: 2,
      appendSequence: false,
      nameCase: 'lower',
      extCase: 'lower',
      preserveFolderPaths: false,
    });

    expect(rows[0]?.newName).toBe('n1_photo_edit.jpg');
    expect(rows[1]?.newName).toBe('n1_photo_edit (1).jpg');
    expect(rows[1]?.collisionResolved).toBe(true);

    const csv = buildRenameMappingManifest(
      [{ ...rows[0]!, originalName: '=EVIL()' }],
      'csv'
    );
    expect(csv).toContain(`"'=EVIL()"`);

    const pathMap = new Map(rows.map(r => [r.fileId, r.newPath]));
    const zipBytes = await exportMappedCopiesZip({ files, pathByFileId: pathMap });
    const extracted = await extractSafeZipEntries(zipBytes);
    expect(extracted.map(e => e.name).sort()).toEqual([
      'n1_photo_edit (1).jpg',
      'n1_photo_edit.jpg',
    ]);
  });

  it('inspects and extracts valid ZIPs while blocking traversal paths and malformed archives', async () => {
    expect(isUnsafeArchiveEntryPath('../../etc/passwd')).toBe(true);
    expect(isUnsafeArchiveEntryPath('C:\\Windows\\system.ini')).toBe(true);
    expect(isUnsafeArchiveEntryPath('safe/nested/doc.txt')).toBe(false);

    const safeZip = zipSync({
      'docs/readme.txt': strToU8('N1 File Studio'),
      'data/item.json': strToU8('{"ok":true}'),
    });
    const safeReport = inspectZipBufferSafe(safeZip);
    expect(safeReport.unsafePathsCount).toBe(0);
    expect(safeReport.bombRisk).toBe(false);
    const extracted = await extractSafeZipEntries(safeZip, new Set(['docs/readme.txt']));
    expect(extracted).toHaveLength(1);
    expect(new TextDecoder().decode(extracted[0]!.bytes)).toBe('N1 File Studio');

    const maliciousZip = zipSync({
      '../escape.txt': strToU8('bad'),
      'ok.txt': strToU8('fine'),
    });
    const badReport = inspectZipBufferSafe(maliciousZip);
    expect(badReport.unsafePathsCount).toBe(1);
    await expect(extractSafeZipEntries(maliciousZip)).rejects.toThrow(/Unsafe archive entry/i);
  });

  it('finds exact SHA-256 duplicates, matches NIST SHA-256 vector, compares binaries & analyzes folders', async () => {
    const f1 = makeStaged('abc.txt', 'abc', 'src/abc.txt');
    const f2 = makeStaged('abc-copy.txt', 'abc', 'backup/abc-copy.txt');
    const f3 = makeStaged('xyz.txt', 'xyz', 'backup/xyz.txt');

    const folderStats = analyzeFolderStructure([f1, f2, f3]);
    expect(folderStats.totalFiles).toBe(3);
    expect(folderStats.totalBytes).toBe(9);
    expect(folderStats.byExtension.some(e => e.extension === '.txt')).toBe(true);

    const dupes = await findExactDuplicates({ files: [f1, f2, f3] });
    expect(dupes.groups).toHaveLength(1);
    expect(dupes.groups[0]?.sha256).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
    );

    const digests = await computeIntegrityChecksums({ files: [f1, f3] });
    const matchCheck = verifyExpectedChecksumMatch(
      'BA7816BF8F01CFEA414140DE5DAE2223B00361A396177A9CB410FF61F20015AD',
      digests[0]!.sha256,
      digests[0]!.sha512
    );
    expect(matchCheck).toEqual({ validFormat: true, matchedAlgo: 'SHA-256' });
    expect(buildIntegrityManifest(digests, 'sha256sum')).toContain('src/abc.txt');

    const binSame = await compareTwoFilesBinary(f1.file, f2.file);
    expect(binSame.exactMatch).toBe(true);
    const binDiff = await compareTwoFilesBinary(f1.file, f3.file);
    expect(binDiff.exactMatch).toBe(false);
    expect(binDiff.firstMismatchOffset).toBe(0);
  });

  it('organizes copies safely, converts text encodings/BOM/newlines, and passes 50-file batch workload', async () => {
    const batch = Array.from({ length: 50 }, (_, i) =>
      makeStaged(`note_${i % 10}.txt`, `payload-${i % 15}`, `dir_${i % 3}/note_${i % 10}.txt`)
    );
    const orgPlan = planFileOrganization(batch, 'type');
    expect(orgPlan).toHaveLength(50);
    expect(orgPlan.every(r => r.targetPath.startsWith('Documents/'))).toBe(true);
    const uniqueTargets = new Set(orgPlan.map(r => r.targetPath.toLowerCase()));
    expect(uniqueTargets.size).toBe(50);

    const map = new Map(orgPlan.map(r => [r.fileId, r.targetPath]));
    const zipBytes = await exportMappedCopiesZip({ files: batch, pathByFileId: map });
    expect(zipBytes.byteLength).toBeGreaterThan(200);

    const crlfUtf8Bom = new Uint8Array([
      0xef, 0xbb, 0xbf,
      ...new TextEncoder().encode('hello\r\nworld'),
    ]);
    const converted = transformTextEncodingBytes({
      bytes: crlfUtf8Bom,
      targetEncoding: 'utf-16le',
      includeBom: true,
      newlineTarget: 'lf',
    });
    expect(converted.detectedBom).toBe('UTF-8');
    expect(converted.detectedNewline).toBe('CRLF');
    expect(converted.outputBytes[0]).toBe(0xff);
    expect(converted.outputBytes[1]).toBe(0xfe);
    expect(converted.previewText).toBe('hello\nworld');
  });

  it('encrypts/decrypts AES-256-GCM containers and rejects wrong passphrases or tampered ciphertext', async () => {
    const plain = new TextEncoder().encode('Sensitive N1 File Studio Secret Payload ✓');
    const enc = await encryptFileAesGcm({
      bytes: plain,
      originalFilename: 'vault.txt',
      passphrase: 'correct-horse-battery-staple',
    });

    expect(new TextDecoder().decode(enc.encryptedBytes.subarray(0, 7))).toBe('N1ENC02');
    expect(enc.iterations).toBe(600_000);

    const dec = await decryptFileAesGcm({
      containerBytes: enc.encryptedBytes,
      passphrase: 'correct-horse-battery-staple',
    });
    expect(dec.originalFilename).toBe('vault.txt');
    expect(dec.decryptedBytes).toEqual(plain);

    await expect(
      decryptFileAesGcm({
        containerBytes: enc.encryptedBytes,
        passphrase: 'wrong-passphrase',
      })
    ).rejects.toThrow(/Decryption failed/i);

    const tampered = enc.encryptedBytes.slice();
    const flipIdx = tampered.length - 4;
    tampered[flipIdx] = (tampered[flipIdx] ?? 0) ^ 0xff;
    await expect(
      decryptFileAesGcm({
        containerBytes: tampered,
        passphrase: 'correct-horse-battery-staple',
      })
    ).rejects.toThrow(/Decryption failed/i);
  });
});
