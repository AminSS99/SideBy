import { useEffect, useState } from "react";
import { findEntity } from "@/lib/entities/catalog";
import { cn } from "@/lib/utils";

const HUES = [38, 18, 160, 200, 262, 330];

/** Simple Icons draws black marks; these read badly on the dark UI. */
const logoUrl = (slug: string) => `https://cdn.simpleicons.org/${slug}/f6f4ee`;

/**
 * A recognised brand's logo, otherwise a lettered tile. Only catalog entries get
 * a logo, so a name is never shown with someone else's mark.
 */
export function EntityMark({ name, className }: { name: string; className?: string }) {
  const icon = findEntity(name)?.icon;
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [icon]);

  const letter = name.trim().charAt(0).toLocaleUpperCase() || "?";
  const hue = HUES[[...name.toLocaleLowerCase()].reduce((sum, ch) => sum + ch.codePointAt(0)!, 0) % HUES.length];

  return (
    <span
      aria-hidden="true"
      className={cn("grid h-7 w-7 shrink-0 place-items-center overflow-hidden rounded-lg border border-white/10 text-[11px] font-bold", className)}
      style={{ backgroundColor: `hsl(${hue} 45% 16%)`, color: `hsl(${hue} 80% 76%)` }}
    >
      {icon && !failed ? (
        <img
          src={logoUrl(icon)}
          alt=""
          width={16}
          height={16}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          className="h-4 w-4 object-contain"
          onError={() => setFailed(true)}
        />
      ) : (
        letter
      )}
    </span>
  );
}
