import { useState } from "react";
import { toast } from "sonner";
import { Globe2, Link2, ShieldCheck, Smartphone, Trash2 } from "@/components/icons";
import { GlowCard } from "@/components/GlowCard";
import { MobileHandoffModal } from "@/components/mobile/MobileHandoffModal";
import type { NativeAppleDevice } from "@/lib/pwa/push-sync";
import { formatDateTime, useI18n } from "@/i18n";

interface ConnectedDevicesCardProps {
  webDeviceCount: number;
  nativeDevices: NativeAppleDevice[];
  onUnlinkNativeDevice: (deviceId: string) => Promise<boolean>;
}

export function ConnectedDevicesCard({
  webDeviceCount,
  nativeDevices,
  onUnlinkNativeDevice,
}: ConnectedDevicesCardProps) {
  const { t, lang } = useI18n();
  const [handoffOpen, setHandoffOpen] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);

  const handleUnlink = async (deviceId: string) => {
    setRemovingId(deviceId);
    const ok = await onUnlinkNativeDevice(deviceId);
    setRemovingId(null);
    if (ok) toast.success(t("devices.unlinkedToast"));
    else toast.error(t("devices.unlinkError"));
  };

  return (
    <GlowCard className="p-6 sm:p-8" glowColor="rgba(250,204,21, 0.12)">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-[#2a2a2a] pb-5">
        <div className="flex items-center gap-3">
          <Link2 className="h-5 w-5 text-orange-300" />
          <div>
            <h2 className="font-serif text-2xl text-[#fdfbf7]">{t("devices.title")}</h2>
            <p className="mt-1 text-xs text-emerald-300/85 inline-flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              {t("devices.syncActive")}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setHandoffOpen(true)}
          className="inline-flex min-h-10 items-center gap-2 rounded-sm border border-orange-500/30 bg-orange-500/10 px-4 text-[10px] font-bold uppercase tracking-widest text-orange-200 transition-colors hover:bg-orange-500/20"
        >
          <Smartphone className="h-3.5 w-3.5" />
          {t("devices.pairCta")}
        </button>
      </div>

      <p className="text-sm leading-relaxed text-[#fdfbf7]/60">{t("devices.subtitle")}</p>

      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        <div className="rounded-sm border border-[#2a2a2a] bg-[#0c0b0a] p-4">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-[#fdfbf7]/70">
            <Globe2 className="h-3.5 w-3.5 text-cyan-300" />
            <span>{t("devices.webHeading")}</span>
          </div>
          <p className="mt-2 text-sm text-[#fdfbf7]">{t("devices.webCount", { count: webDeviceCount })}</p>
        </div>

        <div className="rounded-sm border border-[#2a2a2a] bg-[#0c0b0a] p-4">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-[#fdfbf7]/70">
            <Smartphone className="h-3.5 w-3.5 text-orange-300" />
            <span>{t("devices.iosHeading")}</span>
          </div>
          {nativeDevices.length === 0 ? (
            <p className="mt-2 text-xs leading-relaxed text-[#fdfbf7]/55">{t("devices.iosEmpty")}</p>
          ) : (
            <ul className="mt-2.5 space-y-2.5">
              {nativeDevices.map((device) => (
                <li
                  key={device.id}
                  className="flex items-center justify-between gap-2 rounded-sm border border-white/[0.08] bg-white/[0.02] px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-xs font-semibold text-[#fdfbf7]">
                        {t("devices.iosDeviceName")}
                      </span>
                      <span className="rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] text-white/60">
                        {t("devices.iosHint", { hint: device.tokenHint })}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-white/50">
                      <span className="inline-flex items-center gap-1">
                        <ShieldCheck className="h-3 w-3 text-emerald-400" />
                        {device.showContent ? t("devices.privacyShown") : t("devices.privacyPrivate")}
                      </span>
                      <span>·</span>
                      <span>{formatDateTime(new Date(device.updatedAt), lang)}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={removingId === device.id}
                    onClick={() => void handleUnlink(device.id)}
                    aria-label={t("devices.unlink")}
                    className="inline-flex h-8 shrink-0 items-center gap-1 rounded-sm border border-red-500/25 bg-red-500/5 px-2.5 text-[10px] font-bold uppercase tracking-wider text-red-300 transition-colors hover:bg-red-500/15 disabled:opacity-50"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span className="hidden sm:inline">{t("devices.unlink")}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <MobileHandoffModal open={handoffOpen} onClose={() => setHandoffOpen(false)} target="library" />
    </GlowCard>
  );
}
