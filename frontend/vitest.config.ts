import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      // Production code imports the real `virtual:pwa-register` module
      // statically; unit tests resolve this stub instead so the production
      // import never changes just to satisfy the test runner.
      "virtual:pwa-register": path.resolve(__dirname, "./src/lib/pwa/__mocks__/pwa-register.mock.ts"),
    },
  },
  test: {
    // Bound parallel transforms so local/CI checks do not exhaust memory or
    // time out module imports while a production build is also running.
    maxWorkers: process.env.CI ? 2 : 4,
    exclude: ["e2e/**", "node_modules/**"],
    setupFiles: ["./vitest.setup.ts"],
  },
});
