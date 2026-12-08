import { createClerkClient } from "@clerk/backend";

export type VerifiedEmailClaim = {
  email: string | null;
  emailVerified: boolean;
};

/**
 * Queries Clerk for the user's primary email verification status.
 * Fails closed (`emailVerified: false`) whenever Clerk is unconfigured or unavailable.
 * Never fabricates `emailVerified` from email string presence.
 */
export async function lookupClerkEmailVerification(
  userId: string,
  expectedEmail?: string | null,
): Promise<VerifiedEmailClaim> {
  const secretKey = process.env.CLERK_SECRET_KEY?.trim();
  if (!secretKey || !userId || userId === "user_test_mock") {
    return { email: expectedEmail ?? null, emailVerified: false };
  }

  try {
    const clerk = createClerkClient({ secretKey });
    const user = await clerk.users.getUser(userId);
    const primary =
      user.emailAddresses.find((entry) => entry.id === user.primaryEmailAddressId) ??
      user.emailAddresses[0];

    const email = primary?.emailAddress?.trim() || null;
    const isVerified = primary?.verification?.status === "verified";

    if (expectedEmail && email && expectedEmail.trim().toLowerCase() !== email.toLowerCase()) {
      const matched = user.emailAddresses.find(
        (entry) => entry.emailAddress.trim().toLowerCase() === expectedEmail.trim().toLowerCase(),
      );
      return {
        email: expectedEmail.trim(),
        emailVerified: matched?.verification?.status === "verified",
      };
    }

    return {
      email: email ?? expectedEmail ?? null,
      emailVerified: Boolean(email) && isVerified,
    };
  } catch {
    return { email: expectedEmail ?? null, emailVerified: false };
  }
}
