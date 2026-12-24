// TS-I AC-11 (D-3586): under check-red every new WebKit test is meant to fail, so the Playwright configuration doesn't
// retry it. The gates' one retry is guarded in regress/playwright_retries_guard.test.ts, which passed before.
import { afterEach, expect, test, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

test('ts_i_ac11_check_red_does_not_retry_a_failed_test', async () => {
  vi.stubEnv('VERIFY_GATE', 'check-red');
  vi.stubEnv('VERIFY_PORT_BASE', '42170');
  vi.resetModules();
  const { default: config } = await import('../playwright.config.ts');
  expect(config.retries).toBe(0);
});
