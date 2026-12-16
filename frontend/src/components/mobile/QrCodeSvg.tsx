import { useMemo } from "react";
import { encodeQrCode } from "@/lib/qr-encoder";

interface QrCodeSvgProps {
  value: string;
  size?: number;
  label: string;
  className?: string;
}

/**
 * High-contrast scannable QR code rendered as crisp SVG (dark modules on warm
 * ivory background inside an obsidian frame) so iPhone Camera locks on immediately.
 */
export function QrCodeSvg({ value, size = 216, label, className }: QrCodeSvgProps) {
  const matrix = useMemo(() => encodeQrCode(value), [value]);
  const quiet = 3;
  const total = matrix.size + quiet * 2;

  const rects = useMemo(() => {
    const out: string[] = [];
    for (let r = 0; r < matrix.size; r += 1) {
      let runStart = -1;
      for (let c = 0; c <= matrix.size; c += 1) {
        const dark = c < matrix.size && matrix.modules[r][c];
        if (dark && runStart === -1) {
          runStart = c;
        } else if (!dark && runStart !== -1) {
          const width = c - runStart;
          out.push(`M${runStart + quiet},${r + quiet}h${width}v1h-${width}z`);
          runStart = -1;
        }
      }
    }
    return out.join("");
  }, [matrix]);

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${total} ${total}`}
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
      className={className}
    >
      <rect width={total} height={total} rx={2.5} fill="#fffaf1" />
      <path d={rects} fill="#0b0a09" />
    </svg>
  );
}
