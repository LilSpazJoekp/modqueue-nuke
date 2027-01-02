import {redis} from "@devvit/web/server";

/** Keeps a response from Redis under its 5 MB limit. */
const RECORDS_PER_REQUEST = 20;

export async function getRecord<T>(key: string): Promise<T | undefined> {
    const stored = await redis.get(key);
    return stored === undefined ? undefined : JSON.parse(stored) as T;
}

/** Gets the records in the order of their keys, leaving out the ones that don't exist. */
export async function getRecords<T>(keys: string[]): Promise<T[]> {
    const records: T[] = [];
    for (let start = 0; start < keys.length; start += RECORDS_PER_REQUEST) {
        for (const stored of await redis.mGet(keys.slice(start, start + RECORDS_PER_REQUEST))) {
            if (stored) {
                records.push(JSON.parse(stored) as T);
            }
        }
    }
    return records;
}

export async function setRecord(key: string, record: object) {
    await redis.set(key, JSON.stringify(record));
}

/** Converts each value to JSON, to store them as the fields of a hash. */
export function toFields(values: Record<string, object>) {
    return Object.fromEntries(Object.entries(values).map(([field, value]) => [field, JSON.stringify(value)]));
}
