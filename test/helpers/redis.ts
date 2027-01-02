import {vi} from "vitest";

type Member = { member: string; score: number };

/** Makes an in-memory stand-in for the parts of Redis the app uses. Call `clear` between tests. */
export function makeRedis() {
    const strings = new Map<string, string>();
    const hashes = new Map<string, Map<string, string>>();
    const sets = new Map<string, Map<string, number>>();
    const getOrAdd = <T>(map: Map<string, Map<string, T>>, key: string) => {
        const value = map.get(key) ?? new Map<string, T>();
        map.set(key, value);
        return value;
    };
    return {
        clear: () => [strings, hashes, sets].forEach((map) => map.clear()),
        keys: () => [...strings.keys(), ...hashes.keys()].sort(),
        get: vi.fn(async (key: string) => strings.get(key)),
        set: vi.fn(async (key: string, value: string, options?: { nx?: boolean }) => {
            if (!(options?.nx && strings.has(key))) {
                strings.set(key, value);
            }
            return "OK";
        }),
        del: vi.fn(async (...keys: string[]) => keys.forEach((key) => {
            strings.delete(key);
            hashes.delete(key);
        })),
        mGet: vi.fn(async (keys: string[]) => keys.map((key) => strings.get(key) ?? null)),
        hSet: vi.fn(async (key: string, fields: Record<string, string>) => {
            Object.entries(fields).forEach(([field, value]) => getOrAdd(hashes, key).set(field, value));
            return Object.keys(fields).length;
        }),
        hGetAll: vi.fn(async (key: string) => Object.fromEntries(hashes.get(key) ?? [])),
        hKeys: vi.fn(async (key: string) => [...hashes.get(key)?.keys() ?? []]),
        zAdd: vi.fn(async (key: string, {member, score}: Member) => getOrAdd(sets, key).set(member, score).size),
        zCard: vi.fn(async (key: string) => sets.get(key)?.size ?? 0),
        zRem: vi.fn(async (key: string, members: string[]) => members.forEach((member) => sets.get(key)?.delete(member))),
        zRange: vi.fn(async (key: string, start: number, stop: number, options: { by: string; reverse?: boolean }) => {
            const members = [...sets.get(key) ?? []]
                .map(([member, score]) => ({member, score}))
                .sort((a, b) => a.score - b.score);
            if (options.reverse) {
                members.reverse();
            }
            return options.by === "score"
                ? members.filter(({score}) => score >= start && score <= stop)
                : members.slice(start, stop === -1 ? undefined : stop + 1);
        }),
    };
}
