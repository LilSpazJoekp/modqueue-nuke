import type {RedditItem} from "../../src/server/types.js";
import {isPostItem} from "../../src/server/utils/items.js";

const PAGE_SIZE = 2;

/** Makes a stand-in for `reddit.getModQueue` that serves small pages, and honors `after` like Reddit does. */
export function makeModqueue(getItems: () => RedditItem[]) {
    return ({type, after}: { type: string; after?: string }) => {
        const listing = {
            children: [] as RedditItem[],
            hasMore: true,
            async* [Symbol.asyncIterator]() {
                const items = getItems().filter((item) => isPostItem(item) === (type === "post"));
                const start = items.findIndex(({id}) => id === after) + 1;
                listing.children = items.slice(start, start + PAGE_SIZE);
                listing.hasMore = start + PAGE_SIZE < items.length;
                yield* listing.children;
            },
        };
        return listing;
    };
}
