import { describe, expect, it } from "vitest";
import { hasNativeServiceWorkerRegister, shouldReportRegistrationError } from "../register";

// Any built-in stringifies as "{ [native code] }" exactly like the browser's register().
const nativeNav = { serviceWorker: { register: Math.max } };
// SIDEBY-D stack: ServiceWorkerContainer.<anonymous> from an injected <anonymous> script.
const wrappedNav = {
  serviceWorker: {
    register: function register() {
      return Promise.reject(new Error("Rejected"));
    },
  },
};

describe("service worker registration environment", () => {
  it("recognises the browser's own register()", () => {
    expect(hasNativeServiceWorkerRegister(nativeNav)).toBe(true);
  });

  it("recognises an injected/wrapped register() and a missing one", () => {
    expect(hasNativeServiceWorkerRegister(wrappedNav)).toBe(false);
    expect(hasNativeServiceWorkerRegister({ serviceWorker: {} })).toBe(false);
    expect(hasNativeServiceWorkerRegister(undefined)).toBe(false);
  });

  it("does not report SIDEBY-D 'Rejected' from a wrapped register()", () => {
    expect(shouldReportRegistrationError(new Error("Rejected"), wrappedNav)).toBe(false);
    expect(shouldReportRegistrationError(new Error("Rejected"), nativeNav)).toBe(false);
  });

  it("does not report SIDEBY-A workbox TypeError when register() resolved without a registration", () => {
    const error = new TypeError("Cannot read properties of undefined (reading 'waiting')");
    expect(shouldReportRegistrationError(error, nativeNav)).toBe(false);
  });

  it("still reports real registration failures in a normal browser", () => {
    const real = new TypeError("Failed to register a ServiceWorker for scope ('https://sideby.ink/'): A bad HTTP response code (404) was received when fetching the script.");
    expect(shouldReportRegistrationError(real, nativeNav)).toBe(true);
  });
});
