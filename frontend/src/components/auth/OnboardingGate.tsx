/**
 * Onboarding is for people the server confirmed have no workspace. Everyone
 * else is sent on, or told the truth when we cannot know yet.
 */
import { useRef, type ReactNode } from "react";
import { Navigate } from "react-router-dom";
import Loader from "@/components/kokonutui/loader";
import { WorkspaceUnavailable } from "@/components/layout/WorkspaceUnavailable";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useT } from "@/i18n";

export const OnboardingGate = ({ children }: { children: ReactNode }) => {
  const t = useT();
  const { status } = useWorkspace();
  // Once let in, the page owns its exit. Creating the workspace must not race
  // this gate, and a failed recheck must not throw away a typed name.
  const admitted = useRef(false);
  if (status === "empty") admitted.current = true;

  if (admitted.current) return <>{children}</>;
  if (status === "ready") return <Navigate to="/app" replace />;
  if (status === "unavailable") return <WorkspaceUnavailable />;
  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-[#070605] text-white">
      <Loader size="md" ringClassName="text-yellow-400" title={t("wsp.down.opening")} subtitle={t("wsp.down.openingHint")} />
    </div>
  );
};
