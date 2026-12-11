import { useState } from "react";
import { cn } from "@/lib/utils";
import type { DiscoveryEntity } from "@/lib/discoveries";

type Size = "sm" | "lg";

const TILE: Record<Size, string> = {
  sm: "h-9 w-9 rounded-lg text-[10px]",
  lg: "h-16 w-16 rounded-2xl text-sm sm:h-24 sm:w-24 sm:rounded-3xl sm:text-lg",
};

function EntityTile({ entity, size, className }: { entity: DiscoveryEntity; size: Size; className?: string }) {
  const [failed, setFailed] = useState<"image" | "logo" | null>(null);
  const showImage = entity.imageUrl !== null && failed === null;
  const showLogo = !showImage && entity.logoUrl !== null && failed !== "logo";
  const pixels = size === "sm" ? 36 : 96;

  return (
    <span
      data-discovery-tile
      className={cn(
        "relative grid shrink-0 place-items-center overflow-hidden border border-white/15 font-bold text-[#fdfbf7] shadow-[0_10px_30px_-12px_rgba(0,0,0,0.9)]",
        TILE[size],
        className,
      )}
      style={{ background: `linear-gradient(145deg, ${entity.hex}55, #0c0b0a 78%)` }}
    >
      {showImage ? (
        <img
          src={entity.imageUrl ?? undefined}
          alt=""
          width={pixels}
          height={pixels}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed("image")}
          className="h-full w-full object-cover"
        />
      ) : showLogo ? (
        <img
          src={entity.logoUrl ?? undefined}
          alt=""
          width={pixels}
          height={pixels}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed("logo")}
          className="h-full w-full bg-white/[0.06] object-contain p-2"
        />
      ) : (
        <span aria-hidden="true" className="tracking-wide">
          {entity.mark}
        </span>
      )}
    </span>
  );
}

/**
 * The two compared things, side by side. Real product images where the
 * comparison has them, then the entity logo, then a tinted monogram.
 * Decorative: the title and body already name both entities.
 */
export function DiscoveryVisual({
  a,
  b,
  size = "lg",
  className,
}: {
  a: DiscoveryEntity;
  b: DiscoveryEntity;
  size?: Size;
  className?: string;
}) {
  return (
    <span aria-hidden="true" className={cn("relative inline-flex items-center", className)}>
      <EntityTile entity={a} size={size} className="-rotate-3" />
      <span
        className={cn(
          "relative z-10 grid place-items-center rounded-full border border-[#ff8a3d]/50 bg-[#120c07] font-bold uppercase tracking-[0.1em] text-[#ff9a55]",
          size === "sm" ? "-mx-2 h-5 w-5 text-[7px]" : "-mx-3 h-7 w-7 text-[9px] sm:-mx-4 sm:h-9 sm:w-9 sm:text-[10px]",
        )}
      >
        vs
      </span>
      <EntityTile entity={b} size={size} className="rotate-3" />
    </span>
  );
}
