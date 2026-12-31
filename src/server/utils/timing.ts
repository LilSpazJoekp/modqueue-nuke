/** Runs the task and logs how long it took. */
export async function logDuration<T>(name: string, task: () => Promise<T>): Promise<T> {
    const startedAt = Date.now();
    try {
        return await task();
    } finally {
        console.log(`${name} took ${Date.now() - startedAt}ms`);
    }
}
