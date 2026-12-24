/**
 * Carries a typed question through onboarding. It may be private, so it stays
 * in this tab, belongs to one user, and is removed the moment it is used.
 */
const key = (userId: string) => `sideby.pending-question.v1:${userId}`;

export function rememberPendingQuestion(userId: string | null | undefined, question: string | null) {
  const text = question?.trim();
  if (!userId || !text) return;
  try {
    sessionStorage.setItem(key(userId), text.slice(0, 500));
  } catch {
    // Without storage the person types it again; nothing else depends on it.
  }
}

/** Read without removing, so a double render or a failed step cannot drop it. */
export function peekPendingQuestion(userId: string | null | undefined): string | null {
  if (!userId) return null;
  try {
    return sessionStorage.getItem(key(userId));
  } catch {
    return null;
  }
}

export function clearPendingQuestion(userId: string | null | undefined) {
  if (!userId) return;
  try {
    sessionStorage.removeItem(key(userId));
  } catch {
    // Ignore unavailable storage.
  }
}
