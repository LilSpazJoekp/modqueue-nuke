import {reddit} from "@devvit/web/server";

import type {RedditItem} from "../types.js";

/** The most items Reddit returns for one request. */
const MAX_ITEMS_PER_REQUEST = 100;

/** Loads posts and comments by ID. Items that don't exist are left out. */
export async function getItemsById(ids: string[]): Promise<RedditItem[]> {
    if (ids.length === 0) {
        return [];
    }
    const subreddit = await reddit.getCurrentSubreddit();
    const items: RedditItem[] = [];
    for (let start = 0; start < ids.length; start += MAX_ITEMS_PER_REQUEST) {
        items.push(...await subreddit.getCommentsAndPostsByIds(ids.slice(start, start + MAX_ITEMS_PER_REQUEST)).all());
    }
    return items;
}
