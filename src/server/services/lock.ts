import {redis} from "@devvit/web/server";

import {LOCK_TIME_IN_MILLISECONDS} from "../constants.js";

/** The task didn't run because another request is already working on the same thing. */
export const LOCKED = Symbol("locked");

/** Runs the task unless another request holds the same lock. */
export async function withLock<T>(name: string, task: () => Promise<T>): Promise<T | typeof LOCKED> {
    const key = `lock:${name}`;
    const token = crypto.randomUUID();
    await redis.set(key, token, {nx: true, expiration: new Date(Date.now() + LOCK_TIME_IN_MILLISECONDS)});
    // Reads the lock back, because what `set` returns for a key that exists isn't documented.
    if (await redis.get(key) !== token) {
        return LOCKED;
    }
    try {
        return await task();
    } finally {
        if (await redis.get(key) === token) {
            await redis.del(key);
        }
    }
}
