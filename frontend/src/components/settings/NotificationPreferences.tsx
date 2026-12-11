import { useRef } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { Sparkles, CheckCircle2, Clock, Bell } from "@/components/icons";
import { GlowCard } from "@/components/GlowCard";
import { cn } from "@/lib/utils";
import { EASE, runGsapMotion } from "@/lib/motion";
import { usePushPreferences, type PushFrequency } from "@/hooks/usePushPreferences";
import { useI18n } from "@/i18n";

const FREQUENCY_OPTIONS: Array<{ value: PushFrequency; label: string; hint: string; beats: number }> = [
  { value: "off", label: "Off", hint: "No suggestions", beats: 0 },
  { value: "light", label: "Light", hint: "About weekly", beats: 1 },
  { value: "balanced", label: "Balanced", hint: "Every few days", beats: 2 },
  { value: "lively", label: "Lively", hint: "Almost daily", beats: 3 },
];

export function Switch({
  checked,
  onChange,
  label,
  description,
  icon,
  disabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  description: string;
  icon: React.ReactNode;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="flex min-h-14 w-full items-center gap-3 rounded-sm border border-[#2a2a2a] bg-[#0c0b0a] p-3 text-left transition-colors hover:border-[#3a3a3a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-yellow-400/70 disabled:opacity-60 motion-reduce:transition-none"
    >
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-sm bg-yellow-400/10 text-yellow-300" aria-hidden="true">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-[#fdfbf7]">{label}</span>
        <span className="mt-0.5 block text-xs leading-snug text-[#fdfbf7]/50">{description}</span>
      </span>
      <span
        aria-hidden="true"
        className={cn(
          "relative h-6 w-11 shrink-0 rounded-full border transition-colors motion-reduce:transition-none",
          checked ? "border-yellow-400/60 bg-yellow-400/80" : "border-[#3a3a3a] bg-[#1c1c1b]",
        )}
      >
        <span
          className={cn(
            "absolute top-0.5 h-[18px] w-[18px] rounded-full bg-[#0c0b0a] transition-transform motion-reduce:transition-none",
            checked ? "translate-x-[22px] bg-[#0c0b0a]" : "translate-x-0.5 bg-[#fdfbf7]/60",
          )}
        />
      </span>
    </button>
  );
}

/**
 * How often SideBy may suggest comparisons, plus independent switches for
 * result alerts and "your comparison is waiting" reminders. Saved per
 * account (so it follows the user across devices).
 */
export function NotificationPreferences({ enabled }: { enabled: boolean }) {
  const { preferences, loaded, saving, update } = usePushPreferences(enabled);
  const { t } = useI18n();
  const root = useRef<HTMLDivElement>(null);

  // A small pop on the chosen cadence so the change feels acknowledged.
  useGSAP(
    () => {
      const scope = root.current;
      if (!scope || !loaded) return;
      return runGsapMotion(() => {
        const selected = scope.querySelector<HTMLElement>('[role="radio"][aria-checked="true"] [data-beats]');
        if (selected) gsap.fromTo(selected, { scale: 0.85 }, { scale: 1, duration: 0.45, ease: EASE.pop });
      });
    },
    { scope: root, dependencies: [preferences.frequency, loaded] },
  );

  return (
    <GlowCard className="p-6 sm:p-8" glowColor="rgba(250,204,21, 0.12)">
      <div ref={root}>
        <div className="mb-5 flex items-center gap-3 border-b border-[#2a2a2a] pb-5">
          <Sparkles className="h-5 w-5 text-yellow-300" />
          <h2 className="font-serif text-2xl text-[#fdfbf7]">Smart suggestions</h2>
        </div>
        <p className="text-sm leading-relaxed text-[#fdfbf7]/55">
          When you haven&apos;t been around for a while, SideBy can suggest a comparison worth running — picked from
          what you research, sent during your daytime. Open one and we&apos;ll learn the hours that suit you; ignore
          them and we&apos;ll back off on our own.
        </p>

        <div
          role="radiogroup"
          aria-label="How often SideBy suggests comparisons"
          className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4"
        >
          {FREQUENCY_OPTIONS.map((option) => {
            const selected = preferences.frequency === option.value;
            return (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={selected}
                disabled={saving}
                onClick={() => !selected && void update({ frequency: option.value })}
                className={cn(
                  "flex min-h-[4.5rem] flex-col items-start justify-between rounded-sm border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-yellow-400/70 disabled:cursor-wait motion-reduce:transition-none",
                  selected
                    ? "border-yellow-400/60 bg-yellow-400/10"
                    : "border-[#2a2a2a] bg-[#0c0b0a] hover:border-[#3a3a3a]",
                )}
              >
                <span data-beats className="flex h-2 items-center gap-1" aria-hidden="true">
                  {option.beats === 0 ? (
                    <span className="h-0.5 w-4 rounded-full bg-[#fdfbf7]/25" />
                  ) : (
                    Array.from({ length: option.beats }, (_, index) => (
                      <span
                        key={index}
                        className={cn("h-2 w-2 rounded-full", selected ? "bg-yellow-300" : "bg-[#fdfbf7]/35")}
                      />
                    ))
                  )}
                </span>
                <span>
                  <span className="block text-sm font-semibold text-[#fdfbf7]">{option.label}</span>
                  <span className="block text-[11px] leading-tight text-[#fdfbf7]/45">{option.hint}</span>
                </span>
              </button>
            );
          })}
        </div>

        <div className="mt-5 space-y-2">
          <Switch
            checked={preferences.allowResults}
            disabled={saving}
            onChange={(next) => void update({ allowResults: next })}
            icon={<CheckCircle2 className="h-4 w-4" />}
            label="Results"
            description="When a comparison finishes or needs attention — even if SideBy is closed."
          />
          <Switch
            checked={preferences.allowReminders}
            disabled={saving}
            onChange={(next) => void update({ allowReminders: next })}
            icon={<Clock className="h-4 w-4" />}
            label="Reminders"
            description="One nudge if a finished comparison is still waiting for you."
          />
          <Switch
            checked={preferences.allowDiscoveries && preferences.frequency !== "off"}
            disabled={saving || preferences.frequency === "off"}
            onChange={(next) => void update({ allowDiscoveries: next })}
            icon={<Sparkles className="h-4 w-4" />}
            label={t("discoveries.setting.label")}
            description={preferences.frequency === "off" ? t("discoveries.setting.offHint") : t("discoveries.setting.description")}
          />
        </div>

        <p className="mt-4 flex items-start gap-2 text-xs leading-relaxed text-[#fdfbf7]/35">
          <Bell className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
          Never at night: suggestions only arrive between 9:00 and 21:00 your time, and at most a few a week.
        </p>
      </div>
    </GlowCard>
  );
}

/**
 * The Discoveries switch for people who have not enabled push on this device:
 * the in-app card works without notifications, so its control must too.
 */
export function DiscoveriesSettingCard() {
  const { t } = useI18n();
  const { preferences, saving, update } = usePushPreferences(true);
  return (
    <GlowCard className="p-6 sm:p-8" glowColor="rgba(250,204,21, 0.12)">
      <div className="mb-5 flex items-center gap-3 border-b border-[#2a2a2a] pb-5">
        <Sparkles className="h-5 w-5 text-yellow-300" />
        <h2 className="font-serif text-2xl text-[#fdfbf7]">{t("discoveries.setting.cardTitle")}</h2>
      </div>
      <Switch
        checked={preferences.allowDiscoveries && preferences.frequency !== "off"}
        disabled={saving || preferences.frequency === "off"}
        onChange={(next) => void update({ allowDiscoveries: next })}
        icon={<Sparkles className="h-4 w-4" />}
        label={t("discoveries.setting.label")}
        description={preferences.frequency === "off" ? t("discoveries.setting.offHint") : t("discoveries.setting.description")}
      />
    </GlowCard>
  );
}
