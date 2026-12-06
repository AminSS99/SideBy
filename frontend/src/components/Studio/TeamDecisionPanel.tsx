import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { toast } from "sonner";
import { Activity, Trophy, UsersRound } from "@/components/icons";
import { cn } from "@/lib/utils";
import { formatDateTime, useI18n } from "@/i18n";
import { localizeServerMessage } from "@/i18n/serverMessages";
import { DURATION, EASE, runGsapMotion } from "@/lib/motion";
import { apiJson, studioKeys, type ActivityEvent, type VoteState } from "@/lib/studioApi";
import { AnimatedBar, EmptyNote, StudioPanel, ghostButton, inputClass, primaryButton } from "./primitives";

type Choice = "a" | "b" | "abstain";

/** Team vote → tally → owner finalizes a decision (saved as a decision note and synced to SnapSolve). */
export function TeamDecisionPanel({ comparisonId, names }: { comparisonId: string; names: { a: string; b: string } }) {
  const { t, lang } = useI18n();
  const listRef = useRef<HTMLOListElement>(null);
  const queryClient = useQueryClient();
  const [rationale, setRationale] = useState("");
  const [summary, setSummary] = useState("");
  const votes = useQuery({
    queryKey: studioKeys.votes(comparisonId),
    staleTime: 15_000,
    queryFn: ({ signal }) => apiJson<VoteState>(`/api/comparisons/${comparisonId}/votes`, { signal }),
  });
  const activity = useQuery({
    queryKey: studioKeys.activity(comparisonId),
    staleTime: 30_000,
    queryFn: ({ signal }) => apiJson<{ events: ActivityEvent[] }>(`/api/comparisons/${comparisonId}/activity`, { signal }).then((data) => data.events),
  });
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: studioKeys.votes(comparisonId) });
    void queryClient.invalidateQueries({ queryKey: studioKeys.activity(comparisonId) });
  };
  const onError = (error: unknown) => toast.error(error instanceof Error ? localizeServerMessage(t, error.message) : t("st.error"));
  const vote = useMutation({
    mutationFn: (choice: Choice) => apiJson(`/api/comparisons/${comparisonId}/votes`, { method: "PUT", body: { choice, rationale: rationale.trim() || null } }),
    onSuccess: () => {
      toast.success(t("st.team.voted"));
      refresh();
    },
    onError,
  });
  const retract = useMutation({
    mutationFn: () => apiJson(`/api/comparisons/${comparisonId}/votes`, { method: "DELETE" }),
    onSuccess: refresh,
    onError,
  });
  const finalize = useMutation({
    mutationFn: (choice: "a" | "b") =>
      apiJson<{ syncedToSnapSolve: boolean }>(`/api/comparisons/${comparisonId}/votes/finalize`, { method: "POST", body: { choice, summary: summary.trim() || null } }),
    onSuccess: (data) => {
      toast.success(data.syncedToSnapSolve ? t("st.team.finalizedSynced") : t("st.team.finalized"));
      setSummary("");
      refresh();
    },
    onError,
  });

  const state = votes.data;
  const tally = state?.tally;
  const choiceLabel = (choice: Choice) => (choice === "abstain" ? t("st.team.abstain") : names[choice]);
  const time = (iso: string) => formatDateTime(iso, lang);

  useGSAP(
    () => {
      const list = listRef.current;
      if (!list || !(activity.data ?? []).length) return;
      return runGsapMotion(() => {
        const items = gsap.utils.toArray<HTMLElement>(".team-act-item", list);
        if (items.length) {
          gsap.from(items, { y: 6, duration: DURATION.short, stagger: 0.04, ease: EASE.out, clearProps: "transform" });
        }
      });
    },
    { scope: listRef, dependencies: [activity.data?.length] },
  );

  return (
    <StudioPanel kicker={t("st.team.kicker")} title={t("st.team.title")} description={t("st.team.description")} icon={UsersRound}>
      {votes.isLoading ? (
        <div className="h-24 animate-pulse rounded-xl bg-white/[0.04]" />
      ) : votes.isError ? (
        <EmptyNote>{t("st.team.unavailable")}</EmptyNote>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2">
            {(["a", "b", "abstain"] as const).map((choice) => (
              <button
                key={choice}
                type="button"
                aria-pressed={state?.myVote === choice}
                disabled={vote.isPending}
                onClick={() => vote.mutate(choice)}
                className={cn(
                  "min-h-12 rounded-xl border px-2 text-xs font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-yellow-400",
                  state?.myVote === choice ? "border-yellow-300 bg-yellow-300 text-black" : "border-white/10 bg-white/[0.03] text-white/75 hover:border-yellow-300/40",
                )}
              >
                <span className="line-clamp-2">{choiceLabel(choice)}</span>
              </button>
            ))}
          </div>
          <label className="block text-[11px] text-white/60">
            {t("st.team.rationale")}
            <input value={rationale} maxLength={500} onChange={(event) => setRationale(event.target.value)} className={cn(inputClass, "mt-1")} placeholder={t("st.team.rationalePlaceholder")} />
          </label>
          {state?.myVote && (
            <button type="button" className={cn(ghostButton, "w-full")} disabled={retract.isPending} onClick={() => retract.mutate()}>
              {t("st.team.retract")}
            </button>
          )}

          {tally && tally.total > 0 && (
            <div className="space-y-2 rounded-xl border border-white/[0.07] bg-white/[0.02] p-3" aria-live="polite">
              {(["a", "b"] as const).map((key) => (
                <div key={key}>
                  <div className="flex justify-between text-xs">
                    <span className="truncate text-white/75">{names[key]}</span>
                    <span className="tabular-nums text-white">{tally[key]}</span>
                  </div>
                  <AnimatedBar value={tally[key]} max={Math.max(1, tally.a + tally.b)} tone={tally.leader === key ? "yellow" : "stone"} />
                </div>
              ))}
              <p className="text-[11px] text-white/60">{t("st.team.tally", { total: tally.total, abstain: tally.abstain })}</p>
              <ul className="space-y-1 pt-1">
                {state.ballots.map((ballot, index) => (
                  <li key={index} className="text-[11px] text-white/60">
                    <span className="font-semibold text-white/80">{ballot.isMine ? t("st.you") : ballot.name}</span> → {choiceLabel(ballot.choice)}
                    {ballot.rationale && <span className="text-white/60"> · “{ballot.rationale}”</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {state?.canFinalize && (
            <div className="space-y-2 rounded-xl border border-yellow-300/20 bg-yellow-300/[0.04] p-3">
              <p className="inline-flex items-center gap-2 text-xs font-semibold text-yellow-200">
                <Trophy className="h-3.5 w-3.5" />
                {t("st.team.finalizeTitle")}
              </p>
              <label className="block">
                <span className="sr-only">{t("st.team.summary")}</span>
                <textarea value={summary} maxLength={1000} rows={2} onChange={(event) => setSummary(event.target.value)} placeholder={t("st.team.summary")} className={cn(inputClass, "py-2")} />
              </label>
              <div className="grid gap-2">
                {(["a", "b"] as const).map((key) => (
                  <button key={key} type="button" className={primaryButton} disabled={finalize.isPending} onClick={() => finalize.mutate(key)}>
                    <span className="truncate">{t("st.team.choose", { name: names[key] })}</span>
                  </button>
                ))}
              </div>
              <p className="text-[10px] leading-4 text-white/60">{t("st.team.finalizeNote")}</p>
            </div>
          )}

          <div>
            <h3 className="mb-2 inline-flex items-center gap-2 text-xs font-semibold text-white/80">
              <Activity className="h-3.5 w-3.5 text-yellow-300" />
              {t("st.team.activity")}
            </h3>
            {(activity.data ?? []).length === 0 ? (
              <p className="text-[11px] text-white/60">{t("st.team.noActivity")}</p>
            ) : (
              <ol ref={listRef} className="relative space-y-2.5 border-l border-white/10 pl-4">
                {(activity.data ?? []).slice(0, 12).map((event) => (
                  <li key={event.id} className="team-act-item relative">
                    <span className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full bg-yellow-300/70" aria-hidden />
                    <p className="text-[11px] leading-5 text-white/75">
                      <span className="font-semibold">{event.isMine ? t("st.you") : event.actor ?? t("st.team.teammate")}</span> · {event.summary}
                    </p>
                    <p className="text-[10px] text-white/60">{time(event.at)}</p>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
      )}
    </StudioPanel>
  );
}
