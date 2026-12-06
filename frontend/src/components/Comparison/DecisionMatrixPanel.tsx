import React, { useCallback, useState, useEffect, useMemo, useRef } from "react";
import { Sliders, Trophy, Save, Trash2, HelpCircle, Activity, Sparkles, FolderOpen, Lock } from "lucide-react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { cn } from "@/lib/utils";
import { apiFetch } from "@/lib/api";
import { buildApiUrl } from "@/config/env";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import type { ComparisonData } from "./types";
import { panelClass } from "./constants";

import { ScoreDetailDrawer } from "./ScoreDetailDrawer";

type DecisionMatrixRecord = {
  id: string;
  comparisonId: string | null;
  name: string;
  weights: Record<string, number>;
  result: { scoreA?: number; scoreB?: number } | null;
  createdAt: string;
};

export const DecisionMatrixPanel = ({ 
  result, 
  comparisonId 
}: { 
  result: ComparisonData;
  comparisonId: string;
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const { session } = useAuth();
  
  const [selectedDimension, setSelectedDimension] = useState<string | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  // Weights state: maps dimension subject -> slider value (1-5)
  const [weights, setWeights] = useState<Record<string, number>>({});
  const [savedMatrices, setSavedMatrices] = useState<DecisionMatrixRecord[]>([]);
  const [defaultProfiles, setDefaultProfiles] = useState<DecisionMatrixRecord[]>([]);
  const [matrixName, setMatrixName] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [isLoadingSaved, setIsLoadingSaved] = useState(false);

  // Initialize weights with 3 (default midpoint) for all subjects
  useEffect(() => {
    if (result.dimensions) {
      const initial: Record<string, number> = {};
      result.dimensions.forEach((d) => {
        initial[d.subject] = 3;
      });
      setWeights(initial);
    }
  }, [result.dimensions]);

  // Load saved matrices for this comparison
  const loadSavedMatrices = useCallback(async () => {
    if (!session) return;
    try {
      setIsLoadingSaved(true);
      const res = await apiFetch(buildApiUrl(`/api/decision-matrices?comparisonId=${comparisonId}`));
      if (!res.ok) throw new Error("Could not load decision templates.");
      const data = (await res.json()) as { matrices: DecisionMatrixRecord[] };
      setSavedMatrices(data.matrices);
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoadingSaved(false);
    }
  }, [comparisonId, session]);

  const loadDefaultProfiles = useCallback(async () => {
    if (!session) return;
    try {
      const res = await apiFetch(buildApiUrl("/api/decision-matrices"));
      if (!res.ok) throw new Error("Could not load default profiles.");
      const data = (await res.json()) as { matrices: DecisionMatrixRecord[] };
      setDefaultProfiles(data.matrices.filter((matrix) => matrix.comparisonId === null));
    } catch (error) {
      console.error(error);
    }
  }, [session]);

  useEffect(() => {
    if (session) {
      void loadSavedMatrices();
      void loadDefaultProfiles();
    }
  }, [loadDefaultProfiles, loadSavedMatrices, session]);

  // Calculate weighted scores in real-time
  const scores = useMemo(() => {
    if (!result.dimensions || result.dimensions.length === 0) {
      return { scoreA: 0, scoreB: 0, winner: "tie" };
    }

    let sumWeights = 0;
    let weightedSumA = 0;
    let weightedSumB = 0;

    result.dimensions.forEach((d) => {
      const w = weights[d.subject] ?? 3;
      sumWeights += w;
      // Normalize raw score relative to full mark, scaled to 100
      const normA = (d.a / d.fullMark) * 100;
      const normB = (d.b / d.fullMark) * 100;
      
      weightedSumA += normA * w;
      weightedSumB += normB * w;
    });

    const finalA = sumWeights > 0 ? Number((weightedSumA / sumWeights).toFixed(1)) : 0;
    const finalB = sumWeights > 0 ? Number((weightedSumB / sumWeights).toFixed(1)) : 0;

    let winner: "a" | "b" | "tie" = "tie";
    if (finalA > finalB) winner = "a";
    else if (finalB > finalA) winner = "b";

    return {
      scoreA: finalA,
      scoreB: finalB,
      winner
    };
  }, [result.dimensions, weights]);

  // Animate the winner trophy when winner changes
  useGSAP(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (scores.winner !== "tie") {
      gsap.fromTo(
        ".winner-trophy",
        { scale: 0.6, rotate: -20, opacity: 0 },
        { scale: 1, rotate: 0, opacity: 1, duration: 0.5, ease: "back.out(1.7)" }
      );
    }
  }, { dependencies: [scores.winner], scope: containerRef });

  const handleSliderChange = (subject: string, value: number) => {
    setWeights((prev) => ({
      ...prev,
      [subject]: value
    }));
  };

  // Reset to default weights (3)
  const handleReset = () => {
    const resetWeights: Record<string, number> = {};
    result.dimensions.forEach((d) => {
      resetWeights[d.subject] = 3;
    });
    setWeights(resetWeights);
    toast.success("Weights reset to default.");
  };

  // Save the current weight template
  const handleSaveMatrix = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) {
      toast.error("Please sign in or create an account to save weight templates.");
      return;
    }
    if (!matrixName.trim()) {
      toast.error("Please enter a template name.");
      return;
    }

    try {
      setIsSaving(true);
      const res = await apiFetch(buildApiUrl("/api/decision-matrices"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          comparisonId,
          name: matrixName.trim(),
          weights,
          result: {
            scoreA: scores.scoreA,
            scoreB: scores.scoreB,
            winner: scores.winner
          }
        }),
      });

      if (!res.ok) throw new Error("Failed to save template.");
      toast.success("Weights template saved successfully.");
      setMatrixName("");
      void loadSavedMatrices();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error saving template.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveDefaultProfile = async () => {
    if (!session || !matrixName.trim()) {
      toast.error("Name this profile before saving it as your default.");
      return;
    }
    try {
      setIsSaving(true);
      const res = await apiFetch(buildApiUrl("/api/decision-matrices"), {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: matrixName.trim(), weights, result: { scoreA: scores.scoreA, scoreB: scores.scoreB, winner: scores.winner } }),
      });
      if (!res.ok) throw new Error("Failed to save default profile.");
      toast.success("Default criteria profile saved.");
      setMatrixName("");
      void loadDefaultProfiles();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to save default profile.");
    } finally { setIsSaving(false); }
  };

  // Delete a saved template
  const handleDeleteMatrix = async (id: string) => {
    try {
      const res = await apiFetch(buildApiUrl(`/api/decision-matrices?id=${id}`), {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Failed to delete template.");
      setSavedMatrices((prev) => prev.filter((m) => m.id !== id));
      toast.success("Template deleted.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error deleting template.");
    }
  };

  // Load a saved template
  const handleLoadMatrix = (matrix: DecisionMatrixRecord) => {
    setWeights(matrix.weights);
    toast.success(`Loaded weight template: "${matrix.name}"`);
  };

  return (
    <div id="decision-matrix" ref={containerRef} className={cn(panelClass, "overflow-hidden mb-10 scroll-mt-28")}>
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-white/[0.08] bg-white/[0.025] p-5 sm:flex-row sm:items-center md:p-7">
        <div className="flex items-center gap-4">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-orange-300/15 bg-orange-400/[0.07] text-orange-300">
            <Sliders className="h-5 w-5 text-orange-400" />
          </div>
          <div>
            <h3 className="font-serif text-2xl tracking-tight text-[#fffaf1]">Tune your decision</h3>
            <p className="text-[10px] font-bold uppercase tracking-widest text-[#fdfbf7]/40 mt-1">Weighted Decision Intelligence</p>
          </div>
        </div>
        
        <button 
          onClick={handleReset}
          className="min-h-10 rounded-xl border border-white/10 px-4 text-[10px] font-bold uppercase tracking-wider text-white/55 transition-all hover:bg-white/[0.05] hover:text-white"
        >
          Reset to default
        </button>
      </div>

      {/* Main Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 border-b border-[#2a2a2a]">
        
        {/* Sliders Configuration */}
        <div className="space-y-5 border-b border-white/[0.08] p-4 sm:p-6 lg:col-span-6 xl:col-span-7 lg:border-b-0 lg:border-r">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-bold uppercase tracking-widest text-[#fdfbf7]/60 flex items-center gap-2">
              <Sliders className="h-3.5 w-3.5 text-orange-500" /> Configure Dimension Importance
            </h4>
            <span className="rounded-sm border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[9px] font-bold uppercase tracking-widest text-[#fdfbf7]/55">
              Unsaved edits reset on reload
            </span>
          </div>
          
          <div className="space-y-5">
            {result.dimensions.map((dim) => {
              const currentWeight = weights[dim.subject] ?? 3;
              return (
                <div
                  key={dim.subject}
                  className="space-y-3 rounded-xl border border-white/[0.07] bg-black/20 p-4 transition-all hover:border-orange-500/25 hover:bg-orange-500/[0.035]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-[#fdfbf7] min-w-0 break-words">{dim.subject}</span>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedDimension(dim.subject);
                          setIsDrawerOpen(true);
                        }}
                        aria-label={`View evidence for ${dim.subject}`}
                        className="inline-flex items-center gap-1 rounded border border-[#333] px-2 py-1 text-[9px] font-bold uppercase tracking-widest text-[#fdfbf7]/60 transition-colors hover:border-orange-500/35 hover:text-orange-400 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-orange-500"
                      >
                        <HelpCircle className="h-3 w-3" />
                        Evidence
                      </button>
                      <span className="text-xs font-mono font-bold text-orange-400 bg-orange-500/10 px-2 py-0.5 rounded border border-orange-500/20">
                        w={currentWeight}
                      </span>
                    </div>
                  </div>
                  
                  <div className="flex items-center gap-4">
                    <span className="text-[9px] font-bold text-[#fdfbf7]/30 uppercase tracking-widest shrink-0">Low</span>
                    <input 
                      type="range"
                      min="1"
                      max="5"
                      step="1"
                      value={currentWeight}
                      onChange={(e) => handleSliderChange(dim.subject, parseInt(e.target.value))}
                      aria-label={`Importance of ${dim.subject}`}
                      className="w-full h-1 bg-[#1f1f1f] rounded-lg appearance-none cursor-pointer accent-orange-500"
                    />
                    <span className="text-[9px] font-bold text-[#fdfbf7]/30 uppercase tracking-widest shrink-0">Critical</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Dynamic Matrix Outputs */}
        <div className="flex flex-col justify-between bg-black/15 p-4 sm:p-6 lg:col-span-6 xl:col-span-5">
          <div className="space-y-5">
            <h4 className="text-xs font-bold uppercase tracking-widest text-[#fdfbf7]/60 flex items-center gap-2">
              <Activity className="h-3.5 w-3.5 text-cyan-400" /> Real-time Decision Matrix
            </h4>

            {/* Score Boards */}
            <div className="grid grid-cols-2 gap-3">
              {/* Entity A */}
              <div className="group relative min-w-0 overflow-hidden rounded-xl border border-white/[0.08] bg-white/[0.025] p-3.5 text-center sm:p-4">
                <div className="absolute top-0 left-0 w-1 h-full" style={{ backgroundColor: result.entities.a.hex }} />
                <span className="text-[9px] font-bold uppercase tracking-widest text-[#fdfbf7]/50 block mb-1 truncate px-1" title={result.entities.a.name}>
                  {result.entities.a.name}
                </span>
                <span className="mt-1.5 block font-serif text-2xl font-semibold tabular-nums whitespace-nowrap text-[#fdfbf7] sm:text-3xl">
                  {scores.scoreA}
                </span>
                <span className="text-[9px] font-bold uppercase tracking-widest text-[#fdfbf7]/35 block mt-1">Weighted Index</span>
              </div>

              {/* Entity B */}
              <div className="group relative min-w-0 overflow-hidden rounded-xl border border-white/[0.08] bg-white/[0.025] p-3.5 text-center sm:p-4">
                <div className="absolute top-0 left-0 w-1 h-full" style={{ backgroundColor: result.entities.b.hex }} />
                <span className="text-[9px] font-bold uppercase tracking-widest text-[#fdfbf7]/50 block mb-1 truncate px-1" title={result.entities.b.name}>
                  {result.entities.b.name}
                </span>
                <span className="mt-1.5 block font-serif text-2xl font-semibold tabular-nums whitespace-nowrap text-[#fdfbf7] sm:text-3xl">
                  {scores.scoreB}
                </span>
                <span className="text-[9px] font-bold uppercase tracking-widest text-[#fdfbf7]/35 block mt-1">Weighted Index</span>
              </div>
            </div>

            {/* Winner Overview Panel */}
            <div className="rounded-sm border border-[#2a2a2a] bg-[#111] p-4 sm:p-5 relative overflow-hidden">
              <div className="flex items-start gap-3.5">
                {scores.winner !== "tie" ? (
                  <>
                    <div className="winner-trophy flex h-10 w-10 items-center justify-center rounded-sm bg-orange-500/10 border border-orange-500/20 text-orange-400 shrink-0 mt-0.5">
                      <Trophy className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <span className="text-[9px] font-bold uppercase tracking-widest text-orange-400 block">Decision Verdict</span>
                      <h5 className="font-serif text-lg leading-snug text-[#fdfbf7] mt-0.5 break-words">
                        {scores.winner === "a" ? result.entities.a.name : result.entities.b.name} Wins
                      </h5>
                      <p className="text-[11px] leading-relaxed text-[#fdfbf7]/55 mt-1">
                        Based on your current weights ({scores.scoreA} vs {scores.scoreB}), {scores.winner === "a" ? result.entities.a.name : result.entities.b.name} leads for your priorities—whereas the overall verdict (<strong className="text-[#fdfbf7]/80">{result.verdict.bestOverall || "Balanced"}</strong>) reflects trade-offs across all scenarios.
                      </p>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex h-10 w-10 items-center justify-center rounded-sm bg-[#222] border border-[#333] text-[#fdfbf7]/40 shrink-0 mt-0.5">
                      <HelpCircle className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <span className="text-[9px] font-bold uppercase tracking-widest text-[#fdfbf7]/40 block">Decision Verdict</span>
                      <h5 className="font-serif text-lg leading-snug text-[#fdfbf7] mt-0.5 break-words">Tied Recommendation</h5>
                      <p className="text-[11px] leading-relaxed text-[#fdfbf7]/55 mt-1">
                        Both options are tied under your current weights ({scores.scoreA} vs {scores.scoreB}), matching the overall scenario verdict (<strong className="text-[#fdfbf7]/80">{result.verdict.bestOverall || "Balanced"}</strong>). Adjust criteria sliders to emphasize specific priorities.
                      </p>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Save Form */}
          <form onSubmit={handleSaveMatrix} className="mt-6 border-t border-[#1f1f1f] pt-5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[9px] font-bold uppercase tracking-widest text-[#fdfbf7]/45 block">Save Current Weights Template</label>
              <span className="text-[9px] text-[#fdfbf7]/35">Persists across visits</span>
            </div>
            <div className="flex gap-2">
              <input 
                type="text"
                placeholder="e.g. Developer Heavy"
                value={matrixName}
                onChange={(e) => setMatrixName(e.target.value)}
                className="h-9 flex-1 rounded-sm border border-[#333] bg-black px-3 text-xs text-[#fdfbf7] outline-none transition-colors placeholder:text-[#fdfbf7]/30 focus:border-orange-500"
              />
              <button 
                type="submit" 
                disabled={isSaving}
                className="h-9 px-4 flex items-center gap-1.5 rounded-sm bg-orange-600 text-[10px] font-bold uppercase tracking-widest text-white transition-colors hover:bg-orange-700 disabled:opacity-50 shrink-0"
              >
                <Save className="h-3.5 w-3.5" />
                {isSaving ? "Saving" : "Save"}
              </button>
              <button type="button" onClick={() => void handleSaveDefaultProfile()} disabled={isSaving} className="h-9 rounded-sm border border-orange-500/40 px-3 text-[9px] font-bold uppercase tracking-widest text-orange-300 transition-colors hover:bg-orange-500/10 disabled:opacity-50">
                Default
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Saved Matrices List Footer */}
      <div className="p-6 bg-[#090908] border-t border-[#1f1f1f]">
        {session && defaultProfiles.length > 0 && (
          <div className="mb-6">
            <h4 className="mb-3 text-[10px] font-bold uppercase tracking-widest text-orange-300">Your default criteria profiles</h4>
            <div className="flex flex-wrap gap-2">
              {defaultProfiles.map((matrix) => <button key={matrix.id} type="button" onClick={() => handleLoadMatrix(matrix)} className="rounded-sm border border-orange-500/30 bg-orange-500/5 px-3 py-2 text-[10px] font-bold uppercase tracking-widest text-orange-200 hover:bg-orange-500/15">Use {matrix.name}</button>)}
            </div>
          </div>
        )}
        <h4 className="text-[10px] font-bold uppercase tracking-widest text-[#fdfbf7]/40 flex items-center gap-2 mb-4">
          <FolderOpen className="h-3.5 w-3.5 text-cyan-400" /> Saved Matrices Templates
        </h4>

        {!session ? (
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-4 rounded bg-white/[0.02] border border-white/[0.04]">
            <div className="flex items-center gap-3">
              <Lock className="h-5 w-5 text-orange-400 shrink-0" />
              <div>
                <p className="text-xs font-semibold text-[#fdfbf7]">Sign in to save templates</p>
                <p className="text-[10px] text-[#fdfbf7]/50 mt-0.5">Create custom weight matrices, save configurations, and monitor comparison variations.</p>
              </div>
            </div>
            <a 
              href="/auth/sign-up" 
              className="px-4 py-1.5 bg-[#fdfbf7] hover:bg-[#fdfbf7]/90 text-black font-bold uppercase tracking-widest text-[9px] rounded-sm transition-colors shrink-0"
            >
              Sign Up Free
            </a>
          </div>
        ) : isLoadingSaved ? (
          <p className="text-xs text-[#fdfbf7]/30">Loading saved weight templates...</p>
        ) : savedMatrices.length === 0 ? (
          <p className="text-xs text-[#fdfbf7]/30 italic">No saved weight templates templates for this comparison yet.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
            {savedMatrices.map((matrix) => (
              <div 
                key={matrix.id} 
                className="group flex items-center justify-between rounded-sm border border-[#1f1f1f] bg-[#0c0b0a] p-3 hover:border-orange-500/30 transition-colors"
              >
                <button
                  onClick={() => handleLoadMatrix(matrix)}
                  className="flex-1 text-left min-w-0"
                >
                  <span className="text-xs font-semibold text-[#fdfbf7] block truncate group-hover:text-orange-400 transition-colors">
                    {matrix.name}
                  </span>
                  <span className="text-[9px] text-[#fdfbf7]/40 uppercase tracking-widest block mt-0.5">
                    Scores: {matrix.result?.scoreA ?? 0} vs {matrix.result?.scoreB ?? 0}
                  </span>
                </button>
                <button
                  onClick={() => handleDeleteMatrix(matrix.id)}
                  className="p-1.5 text-[#fdfbf7]/30 hover:text-red-400 rounded hover:bg-red-500/10 transition-colors shrink-0"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Clickable Brand Footer Link */}
      <div className="mt-8 pt-4 border-t border-[#2a2a2a] text-center text-xs text-[#fdfbf7]/20 pb-4">
        <a href="https://sideby.ink" target="_blank" rel="noopener noreferrer" className="hover:text-orange-400 transition-colors">
          Made by SnapSolve Ink
        </a>
      </div>

      <ScoreDetailDrawer
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        dimensionSubject={selectedDimension}
        result={result}
      />
    </div>
  );
};
