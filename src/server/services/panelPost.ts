import {reddit, redis} from "@devvit/web/server";

import type {RedditItemId} from "../types.js";
import {isPostItem} from "../utils/items.js";
import {getItemsById} from "./items.js";
import {LOCKED, withLock} from "./lock.js";

const PANEL_POST_KEY = "panelPostId";
const REMOVE_ATTEMPTS = 3;

/**
 * Returns the panel post, creating it if it doesn't exist. The post is always removed, so that only moderators can
 * open it. Returns undefined while another request is creating it.
 */
export async function ensurePanelPost(subredditName: string) {
    const result = await withLock("panelPost", async () => {
        const post = await findPanelPost();
        if (!post) {
            return createPanelPost(subredditName);
        }
        if (!post.removed) {
            console.log(`Removing the panel post ${post.id} again because it was visible`);
            await reddit.remove(post.id, false);
        }
        return post;
    });
    return result === LOCKED ? undefined : result;
}

async function findPanelPost() {
    const id = await redis.get(PANEL_POST_KEY);
    const [post] = id ? await getItemsById([id]) : [];
    return post && isPostItem(post) && post.removedByCategory !== "deleted" && post.authorName !== "[deleted]"
        ? post
        : undefined;
}

async function createPanelPost(subredditName: string) {
    const post = await reddit.submitCustomPost({
        subredditName,
        title: "Modqueue Nuke",
        sendreplies: false,
        textFallback: {text: "Open this post in the Reddit app or on www.reddit.com to use Modqueue Nuke."},
    });
    try {
        await removePost(post.id);
    } catch (err) {
        // Without this, everyone in the subreddit would keep seeing the post.
        await post.delete();
        throw err;
    }
    await redis.set(PANEL_POST_KEY, post.id);
    console.log(`Created the panel post ${post.id}`);
    return post;
}

async function removePost(id: RedditItemId) {
    for (let attempt = 1; ; attempt += 1) {
        try {
            await reddit.remove(id, false);
            return;
        } catch (err) {
            console.error(`Error while removing the panel post (attempt ${attempt}/${REMOVE_ATTEMPTS})`, err);
            if (attempt >= REMOVE_ATTEMPTS) {
                throw err;
            }
        }
    }
}
