import {redis} from "@devvit/web/server";

import type {ByNukeAction, NukeAction, RedditItem, RedditItemId} from "../types.js";

/** Remembers the items a moderator's scan matched until they confirm the nuke. */
export async function storeMatches(userId: string, matches: ByNukeAction<RedditItem[]>) {
    await Promise.all([
        redis.set(getItemsKey(userId, "Remove"), joinIds(matches.Remove)),
        redis.set(getItemsKey(userId, "Approve"), joinIds(matches.Approve)),
        redis.set(getItemsKey(userId, "IgnoreReports"), joinIds(matches.IgnoreReports)),
    ]);
}

export async function getStoredMatches(userId: string): Promise<ByNukeAction<RedditItemId[]>> {
    const [Remove, Approve, IgnoreReports] = await Promise.all([
        getStoredIds(getItemsKey(userId, "Remove")),
        getStoredIds(getItemsKey(userId, "Approve")),
        getStoredIds(getItemsKey(userId, "IgnoreReports")),
    ]);
    return {Remove, Approve, IgnoreReports};
}

function getItemsKey(userId: string, action: NukeAction) {
    return `${userId}_itemsTo${action}`;
}

function joinIds(items: RedditItem[]) {
    return items.map(({id}) => id).join(",");
}

async function getStoredIds(key: string) {
    const stored = await redis.get(key) || "";
    return stored.split(",").filter((id) => id !== "") as RedditItemId[];
}
