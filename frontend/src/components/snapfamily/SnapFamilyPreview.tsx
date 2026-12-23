import { useState } from "react";
import SnapFamilyWelcome from "./SnapFamilyWelcome";
import { isSnapFamilyPlan } from "./snapfamily-copy";

/** Dev server only, sample data: /dev/snapfamily?plan=pulse&lang=en */
export default function SnapFamilyPreview() {
  const [run, setRun] = useState(1);
  const [open, setOpen] = useState(true);
  const params = new URLSearchParams(window.location.search);
  const plan = params.get("plan");

  return (
    <main className="grid min-h-dvh place-items-center p-6">
      <button
        type="button"
        className="min-h-11 rounded-xl border border-current px-5 text-sm"
        onClick={() => {
          setRun((value) => value + 1);
          setOpen(true);
        }}
      >
        Replay (sample data)
      </button>
      {open && (
        <SnapFamilyWelcome
          key={run}
          app="sideby"
          lang={params.get("lang") ?? "en"}
          planId={isSnapFamilyPlan(plan) ? plan : "pulse"}
          onClose={() => setOpen(false)}
        />
      )}
    </main>
  );
}
