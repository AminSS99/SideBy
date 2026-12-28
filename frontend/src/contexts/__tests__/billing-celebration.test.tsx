// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { BillingProvider, useBilling } from "@/contexts/BillingContext";

const { auth, apiFetch } = vi.hoisted(() => ({
  auth: { user: { id: "u1" }, session: { userId: "u1" } },
  apiFetch: vi.fn(),
}));

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth }));
vi.mock("@/lib/api", () => ({ apiFetch }));
vi.mock("@/components/billing/UpgradeDrawer", () => ({ UpgradeDrawer: () => null }));
vi.mock("@/components/billing/PlanChooserModal", () => ({
  PlanChooserModal: ({ open }: { open: boolean }) => (open ? <p>chooser</p> : null),
}));
vi.mock("@/components/snapfamily/SnapFamilyWelcome", () => ({
  default: ({ planId, app }: { planId: string; app: string }) => <p>{`welcome ${app} ${planId}`}</p>,
}));

const Plan = () => {
  const { canonicalPlan, hasLoaded } = useBilling();
  return <p>{`${hasLoaded ? "loaded" : "loading"} ${canonicalPlan}`}</p>;
};

/** One visit to the app while the server answers with `plan`. */
const visit = async (plan: string) => {
  cleanup();
  apiFetch.mockResolvedValue({ ok: true, json: async () => ({ canonicalPlan: plan }) });
  render(
    <MemoryRouter initialEntries={["/app"]}>
      <BillingProvider>
        <Plan />
      </BillingProvider>
    </MemoryRouter>,
  );
  await screen.findByText(`loaded ${plan}`);
};

describe("SnapFamily welcome", () => {
  beforeEach(() => {
    window.localStorage.clear();
    apiFetch.mockReset();
  });
  afterEach(cleanup);

  it("welcomes a user once when the server first reports a paid plan after Flow", async () => {
    await visit("flow");
    expect(screen.queryByText(/welcome/)).toBeNull();

    await visit("pulse");
    expect(await screen.findByText("welcome sideby pulse")).toBeTruthy();
    expect(screen.queryByText("chooser")).toBeNull();

    await visit("pulse");
    expect(screen.queryByText(/welcome/)).toBeNull();
  });

  it("stays silent for an existing subscriber", async () => {
    await visit("core");
    expect(screen.queryByText(/welcome/)).toBeNull();
  });

  it("records nothing when the plan could not be loaded", async () => {
    apiFetch.mockResolvedValue({ ok: false, json: async () => ({ canonicalPlan: "pulse" }) });
    render(
      <MemoryRouter>
        <BillingProvider>
          <Plan />
        </BillingProvider>
      </MemoryRouter>,
    );
    await waitFor(() => expect(apiFetch).toHaveBeenCalled());
    await Promise.resolve();
    expect(window.localStorage.getItem("snapfamily:plan-seen:v1:u1")).toBeNull();
    expect(screen.queryByText(/welcome/)).toBeNull();
  });
});

describe("usage requests", () => {
  beforeEach(() => {
    apiFetch.mockReset();
    apiFetch.mockResolvedValue({ ok: true, json: async () => ({ canonicalPlan: "flow" }) });
  });
  afterEach(cleanup);

  const at = (path: string, children: React.ReactNode) =>
    render(
      <MemoryRouter initialEntries={[path]}>
        <BillingProvider>{children}</BillingProvider>
      </MemoryRouter>,
    );

  it("asks for nothing on a marketing page that shows no plan", async () => {
    at("/about", <p>about</p>);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it("asks once something on a public page reads the plan", async () => {
    at("/compare/a-vs-b", <Plan />);
    expect(await screen.findByText("loaded flow")).toBeTruthy();
    expect(apiFetch).toHaveBeenCalledTimes(1);
  });

  it("marks follow-up figures the server never sent, so no screen quotes them", async () => {
    const Reported = () => {
      const { usageLoaded, followUpQuota } = useBilling();
      return <p>{usageLoaded ? `reported ${followUpQuota.reported !== false}` : "loading"}</p>;
    };
    at("/app", <Reported />);
    expect(await screen.findByText("reported false")).toBeTruthy();
  });
});
