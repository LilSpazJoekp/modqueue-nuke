import {redis} from "@devvit/web/server";

import type {ControlPanelValues, Matches} from "../types.js";

/** What the nuke form needs to know about the scan it confirms. */
export type StoredScan = {
    checkedCount: number;
    matches: Matches;
    values: ControlPanelValues;
};

/** Remembers the items a moderator's scan matched until they confirm the nuke. */
export async function storeScan(userId: string, scan: StoredScan) {
    await redis.set(getKey(userId), JSON.stringify(scan));
}

/** Returns the moderator's last scan and forgets it, so that it can't be nuked twice. */
export async function takeStoredScan(userId: string): Promise<StoredScan | undefined> {
    const stored = await redis.get(getKey(userId));
    if (stored === undefined) {
        return undefined;
    }
    await redis.del(getKey(userId));
    return JSON.parse(stored) as StoredScan;
}

function getKey(userId: string) {
    return `${userId}_lastScan`;
}
