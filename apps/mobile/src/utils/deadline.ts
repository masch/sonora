/**
 * Resolves/rejects with `promise`, or rejects with `message` after `ms`.
 *
 * The timer is unref'd when the runtime exposes it (Node/Jest), so a pending
 * deadline never keeps a process alive by itself. The timer is always cleared
 * when the promise settles first.
 */
export function withDeadline<T>(
  promise: Promise<T>,
  ms: number,
  message = 'deadline exceeded',
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    (timer as unknown as { unref?: () => void }).unref?.();
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}
