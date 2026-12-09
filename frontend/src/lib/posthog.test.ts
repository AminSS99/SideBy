// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://sideby.ink"}
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const sdk = vi.hoisted(() => ({ init: vi.fn(), opt_in_capturing: vi.fn(), capture: vi.fn(), identify: vi.fn(), reset: vi.fn(), opt_out_capturing: vi.fn() }));
vi.mock('posthog-js', () => ({ default: sdk }));
beforeEach(() => {
  vi.resetModules(); vi.clearAllMocks(); vi.unstubAllEnvs();
  vi.stubEnv('PROD', true); vi.stubEnv('VITE_POSTHOG_KEY', 'phc_test');
  vi.stubEnv('VITE_POSTHOG_HOST', 'https://eu.i.posthog.com');
});
afterEach(() => vi.unstubAllGlobals());
describe('production analytics boundary', () => {
  it('initializes after consent on the production site', async () => {
    const { initPostHog } = await import('./posthog'); await initPostHog();
    expect(sdk.init).toHaveBeenCalledWith('phc_test', expect.objectContaining({ api_host: 'https://eu.i.posthog.com' }));
  });
  it('cannot re-enable production capture in development', async () => {
    vi.stubEnv('PROD', false);
    const { initPostHog, captureEvent } = await import('./posthog'); await initPostHog(); await initPostHog(); captureEvent('test');
    expect(sdk.init).not.toHaveBeenCalled(); expect(sdk.opt_in_capturing).not.toHaveBeenCalled(); expect(sdk.capture).not.toHaveBeenCalled();
  });
  it('does not initialize on preview domains even in a production build', async () => {
    vi.stubGlobal('window', { location: { hostname: 'sideby-preview.vercel.app' } });
    const { initPostHog } = await import('./posthog'); await initPostHog();
    expect(sdk.init).not.toHaveBeenCalled();
  });
  it('requires an explicit ingestion host', async () => {
    vi.stubEnv('VITE_POSTHOG_HOST', ''); vi.stubEnv('NEXT_PUBLIC_POSTHOG_HOST', '');
    const { initPostHog } = await import('./posthog'); await initPostHog();
    expect(sdk.init).not.toHaveBeenCalled();
  });
});


it('does not initialize if consent is withdrawn while the SDK loads', async () => {
  const { initPostHog, disablePostHog } = await import('./posthog');
  const pending = initPostHog();
  disablePostHog();
  await pending;
  expect(sdk.init).not.toHaveBeenCalled();
  expect(sdk.opt_in_capturing).not.toHaveBeenCalled();
});

it('does not send identity or events after consent is withdrawn', async () => {
  const { initPostHog, disablePostHog, identifyUser, captureEvent } = await import('./posthog');
  await initPostHog();
  disablePostHog();
  vi.clearAllMocks();
  identifyUser('fixture-user');
  captureEvent('fixture-event');
  expect(sdk.identify).not.toHaveBeenCalled();
  expect(sdk.capture).not.toHaveBeenCalled();
  await initPostHog();
  expect(sdk.identify).toHaveBeenCalledWith('fixture-user', {});
  expect(sdk.capture).toHaveBeenCalledWith('$pageview');
});

it('sets us.posthog.com ui_host for US ingestion and survives storage exceptions', async () => {
  vi.stubEnv('VITE_POSTHOG_HOST', 'https://us.i.posthog.com/');
  const { initPostHog } = await import('./posthog');
  await initPostHog();
  expect(sdk.init).toHaveBeenCalledWith(
    'phc_test',
    expect.objectContaining({
      api_host: 'https://us.i.posthog.com',
      ui_host: 'https://us.posthog.com',
    }),
  );

  sdk.capture.mockImplementationOnce(() => {
    throw new Error('storage unavailable');
  });
  const { captureEvent } = await import('./posthog');
  expect(() => captureEvent('safe_event')).not.toThrow();
});
