import SnapFamilyCelebration from "./SnapFamilyCelebration";
import {
  SNAPFAMILY_PLANS,
  fillCopy,
  snapFamilyCopy,
  type SnapFamilyApp,
  type SnapFamilyPlan,
} from "./snapfamily-copy";

const COCKPIT = "https://snapsolve.ink/cockpit/";

const APPS: { id: SnapFamilyApp; name: string; href: string }[] = [
  { id: "cockpit", name: "Cockpit", href: COCKPIT },
  { id: "orizonte", name: "Orizonte", href: "https://orizonte.ink/dashboard" },
  { id: "sideby", name: "SideBy", href: "https://sideby.ink/app" },
  { id: "rallia", name: "Rallia", href: "https://www.rallia.tech/workspace" },
];

export interface SnapFamilyWelcomeProps {
  /** The app this copy runs in. */
  app: Exclude<SnapFamilyApp, "cockpit">;
  lang: string;
  planId: SnapFamilyPlan;
  onClose: () => void;
}

/** The SnapFamily celebration as seen from one of the sibling apps. Display only. */
export default function SnapFamilyWelcome({ app, lang, planId, onClose }: SnapFamilyWelcomeProps) {
  const copy = snapFamilyCopy(lang);
  const plan = SNAPFAMILY_PLANS[planId];
  const values = {
    plan: plan.name,
    price: plan.price,
    app: APPS.find((item) => item.id === app)?.name ?? "",
  };

  return (
    <SnapFamilyCelebration
      lang={lang}
      planId={planId}
      planName={plan.name}
      copy={{
        title: copy.title,
        intro: fillCopy(copy.intro, values),
        terms: fillCopy(planId === "pulse" ? copy.termsTrial : copy.terms, values),
        primary: fillCopy(copy.primary, values),
        secondary: copy.secondary,
        close: copy.close,
      }}
      apps={APPS.map((item) => {
        const here = item.id === app;
        return {
          id: item.id,
          name: item.name,
          line: copy.lines[item.id],
          icon: `/snapfamily/${item.id}.png`,
          href: here ? null : item.id === "cockpit" ? `${COCKPIT}#/subscription?from=${app}` : item.href,
          linkLabel: here ? copy.here : fillCopy(copy.open, { app: item.name }),
          highlighted: here,
        };
      })}
      onSecondary={() => window.open(`${COCKPIT}#/products`, "_blank", "noopener")}
      onClose={onClose}
    />
  );
}
