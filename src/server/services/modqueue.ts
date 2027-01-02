import {reddit} from "@devvit/web/server";
import type {Comment, Listing, Post} from "@devvit/web/server";

import type {
    ByNukeAction, ControlPanelValues, ItemType, ItemTypeFilter, RedditItem, RedditItemId, ScanResult,
} from "../types.js";
import {isPostItem} from "../utils/items.js";
import {logDuration} from "../utils/timing.js";
import {getSkipReason} from "./skipReason.js";

type LoadedItems = {
    items: RedditItem[];
    stoppedEarly: boolean;
};

const NOTHING_LOADED: LoadedItems = {items: [], stoppedEarly: false};

/**
 * Sorts the items in the modqueue by what a nuke with the given values would do to them.
 * Aborting the signal stops loading more items, and only the ones already loaded are sorted.
 */
export async function scanModqueue(
    subredditName: string,
    itemType: ItemTypeFilter,
    values: ControlPanelValues,
    signal: AbortSignal,
): Promise<ScanResult> {
    const [moderators, {items, stoppedEarly}] = await Promise.all([
        values.ignoreModerator ? getModeratorNames(subredditName) : [],
        getModqueueItems(subredditName, itemType, values.scanLimit, signal),
    ]);
    return {checkedCount: items.length, stoppedEarly, matches: sortItems(items, values, moderators)};
}

/** Sorts items by what a nuke with the given values would do to them. */
export function sortItems(
    items: RedditItem[],
    values: ControlPanelValues,
    moderators: string[],
): ByNukeAction<RedditItem[]> {
    const matches: ByNukeAction<RedditItem[]> = {Remove: [], Approve: [], IgnoreReports: []};
    const handlePreviouslyApproved = values.ignorePreviouslyApproved
        || values.reapprovePreviouslyApproved
        || values.ignoreReportsPreviouslyApproved;

    for (const item of items) {
        if (handlePreviouslyApproved && item.isApproved()) {
            logSkip(item, "it was previously approved");
            if (values.reapprovePreviouslyApproved) {
                matches.Approve.push(item);
            }
            if (values.ignoreReportsPreviouslyApproved && isPostItem(item)) {
                matches.IgnoreReports.push(item);
            }
            continue;
        }
        const skipReason = getSkipReason(item, values, moderators);
        if (skipReason) {
            logSkip(item, skipReason);
            continue;
        }
        matches.Remove.push(item);
    }
    return matches;
}

export async function getModeratorNames(subredditName: string) {
    const moderators = await logDuration(
        "Loading moderators",
        () => reddit.getModerators({subredditName}).all(),
    );
    return moderators.map(({username}) => username);
}

async function getModqueueItems(
    subredditName: string,
    itemType: ItemTypeFilter,
    scanLimit: number | undefined,
    signal: AbortSignal,
) {
    const options = {
        subreddit: subredditName,
        ...(scanLimit && scanLimit > 0 ? {limit: scanLimit} : {}),
    };
    const [comments, posts] = await Promise.all([
        itemType === "post"
            ? NOTHING_LOADED
            : logDuration("Loading comments", () => loadItems(reddit.getModQueue({type: "comment", ...options}), signal)),
        itemType === "comment"
            ? NOTHING_LOADED
            : logDuration("Loading posts", () => loadItems(reddit.getModQueue({type: "post", ...options}), signal)),
    ]);
    return {
        items: [...comments.items, ...posts.items],
        stoppedEarly: comments.stoppedEarly || posts.stoppedEarly,
    };
}

/** Loads the listing a page at a time, keeping the pages that arrived if the signal is aborted. */
async function loadItems(listing: Listing<Comment> | Listing<Post>, signal: AbortSignal): Promise<LoadedItems> {
    const hasMore = () => listing.hasMore && listing.children.length < listing.limit;
    const aborted = new Promise<void>((resolve) => {
        signal.addEventListener("abort", () => resolve(), {once: true});
    });
    while (hasMore() && !signal.aborted) {
        await Promise.race([listing.get(listing.children.length + 1), aborted]);
    }
    return {items: listing.children.slice(0, listing.limit), stoppedEarly: hasMore()};
}

/** Loads the page of the modqueue after the given item, or the first page. */
export async function loadModqueuePage(subredditName: string, type: ItemType, after?: RedditItemId) {
    const options = {subreddit: subredditName, ...(after ? {after} : {})};
    const listing: Listing<Comment> | Listing<Post> = type === "post"
        ? reddit.getModQueue({type, ...options})
        : reddit.getModQueue({type, ...options});
    // A listing given `after` requests the same page every time, so it can't be used to load more than one.
    await listing[Symbol.asyncIterator]().next();
    const items: RedditItem[] = listing.children;
    return {items, hasMore: items.length > 0 && listing.hasMore};
}

function logSkip(item: RedditItem, reason: string) {
    const itemType = isPostItem(item) ? "post" : "comment";
    console.log(`Skipping ${itemType} id: ${item.id.split("_")[1]} by u/${item.authorName} because ${reason}`);
}
