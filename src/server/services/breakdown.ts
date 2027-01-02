import type {Breakdown, PostCount} from "../../shared/api.js";
import type {Matches} from "../types.js";
import {isPostItem} from "../utils/items.js";
import {getItemsById} from "./items.js";

/** Counts the matches by author, and the comments among them by the post they're on. */
export async function buildBreakdown(matches: Matches): Promise<Breakdown> {
    const authors = new Map<string, number>();
    const posts = new Map<string, number>();
    for (const {author, postId} of Object.values(matches)) {
        addTo(authors, author, 1);
        if (postId) {
            addTo(posts, postId, 1);
        }
    }
    const titles = await getPostTitles([...posts.keys()]);
    return {
        authors: byCount([...authors].map(([name, count]) => ({name, count}))),
        posts: byCount([...posts].map(([id, count]) => toPostCount(id, count, titles.get(id)))),
    };
}

export function mergeBreakdowns(breakdowns: Breakdown[]): Breakdown {
    const authors = new Map<string, number>();
    const posts = new Map<string, number>();
    const titles = new Map<string, string>();
    for (const breakdown of breakdowns) {
        for (const {name, count} of breakdown.authors) {
            addTo(authors, name, count);
        }
        for (const {id, title, count} of breakdown.posts) {
            addTo(posts, id, count);
            if (title !== undefined) {
                titles.set(id, title);
            }
        }
    }
    return {
        authors: byCount([...authors].map(([name, count]) => ({name, count}))),
        posts: byCount([...posts].map(([id, count]) => toPostCount(id, count, titles.get(id)))),
    };
}

function addTo(counts: Map<string, number>, key: string, count: number) {
    counts.set(key, (counts.get(key) ?? 0) + count);
}

function byCount<T extends {count: number}>(counts: T[]) {
    return counts.sort((a, b) => b.count - a.count);
}

function toPostCount(id: string, count: number, title: string | undefined): PostCount {
    return {id, count, ...(title === undefined ? {} : {title})};
}

/** Titles are only for show, so the counts are still reported when they can't be loaded. */
async function getPostTitles(ids: string[]) {
    try {
        const posts = (await getItemsById(ids)).filter(isPostItem);
        return new Map<string, string>(posts.map(({id, title}) => [id, title]));
    } catch (err) {
        console.error("Error while loading post titles", err);
        return new Map<string, string>();
    }
}
