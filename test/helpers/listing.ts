import type {Listing} from "@devvit/web/server";

/** Makes a listing that loads the given pages one at a time, like the ones from Reddit's API. */
export function makeListing<T>(
    pages: T[][],
    {limit = Infinity, loadPage = async () => {}}: { limit?: number; loadPage?: (page: number) => Promise<void> } = {},
): Listing<T> {
    let nextPage = 0;
    const listing = {
        children: [] as T[],
        limit,
        get hasMore() {
            return nextPage < pages.length;
        },
        async get(count: number) {
            while (listing.hasMore && listing.children.length < Math.min(count, limit)) {
                await loadPage(nextPage);
                listing.children.push(...pages[nextPage]!);
                nextPage += 1;
            }
            return listing.children.slice(0, Math.min(count, limit));
        },
    };
    return listing as unknown as Listing<T>;
}
