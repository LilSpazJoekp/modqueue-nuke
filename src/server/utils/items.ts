import type {Post} from "@devvit/web/server";

import type {RedditItem} from "../types.js";
import {isPostId} from "./redditIds.js";

export function isPostItem(item: RedditItem): item is Post {
    return isPostId(item.id);
}

export function getReportCount(item: RedditItem) {
    return isPostItem(item) ? item.numberOfReports : item.numReports;
}

export function isVisible(item: RedditItem) {
    const filteredByAutomod = isPostItem(item) && item.removedByCategory === "automod_filtered";
    return !(item.spam || item.removed || filteredByAutomod);
}
