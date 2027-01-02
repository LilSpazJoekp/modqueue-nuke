import {context} from "@devvit/web/server";
import type {UiResponse} from "@devvit/web/shared";

import {ensurePanelPost} from "../services/panelPost.js";
import {toast} from "../utils/responses.js";

/** Takes the moderator to the panel post. */
export async function handleOpenPanel(): Promise<UiResponse> {
    const post = await ensurePanelPost(context.subredditName);
    if (!post) {
        return toast("The panel is being set up. Please try again in a moment.");
    }
    return {navigateTo: `https://www.reddit.com${post.permalink}`};
}
