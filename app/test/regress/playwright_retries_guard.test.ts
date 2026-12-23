// TS-I AC-11 (D-3586), the part that held before: a gate retries a failed WebKit test once, a run outside a gate doesn't.
import { afterEach, expect, test, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

async function retries(gate: string | undefined): Promise<number | undefined> {
  vi.stubEnv('VERIFY_GATE', gate);
  vi.stubEnv('VERIFY_PORT_BASE', gate === undefined ? undefined : '42170');
  vi.resetModules();
  const { default: config } = await import('../../playwright.config.ts');
  return config.retries;
}

test('ts_i_ac11_a_gate_retries_a_failed_test_once', async () => {
  expect(await retries('push')).toBe(1);
  expect(await retries('nightly')).toBe(1);
});

test('ts_i_ac11_a_run_outside_a_gate_does_not_retry', async () => {
  expect(await retries(undefined)).toBe(0);
});
