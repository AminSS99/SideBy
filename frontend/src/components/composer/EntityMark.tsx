import { useEffect, useState } from "react";
import { logoSrc } from "@/lib/logos";
import { cn } from "@/lib/utils";

const HUES = [38, 18, 160, 200, 262, 330];

/** A white mark disappears on a light tile, so the tile follows the image. */
function isPale(image: HTMLImageElement): boolean {
  try {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 16;
    const context = canvas.getContext("2d");
    if (!context) return false;
    context.drawImage(image, 0, 0, 16, 16);
    const { data } = context.getImageData(0, 0, 16, 16);
    let light = 0;
    let visible = 0;
    let clear = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 128) {
        clear++;
        continue;
      }
      visible++;
      if (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2] > 225) light++;
    }
    // A white square with a dark mark on it is opaque all over and needs no help.
    return clear > 20 && visible > 0 && light / visible > 0.85;
  } catch {
    return false;
  }
}

/** Waits until typing stops, so half a name is never looked up. */
function useSettled(value: string, delay: number): string {
  const [settled, setSettled] = useState(delay ? "" : value);
  useEffect(() => {
    if (!delay) return setSettled(value);
    const timer = window.setTimeout(() => setSettled(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return delay ? settled : value;
}

/**
 * The verified logo of whatever is being compared, over a lettered tile that
 * stays when there is none. `other` is the option opposite, which tells an
 * ambiguous name apart.
 */
export function EntityMark({ name, other, settle = 0, className }: { name: string; other?: string; settle?: number; className?: string }) {
  const looked = useSettled(name, settle);
  const src = looked.trim().length > 1 && looked === name ? logoSrc(looked, other) : null;
  const [state, setState] = useState<{ src: string; status: "shown" | "pale" | "failed" } | null>(null);
  const status = src && state?.src === src ? state.status : null;
  const shown = status === "shown" || status === "pale";

  const letter = name.trim().charAt(0).toLocaleUpperCase() || "?";
  const hue = HUES[[...name.toLocaleLowerCase()].reduce((sum, ch) => sum + ch.codePointAt(0)!, 0) % HUES.length];

  return (
    <span
      aria-hidden="true"
      className={cn("relative grid h-7 w-7 shrink-0 place-items-center overflow-hidden rounded-lg border border-white/10 text-[11px] font-bold", className)}
      style={
        shown
          ? { backgroundColor: status === "pale" ? "#171412" : "#f6f4ee" }
          : { backgroundColor: `hsl(${hue} 45% 16%)`, color: `hsl(${hue} 80% 76%)` }
      }
    >
      {!shown && letter}
      {src && status !== "failed" && (
        <img
          key={src}
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          className={cn("absolute inset-0 h-full w-full object-contain p-[12%] transition-opacity duration-300", shown ? "opacity-100" : "opacity-0")}
          onLoad={(event) => setState({ src, status: isPale(event.currentTarget) ? "pale" : "shown" })}
          onError={() => setState({ src, status: "failed" })}
        />
      )}
    </span>
  );
}
