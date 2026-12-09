/** Prevent browser test identity from being published to a hosted deployment. */
export function assertSafeDeploymentBuild(command: string, env: Record<string, string | undefined>): void {
  if (command === "build" && env.VERCEL === "1" && env.VITE_ENABLE_TEST_AUTH?.trim() === "true") {
    throw new Error("VITE_ENABLE_TEST_AUTH must be disabled for Vercel deployments. Run fixture builds locally or in CI outside the deployment pipeline.");
  }
}
