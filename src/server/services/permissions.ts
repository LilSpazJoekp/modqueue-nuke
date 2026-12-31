import {context, reddit} from "@devvit/web/server";

import {REQUIRED_PERMISSIONS} from "../constants.js";
import {toUserId} from "../utils/redditIds.js";

/** Whether the user making the request moderates the subreddit with permission to act on its modqueue. */
export async function canNuke(userId: string, subredditName: string) {
    const username = context.username ?? (await reddit.getUserById(toUserId(userId)))?.username;
    // Without a username, the lookup would return every moderator.
    if (!username) {
        return false;
    }
    const moderators = await reddit.getModerators({subredditName, username}).all();
    const moderator = moderators.find((user) => user.username.toLowerCase() === username.toLowerCase());
    const permissions: string[] = moderator?.moderatorInfo.modPermissions ?? [];
    return REQUIRED_PERMISSIONS.some((permission) => permissions.includes(permission));
}
