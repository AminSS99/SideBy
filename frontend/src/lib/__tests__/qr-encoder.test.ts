import { describe, expect, it } from "vitest";
import { encodeQrCode, type QrMatrix } from "../qr-encoder";

const DECODER_VERSION_SPECS = [
  { version: 1, totalDataBytes: 16, ecPerBlock: 10, g1: 1, g1Data: 16, g2: 0, g2Data: 0, align: [] as number[] },
  { version: 2, totalDataBytes: 28, ecPerBlock: 16, g1: 1, g1Data: 28, g2: 0, g2Data: 0, align: [6, 18] },
  { version: 3, totalDataBytes: 44, ecPerBlock: 26, g1: 1, g1Data: 44, g2: 0, g2Data: 0, align: [6, 22] },
  { version: 4, totalDataBytes: 64, ecPerBlock: 18, g1: 2, g1Data: 32, g2: 0, g2Data: 0, align: [6, 26] },
  { version: 5, totalDataBytes: 86, ecPerBlock: 24, g1: 2, g1Data: 43, g2: 0, g2Data: 0, align: [6, 30] },
  { version: 6, totalDataBytes: 108, ecPerBlock: 16, g1: 4, g1Data: 27, g2: 0, g2Data: 0, align: [6, 34] },
  { version: 7, totalDataBytes: 124, ecPerBlock: 18, g1: 4, g1Data: 31, g2: 0, g2Data: 0, align: [6, 22, 38] },
  { version: 8, totalDataBytes: 154, ecPerBlock: 22, g1: 2, g1Data: 38, g2: 2, g2Data: 39, align: [6, 24, 42] },
  { version: 9, totalDataBytes: 182, ecPerBlock: 22, g1: 3, g1Data: 36, g2: 2, g2Data: 37, align: [6, 26, 46] },
  { version: 10, totalDataBytes: 216, ecPerBlock: 26, g1: 4, g1Data: 43, g2: 1, g2Data: 44, align: [6, 28, 50] },
] as const;

const DEC_GF_EXP = new Uint8Array(512);
const DEC_GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    DEC_GF_EXP[i] = x;
    DEC_GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) DEC_GF_EXP[i] = DEC_GF_EXP[i - 255];
})();

function bchRemainder(value: number, poly: number, polyDeg: number): number {
  let rem = value;
  for (let bit = 17; bit >= polyDeg; bit -= 1) {
    if ((rem >>> bit) & 1) {
      rem ^= poly << (bit - polyDeg);
    }
  }
  return rem;
}

function assertFinderAt(modules: boolean[][], topRow: number, leftCol: number) {
  for (let r = 0; r < 7; r += 1) {
    for (let c = 0; c < 7; c += 1) {
      const dist = Math.max(Math.abs(r - 3), Math.abs(c - 3));
      const expectedDark = dist === 3 || dist <= 1;
      expect(modules[topRow + r][leftCol + c]).toBe(expectedDark);
    }
  }
}

/**
 * Independent standard ISO/IEC 18004 QR decoder (strict zero-syndrome check).
 * Reads Copy 1 and Copy 2 format bits in standard coordinates, validates BCH,
 * verifies mask matches data, de-interleaves RS blocks, checks zero RS syndrome,
 * and decodes Byte-mode UTF-8 payload.
 */
function decodeStandardQr(qr: QrMatrix): { text: string; mask: number; eccLevel: number } {
  const { modules, size, version } = qr;
  const spec = DECODER_VERSION_SPECS.find((s) => s.version === version);
  if (!spec) throw new Error(`Unsupported version ${version}`);
  expect(size).toBe(version * 4 + 17);

  // Standard dark module at (size - 8, 8)
  expect(modules[size - 8][8]).toBe(true);

  // Read Format Info Copy 1: LSB (bit 0) -> (0,8)..(5,8),(7,8),(8,8),(8,7),(8,5)..(8,0) MSB (bit 14)
  let rawCopy1 = 0;
  for (let i = 0; i <= 5; i += 1) if (modules[i][8]) rawCopy1 |= 1 << i;
  if (modules[7][8]) rawCopy1 |= 1 << 6;
  if (modules[8][8]) rawCopy1 |= 1 << 7;
  if (modules[8][7]) rawCopy1 |= 1 << 8;
  for (let i = 9; i < 15; i += 1) if (modules[8][14 - i]) rawCopy1 |= 1 << i;

  // Read Format Info Copy 2: LSB (bit 0) -> (8, size-1)..(8, size-8), (size-7, 8)..(size-1, 8) MSB (bit 14)
  let rawCopy2 = 0;
  for (let i = 0; i < 8; i += 1) if (modules[8][size - 1 - i]) rawCopy2 |= 1 << i;
  for (let i = 8; i < 15; i += 1) if (modules[size - 15 + i][8]) rawCopy2 |= 1 << i;

  expect(rawCopy1).toBe(rawCopy2);
  const unmaskedFormat = rawCopy1 ^ 0x5412;
  expect(bchRemainder(unmaskedFormat, 0x537, 10)).toBe(0);

  const eccLevel = (unmaskedFormat >>> 13) & 0b11;
  const mask = (unmaskedFormat >>> 10) & 0b111;
  expect(eccLevel).toBe(0b00); // ECC Level M = 00

  // Verify Version Info blocks for versions >= 7
  if (version >= 7) {
    let ver1 = 0;
    let ver2 = 0;
    for (let i = 0; i < 18; i += 1) {
      const a = Math.floor(i / 3);
      const b = size - 11 + (i % 3);
      if (modules[a][b]) ver1 |= 1 << i;
      if (modules[b][a]) ver2 |= 1 << i;
    }
    expect(ver1).toBe(ver2);
    expect(bchRemainder(ver1, 0x1f25, 12)).toBe(0);
    expect(ver1 >>> 12).toBe(version);
  }

  // Reconstruct function-module matrix
  const isFn = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const markRect = (r0: number, c0: number, h: number, w: number) => {
    for (let r = r0; r < r0 + h; r += 1) {
      for (let c = c0; c < c0 + w; c += 1) {
        if (r >= 0 && r < size && c >= 0 && c < size) isFn[r][c] = true;
      }
    }
  };
  markRect(0, 0, 9, 9);
  markRect(0, size - 8, 9, 8);
  markRect(size - 8, 0, 8, 9);
  for (let i = 0; i < size; i += 1) {
    isFn[6][i] = true;
    isFn[i][6] = true;
  }
  for (let i = 0; i < spec.align.length; i += 1) {
    for (let j = 0; j < spec.align.length; j += 1) {
      const skip =
        (i === 0 && j === 0) ||
        (i === 0 && j === spec.align.length - 1) ||
        (i === spec.align.length - 1 && j === 0);
      if (!skip) markRect(spec.align[i] - 2, spec.align[j] - 2, 5, 5);
    }
  }
  if (version >= 7) {
    markRect(0, size - 11, 6, 3);
    markRect(size - 11, 0, 3, 6);
  }

  const maskBit = (r: number, c: number) => {
    switch (mask) {
      case 0: return (r + c) % 2 === 0;
      case 1: return r % 2 === 0;
      case 2: return c % 3 === 0;
      case 3: return (r + c) % 3 === 0;
      case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
      case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
      case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
      case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
      default: throw new Error(`Bad mask ${mask}`);
    }
  };

  // Extract bits in standard zigzag order
  const rawBits: number[] = [];
  let upward = true;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert += 1) {
      const r = upward ? size - 1 - vert : vert;
      for (let j = 0; j < 2; j += 1) {
        const c = right - j;
        if (!isFn[r][c]) {
          const val = modules[r][c] !== maskBit(r, c);
          rawBits.push(val ? 1 : 0);
        }
      }
    }
    upward = !upward;
  }

  const totalCodewords = spec.totalDataBytes + (spec.g1 + spec.g2) * spec.ecPerBlock;
  const codewords = new Uint8Array(totalCodewords);
  for (let i = 0; i < totalCodewords; i += 1) {
    let b = 0;
    for (let k = 0; k < 8; k += 1) b = (b << 1) | rawBits[i * 8 + k];
    codewords[i] = b;
  }

  // De-interleave data and EC blocks
  const blockLengths = [
    ...Array<number>(spec.g1).fill(spec.g1Data),
    ...Array<number>(spec.g2).fill(spec.g2Data),
  ];
  const dataBlocks = blockLengths.map((len) => new Uint8Array(len));
  const ecBlocks = blockLengths.map(() => new Uint8Array(spec.ecPerBlock));
  let ptr = 0;
  const maxData = Math.max(spec.g1Data, spec.g2Data);
  for (let col = 0; col < maxData; col += 1) {
    for (let b = 0; b < blockLengths.length; b += 1) {
      if (col < blockLengths[b]) dataBlocks[b][col] = codewords[ptr++];
    }
  }
  for (let col = 0; col < spec.ecPerBlock; col += 1) {
    for (let b = 0; b < blockLengths.length; b += 1) {
      ecBlocks[b][col] = codewords[ptr++];
    }
  }
  expect(ptr).toBe(totalCodewords);

  // Verify Reed-Solomon zero syndrome on every block
  for (let b = 0; b < blockLengths.length; b += 1) {
    const fullBlock = new Uint8Array(dataBlocks[b].length + spec.ecPerBlock);
    fullBlock.set(dataBlocks[b], 0);
    fullBlock.set(ecBlocks[b], dataBlocks[b].length);
    for (let root = 0; root < spec.ecPerBlock; root += 1) {
      const alphaRoot = DEC_GF_EXP[root];
      let syndrome = 0;
      for (const byte of fullBlock) {
        syndrome = syndrome === 0 ? 0 : DEC_GF_EXP[DEC_GF_LOG[syndrome] + DEC_GF_LOG[alphaRoot]];
        syndrome ^= byte;
      }
      expect(syndrome).toBe(0);
    }
  }

  // Reconstruct data bitstream and decode Byte mode
  const dataStream: number[] = [];
  for (const blk of dataBlocks) {
    for (const byte of blk) {
      for (let bit = 7; bit >= 0; bit -= 1) dataStream.push((byte >>> bit) & 1);
    }
  }
  const readBits = (offset: number, count: number) => {
    let v = 0;
    for (let i = 0; i < count; i += 1) v = (v << 1) | dataStream[offset + i];
    return v;
  };
  const mode = readBits(0, 4);
  expect(mode).toBe(0b0100);
  const countBits = version <= 9 ? 8 : 16;
  const byteLen = readBits(4, countBits);
  const payload = new Uint8Array(byteLen);
  for (let i = 0; i < byteLen; i += 1) {
    payload[i] = readBits(4 + countBits + i * 8, 8);
  }
  return {
    text: new TextDecoder().decode(payload),
    mask,
    eccLevel,
  };
}

describe("Pure TypeScript QR encoder", () => {
  it("encodes short URLs with valid standard format info and round-trips through an ISO/IEC 18004 decoder", () => {
    const input = "https://sideby.ink";
    const qr = encodeQrCode(input);
    expect(qr.size).toBe(25); // 18 bytes in ECC-M fits in Version 2 (25x25)
    assertFinderAt(qr.modules, 0, 0);
    assertFinderAt(qr.modules, 0, qr.size - 7);
    assertFinderAt(qr.modules, qr.size - 7, 0);

    const decoded = decodeStandardQr(qr);
    expect(decoded.text).toBe(input);
  });

  it("encodes full authenticated handoff Universal Links cleanly and round-trips identically", () => {
    const url = "https://sideby.ink/handoff/11111111-1111-4111-8111-111111111111.abcDEF_0123456789xyzABC";
    const qr = encodeQrCode(url);
    expect(qr.version).toBeGreaterThanOrEqual(5);
    expect(qr.size).toBe(qr.version * 4 + 17);
    assertFinderAt(qr.modules, 0, 0);
    assertFinderAt(qr.modules, 0, qr.size - 7);
    assertFinderAt(qr.modules, qr.size - 7, 0);
    for (let i = 8; i < qr.size - 8; i += 1) {
      expect(qr.modules[6][i]).toBe(i % 2 === 0);
      expect(qr.modules[i][6]).toBe(i % 2 === 0);
    }

    const decoded = decodeStandardQr(qr);
    expect(decoded.text).toBe(url);
  });

  it("encodes Version 7+ payloads with valid version info blocks and multi-block RS interleaving", () => {
    const url = `https://sideby.ink/handoff/${"a".repeat(90)}`;
    const qr = encodeQrCode(url);
    expect(qr.version).toBeGreaterThanOrEqual(7);
    const decoded = decodeStandardQr(qr);
    expect(decoded.text).toBe(url);
  });

  it("rejects oversized payloads", () => {
    expect(() => encodeQrCode("x".repeat(500))).toThrow();
  });
});
