/** Only signed-in app and onboarding screens read workspace and project data. */
export const needsWorkspaceData = (pathname: string): boolean =>
  pathname.startsWith("/onboarding") || pathname === "/app" || pathname.startsWith("/app/");
