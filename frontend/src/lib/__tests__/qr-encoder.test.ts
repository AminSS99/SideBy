import { describe, expect, it } from "vitest";
import { encodeQrCode } from "../qr-encoder";

function assertFinderAt(modules: boolean[][], topRow: number, leftCol: number) {
  for (let r = 0; r < 7; r += 1) {
    for (let c = 0; c < 7; c += 1) {
      const dist = Math.max(Math.abs(r - 3), Math.abs(c - 3));
      const expectedDark = dist === 3 || dist <= 1;
      expect(modules[topRow + r][leftCol + c]).toBe(expectedDark);
    }
  }
}

describe("Pure TypeScript QR encoder", () => {
  it("encodes short URLs into standard 21..57 module square matrices with valid finder patterns", () => {
    const shortQr = encodeQrCode("https://sideby.ink");
    expect(shortQr.size).toBe(shortQr.modules.length);
    expect(shortQr.size).toBe(25); // 18 bytes in ECC-M fits in Version 2 (25x25)
    assertFinderAt(shortQr.modules, 0, 0);
    assertFinderAt(shortQr.modules, 0, shortQr.size - 7);
    assertFinderAt(shortQr.modules, shortQr.size - 7, 0);
  });

  it("encodes full authenticated handoff Universal Links cleanly", () => {
    const url = "https://sideby.ink/handoff/11111111-1111-4111-8111-111111111111.abcDEF_0123456789xyzABC";
    const qr = encodeQrCode(url);
    expect(qr.version).toBeGreaterThanOrEqual(5);
    expect(qr.size).toBe(qr.version * 4 + 17);
    assertFinderAt(qr.modules, 0, 0);
    assertFinderAt(qr.modules, 0, qr.size - 7);
    assertFinderAt(qr.modules, qr.size - 7, 0);
    // Timing pattern alternates
    for (let i = 8; i < qr.size - 8; i += 1) {
      expect(qr.modules[6][i]).toBe(i % 2 === 0);
      expect(qr.modules[i][6]).toBe(i % 2 === 0);
    }
  });

  it("rejects oversized payloads", () => {
    expect(() => encodeQrCode("x".repeat(500))).toThrow();
  });
});
