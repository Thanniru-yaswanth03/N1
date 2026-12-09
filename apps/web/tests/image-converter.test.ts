import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { deflateSync, unzipSync, zlibSync } from 'fflate';
import * as UTIF from 'utif2';
import {
  buildAaeMetadataExportJson,
  resolveAaeMatches,
} from '../src/lib/image-converter/aae-matcher';
import {
  parseAaeBuffer,
  parseBinaryPlist,
  parseXmlPlist,
} from '../src/lib/image-converter/aae-parser';
import { buildExperimentalAaeRenderPlan } from '../src/lib/image-converter/aae-renderer';
import { encodeRgbaToBmpBytes } from '../src/lib/image-converter/bmp-encoder';
import {
  buildConversionSummaryReport,
  buildOutputFilename,
  calculateBatchStats,
  DEFAULT_CONVERSION_SETTINGS,
  resolveUniquePath,
} from '../src/lib/image-converter/conversion-queue';
import { buildStreamingZipArchives } from '../src/lib/image-converter/download-manager';
import { detectFormatFromBytes } from '../src/lib/image-converter/format-detector';
import { ingestDiscoveredFiles } from '../src/lib/image-converter/ingestion';
import {
  applyMetadataPolicy,
  extractRawTiffExifBlock,
  sanitizeTiffExifBlock,
} from '../src/lib/image-converter/metadata';
import { QueueItem } from '../src/lib/image-converter/types';
import {
  computeTargetDimensions,
  sanitizeHexColor,
  validateDimensionsSafety,
} from '../src/lib/image-converter/validation';

// Helper to construct a valid Apple binary plist (`bplist00`) with simple dict entries
function buildTestBinaryPlist(entries: Array<{ key: string; value: string }>): Uint8Array {
  // Objects layout: [dict, key0..kN, val0..vN]
  const totalObjects = 1 + entries.length * 2;
  const bodyParts: number[] = [];
  const offsets: number[] = [];
  const magic = Buffer.from('bplist00', 'ascii');
  bodyParts.push(...magic);

  const pushStrObj = (s: string) => {
    offsets.push(bodyParts.length);
    const bytes = Buffer.from(s, 'latin1');
    if (bytes.length < 15) {
      bodyParts.push(0x50 | bytes.length);
    } else {
      bodyParts.push(0x5f, 0x10, bytes.length);
    }
    bodyParts.push(...bytes);
  };

  // Reserve dict offset as object 0
  offsets.push(bodyParts.length);
  bodyParts.push(0xd0 | entries.length);
  for (let i = 0; i < entries.length; i++) bodyParts.push(1 + i); // key refs
  for (let i = 0; i < entries.length; i++) bodyParts.push(1 + entries.length + i); // val refs

  for (const e of entries) pushStrObj(e.key);
  for (const e of entries) pushStrObj(e.value);

  const offsetTableOffset = bodyParts.length;
  // Use 2-byte big-endian offsets safely
  for (const off of offsets) {
    bodyParts.push((off >> 8) & 0xff, off & 0xff);
  }

  // 32-byte trailer
  const trailer = new Uint8Array(32);
  trailer[6] = 2; // offsetIntSize = 2
  trailer[7] = 1; // objectRefSize = 1
  const dv = new DataView(trailer.buffer);
  dv.setUint32(12, totalObjects, false); // numObjects low bits
  dv.setUint32(20, 0, false); // topObject = 0
  dv.setUint32(28, offsetTableOffset, false);

  const out = new Uint8Array(bodyParts.length + 32);
  out.set(bodyParts, 0);
  out.set(trailer, bodyParts.length);
  return out;
}

// Helper to build a minimal valid TIFF EXIF block containing Orientation + GPS IFD pointer
function buildSampleExifTiffWithGps(orientation = 6): Uint8Array {
  const buf = new Uint8Array(256);
  const view = new DataView(buf.buffer);
  // Little endian "II" + 42 + IFD0 offset = 8
  buf[0] = 0x49;
  buf[1] = 0x49;
  view.setUint16(2, 42, true);
  view.setUint32(4, 8, true);

  // IFD0 at 8: 2 entries -> Orientation (0x0112), GPSInfoIFDPointer (0x8825)
  const ifd0 = 8;
  view.setUint16(ifd0, 2, true);
  // Entry 0: 0x0112 (SHORT, count=1, value=orientation)
  view.setUint16(ifd0 + 2, 0x0112, true);
  view.setUint16(ifd0 + 4, 3, true);
  view.setUint32(ifd0 + 6, 1, true);
  view.setUint16(ifd0 + 10, orientation, true);

  // Entry 1: 0x8825 (LONG, count=1, value=offset 64)
  const gpsIfdOffset = 64;
  view.setUint16(ifd0 + 14, 0x8825, true);
  view.setUint16(ifd0 + 16, 4, true);
  view.setUint32(ifd0 + 18, 1, true);
  view.setUint32(ifd0 + 22, gpsIfdOffset, true);
  // Next IFD = 0
  view.setUint32(ifd0 + 26, 0, true);

  // GPS IFD at offset 64: 1 entry -> GPSLatitudeRef (0x0001) = "N\0"
  view.setUint16(gpsIfdOffset, 1, true);
  view.setUint16(gpsIfdOffset + 2, 0x0001, true);
  view.setUint16(gpsIfdOffset + 4, 2, true);
  view.setUint32(gpsIfdOffset + 6, 2, true);
  buf[gpsIfdOffset + 10] = 0x4e; // 'N'
  buf[gpsIfdOffset + 11] = 0x00;

  return buf;
}

describe('N1 Universal Batch Image Converter — Core Engine Suite', () => {
  describe('1. Magic-Byte Signature Detection & Extension Verification', () => {
    it('detects real HEIC fixture accurately regardless of extension casing', () => {
      const fixturePath = path.resolve(__dirname, '../../../tests/fixtures/IMG_1001.HEIC');
      const heicBytes = new Uint8Array(fs.readFileSync(fixturePath));
      const det = detectFormatFromBytes(heicBytes, 'IMG_1001.HEIC');
      expect(det.detectedFormat).toBe('heic');
      expect(det.isValidSignature).toBe(true);
      expect(det.extensionMismatch).toBe(false);
    });

    it('detects all standard formats by magic bytes and catches spoofed extensions', () => {
      const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
      const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
      const gifStatic = Buffer.from('GIF89a\x01\x00\x01\x00\x00\x00\x00', 'latin1');
      const gifAnim = Buffer.from(
        'GIF89a\x01\x00\x01\x00\x00\x00\x00\x21\xf9\x04\x00\x00\x00\x00\x00\x21\xf9\x04\x00\x00\x00\x00\x00',
        'latin1'
      );
      const tiffLe = new Uint8Array([0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00]);
      const webpStatic = Buffer.from('RIFF\x20\x00\x00\x00WEBPVP8 \x0c\x00\x00\x00');
      const avif = Buffer.from('\x00\x00\x00\x18ftypavif\x00\x00\x00\x00avifmif1');
      const shellDisguised = Buffer.from('#!/bin/sh\nrm -rf /\n');

      // Mismatched extension: real JPEG named photo.png
      const spoofedPng = detectFormatFromBytes(jpg, 'photo.png');
      expect(spoofedPng.detectedFormat).toBe('jpg');
      expect(spoofedPng.isValidSignature).toBe(true);
      expect(spoofedPng.extensionMismatch).toBe(true);

      expect(detectFormatFromBytes(png, 'pic.PNG').detectedFormat).toBe('png');
      expect(detectFormatFromBytes(gifStatic, 'one.gif').isAnimated).toBe(false);
      expect(detectFormatFromBytes(gifAnim, 'anim.GIF').isAnimated).toBe(true);
      expect(detectFormatFromBytes(tiffLe, 'scan.TIF').detectedFormat).toBe('tiff');
      expect(detectFormatFromBytes(webpStatic, 'hero.webp').detectedFormat).toBe('webp');
      expect(detectFormatFromBytes(avif, 'hdr.avif').detectedFormat).toBe('avif');

      const bad = detectFormatFromBytes(shellDisguised, 'innocent.jpg');
      expect(bad.isValidSignature).toBe(false);
      expect(bad.detectedFormat).toBe('unknown');
      expect(bad.warning).toContain('Rejected file for safety');
    });

    it('detects Apple AAE XML plist and binary plist signatures', () => {
      const aaeXmlPath = path.resolve(__dirname, '../../../tests/fixtures/IMG_1001.AAE');
      const xmlBytes = new Uint8Array(fs.readFileSync(aaeXmlPath));
      const detXml = detectFormatFromBytes(xmlBytes, 'IMG_1001.AAE');
      expect(detXml.detectedFormat).toBe('aae');
      expect(detXml.isValidSignature).toBe(true);

      const bplistBytes = buildTestBinaryPlist([
        { key: 'adjustmentFormatIdentifier', value: 'com.apple.photo' },
      ]);
      const detBin = detectFormatFromBytes(bplistBytes, 'IMG_2002.aae');
      expect(detBin.detectedFormat).toBe('aae');
      expect(detBin.signatureSummary).toContain('Binary Property List');
    });
  });

  describe('2. Apple AAE Parsing, Matching, Resolution & Experimental Renderer', () => {
    it('parses XML and binary plists safely including compressed adjustmentData', async () => {
      const sampleJson = JSON.stringify({
        adjustments: [
          {
            identifier: 'Crop',
            enabled: true,
            formatVersion: '1',
            settings: { x: 0.1, y: 0.1, width: 0.8, height: 0.8 },
          },
          {
            identifier: 'SmartTone',
            enabled: true,
            formatVersion: '1',
            settings: { inputLight: 0.35 },
          },
        ],
      });
      const compressedAdj = zlibSync(Buffer.from(sampleJson, 'utf-8'));
      const b64 = Buffer.from(compressedAdj).toString('base64');

      const xmlPlist = `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
  <key>adjustmentFormatIdentifier</key><string>com.apple.photo</string>
  <key>adjustmentFormatVersion</key><string>1.10</string>
  <key>adjustmentEditorBundleID</key><string>com.apple.mobileslideshow</string>
  <key>adjustmentData</key><data>${b64}</data>
</dict></plist>`;

      const parsed = await parseAaeBuffer(Buffer.from(xmlPlist, 'utf-8'));
      expect(parsed.format).toBe('xml-plist');
      expect(parsed.adjustmentFormatIdentifier).toBe('com.apple.photo');
      expect(parsed.operations.length).toBe(2);
      expect(parsed.hasDecodableAdjustments).toBe(true);
      expect(parsed.hasUnsupportedOpaqueAdjustments).toBe(true);
      expect(parsed.unsupportedReasons.join(' ')).toContain('SmartTone');

      const renderPlan = buildExperimentalAaeRenderPlan(parsed);
      expect(renderPlan.canApplyAny).toBe(true);
      expect(renderPlan.cropNormalized).toEqual({ x: 0.1, y: 0.1, width: 0.8, height: 0.8 });
      expect(renderPlan.skippedOpaqueOperations).toContain('SmartTone');
      expect(renderPlan.disclaimerNote).toContain('Experimental partial render applied');

      // Also verify binary plist parsing directly
      const bplistBytes = buildTestBinaryPlist([
        { key: 'adjustmentFormatIdentifier', value: 'com.apple.photo' },
        { key: 'adjustmentEditorBundleID', value: 'com.apple.Photos' },
      ]);
      const parsedBin = parseBinaryPlist(bplistBytes) as Record<string, unknown>;
      expect(parsedBin.adjustmentFormatIdentifier).toBe('com.apple.photo');
      expect(parsedBin.adjustmentEditorBundleID).toBe('com.apple.Photos');

      // Ensure parseXmlPlist handles escaped entities without crashing
      const escapedDict = parseXmlPlist(
        '<plist><dict><key>note</key><string>Tom &amp; Jerry &lt;1&gt;</string><key>flag</key><true/></dict></plist>'
      );
      expect(escapedDict.note).toBe('Tom & Jerry <1>');
      expect(escapedDict.flag).toBe(true);
    });

    it('matches same-directory case-insensitive originals first, detects missing & ambiguous, and supports manual overrides', () => {
      const mkItem = (
        id: string,
        relativePath: string,
        format: QueueItem['detection']['detectedFormat']
      ): QueueItem => {
        const parts = relativePath.split('/');
        const name = parts.pop() || relativePath;
        const dir = parts.join('/');
        return {
          id,
          file: new File([new Uint8Array(8)], name),
          name,
          relativePath,
          relativeDir: dir,
          size: 1024,
          lastModified: 1,
          status: format === 'aae' ? 'aae-sidecar' : 'pending',
          selected: true,
          progress: 0,
          detection: {
            detectedFormat: format,
            mimeType: 'image/heic',
            claimedExtension: name.split('.').pop()?.toLowerCase() || '',
            extensionMismatch: false,
            isAnimated: false,
            isValidSignature: true,
            signatureSummary: 'test',
          },
        };
      };

      const aaeSameDir = mkItem('aae1', 'DCIM/100APPLE/IMG_1001.AAE', 'aae');
      const heicSameDir = mkItem('img1', 'DCIM/100APPLE/img_1001.heic', 'heic');
      const jpgOtherDir = mkItem('img2', 'Backup/IMG_1001.JPG', 'jpg');

      const aaeMissing = mkItem('aae2', 'DCIM/100APPLE/IMG_9999.AAE', 'aae');

      const aaeAmbig = mkItem('aae3', 'Ambig/IMG_2020.AAE', 'aae');
      const heicAmbig = mkItem('img3', 'Ambig/IMG_2020.HEIC', 'heic');
      const jpgAmbig = mkItem('img4', 'Ambig/IMG_2020.JPG', 'jpg');

      const resolved = resolveAaeMatches([
        aaeSameDir,
        heicSameDir,
        jpgOtherDir,
        aaeMissing,
        aaeAmbig,
        heicAmbig,
        jpgAmbig,
      ]);

      const r1 = resolved.find(i => i.id === 'aae1')!;
      expect(r1.aaeMatch?.status).toBe('Original image matched');
      expect(r1.aaeMatch?.matchedImageId).toBe('img1');

      const r2 = resolved.find(i => i.id === 'aae2')!;
      expect(r2.aaeMatch?.status).toBe('Original image missing');
      expect(r2.aaeMatch?.matchedImageId).toBeNull();

      const r3 = resolved.find(i => i.id === 'aae3')!;
      expect(r3.aaeMatch?.status).toBe('Ambiguous original match');
      expect(r3.aaeMatch?.candidateImageIds).toEqual(['img3', 'img4']);

      // Manual resolution links ambiguous AAE -> img3
      const manuallyResolved = resolveAaeMatches(resolved, { aae3: 'img3' });
      const r3Fixed = manuallyResolved.find(i => i.id === 'aae3')!;
      expect(r3Fixed.aaeMatch?.status).toBe('Original image matched');
      expect(r3Fixed.aaeMatch?.matchedImageId).toBe('img3');
      expect(r3Fixed.aaeMatch?.manualOverride).toBe(true);

      const exportedJson = JSON.parse(buildAaeMetadataExportJson(manuallyResolved, manuallyResolved));
      expect(exportedJson.count).toBe(3);
    });
  });

  describe('3. HEIC (libheif), TIFF (utif2), and Verified BMP Binary Codecs', () => {
    it('decodes genuine IMG_1001.HEIC fixture through libheif WebAssembly/JS decoder', async () => {
      const fixturePath = path.resolve(__dirname, '../../../tests/fixtures/IMG_1001.HEIC');
      const heicBytes = new Uint8Array(fs.readFileSync(fixturePath));

      const libheifSpec = ['..', 'node_modules', 'heic-to', 'src', 'lib', 'libheif-without-unsafe-eval.js'].join('/');
      const mod = (await import(libheifSpec)) as {
        default: () => {
          HeifDecoder: new () => {
            decode: (buf: Uint8Array) => Array<{
              is_primary: () => boolean;
              get_width: () => number;
              get_height: () => number;
              display: (
                buf: { data: Uint8ClampedArray; width: number; height: number },
                cb: (res: { data: Uint8ClampedArray }) => void
              ) => void;
            }>;
          };
        };
      };
      const libheif = mod.default();
      const decoder = new libheif.HeifDecoder();
      const images = decoder.decode(heicBytes);
      expect(images.length).toBeGreaterThan(0);

      const primary = images.find(img => img.is_primary()) || images[0]!;
      const w = primary.get_width();
      const h = primary.get_height();
      expect(w).toBe(16);
      expect(h).toBe(16);

      const canvasBuf = { data: new Uint8ClampedArray(w * h * 4), width: w, height: h };
      const displayed = await new Promise<{ data: Uint8ClampedArray }>(resolve =>
        primary.display(canvasBuf, resolve)
      );
      expect(displayed.data[3]).toBe(255);
      expect(displayed.data[0]).toBeGreaterThan(0);
    }, 15000);

    it('decodes TIFF bytes via utif2 and preserves pixel geometry', () => {
      const rgba = new Uint8Array([
        255, 0, 0, 255, 0, 255, 0, 255,
        0, 0, 255, 255, 255, 255, 0, 255,
      ]);
      const tiffArr = UTIF.encodeImage(rgba, 2, 2);
      const tiffDet = detectFormatFromBytes(new Uint8Array(tiffArr), 'test.tiff');
      expect(tiffDet.detectedFormat).toBe('tiff');

      const ifds = UTIF.decode(tiffArr);
      expect(ifds.length).toBe(1);
      UTIF.decodeImage(tiffArr, ifds[0]!);
      const decodedRgba = UTIF.toRGBA8(ifds[0]!);
      expect(ifds[0]!.width).toBe(2);
      expect(ifds[0]!.height).toBe(2);
      expect(Array.from(decodedRgba.slice(0, 4))).toEqual([255, 0, 0, 255]);
    });

    it('encodes valid 24-bit BGR and 32-bit BGRA BMPs cleanly with row padding and alpha preservation', () => {
      // 3x2 opaque (tests 4-byte row padding: 3*3=9 bytes -> padded to 12 per row!)
      const opaque = new Uint8ClampedArray([
        10, 20, 30, 255, 40, 50, 60, 255, 70, 80, 90, 255,
        11, 22, 33, 255, 44, 55, 66, 255, 77, 88, 99, 255,
      ]);
      const bmp24 = encodeRgbaToBmpBytes(opaque, 3, 2, true);
      expect(bmp24[0]).toBe(0x42);
      expect(bmp24[1]).toBe(0x4d);
      const dv24 = new DataView(bmp24.buffer);
      expect(dv24.getUint16(28, true)).toBe(24);
      expect(dv24.getUint32(10, true)).toBe(54); // 14 + 40
      expect(bmp24.length).toBe(54 + 12 * 2);
      // Bottom row is source row 1: B=33, G=22, R=11
      expect([bmp24[54], bmp24[55], bmp24[56]]).toEqual([33, 22, 11]);

      // 2x1 transparent (uses BITMAPV4HEADER 32-bit BGRA)
      const alphaRgba = new Uint8ClampedArray([255, 100, 50, 128, 0, 0, 0, 0]);
      const bmp32 = encodeRgbaToBmpBytes(alphaRgba, 2, 1, true);
      const dv32 = new DataView(bmp32.buffer);
      expect(dv32.getUint16(28, true)).toBe(32);
      expect(dv32.getUint32(10, true)).toBe(122); // 14 + 108
      expect([bmp32[122], bmp32[123], bmp32[124], bmp32[125]]).toEqual([50, 100, 255, 128]);
    });
  });

  describe('4. EXIF Preservation, GPS Stripping, Orientation Normalization & Container Injection', () => {
    it('strips GPS IFD entries & zeroes coordinates while normalizing orientation to 1 and embedding into JPEG/PNG/WebP', async () => {
      const rawTiff = buildSampleExifTiffWithGps(6);

      // Build synthetic source JPEG containing APP1 EXIF
      const app1Len = 2 + 6 + rawTiff.length;
      const srcJpg = new Uint8Array(2 + 2 + app1Len + 2);
      srcJpg[0] = 0xff;
      srcJpg[1] = 0xd8;
      srcJpg[2] = 0xff;
      srcJpg[3] = 0xe1;
      srcJpg[4] = (app1Len >> 8) & 0xff;
      srcJpg[5] = app1Len & 0xff;
      srcJpg.set(Buffer.from('Exif\0\0', 'ascii'), 6);
      srcJpg.set(rawTiff, 12);
      srcJpg[srcJpg.length - 2] = 0xff;
      srcJpg[srcJpg.length - 1] = 0xd9;

      const extracted = extractRawTiffExifBlock(srcJpg, 'jpg');
      expect(extracted).not.toBeNull();

      const sanitized = sanitizeTiffExifBlock(extracted!, {
        stripGps: true,
        normalizeOrientation: true,
      });
      expect(sanitized.gpsStripped).toBe(true);
      const view = new DataView(sanitized.bytes.buffer);
      // IFD0 count reduced from 2 to 1
      expect(view.getUint16(8, true)).toBe(1);
      // Orientation normalized to 1
      expect(view.getUint16(18, true)).toBe(1);
      // GPS IFD offset bytes wiped to zeros ('N' erased)
      expect(sanitized.bytes[64 + 10]).toBe(0);

      // Inject into minimal encoded PNG (IHDR + IDAT + IEND)
      const minPng = new Uint8Array([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
        0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0, 0, 0, 0, 0,
        0, 0, 0, 0, 0x49, 0x44, 0x41, 0x54, 0, 0, 0, 0,
        0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0, 0, 0, 0,
      ]);
      const pngPolicy = await applyMetadataPolicy({
        encodedBlob: new Blob([minPng], { type: 'image/png' }),
        sourceBytes: srcJpg,
        sourceFormat: 'jpg',
        outputFormat: 'png',
        metadataMode: 'preserve-no-gps',
        dimensions: { width: 1, height: 1 },
      });
      expect(pngPolicy.preserved).toBe(true);
      expect(pngPolicy.gpsStripped).toBe(true);
      const outPngBytes = new Uint8Array(await pngPolicy.blob.arrayBuffer());
      expect(Buffer.from(outPngBytes).includes(Buffer.from('eXIf'))).toBe(true);
    });
  });

  describe('5. Ingestion Deduplication, Large Batches (100-500+ Files) & Streaming Multi-Part ZIP Integrity', () => {
    it('preserves duplicate filenames across different folders while skipping duplicate file paths/contents', async () => {
      const f1 = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4])], 'IMG_001.jpg');
      const f2 = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 9, 8, 7, 6])], 'IMG_001.jpg');
      const f3Dup = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4])], 'COPY.jpg');

      const res = await ingestDiscoveredFiles({
        rawFiles: [
          { file: f1, relativePath: 'Trip/IMG_001.jpg' },
          { file: f2, relativePath: 'Work/IMG_001.jpg' },
          { file: f3Dup, relativePath: 'Trip/COPY.jpg' },
        ],
        existingItems: [],
        deduplicateByContent: true,
      });

      // Distinct contents in different folders both kept; identical SHA-256 copy skipped!
      expect(res.addedItems.length).toBe(2);
      expect(res.duplicateSkippedCount).toBe(1);
    });

    it('processes 500-image queue metrics, filename collision resolution, and verified streaming split ZIP archives', async () => {
      const count = 500;
      const items: QueueItem[] = [];
      const payload = new Uint8Array(1024).fill(0xab);

      for (let i = 0; i < count; i++) {
        const blob = new Blob([payload], { type: 'image/jpeg' });
        const folder = `Batch_${Math.floor(i / 100)}`;
        const name = i % 50 === 0 ? 'duplicate_name.jpg' : `photo_${i}.jpg`;
        const { filename, relativeOutputPath } = buildOutputFilename({
          item: {
            id: `id_${i}`,
            file: new File([payload], name),
            name,
            relativePath: `${folder}/${name}`,
            relativeDir: folder,
            size: 2048,
            lastModified: 1,
            detection: {
              detectedFormat: 'heic',
              mimeType: 'image/heic',
              claimedExtension: 'heic',
              extensionMismatch: false,
              isAnimated: false,
              isValidSignature: true,
              signatureSummary: 'heic',
            },
            status: 'completed',
            selected: true,
            progress: 100,
          },
          settings: { ...DEFAULT_CONVERSION_SETTINGS, outputFormat: 'jpg', filenamePrefix: 'out_' },
          sequentialIndex: i + 1,
          totalDigits: 3,
        });

        items.push({
          id: `id_${i}`,
          file: new File([payload], name),
          name,
          relativePath: `${folder}/${name}`,
          relativeDir: folder,
          size: 2048,
          lastModified: 1,
          detection: {
            detectedFormat: 'heic',
            mimeType: 'image/heic',
            claimedExtension: 'heic',
            extensionMismatch: false,
            isAnimated: false,
            isValidSignature: true,
            signatureSummary: 'heic',
          },
          status: 'completed',
          selected: true,
          progress: 100,
          outputName: filename,
          outputRelativePath: relativeOutputPath,
          outputFormat: 'jpg',
          outputSize: blob.size,
          outputBlob: blob,
        });
      }

      const summary = buildConversionSummaryReport({
        items,
        totalProcessingDurationMs: 4200,
        lowMemoryModeUsed: true,
        storageBackend: 'opfs',
      });
      expect(summary.totalImportedFiles).toBe(500);
      expect(summary.successfullyConverted).toBe(500);
      expect(summary.originalCombinedSize).toBe(500 * 2048);
      expect(summary.convertedCombinedSize).toBe(500 * 1024);
      expect(summary.actualSavingsPercent).toBe(50);

      // Force multi-part ZIP splitting at ~200 KB threshold (500 * 1KB = 500 KB -> 3 parts!)
      const archives = await buildStreamingZipArchives({
        items,
        sessionId: 'test_500',
        preserveFolderStructure: true,
        splitThresholdBytes: 200 * 1024,
        summaryReport: summary,
      });

      expect(archives.length).toBeGreaterThanOrEqual(2);
      const totalArchivedFiles = archives.reduce((s, a) => s + a.fileCount, 0);
      expect(totalArchivedFiles).toBe(500);

      // Verify ZIP archive integrity with fflate.unzipSync
      const part1Bytes = new Uint8Array(await archives[0]!.blob.arrayBuffer());
      const unzipped1 = unzipSync(part1Bytes);
      expect(unzipped1['conversion-report.json']).toBeDefined();
      const parsedReport = JSON.parse(Buffer.from(unzipped1['conversion-report.json']!).toString('utf-8'));
      expect(parsedReport.successfullyConverted).toBe(500);

      // Verify resolveUniquePath collision resolution
      const used = new Set<string>();
      expect(resolveUniquePath('a/pic.jpg', used)).toBe('a/pic.jpg');
      expect(resolveUniquePath('a/pic.jpg', used)).toBe('a/pic (1).jpg');
      expect(resolveUniquePath('a/PIC.JPG', used)).toBe('a/PIC (2).JPG');

      // Verify ETA & throughput stats math
      const stats = calculateBatchStats(items, Date.now() - 2000, Date.now(), false, false);
      expect(stats.completedCount).toBe(500);
      expect(stats.throughputItemsPerSec).toBeGreaterThan(100);
    });
  });

  describe('6. Security Bounds, Geometry & Color Validation', () => {
    it('rejects zero/negative and decompression-bomb image dimensions cleanly', () => {
      expect(validateDimensionsSafety({ width: 0, height: 100 }, false).valid).toBe(false);
      expect(validateDimensionsSafety({ width: 25000, height: 100 }, false).valid).toBe(false);
      expect(validateDimensionsSafety({ width: 12000, height: 9000 }, false).valid).toBe(false); // 108 MP
      expect(validateDimensionsSafety({ width: 8000, height: 7000 }, true).valid).toBe(false); // 56 MP > 48 MP low-memory limit
      expect(validateDimensionsSafety({ width: 4032, height: 3024 }, true).valid).toBe(true); // 12 MP iPhone photo OK in low-memory!
    });

    it('computes resize & rotation dimensions and sanitizes hex matte colors', () => {
      const dims = computeTargetDimensions(
        { width: 4000, height: 3000 },
        { ...DEFAULT_CONVERSION_SETTINGS, resizeMode: 'custom', targetWidth: 1000, targetHeight: 1000, fitMode: 'fit-within', rotation: 90 }
      );
      // Oriented before resize: 3000 x 4000 -> fit-within 1000x1000 => 750 x 1000
      expect(dims).toEqual({ width: 750, height: 1000 });

      expect(sanitizeHexColor('#abc')).toBe('#AABBCC');
      expect(sanitizeHexColor('javascript:alert(1)')).toBe('#FFFFFF');
    });
  });
});

// Keep unused deflateSync lint-clean if needed
void deflateSync;
