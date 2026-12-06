import { BorderBeam as PackageBorderBeam } from "border-beam";
import type {
  BorderBeamProps,
  BorderBeamSize,
  BorderBeamTheme,
  BorderBeamColorVariant,
} from "border-beam";
import { cn } from "@/lib/utils";
import { SvgBorderBeam } from "@/components/ui/svg-border-beam";

export type {
  BorderBeamProps,
  BorderBeamSize,
  BorderBeamTheme,
  BorderBeamColorVariant,
};

/**
 * Every browser on iOS, and Safari on macOS, runs WebKit. The package's CSS
 * (mask-composite and friends) crashes WebKit during accessibility-tree
 * evaluation on some pages (reproduced on /pricing), so those engines get the
 * SVG stroke beam instead.
 */
function isWebKitEngine() {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  if (/CriOS|FxiOS|EdgiOS/.test(ua)) return true;
  return /AppleWebKit/.test(ua) && !/(Chrome|Chromium|Edg|OPR|Android)\//i.test(ua);
}

const WEBKIT = isWebKitEngine();

const GOLD = { from: "#facc15", to: "#fde047" };

/**
 * Animated border beam. Wraps its child and draws a rotating glow around it.
 * SideBy uses the `gold` variant to stay in the black / gray / yellow palette.
 * Chromium and Firefox use the `border-beam` package; WebKit gets a safe SVG beam.
 */
export function BorderBeam({ children, className, style, duration, strength = 1, ...rest }: BorderBeamProps) {
  if (WEBKIT) {
    return (
      <div className={cn("relative", className)} style={style}>
        {children}
        <SvgBorderBeam colorFrom={GOLD.from} colorTo={GOLD.to} duration={Math.max(6, (duration ?? 2) * 3)} />
      </div>
    );
  }
  return (
    <PackageBorderBeam className={className} style={style} duration={duration} strength={strength} {...rest}>
      {children}
    </PackageBorderBeam>
  );
}

export default BorderBeam;
