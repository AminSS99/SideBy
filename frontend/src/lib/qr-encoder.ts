/**
 * Pure TypeScript QR Code generator (Byte mode, ECC Level M, Versions 1–10).
 * Zero external runtime dependencies; deterministic ISO/IEC 18004 output.
 */

export interface QrMatrix {
  version: number;
  size: number;
  modules: boolean[][];
}

interface VersionSpec {
  version: number;
  totalDataBytes: number;
  ecPerBlock: number;
  group1Blocks: number;
  group1DataBytes: number;
  group2Blocks: number;
  group2DataBytes: number;
  align: readonly number[];
}

// ISO/IEC 18004 ECC Level M table for versions 1–10
const VERSION_SPECS: readonly VersionSpec[] = [
  { version: 1, totalDataBytes: 16, ecPerBlock: 10, group1Blocks: 1, group1DataBytes: 16, group2Blocks: 0, group2DataBytes: 0, align: [] },
  { version: 2, totalDataBytes: 28, ecPerBlock: 16, group1Blocks: 1, group1DataBytes: 28, group2Blocks: 0, group2DataBytes: 0, align: [6, 18] },
  { version: 3, totalDataBytes: 44, ecPerBlock: 26, group1Blocks: 1, group1DataBytes: 44, group2Blocks: 0, group2DataBytes: 0, align: [6, 22] },
  { version: 4, totalDataBytes: 64, ecPerBlock: 18, group1Blocks: 2, group1DataBytes: 32, group2Blocks: 0, group2DataBytes: 0, align: [6, 26] },
  { version: 5, totalDataBytes: 86, ecPerBlock: 24, group1Blocks: 2, group1DataBytes: 43, group2Blocks: 0, group2DataBytes: 0, align: [6, 30] },
  { version: 6, totalDataBytes: 108, ecPerBlock: 16, group1Blocks: 4, group1DataBytes: 27, group2Blocks: 0, group2DataBytes: 0, align: [6, 34] },
  { version: 7, totalDataBytes: 124, ecPerBlock: 18, group1Blocks: 4, group1DataBytes: 31, group2Blocks: 0, group2DataBytes: 0, align: [6, 22, 38] },
  { version: 8, totalDataBytes: 154, ecPerBlock: 22, group1Blocks: 2, group1DataBytes: 38, group2Blocks: 2, group2DataBytes: 39, align: [6, 24, 42] },
  { version: 9, totalDataBytes: 182, ecPerBlock: 22, group1Blocks: 3, group1DataBytes: 36, group2Blocks: 2, group2DataBytes: 37, align: [6, 26, 46] },
  { version: 10, totalDataBytes: 216, ecPerBlock: 26, group1Blocks: 4, group1DataBytes: 43, group2Blocks: 1, group2DataBytes: 44, align: [6, 28, 50] },
];

// GF(256) with primitive polynomial 0x11D
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i += 1) {
    const next = new Uint8Array(poly.length + 1);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsComputeRemainder(data: Uint8Array, ecCount: number): Uint8Array {
  const gen = rsGeneratorPoly(ecCount);
  const res = new Uint8Array(ecCount);
  for (let i = 0; i < data.length; i += 1) {
    const factor = data[i] ^ res[0];
    res.copyWithin(0, 1);
    res[ecCount - 1] = 0;
    for (let j = 0; j < ecCount; j += 1) {
      res[j] ^= gfMul(gen[j + 1], factor);
    }
  }
  return res;
}

function appendBits(buffer: number[], value: number, bitCount: number) {
  for (let i = bitCount - 1; i >= 0; i -= 1) {
    buffer.push((value >>> i) & 1);
  }
}

function buildCodewords(bytes: Uint8Array, spec: VersionSpec): Uint8Array {
  const countBits = spec.version <= 9 ? 8 : 16;
  const capacityBits = spec.totalDataBytes * 8;
  const bits: number[] = [];

  // Byte mode indicator (0100)
  appendBits(bits, 0b0100, 4);
  appendBits(bits, bytes.length, countBits);
  for (const byte of bytes) {
    appendBits(bits, byte, 8);
  }

  // Terminator (up to 4 zero bits)
  const terminator = Math.min(4, capacityBits - bits.length);
  appendBits(bits, 0, terminator);

  // Byte-align
  while (bits.length % 8 !== 0) bits.push(0);

  const dataBytes = new Uint8Array(spec.totalDataBytes);
  const writtenBytes = bits.length / 8;
  for (let i = 0; i < writtenBytes; i += 1) {
    let val = 0;
    for (let b = 0; b < 8; b += 1) {
      val = (val << 1) | bits[i * 8 + b];
    }
    dataBytes[i] = val;
  }

  // Pad bytes alternating 0xEC, 0x11
  for (let i = writtenBytes; i < spec.totalDataBytes; i += 1) {
    dataBytes[i] = (i - writtenBytes) % 2 === 0 ? 0xec : 0x11;
  }

  // Split into RS blocks & interleave
  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  let offset = 0;

  for (let i = 0; i < spec.group1Blocks; i += 1) {
    const slice = dataBytes.subarray(offset, offset + spec.group1DataBytes);
    dataBlocks.push(slice);
    ecBlocks.push(rsComputeRemainder(slice, spec.ecPerBlock));
    offset += spec.group1DataBytes;
  }
  for (let i = 0; i < spec.group2Blocks; i += 1) {
    const slice = dataBytes.subarray(offset, offset + spec.group2DataBytes);
    dataBlocks.push(slice);
    ecBlocks.push(rsComputeRemainder(slice, spec.ecPerBlock));
    offset += spec.group2DataBytes;
  }

  const totalBlocks = dataBlocks.length;
  const maxDataLen = Math.max(spec.group1DataBytes, spec.group2DataBytes);
  const out: number[] = [];

  for (let col = 0; col < maxDataLen; col += 1) {
    for (let b = 0; b < totalBlocks; b += 1) {
      if (col < dataBlocks[b].length) out.push(dataBlocks[b][col]);
    }
  }
  for (let col = 0; col < spec.ecPerBlock; col += 1) {
    for (let b = 0; b < totalBlocks; b += 1) {
      out.push(ecBlocks[b][col]);
    }
  }

  return new Uint8Array(out);
}

function computeFormatBits(mask: number): number {
  // ECC Level M = 00
  const data = (0b00 << 3) | (mask & 7);
  let rem = data << 10;
  for (let i = 4; i >= 0; i -= 1) {
    if ((rem >>> (i + 10)) & 1) rem ^= 0x537 << i;
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function computeVersionBits(version: number): number {
  let rem = version << 12;
  for (let i = 5; i >= 0; i -= 1) {
    if ((rem >>> (i + 12)) & 1) rem ^= 0x1f25 << i;
  }
  return (version << 12) | rem;
}

function drawFinder(modules: boolean[][], isFunction: boolean[][], row: number, col: number) {
  const size = modules.length;
  for (let dr = -1; dr <= 7; dr += 1) {
    for (let dc = -1; dc <= 7; dc += 1) {
      const r = row + dr;
      const c = col + dc;
      if (r < 0 || r >= size || c < 0 || c >= size) continue;
      const dist = Math.max(Math.abs(dr - 3), Math.abs(dc - 3));
      modules[r][c] = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6 && (dist === 3 || dist <= 1);
      isFunction[r][c] = true;
    }
  }
}

function drawAlignment(modules: boolean[][], isFunction: boolean[][], row: number, col: number) {
  for (let dr = -2; dr <= 2; dr += 1) {
    for (let dc = -2; dc <= 2; dc += 1) {
      const dist = Math.max(Math.abs(dr), Math.abs(dc));
      modules[row + dr][col + dc] = dist !== 1;
      isFunction[row + dr][col + dc] = true;
    }
  }
}

function setupFunctionModules(spec: VersionSpec): { modules: boolean[][]; isFunction: boolean[][] } {
  const size = spec.version * 4 + 17;
  const modules = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const isFunction = Array.from({ length: size }, () => Array<boolean>(size).fill(false));

  // Timing patterns
  for (let i = 0; i < size; i += 1) {
    const dark = i % 2 === 0;
    modules[6][i] = dark;
    modules[i][6] = dark;
    isFunction[6][i] = true;
    isFunction[i][6] = true;
  }

  // Three finder patterns + separators
  drawFinder(modules, isFunction, 0, 0);
  drawFinder(modules, isFunction, 0, size - 7);
  drawFinder(modules, isFunction, size - 7, 0);

  // Alignment patterns
  const pos = spec.align;
  for (let i = 0; i < pos.length; i += 1) {
    for (let j = 0; j < pos.length; j += 1) {
      const skipTopLeft = i === 0 && j === 0;
      const skipTopRight = i === 0 && j === pos.length - 1;
      const skipBottomLeft = i === pos.length - 1 && j === 0;
      if (!skipTopLeft && !skipTopRight && !skipBottomLeft) {
        drawAlignment(modules, isFunction, pos[i], pos[j]);
      }
    }
  }

  // Reserve format info & dark module
  for (let i = 0; i <= 8; i += 1) {
    if (i !== 6) {
      isFunction[8][i] = true;
      isFunction[i][8] = true;
    }
  }
  for (let i = 0; i < 8; i += 1) {
    isFunction[8][size - 1 - i] = true;
    isFunction[size - 1 - i][8] = true;
  }
  modules[size - 8][8] = true;
  isFunction[size - 8][8] = true;

  // Version info blocks (versions >= 7)
  if (spec.version >= 7) {
    const bits = computeVersionBits(spec.version);
    for (let i = 0; i < 18; i += 1) {
      const bit = ((bits >>> i) & 1) === 1;
      const a = Math.floor(i / 3);
      const b = size - 11 + (i % 3);
      modules[a][b] = bit;
      modules[b][a] = bit;
      isFunction[a][b] = true;
      isFunction[b][a] = true;
    }
  }

  return { modules, isFunction };
}

function drawFormatInfo(modules: boolean[][], mask: number) {
  const size = modules.length;
  const bits = computeFormatBits(mask);

  // Copy 1: around top-left finder (column 8 top-down for bits 0..6, then row 8 right-to-left for bits 7..14)
  for (let i = 0; i <= 5; i += 1) modules[i][8] = ((bits >>> i) & 1) === 1;
  modules[7][8] = ((bits >>> 6) & 1) === 1;
  modules[8][8] = ((bits >>> 7) & 1) === 1;
  modules[8][7] = ((bits >>> 8) & 1) === 1;
  for (let i = 9; i < 15; i += 1) modules[8][14 - i] = ((bits >>> i) & 1) === 1;

  // Copy 2: top-right row 8 right-to-left for bits 0..7, bottom-left column 8 top-down for bits 8..14
  for (let i = 0; i < 8; i += 1) modules[8][size - 1 - i] = ((bits >>> i) & 1) === 1;
  for (let i = 8; i < 15; i += 1) modules[size - 15 + i][8] = ((bits >>> i) & 1) === 1;
}

function placeCodewords(modules: boolean[][], isFunction: boolean[][], codewords: Uint8Array) {
  const size = modules.length;
  let bitIdx = 0;
  const totalBits = codewords.length * 8;
  let upward = true;

  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert += 1) {
      const r = upward ? size - 1 - vert : vert;
      for (let j = 0; j < 2; j += 1) {
        const c = right - j;
        if (!isFunction[r][c] && bitIdx < totalBits) {
          const byteVal = codewords[bitIdx >>> 3];
          modules[r][c] = ((byteVal >>> (7 - (bitIdx & 7))) & 1) === 1;
          bitIdx += 1;
        }
      }
    }
    upward = !upward;
  }
}

function maskMatches(mask: number, r: number, c: number): boolean {
  switch (mask) {
    case 0: return (r + c) % 2 === 0;
    case 1: return r % 2 === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    default: return false;
  }
}

function applyMask(modules: boolean[][], isFunction: boolean[][], mask: number): boolean[][] {
  return modules.map((row, r) =>
    row.map((val, c) => (isFunction[r][c] ? val : maskMatches(mask, r, c) ? !val : val)),
  );
}

function penaltyScore(modules: boolean[][]): number {
  const size = modules.length;
  let score = 0;

  // Adjacent same-color runs (row + column)
  for (let r = 0; r < size; r += 1) {
    let runColor = modules[r][0];
    let runLen = 1;
    let colColor = modules[0][r];
    let colLen = 1;
    for (let i = 1; i < size; i += 1) {
      if (modules[r][i] === runColor) {
        runLen += 1;
        if (runLen === 5) score += 3;
        else if (runLen > 5) score += 1;
      } else {
        runColor = modules[r][i];
        runLen = 1;
      }
      if (modules[i][r] === colColor) {
        colLen += 1;
        if (colLen === 5) score += 3;
        else if (colLen > 5) score += 1;
      } else {
        colColor = modules[i][r];
        colLen = 1;
      }
    }
  }

  // 2x2 uniform blocks
  for (let r = 0; r < size - 1; r += 1) {
    for (let c = 0; c < size - 1; c += 1) {
      const color = modules[r][c];
      if (color === modules[r][c + 1] && color === modules[r + 1][c] && color === modules[r + 1][c + 1]) {
        score += 3;
      }
    }
  }

  // Dark proportion penalty
  let darkCount = 0;
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if (modules[r][c]) darkCount += 1;
    }
  }
  const pct = (darkCount * 100) / (size * size);
  score += Math.floor(Math.abs(pct - 50) / 5) * 10;

  return score;
}

/**
 * Encode any UTF-8 string (such as a Universal Link) into a QR matrix (ECC Level M).
 */
export function encodeQrCode(text: string): QrMatrix {
  const bytes = new TextEncoder().encode(text);
  const spec = VERSION_SPECS.find((candidate) => {
    const headerBits = 4 + (candidate.version <= 9 ? 8 : 16);
    const totalBits = headerBits + bytes.length * 8;
    return totalBits <= candidate.totalDataBytes * 8;
  });

  if (!spec) {
    throw new Error("Input text exceeds maximum QR payload length.");
  }

  const codewords = buildCodewords(bytes, spec);
  const { modules: base, isFunction } = setupFunctionModules(spec);
  placeCodewords(base, isFunction, codewords);

  let bestMask = 0;
  let bestModules = base;
  let bestScore = Number.POSITIVE_INFINITY;

  for (let mask = 0; mask < 8; mask += 1) {
    const candidate = applyMask(base, isFunction, mask);
    drawFormatInfo(candidate, mask);
    const score = penaltyScore(candidate);
    if (score < bestScore) {
      bestScore = score;
      bestMask = mask;
      bestModules = candidate;
    }
  }

  // Unused in return value, kept explicit for clarity
  void bestMask;

  return {
    version: spec.version,
    size: bestModules.length,
    modules: bestModules,
  };
}
