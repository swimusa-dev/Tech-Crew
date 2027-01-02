/** Worker retry policy. Pure, so it can be tested alone. */
export const MAX_ATTEMPTS = 5;

/** Delay before the next try, in seconds, after `attempts` tries have failed. */
export function retryDelaySeconds(attempts: number): number {
  const steps = [30, 120, 600, 1800];
  const index = Math.min(Math.max(attempts, 1), steps.length) - 1;
  return steps[index] as number;
}

/** True when a job that has failed `attempts` times moves to the failed list. */
export function isExhausted(attempts: number): boolean {
  return attempts >= MAX_ATTEMPTS;
}
