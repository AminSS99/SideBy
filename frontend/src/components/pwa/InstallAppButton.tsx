import { useT } from "@/i18n";
import { Download, Smartphone } from "@/components/icons";
import { useInstallPrompt } from "@/hooks/useInstallPrompt";
import { IosInstallGuideModal } from "@/components/pwa/IosInstallGuideModal";
import { LiquidMetalButton } from "@/components/ui/liquid-metal-button";

/**
 * "Install SideBy" button:
 * - Triggers native browser install prompt when available (Chrome, Edge, Android).
 * - Opens clear, verified iOS Safari "Add to Home Screen" instructions on iPhones/iPads.
 * - Hides automatically when already running in standalone PWA mode.
 */
export function InstallAppButton() {
  const t = useT();
  const {
    canInstall,
    canInstallManual,
    isPrompting,
    promptInstall,
    showManualGuide,
    setShowManualGuide,
  } = useInstallPrompt();

  if (!canInstall && !canInstallManual) return null;

  return (
    <>
      <LiquidMetalButton
        mode="webgl"
        tint="sideby"
        loading={isPrompting}
        onClick={() => void promptInstall()}
        aria-label={t("exp.x.install.button")}
        icon={
          canInstallManual ? (
            <Smartphone className="h-4 w-4" />
          ) : (
            <Download className="h-4 w-4" />
          )
        }
        className="text-xs font-bold uppercase tracking-widest"
      >
        {t("exp.x.install.button")}
      </LiquidMetalButton>

      <IosInstallGuideModal
        open={showManualGuide}
        onClose={() => setShowManualGuide(false)}
      />
    </>
  );
}
