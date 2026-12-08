/*
 * Bounded retry + hedging for a flaky, slow upstream (the LLM).
 *
 * - Start call #1. If it fails with a retryable error, start the next call.
 * - If call #1 is merely slow, start the next call in parallel after `hedgeAfterMs`
 *   ("hedged request", from Google's "The Tail at Scale").
 * - First success wins; every other in-flight call is aborted.
 * - A non-retryable error (e.g. quota) stops new calls, but in-flight calls may still win.
 * - Never more than `maxCalls` calls, and no new call once less than `minCallMs` budget is left.
 */

export type HedgeOptions = {
  models: string[]; // model for call #n is models[n-1] (last entry repeats)
  maxCalls: number;
  hedgeAfterMs: number;
  budgetMs: number;
  maxCallMs: number;
  minCallMs: number;
  isRetryable: (err: unknown) => boolean;
  /** Picks which error to surface when every call failed. */
  pickError: (errors: unknown[]) => unknown;
  log?: (msg: string) => void;
};

export function hedgedRun<T>(
  run: (model: string, signal: AbortSignal) => Promise<T>,
  o: HedgeOptions,
): Promise<T> {
  const deadline = Date.now() + o.budgetMs;
  return new Promise<T>((resolve, reject) => {
    const controllers: AbortController[] = [];
    const errors: unknown[] = [];
    let launched = 0;
    let failed = 0;
    let done = false;
    let stopLaunching = false;

    const finish = () => {
      done = true;
      clearTimeout(hedgeTimer);
      controllers.forEach((c) => c.abort());
    };

    const launch = () => {
      if (done || stopLaunching || launched >= o.maxCalls) return;
      const remaining = deadline - Date.now();
      if (remaining < o.minCallMs) return;
      const model = o.models[Math.min(launched, o.models.length - 1)];
      const n = ++launched;
      const ac = new AbortController();
      controllers.push(ac);
      const signal = AbortSignal.any([ac.signal, AbortSignal.timeout(Math.min(o.maxCallMs, remaining))]);
      run(model, signal).then(
        (result) => {
          if (done) return;
          if (n > 1) o.log?.(`call #${n} (${model}) won`);
          finish();
          resolve(result);
        },
        (err: unknown) => {
          if (done) return;
          failed++;
          errors.push(err);
          o.log?.(`call #${n} (${model}) failed: ${err instanceof Error ? err.message : String(err)}`);
          if (!o.isRetryable(err)) stopLaunching = true;
          else launch();
          if (failed === launched) {
            finish();
            reject(o.pickError(errors));
          }
        },
      );
    };

    launch();
    // Only read inside async callbacks, so it is initialised before any use.
    const hedgeTimer = setTimeout(launch, o.hedgeAfterMs);
  });
}
