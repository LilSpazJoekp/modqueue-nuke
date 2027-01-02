import type {ItemCounts} from "../../shared/api.js";
import type {ByNukeAction, ItemMatch, Matches, NukeAction, RedditItem, RedditItemId} from "../types.js";
import {isPostItem} from "../utils/items.js";
import {isPostId} from "../utils/redditIds.js";

export const NUKE_ACTIONS: NukeAction[] = ["Remove", "Approve", "IgnoreReports"];

/** Keeps what's needed to nuke the items later and to report on them. */
export function toMatches(items: ByNukeAction<RedditItem[]>): Matches {
    const matches: Matches = {};
    for (const action of NUKE_ACTIONS) {
        for (const item of items[action]) {
            const match = matches[item.id] ??= toMatch(item);
            match.actions.push(action);
        }
    }
    return matches;
}

/** Counts the items each action applies to. */
export function countMatches(matches: Matches): ByNukeAction<ItemCounts> {
    const counts = noItemCounts();
    for (const [id, {actions}] of matchEntries(matches)) {
        for (const action of actions) {
            counts[action][isPostId(id) ? "postCount" : "commentCount"] += 1;
        }
    }
    return counts;
}

export function noItemCounts(): ByNukeAction<ItemCounts> {
    return {
        Remove: {postCount: 0, commentCount: 0},
        Approve: {postCount: 0, commentCount: 0},
        IgnoreReports: {postCount: 0, commentCount: 0},
    };
}

export function matchEntries(matches: Matches) {
    return Object.entries(matches) as [RedditItemId, ItemMatch][];
}

function toMatch(item: RedditItem): ItemMatch {
    return {
        actions: [],
        author: item.authorName,
        approvedAt: item.approvedAtUtc,
        ...(isPostItem(item) ? {} : {postId: item.postId}),
    };
}
