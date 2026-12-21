import React from "react";
import LegalPageShell from "./LegalPageShell";
import { brand } from "@/config/brand";
import { buildSnapSolveCancelUrl } from "@/lib/snapsolve-plans";

const RefundPolicy = () => {
  const cancelUrl = buildSnapSolveCancelUrl();

  return (
    <LegalPageShell title="Refund Policy" lastUpdated="December 21, 2026">
      <p>
        {brand.productName} is part of the {brand.companyName} product ecosystem. Paid access is purchased and managed as a shared SnapSolve Core workspace subscription rather than as a separate SideBy plan. All paid subscriptions follow a <strong>strict No Refund Policy</strong> — all sales are final (except where required by applicable law).
      </p>

      <h2>1. Strict No Refund Policy</h2>
      <p>
        Flow ($0), Pulse ($9/month with a 3-day free trial), Core ($19/month), and Orbit ($39.99/month) are shared SnapSolve ecosystem tiers. All paid subscription charges and renewals are <strong>final and non-refundable</strong>, except where required by applicable law. We do not offer prorated, partial-period, or unused-time refunds. Verified billing errors (such as a duplicate or incorrect charge) are reviewed on request.
      </p>

      <h2>2. Free Trial &amp; Mandatory Cancellation Confirmation</h2>
      <p>
        Pulse includes a 3-day free trial (one per workspace, card required). If you cancel before the trial ends, you are not charged. You may cancel future renewals anytime in{" "}
        <a href={cancelUrl} target="_blank" rel="noopener noreferrer">
          SnapSolve Cockpit Billing
        </a>
        . Cancellation asks for a quick &ldquo;why&rdquo; reason and requires a <strong>billing/cancellation confirmation email</strong> to complete. After cancelling, you keep paid access through the end of the period already paid for, then your workspace returns to Flow.
      </p>

      <h2>3. Payment Processing</h2>
      <p>
        Dodo Payments is the merchant of record used for SnapSolve subscription transactions. The checkout displays the exact price, applicable taxes, and renewal terms before you subscribe. Any refund required by law or issued for a verified billing error is returned to the original payment method, subject to bank processing times.
      </p>

      <h2>4. Authoritative Governing Policy</h2>
      <p>
        Read the current{" "}
        <a href={brand.refundPolicyUrl} target="_blank" rel="noopener noreferrer">
          SnapSolve Refund Policy
        </a>{" "}
        before purchasing. It is the authoritative policy for shared ecosystem subscriptions across SideBy, Orizonte, Rallia, and SnapSolve Core.
      </p>

      <h2>5. Billing Error Review</h2>
      <p>For a verified billing error or statutory refund request, contact <a href="mailto:snapsolvework@gmail.com">snapsolvework@gmail.com</a> and include:</p>
      <ul>
        <li>The email used for your SnapSolve account.</li>
        <li>The transaction receipt or invoice number.</li>
        <li>A short explanation of the billing error or statutory request.</li>
      </ul>
    </LegalPageShell>
  );
};

export default RefundPolicy;
