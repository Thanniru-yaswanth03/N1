/**
 * Streaming pure-TypeScript cryptographic hashers supporting bounded chunked
 * hashing (1 MB slices) with exact byte-level progress and AbortSignal support
 * without loading entire multi-hundred-MB files into memory.
 */

export interface IncrementalHasher {
  update(chunk: Uint8Array): void;
  digestHex(): string;
}

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function rotr32(v: number, bits: number): number {
  return (v >>> bits) | (v << (32 - bits));
}

export class StreamingSha256 implements IncrementalHasher {
  private state = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  private w = new Uint32Array(64);
  private buffer = new Uint8Array(64);
  private bufLen = 0;
  private totalBytes = 0n;

  private compressBlock(block: Uint8Array, offset: number): void {
    const w = this.w;
    for (let i = 0; i < 16; i++) {
      const idx = offset + i * 4;
      w[i] =
        ((block[idx]! << 24) |
          (block[idx + 1]! << 16) |
          (block[idx + 2]! << 8) |
          block[idx + 3]!) >>> 0;
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr32(w[i - 15]!, 7) ^ rotr32(w[i - 15]!, 18) ^ (w[i - 15]! >>> 3);
      const s1 = rotr32(w[i - 2]!, 17) ^ rotr32(w[i - 2]!, 19) ^ (w[i - 2]! >>> 10);
      w[i] = (w[i - 16]! + s0 + w[i - 7]! + s1) >>> 0;
    }

    let a = this.state[0]!;
    let b = this.state[1]!;
    let c = this.state[2]!;
    let d = this.state[3]!;
    let e = this.state[4]!;
    let f = this.state[5]!;
    let g = this.state[6]!;
    let h = this.state[7]!;

    for (let i = 0; i < 64; i++) {
      const S1 = rotr32(e, 6) ^ rotr32(e, 11) ^ rotr32(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i]! + w[i]!) >>> 0;
      const S0 = rotr32(a, 2) ^ rotr32(a, 13) ^ rotr32(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    this.state[0] = (this.state[0]! + a) >>> 0;
    this.state[1] = (this.state[1]! + b) >>> 0;
    this.state[2] = (this.state[2]! + c) >>> 0;
    this.state[3] = (this.state[3]! + d) >>> 0;
    this.state[4] = (this.state[4]! + e) >>> 0;
    this.state[5] = (this.state[5]! + f) >>> 0;
    this.state[6] = (this.state[6]! + g) >>> 0;
    this.state[7] = (this.state[7]! + h) >>> 0;
  }

  update(chunk: Uint8Array): void {
    this.totalBytes += BigInt(chunk.length);
    let pos = 0;

    if (this.bufLen > 0) {
      const need = 64 - this.bufLen;
      const take = Math.min(need, chunk.length);
      this.buffer.set(chunk.subarray(0, take), this.bufLen);
      this.bufLen += take;
      pos += take;
      if (this.bufLen === 64) {
        this.compressBlock(this.buffer, 0);
        this.bufLen = 0;
      }
    }

    while (pos + 64 <= chunk.length) {
      this.compressBlock(chunk, pos);
      pos += 64;
    }

    if (pos < chunk.length) {
      this.buffer.set(chunk.subarray(pos), 0);
      this.bufLen = chunk.length - pos;
    }
  }

  digestHex(): string {
    const bitLen = this.totalBytes * 8n;
    const padLen = this.bufLen < 56 ? 56 - this.bufLen : 120 - this.bufLen;
    const finalBuf = new Uint8Array(this.bufLen + padLen + 8);
    finalBuf.set(this.buffer.subarray(0, this.bufLen), 0);
    finalBuf[this.bufLen] = 0x80;

    const view = new DataView(finalBuf.buffer);
    view.setBigUint64(finalBuf.length - 8, bitLen, false);

    for (let i = 0; i < finalBuf.length; i += 64) {
      this.compressBlock(finalBuf, i);
    }

    return Array.from(this.state)
      .map(n => n.toString(16).padStart(8, '0'))
      .join('');
  }
}

const SHA512_K_HI = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  0xca273ece, 0xd186b8c7, 0xeada7dd6, 0xf57d4f7f, 0x06f067aa, 0x0a637dc5, 0x113f9804, 0x1b710b35,
  0x28db77f5, 0x32caab7b, 0x3c9ebe0a, 0x431d67c4, 0x4cc5d4be, 0x597f299c, 0x5fcb6fab, 0x6c44198c,
]);

const SHA512_K_LO = new Uint32Array([
  0xd728ae22, 0x23ef65cd, 0xec4d3b2f, 0x8189dbbc, 0xf348b538, 0xb605d019, 0xaf194f9b, 0xda6d8118,
  0xa3030242, 0x45706fbe, 0x4ee4b28c, 0xd5ffb4e2, 0xf27b896f, 0x3b1696b1, 0x25c71235, 0xcf692694,
  0x9ef14ad2, 0x384f25e3, 0x8b8cd5b5, 0x77ac9c65, 0x592b0275, 0x6ea6e483, 0xbd41fbd4, 0x831153b5,
  0xee66dfab, 0x2db43210, 0x98fb213f, 0xbeef0ee4, 0x3da88fc2, 0x930aa725, 0xe003826f, 0x0a0e6e70,
  0x46d22ffc, 0x5c26c926, 0x5ac42aed, 0x9d95b3df, 0x8baf63de, 0x3c77b2a8, 0x47edaee6, 0x1482353b,
  0x4cf10364, 0xbc423001, 0xd0f89791, 0x0654be30, 0xd6ef5218, 0x5565a910, 0x5771202a, 0x32bbd1b8,
  0xb8d2d0c8, 0x5141ab53, 0xdf8eeb99, 0xe19b48a8, 0xc5c95a63, 0xe3418acb, 0x7763e373, 0xd6b2b8a3,
  0x5defb2fc, 0x43172f60, 0xa1f0ab72, 0x1a6439ec, 0x23631e28, 0xde82bde9, 0xb2c67915, 0xe372532b,
  0xea26619c, 0x21c0c207, 0xcde0eb1e, 0xee6ed178, 0x72176fba, 0xa2c898a6, 0xbef90dae, 0x131c471b,
  0x23047d84, 0x40c72493, 0x15c9bebc, 0x9c100d4c, 0xcb3e42b6, 0xfc657e2a, 0x3ad6faec, 0x4a475817,
]);

export class StreamingSha512 implements IncrementalHasher {
  private sHi = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  private sLo = new Uint32Array([
    0xf3bcc908, 0x84caa73b, 0xfe94f82b, 0x5f1d36f1,
    0xade682d1, 0x2b3e6c1f, 0xfb41bd6b, 0x137e2179,
  ]);
  private wHi = new Uint32Array(80);
  private wLo = new Uint32Array(80);
  private buffer = new Uint8Array(128);
  private bufLen = 0;
  private totalBytesLo = 0;
  private totalBytesHi = 0;

  private compressBlock(block: Uint8Array, offset: number): void {
    const wHi = this.wHi;
    const wLo = this.wLo;

    for (let i = 0; i < 16; i++) {
      const idx = offset + i * 8;
      wHi[i] =
        ((block[idx]! << 24) |
          (block[idx + 1]! << 16) |
          (block[idx + 2]! << 8) |
          block[idx + 3]!) >>>
        0;
      wLo[i] =
        ((block[idx + 4]! << 24) |
          (block[idx + 5]! << 16) |
          (block[idx + 6]! << 8) |
          block[idx + 7]!) >>>
        0;
    }

    for (let i = 16; i < 80; i++) {
      const x15Hi = wHi[i - 15]!;
      const x15Lo = wLo[i - 15]!;
      // s0 = rotr(1) ^ rotr(8) ^ shr(7)
      const s0Hi =
        (((x15Hi >>> 1) | (x15Lo << 31)) ^
          ((x15Hi >>> 8) | (x15Lo << 24)) ^
          (x15Hi >>> 7)) >>>
        0;
      const s0Lo =
        (((x15Lo >>> 1) | (x15Hi << 31)) ^
          ((x15Lo >>> 8) | (x15Hi << 24)) ^
          ((x15Lo >>> 7) | (x15Hi << 25))) >>>
        0;

      const x2Hi = wHi[i - 2]!;
      const x2Lo = wLo[i - 2]!;
      // s1 = rotr(19) ^ rotr(61) ^ shr(6); rotr(61) uses k = 29: lo >>> 29 | hi << 3
      const s1Hi =
        (((x2Hi >>> 19) | (x2Lo << 13)) ^
          ((x2Lo >>> 29) | (x2Hi << 3)) ^
          (x2Hi >>> 6)) >>>
        0;
      const s1Lo =
        (((x2Lo >>> 19) | (x2Hi << 13)) ^
          ((x2Hi >>> 29) | (x2Lo << 3)) ^
          ((x2Lo >>> 6) | (x2Hi << 26))) >>>
        0;

      const sumLo = (wLo[i - 16]! >>> 0) + s0Lo + (wLo[i - 7]! >>> 0) + s1Lo;
      const carry = Math.floor(sumLo / 0x100000000);
      wLo[i] = sumLo >>> 0;
      wHi[i] = (wHi[i - 16]! + s0Hi + wHi[i - 7]! + s1Hi + carry) >>> 0;
    }

    let aHi = this.sHi[0]!, aLo = this.sLo[0]!;
    let bHi = this.sHi[1]!, bLo = this.sLo[1]!;
    let cHi = this.sHi[2]!, cLo = this.sLo[2]!;
    let dHi = this.sHi[3]!, dLo = this.sLo[3]!;
    let eHi = this.sHi[4]!, eLo = this.sLo[4]!;
    let fHi = this.sHi[5]!, fLo = this.sLo[5]!;
    let gHi = this.sHi[6]!, gLo = this.sLo[6]!;
    let hHi = this.sHi[7]!, hLo = this.sLo[7]!;

    for (let i = 0; i < 80; i++) {
      // S1 = rotr(14) ^ rotr(18) ^ rotr(41) [41-32=9]
      const S1Hi =
        (((eHi >>> 14) | (eLo << 18)) ^
          ((eHi >>> 18) | (eLo << 14)) ^
          ((eLo >>> 9) | (eHi << 23))) >>>
        0;
      const S1Lo =
        (((eLo >>> 14) | (eHi << 18)) ^
          ((eLo >>> 18) | (eHi << 14)) ^
          ((eHi >>> 9) | (eLo << 23))) >>>
        0;

      const chHi = ((eHi & fHi) ^ (~eHi & gHi)) >>> 0;
      const chLo = ((eLo & fLo) ^ (~eLo & gLo)) >>> 0;

      const t1LoSum = hLo + S1Lo + chLo + SHA512_K_LO[i]! + wLo[i]!;
      const t1Carry = Math.floor(t1LoSum / 0x100000000);
      const t1Lo = t1LoSum >>> 0;
      const t1Hi = (hHi + S1Hi + chHi + SHA512_K_HI[i]! + wHi[i]! + t1Carry) >>> 0;

      // S0 = rotr(28) ^ rotr(34)[2] ^ rotr(39)[7]
      const S0Hi =
        (((aHi >>> 28) | (aLo << 4)) ^
          ((aLo >>> 2) | (aHi << 30)) ^
          ((aLo >>> 7) | (aHi << 25))) >>>
        0;
      const S0Lo =
        (((aLo >>> 28) | (aHi << 4)) ^
          ((aHi >>> 2) | (aLo << 30)) ^
          ((aHi >>> 7) | (aLo << 25))) >>>
        0;

      const majHi = ((aHi & bHi) ^ (aHi & cHi) ^ (bHi & cHi)) >>> 0;
      const majLo = ((aLo & bLo) ^ (aLo & cLo) ^ (bLo & cLo)) >>> 0;

      const t2LoSum = S0Lo + majLo;
      const t2Carry = t2LoSum > 0xffffffff ? 1 : 0;
      const t2Lo = t2LoSum >>> 0;
      const t2Hi = (S0Hi + majHi + t2Carry) >>> 0;

      hHi = gHi; hLo = gLo;
      gHi = fHi; gLo = fLo;
      fHi = eHi; fLo = eLo;

      const nextELo = dLo + t1Lo;
      eLo = nextELo >>> 0;
      eHi = (dHi + t1Hi + (nextELo > 0xffffffff ? 1 : 0)) >>> 0;

      dHi = cHi; dLo = cLo;
      cHi = bHi; cLo = bLo;
      bHi = aHi; bLo = aLo;

      const nextALo = t1Lo + t2Lo;
      aLo = nextALo >>> 0;
      aHi = (t1Hi + t2Hi + (nextALo > 0xffffffff ? 1 : 0)) >>> 0;
    }

    const addState = (idx: number, xHi: number, xLo: number) => {
      const loSum = (this.sLo[idx]! >>> 0) + (xLo >>> 0);
      this.sLo[idx] = loSum >>> 0;
      this.sHi[idx] = (this.sHi[idx]! + xHi + (loSum > 0xffffffff ? 1 : 0)) >>> 0;
    };
    addState(0, aHi, aLo);
    addState(1, bHi, bLo);
    addState(2, cHi, cLo);
    addState(3, dHi, dLo);
    addState(4, eHi, eLo);
    addState(5, fHi, fLo);
    addState(6, gHi, gLo);
    addState(7, hHi, hLo);
  }

  update(chunk: Uint8Array): void {
    const nextLo = this.totalBytesLo + chunk.length;
    if (nextLo > 0xffffffff) {
      this.totalBytesHi = (this.totalBytesHi + Math.floor(nextLo / 0x100000000)) >>> 0;
    }
    this.totalBytesLo = nextLo >>> 0;

    let pos = 0;
    if (this.bufLen > 0) {
      const need = 128 - this.bufLen;
      const take = Math.min(need, chunk.length);
      this.buffer.set(chunk.subarray(0, take), this.bufLen);
      this.bufLen += take;
      pos += take;
      if (this.bufLen === 128) {
        this.compressBlock(this.buffer, 0);
        this.bufLen = 0;
      }
    }

    while (pos + 128 <= chunk.length) {
      this.compressBlock(chunk, pos);
      pos += 128;
    }

    if (pos < chunk.length) {
      this.buffer.set(chunk.subarray(pos), 0);
      this.bufLen = chunk.length - pos;
    }
  }

  digestHex(): string {
    const padLen = this.bufLen < 112 ? 112 - this.bufLen : 240 - this.bufLen;
    const finalBuf = new Uint8Array(this.bufLen + padLen + 16);
    finalBuf.set(this.buffer.subarray(0, this.bufLen), 0);
    finalBuf[this.bufLen] = 0x80;

    const view = new DataView(finalBuf.buffer);
    const bitLo = (this.totalBytesLo << 3) >>> 0;
    const bitHi = ((this.totalBytesHi << 3) | (this.totalBytesLo >>> 29)) >>> 0;
    const bitHigh64 = this.totalBytesHi >>> 29;
    view.setUint32(finalBuf.length - 16, 0, false);
    view.setUint32(finalBuf.length - 12, bitHigh64, false);
    view.setUint32(finalBuf.length - 8, bitHi, false);
    view.setUint32(finalBuf.length - 4, bitLo, false);

    for (let i = 0; i < finalBuf.length; i += 128) {
      this.compressBlock(finalBuf, i);
    }

    let out = '';
    for (let i = 0; i < 8; i++) {
      out +=
        (this.sHi[i]! >>> 0).toString(16).padStart(8, '0') +
        (this.sLo[i]! >>> 0).toString(16).padStart(8, '0');
    }
    return out;
  }
}

export const HASH_CHUNK_BYTES = 1024 * 1024; // 1 MB bounded slices

/**
 * Computes incremental SHA-256 and SHA-512 over any Blob/File in 1 MB chunks,
 * yielding cleanly between slices for pause/cancel/responsiveness.
 */
export async function computeStreamingChecksums(params: {
  file: Blob;
  signal?: AbortSignal;
  waitIfPaused?: () => Promise<void>;
  onProgress?: (pct: number, bytesProcessed: number, totalBytes: number) => void;
}): Promise<{ sha256: string; sha512: string; bytesHashed: number; durationMs: number }> {
  const { file, signal, waitIfPaused, onProgress } = params;
  const startedAt = performance.now();
  const sha256 = new StreamingSha256();
  const sha512 = new StreamingSha512();

  const total = file.size;
  let offset = 0;

  if (total === 0) {
    onProgress?.(100, 0, 0);
    return {
      sha256: sha256.digestHex(),
      sha512: sha512.digestHex(),
      bytesHashed: 0,
      durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
    };
  }

  while (offset < total) {
    if (signal?.aborted) {
      throw new Error('Checksum calculation cancelled');
    }
    if (waitIfPaused) {
      await waitIfPaused();
      if (signal?.aborted) {
        throw new Error('Checksum calculation cancelled');
      }
    }

    const end = Math.min(total, offset + HASH_CHUNK_BYTES);
    const buf = new Uint8Array(await file.slice(offset, end).arrayBuffer());
    sha256.update(buf);
    sha512.update(buf);
    offset = end;

    const pct = total > 0 ? Math.min(99, Math.round((offset / total) * 100)) : 99;
    onProgress?.(pct, offset, total);
    await new Promise(resolve => setTimeout(resolve, 0));
  }

  const result = {
    sha256: sha256.digestHex(),
    sha512: sha512.digestHex(),
    bytesHashed: total,
    durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
  };
  onProgress?.(100, total, total);
  return result;
}
